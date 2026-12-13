# THPT Nguyễn Trãi Online — bản sao front-end

Đây là toàn bộ phần **chạy trên trình duyệt** của https://thptnguyentrai.anhcode.io.vn
(HTML + CSS + JS + ảnh/icon + service worker + trang quản trị). Lấy nguyên văn, không sửa gì.

## Có gì trong đây

| File | Vai trò |
|---|---|
| `index.html` | Trang chơi chính (canvas 3D + HUD + chat + menu) |
| `admin.html` | Trang `/admin` — đăng nhập Google rồi mở bảng quản trị |
| `privacy` | Trang chính sách quyền riêng tư |
| `style.css`, `onboarding.css`, `campus-ui.css`, `profiles.css` | Toàn bộ CSS |
| `three-r170.js` | Thư viện Three.js r170 (bản build nguyên của Three) |
| `scene.js` | Dựng thế giới 3D: trường, lớp, sân, cây, cổng, va chạm |
| `character.js` | Mô hình nhân vật + avatar, animation |
| `campus.js` | Logic khuôn viên: ghế ngồi, lối đi, tầng |
| `physics.js` | Vật lý di chuyển, xe đạp, wheelie |
| `app.js` | Vòng lặp game, mạng, chat, di chuyển, shop, minigame |
| `student.js` | Luồng đăng nhập, tạo nhân vật, thẻ học sinh |
| `profiles.js` | Hồ sơ, bạn bè, gallery ảnh |
| `social-tools.js` | Panel quản trị, mute/kick, duyệt confession |
| `sports.js` | Bóng đá / bóng rổ, sân đấu |
| `campus-games.js` | Dữ liệu phòng thi, vật phẩm săn tìm |
| `memorial.js` | Khu tưởng niệm |
| `atmosphere.js`, `real-sky.js`, `real-water.js`, `campus-shader.js` | Bầu trời, nước, shader, ánh sáng |
| `pwa.js`, `sw.js`, `manifest.json`, `offline.html` | PWA + service worker cache offline |
| `icon-*.png`, `school-card.webp`, `*.svg` | Ảnh, icon, logo |
| `server.js` | Server giả mình viết thêm để chạy thử ở máy bạn |
| `robots.txt` | robots.txt gốc của site |

Tổng: 36 file front-end, ~1.9 MB.

## Chạy thử ở máy

```bash
node server.js
# mở http://127.0.0.1:8080
```

`server.js` là **server giả** mình viết (không phải code gốc của họ): nó trả file tĩnh và
trả dữ liệu rỗng cho các API để trang mở được, vào được màn hình "Vào trường".
Phần 3D, di chuyển, giao diện chạy đúng vì đó là code thật.

## Phần KHÔNG lấy được (nằm trên server của họ)

Front-end gọi các API này, code xử lý nằm ở backend (Node + database + Google OAuth) — không có trong file tải về được:

```
GET  /api/session
POST /api/enter, /api/avatar, /api/student, /api/profile-recover
GET  /api/room, /api/positions?since=, /api/live-positions (SSE)
POST /api/move, /api/emote, /api/post, /api/shop
GET  /api/profile, /api/profile-image, /api/friends, /api/friend-action, /api/profile-edit, /api/profile-gallery
GET  /api/game-state?game=, POST /api/game-action
GET  /api/admin, POST /api/admin/action
POST /api/logout
GET  /auth/google/guest | /auth/google/student | /auth/google/admin   (OAuth qua Google)
```

Muốn phần nhiều người chơi, chat, đăng nhập Google hoạt động thì phải viết lại backend đó.

## Lưu ý

- Đây là code của người khác, dùng để đọc/học/tham khảo. Đem deploy thành site của mình là chuyện bản quyền của bạn.
- Trong `admin.html` có chèn script của Cloudflare (challenge platform) — chỉ chạy khi host qua Cloudflare.
