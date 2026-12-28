// Minigame có trạng thái trên server: cầu lông / bóng chuyền (2 người) và "Đốt sổ đầu bài" (đội).
import {huntRoomId, sportCourts, sportSide, courtWorld, rallyPoint} from '../site/campus-games.js';
import {free, findRoomAt} from '../site/campus.js';

export class GameError extends Error{
  constructor(message, status=400){ super(message); this.status = status; }
}

const WIN_POINTS = 7;
const rand = (a, b) => a + Math.random() * (b - a);

export function createGames({presence, broadcast}){
  // ======================= SÂN CẦU LÔNG / BÓNG CHUYỀN =======================
  const courts = {};
  for(const id of Object.keys(sportCourts))
    courts[id] = {revision:0, sides:[null, null], score:[0, 0], serve:0, shot:null, winner:null, endedAt:0};

  function courtView(id){
    const c = courts[id];
    return {revision:c.revision, serverTime:Date.now(), sides:[...c.sides], score:[...c.score],
      serve:c.serve, shot:c.shot, winner:c.winner};
  }
  function changed(id){
    courts[id].revision++;
    broadcast('court', {game:id, state:courtView(id)});
  }
  function resetCourt(c, keepSides){
    c.score = [0, 0]; c.serve = 0; c.shot = null; c.winner = null; c.endedAt = 0;
    if(!keepSides) c.sides = [null, null];
  }
  function launch(id, side, origin){
    const court = sportCourts[id], c = courts[id];
    const dir = side === 0 ? 1 : -1;               // phía 0 (tọa độ nhỏ) đánh sang phía 1
    const {x:toX, z:toZ} = courtWorld(court, dir * rand(1.1, court.length - 0.7), rand(-1, 1) * (court.width - 0.7));
    const y = Math.max(0.5, origin.y);
    const arc = Math.max(0.6, court.net + 0.55 - (y + court.rest) / 2);
    const duration = Math.round(id === 'badminton' ? rand(1350, 1650) : rand(1150, 1450));
    c.shot = {side, start:Date.now() + 60, duration, x:origin.x, y, z:origin.z, toX, toY:court.rest, toZ, arc};
  }

  function courtAction(id, userId, action){
    const court = sportCourts[id], c = courts[id];
    if(!court) throw new GameError('Sân không tồn tại.', 404);
    const p = presence.get(userId);
    if(!p) throw new GameError('Bạn chưa vào trường.', 409);
    const now = Date.now();
    if(action === 'leave'){
      const side = c.sides.indexOf(userId);
      if(side >= 0){ c.sides[side] = null; resetCourt(c, true); changed(id); }
      return courtView(id);
    }
    if(action === 'join'){
      const side = sportSide(court, p);
      if(side < 0) throw new GameError('Đứng trong sân để vào trận.');
      if(c.winner !== null){
        if(now - c.endedAt < 2500) throw new GameError('Trận vừa kết thúc, chờ vài giây nhé.');
        resetCourt(c, false);
      }
      const holder = c.sides[side];
      if(holder && holder !== userId && presence.has(holder)) throw new GameError('Phía sân này đã có người.');
      const other = c.sides.indexOf(userId);
      if(other >= 0) c.sides[other] = null;
      c.sides[side] = userId;
      resetCourt(c, true);
      changed(id);
      return courtView(id);
    }
    if(action === 'hit'){
      const side = c.sides.indexOf(userId);
      if(side < 0) throw new GameError('Bạn chưa vào sân.');
      if(!c.sides[1 - side]) throw new GameError('Đợi bạn vào phía bên kia lưới.');
      if(c.winner !== null) throw new GameError('Trận đã kết thúc.');
      if(!c.shot){
        if(c.serve !== side) throw new GameError('Chưa đến lượt bạn giao.');
        launch(id, side, {x:p.x, y:(p.y ?? 0) + 1.45, z:p.z});
      }else{
        const s = c.shot;
        if(s.side === side) throw new GameError('Bóng đang bay sang phía đối thủ.');
        if(now > s.start + s.duration + 180) throw new GameError('Trễ mất rồi!');
        const pt = rallyPoint(s, Math.min(now, s.start + s.duration));
        // Dung sai cho độ trễ mạng.
        if(Math.hypot(p.x - pt.x, p.z - pt.z) > court.reach + 1.6 || sportSide(court, {...pt, y:0}) !== side)
          throw new GameError('Không với tới bóng.');
        launch(id, side, pt);
      }
      changed(id);
      return courtView(id);
    }
    throw new GameError('Hành động không hợp lệ.');
  }

  function tickCourts(){
    const now = Date.now();
    for(const id of Object.keys(courts)){
      const c = courts[id];
      let dirty = false;
      for(const s of [0, 1]){
        if(c.sides[s] && !presence.has(c.sides[s])){ c.sides[s] = null; resetCourt(c, true); dirty = true; }
      }
      if(c.shot && now > c.shot.start + c.shot.duration + 260){
        const scorer = c.shot.side;   // đối thủ không đỡ được
        c.score[scorer]++;
        c.serve = scorer; c.shot = null;
        if(c.score[scorer] >= WIN_POINTS){ c.winner = scorer; c.endedAt = now; }
        dirty = true;
      }
      if(c.winner !== null && now - c.endedAt > 8000){ resetCourt(c, false); dirty = true; }
      if(dirty) changed(id);
    }
  }

  // ======================= ĐỐT SỔ ĐẦU BÀI =======================
  const KINDS = ['lighter', 'paper', 'book'];
  const SPOTS = [
    [8, 6], [-8, 7], [12, 16], [-12, 17], [0, 20], [18, -4], [-18, -12], [24.8, 4], [-28, 8],
    [0, -44], [12, -52], [-12, -36], [43.5, 8], [43, -34], [-56, -34], [-60, -22], [-70, -45],
    [-20.5, -90], [2, -86], [14, -100], [18, -128], [-20, -136], [44, -96], [-14, -57], [24.8, -30]
  ].filter(([x, z]) => free(x, z, 0)).map(([x, z]) => ({x, y:0, z}));

  const hunt = {round:1, phase:'lobby', queue:new Set(), teams:new Map(), items:[], winner:null, wonAt:0};

  function huntView(userId){
    const team = hunt.teams.get(userId) ?? null;
    return {
      round:hunt.round, phase:hunt.phase, waiting:hunt.queue.size, queued:hunt.queue.has(userId), team,
      items: team === null ? [] : hunt.items[team].map(i => ({
        kind:i.kind, x:i.x, y:i.y, z:i.z, carried:Boolean(i.carrier), stored:i.stored, mine:i.carrier === userId
      })),
      winner:hunt.winner, wonAt:hunt.wonAt || null, serverTime:Date.now()
    };
  }
  function resetHunt(){
    hunt.round++; hunt.phase = 'lobby'; hunt.queue.clear(); hunt.teams.clear();
    hunt.items = []; hunt.winner = null; hunt.wonAt = 0;
  }
  const inHuntRoom = p => findRoomAt(p.x, p.z, p.y ?? 0)?.id === huntRoomId;

  function huntAction(userId, action, body){
    const p = presence.get(userId);
    if(!p) throw new GameError('Bạn chưa vào trường.', 409);
    if(['pick', 'deposit', 'finish'].includes(action) && Number(body.round) !== hunt.round)
      throw new GameError('Ván chơi đã thay đổi.');
    switch(action){
      case 'join':
        if(hunt.phase !== 'lobby') throw new GameError('Ván đang diễn ra, chờ ván sau nhé.');
        hunt.queue.add(userId); break;
      case 'leave':
        hunt.queue.delete(userId); break;
      case 'start': {
        if(hunt.phase !== 'lobby') throw new GameError('Ván đang diễn ra.');
        hunt.queue.add(userId);
        for(const id of hunt.queue) if(!presence.has(id)) hunt.queue.delete(id);
        if(hunt.queue.size < 4) throw new GameError('Cần ít nhất 4 người trong hàng chờ.');
        const players = [...hunt.queue].sort(() => Math.random() - 0.5);
        const teamCount = Math.min(4, players.length);
        players.forEach((id, i) => hunt.teams.set(id, i % teamCount));
        hunt.items = Array.from({length:teamCount}, () => {
          const spots = [...SPOTS].sort(() => Math.random() - 0.5);
          return KINDS.map((kind, i) => ({kind, ...spots[i], carrier:null, stored:false}));
        });
        hunt.queue.clear(); hunt.phase = 'search';
        break;
      }
      case 'pick': {
        const team = hunt.teams.get(userId);
        if(hunt.phase !== 'search' || team === undefined) throw new GameError('Bạn không ở trong ván này.');
        const item = hunt.items[team].find(i => i.kind === body.kind);
        if(!item || item.carrier || item.stored) throw new GameError('Vật phẩm không còn ở đây.');
        if(Math.hypot(p.x - item.x, p.z - item.z) > 2.8 || Math.abs((p.y ?? 0) - item.y) > 1) throw new GameError('Đến gần hơn để nhặt.');
        item.carrier = userId; break;
      }
      case 'deposit': {
        const team = hunt.teams.get(userId);
        if(hunt.phase !== 'search' || team === undefined) throw new GameError('Bạn không ở trong ván này.');
        if(!inHuntRoom(p)) throw new GameError('Mang vật phẩm về lớp 12A2.');
        const mine = hunt.items[team].filter(i => i.carrier === userId);
        if(!mine.length) throw new GameError('Bạn chưa cầm vật phẩm nào.');
        for(const i of mine){ i.carrier = null; i.stored = true; }
        break;
      }
      case 'finish': {
        const team = hunt.teams.get(userId);
        if(hunt.phase !== 'search' || team === undefined) throw new GameError('Bạn không ở trong ván này.');
        if(!inHuntRoom(p)) throw new GameError('Về lớp 12A2 để hoàn thành.');
        if(!hunt.items[team].every(i => i.stored)) throw new GameError('Đội chưa đủ 3 vật phẩm.');
        hunt.phase = 'won'; hunt.winner = team; hunt.wonAt = Date.now();
        break;
      }
      default: throw new GameError('Hành động không hợp lệ.');
    }
    return huntView(userId);
  }

  function tickHunt(){
    if(hunt.phase === 'won' && Date.now() - hunt.wonAt > 9000) return resetHunt();
    if(hunt.phase === 'search'){
      // Người cầm đồ rời trường -> vật phẩm rơi lại chỗ cũ.
      for(const items of hunt.items) for(const i of items) if(i.carrier && !presence.has(i.carrier)) i.carrier = null;
      if(![...hunt.teams.keys()].some(id => presence.has(id))) resetHunt();
    }
    for(const id of hunt.queue) if(!presence.has(id)) hunt.queue.delete(id);
  }

  function action(userId, game, act, body){
    if(game === 'hunt') return huntAction(userId, act, body);
    if(courts[game]) return courtAction(game, userId, act);
    throw new GameError('Trò chơi không tồn tại.', 404);
  }
  function state(userId, game){
    if(game === 'hunt') return huntView(userId);
    if(courts[game]) return courtView(game);
    throw new GameError('Trò chơi không tồn tại.', 404);
  }

  return {action, state, huntView, tick(){ tickCourts(); tickHunt(); }};
}
