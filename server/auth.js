// Phiên đăng nhập (cookie) + Google OAuth 2.0 (code flow) + chế độ đăng nhập thử (dev).
import crypto from 'node:crypto';

export const SESSION_COOKIE = 'nt_sid';
const OAUTH_COOKIE = 'nt_oauth';
const SESSION_TTL = 30 * 24 * 3600 * 1000;

export function parseCookies(header=''){
  const out = {};
  for(const part of header.split(';')){
    const i = part.indexOf('=');
    if(i < 0) continue;
    const k = part.slice(0, i).trim();
    if(k) try{ out[k] = decodeURIComponent(part.slice(i + 1).trim()); }catch{}
  }
  return out;
}

export function createAuth({cfg, store}){
  const googleReady = Boolean(cfg.googleClientId && cfg.googleClientSecret);
  const devLogin = !googleReady && cfg.devLogin;
  const adminEmails = new Set(cfg.adminEmails.map(e => e.toLowerCase()));

  const isSecure = req => cfg.trustProxy
    ? (req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https'
    : Boolean(req.socket.encrypted);

  function cookie(req, name, value, maxAgeSec){
    return [
      `${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax',
      `Max-Age=${maxAgeSec}`, ...(isSecure(req) ? ['Secure'] : [])
    ].join('; ');
  }

  function baseUrl(req){
    if(cfg.publicUrl) return cfg.publicUrl.replace(/\/+$/, '');
    const proto = isSecure(req) ? 'https' : 'http';
    const host = (cfg.trustProxy && req.headers['x-forwarded-host']) || req.headers.host || 'localhost';
    return proto + '://' + host;
  }

  function startSession(req, res, userId, kind){
    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    store.run('INSERT INTO sessions(token,user_id,kind,created,expires) VALUES(?,?,?,?,?)', token, userId, kind, now, now + SESSION_TTL);
    appendCookie(res, cookie(req, SESSION_COOKIE, token, SESSION_TTL / 1000));
  }

  function appendCookie(res, value){
    const prev = res.getHeader('set-cookie');
    res.setHeader('set-cookie', prev ? [].concat(prev, value) : [value]);
  }

  // Trả {token, kind, user} hoặc null.
  function getSession(req){
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if(!token || token.length > 100) return null;
    const row = store.one('SELECT * FROM sessions WHERE token=?', token);
    if(!row || row.expires < Date.now()) return null;
    const user = store.getUser(row.user_id);
    if(!user) return null;
    return {token, kind: row.kind, user};
  }

  function endSession(req, res){
    const s = getSession(req);
    if(s) store.run('DELETE FROM sessions WHERE token=?', s.token);
    appendCookie(res, cookie(req, SESSION_COOKIE, '', 0));
  }

  const isAdminUser = user => Boolean(user?.is_admin) || (user?.email && adminEmails.has(user.email.toLowerCase()));

  function redirect(res, location){
    res.writeHead(302, {location, 'cache-control':'no-store'});
    res.end();
  }

  // ---------- Đăng nhập ----------
  function loginStart(req, res, kind){
    if(!['guest', 'student', 'admin'].includes(kind)) return redirect(res, '/');
    if(googleReady){
      const state = crypto.randomBytes(18).toString('base64url');
      appendCookie(res, cookie(req, OAUTH_COOKIE, state + '.' + kind, 600));
      const params = new URLSearchParams({
        client_id: cfg.googleClientId,
        redirect_uri: baseUrl(req) + '/auth/google/callback',
        response_type: 'code',
        scope: 'openid email profile',
        state,
        prompt: 'select_account'
      });
      if(kind === 'student' && cfg.studentDomain) params.set('hd', cfg.studentDomain);
      return redirect(res, 'https://accounts.google.com/o/oauth2/v2/auth?' + params);
    }
    if(devLogin) return devSignIn(req, res, kind);
    return redirect(res, kind === 'admin' ? '/admin?login=failed' : '/?login=failed');
  }

  // Chế độ thử: không có Google, mỗi trình duyệt là một tài khoản riêng.
  function devSignIn(req, res, kind){
    const current = getSession(req);
    if(kind === 'admin'){
      let user = current?.user;
      if(!user) user = store.createUser({role:'student', name:'Quản trị thử', isAdmin:true});
      else user = store.updateUser(user.id, {is_admin:1});
      if(current) store.run('DELETE FROM sessions WHERE token=?', current.token);
      startSession(req, res, user.id, 'admin');
      return redirect(res, '/admin');
    }
    let user = current?.user;
    if(!user) user = store.createUser({role:kind});
    else if(user.role !== kind) user = store.updateUser(user.id, {role:kind});
    if(current) store.run('DELETE FROM sessions WHERE token=?', current.token);
    startSession(req, res, user.id, kind);
    return redirect(res, '/?login=ok');
  }

  async function loginCallback(req, res, url){
    const saved = parseCookies(req.headers.cookie)[OAUTH_COOKIE] ?? '';
    appendCookie(res, cookie(req, OAUTH_COOKIE, '', 0));
    const [state, kind] = saved.split('.');
    const fail = () => redirect(res, kind === 'admin' ? '/admin?login=failed' : '/?login=failed');
    if(!googleReady || !state || state !== url.searchParams.get('state') || !url.searchParams.get('code')) return fail();
    let claims;
    try{
      const response = await fetch('https://oauth2.googleapis.com/token', {
        method:'POST',
        headers:{'content-type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({
          code: url.searchParams.get('code'),
          client_id: cfg.googleClientId,
          client_secret: cfg.googleClientSecret,
          redirect_uri: baseUrl(req) + '/auth/google/callback',
          grant_type: 'authorization_code'
        }),
        signal: AbortSignal.timeout(8000)
      });
      const data = await response.json();
      if(!response.ok || !data.id_token) return fail();
      // id_token lấy trực tiếp từ Google qua TLS nên chỉ cần kiểm tra các claim.
      claims = JSON.parse(Buffer.from(data.id_token.split('.')[1], 'base64url').toString('utf8'));
    }catch{ return fail(); }
    const okIss = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
    if(!okIss || claims.aud !== cfg.googleClientId || claims.exp * 1000 < Date.now() || !claims.sub || claims.email_verified === false) return fail();
    const email = String(claims.email ?? '').toLowerCase();
    if(kind === 'student' && cfg.studentDomain && !email.endsWith('@' + cfg.studentDomain.toLowerCase())) return fail();

    let user = store.getUserBySub(claims.sub);
    if(kind === 'admin'){
      if(!adminEmails.has(email) && !user?.is_admin) return redirect(res, '/admin?login=admin');
      if(!user) user = store.createUser({googleSub:claims.sub, email, role:'student', name:claims.name ?? null});
      user = store.updateUser(user.id, {email, is_admin: adminEmails.has(email) ? 1 : user.is_admin});
      const current = getSession(req);
      if(current) store.run('DELETE FROM sessions WHERE token=?', current.token);
      startSession(req, res, user.id, 'admin');
      return redirect(res, '/admin');
    }
    const name = String(claims.name ?? claims.given_name ?? '').slice(0, 96) || null;
    if(!user) user = store.createUser({googleSub:claims.sub, email, role:kind, name});
    user = store.updateUser(user.id, {email, role:kind, ...(adminEmails.has(email) ? {is_admin:1} : {})});
    const current = getSession(req);
    if(current) store.run('DELETE FROM sessions WHERE token=?', current.token);
    startSession(req, res, user.id, kind);
    return redirect(res, '/?login=ok');
  }

  return {
    googleReady, devLogin, loginAvailable: googleReady || devLogin,
    getSession, endSession, isAdminUser, loginStart, loginCallback
  };
}
