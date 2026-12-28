// Phông chữ chung của trường: giao diện (qua --campus-font trong style.css) và mọi bảng hiệu vẽ bằng canvas trong cảnh.
// Arial nét đậm trên Windows là "Arial Black", không có chữ Việt có dấu nên mỗi chữ có dấu nhảy sang phông khác.
export const SANS = '"Be Vietnam Pro", Arial, system-ui, sans-serif';

// Chữ viết phấn trên bảng lớp; phông chỉ tải khi có người bước vào một phòng học
export const HAND = 'Sriracha, "Be Vietnam Pro", cursive';
export const handReady = () => document.fonts.load('40px Sriracha', 'ạ').catch(() => {});

// Canvas không tự đợi phông: phải tải xong rồi mới vẽ bảng hiệu. Mạng quá chậm thì vẽ bằng Arial.
export function fontsReady(limit = 4000){
  const wanted = [400, 600, 700, 800, 900].map(weight => document.fonts.load(`${weight} 20px "Be Vietnam Pro"`));
  return Promise.race([Promise.allSettled(wanted), new Promise(done => setTimeout(done, limit))]);
}
