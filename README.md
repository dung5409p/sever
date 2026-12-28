# THPT Nguyễn Trãi Online — Backend Node + SQLite

Backend đầy đủ (multiplayer, chat trường, hộp thư confession, hồ sơ, bạn bè, minigame, quản trị, lưu vị trí) viết bằng Node.js thuần + SQLite (`node:sqlite`), không cần cài thêm thư viện npm ngoài.

## Kiến trúc

- **Runtime**: Node.js `>= 22.13` (dùng `node:http`, `node:sqlite`, không cần biên dịch native).
- **Cơ sở dữ liệu**: SQLite lưu bền vững tại `data/school.db` (chế độ WAL), tự động lưu vị trí (`x, y, z, map`), phiên đăng nhập, hồ sơ, bạn bè, ảnh, chat, confession và cài đặt quản trị.
- **Realtime**: Server-Sent Events (SSE) tại `/api/live-positions` phát vị trí gom lô mỗi 50ms, emote và trạng thái sân đấu; có `/api/positions?since=` làm fallback polling.
- **Tĩnh & SPA/PWA**: Phục vụ toàn bộ thư mục `site/`. Mỗi tệp mang mã phiên bản tính từ nội dung (`?v=…`) nên trình duyệt giữ được cả năm và tự đổi khi tệp đổi; nén brotli, dự phòng gzip. `sw.js` chỉ lo trang báo mất mạng.

## Chạy thử & kiểm thử ở máy

```bash
# Chạy server (mặc định DEV_LOGIN=true khi chưa cấu hình Google OAuth)
npm start
# Mở http://127.0.0.1:8080

# Chạy bộ kiểm thử toàn bộ luồng
npm test
```

## Cấu hình Google OAuth & Quản trị

1. Tạo OAuth 2.0 Client ID (Web application) trên Google Cloud Console.
2. Thêm **Authorized redirect URI**:
   ```text
   https://<domain-của-bạn>/auth/google/callback
   ```
3. Sao chép `.env.example` thành `.env` và điền:
   - `PUBLIC_URL=https://<domain-của-bạn>`
   - `DOMAIN=<domain-của-bạn>`
   - `TRUST_PROXY=true`
   - `GOOGLE_CLIENT_ID=...` và `GOOGLE_CLIENT_SECRET=...`
   - `ADMIN_EMAILS=email-quan-tri@gmail.com`
   - `DEV_LOGIN=false` (bắt buộc tắt chế độ đăng nhập thử trên môi trường thật)

## Triển khai lên domain riêng

### Cách 1: VPS + Docker Compose + Caddy (tự động HTTPS)

1. Trỏ DNS bản ghi `A` của `<domain-của-bạn>` về IP của VPS.
2. Copy mã nguồn lên VPS, tạo `.env` từ `.env.example`.
3. Chạy:
   ```bash
   docker compose up -d --build
   ```
   Caddy sẽ tự cấp chứng chỉ SSL Let's Encrypt và bật `flush_interval -1` để SSE hoạt động mượt.

### Cách 2: Chạy Node trực tiếp + Nginx hoặc Cloudflare Tunnel

1. Cài Node.js `>= 22.13` và chạy server bằng systemd / PM2 (`npm start`).
2. Nếu dùng **Nginx** reverse proxy về `127.0.0.1:8080`, cần tắt buffering cho SSE:
   ```nginx
   location / {
       proxy_pass http://127.0.0.1:8080;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_buffering off;
       proxy_cache off;
       proxy_read_timeout 3600s;
   }
   ```
3. Nếu dùng **Cloudflare Tunnel**, trỏ hostname domain về `http://127.0.0.1:8080` và đặt `TRUST_PROXY=true`, `PUBLIC_URL=https://<domain-của-bạn>`.

### Cách 3: PaaS (Railway / Fly.io / Render)

- Deploy trực tiếp bằng `Dockerfile` có sẵn.
- Gắn một **Persistent Volume / Disk** vào `/app/data` (và đặt `DATA_DIR=/app/data`) để không mất database SQLite khi redeploy.
- Đặt `TRUST_PROXY=true`, `PUBLIC_URL=https://<domain-của-bạn>`, `DEV_LOGIN=false` và biến Google OAuth.
