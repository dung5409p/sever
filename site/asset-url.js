// Địa chỉ có mã phiên bản cho ảnh và mô hình: máy chủ ghi sẵn bảng mã vào trang (server/static.js).
// Trình duyệt nhờ đó giữ file lại cả năm; file nào đổi thì mã đổi, tự tải bản mới.
const versions = JSON.parse(document.getElementById('asset-versions')?.textContent || '{}');
export const asset = path => {
  const version = versions[path.slice(8)];          // khóa trong bảng bỏ phần "/assets/"
  return version ? `${path}?v=${version}` : path;
};

// Tải file; mạng di động hay rớt một nhịp nên thử lại hai lần rồi mới báo hỏng
export async function grab(path){
  for(let turn = 0; ; turn++){
    try{
      const res = await fetch(asset(path));
      if(res.ok) return res;
      throw Object.assign(new Error(`${res.status} ${path}`), {final:res.status < 500 && res.status !== 429});
    }catch(error){
      if(error.final || turn > 1) throw error;
      await new Promise(next => setTimeout(next, 400 * 3 ** turn));
    }
  }
}
