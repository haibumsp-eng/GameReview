# GameReview

Mổ băng trận đấu bóng rổ cho HLV: đánh dấu tình huống theo mốc thời gian, gắn cầu thủ / tấn công / phòng thủ, bình luận, lọc và phát lại các đoạn đã lọc.

    npm install
    npm run dev

- Video: dán link YouTube (unlisted). Không cắt file thật: mỗi mark lưu start/end, playlist tự tua qua các đoạn.
- Phím tắt: Space phát/dừng, J/L ±5s, A tấn công, D phòng thủ, Del xoá mark.
- Dữ liệu hiện lưu trong localStorage (chế độ demo). Bản nhiều HLV dùng supabase/schema.sql, chưa nối.

## Livestream

App riêng ở [live/](live/README.md).

## Quên mật khẩu (Cloudflare Worker + Resend)

Nút "Quên mật khẩu?" gọi `/api/forgot-password` (`worker/index.js`): tạo mật khẩu ngẫu nhiên, gửi email, rồi mới đổi mật khẩu; lần đăng nhập sau bắt buộc đổi mật khẩu.

Cấu hình trên Cloudflare (Workers → Settings):
- Variables: `SUPABASE_URL`, `MAIL_FROM` (vd `Junsport <no-reply@domain-da-xac-minh>`)
- Secrets: `SUPABASE_SERVICE_ROLE_KEY` và một trong hai: `BREVO_API_KEY` (không cần domain, chỉ cần xác minh email người gửi, `MAIL_FROM` = email đó) hoặc `RESEND_API_KEY` (cần domain)
- Chạy lại `supabase/schema.sql` (đóng các tab/điện thoại đang mở để tránh deadlock).

Tài khoản đăng nhập bằng tên ngắn (không phải email thật) cần "Email khôi phục" (đặt khi đăng ký hoặc trong 👤 Hồ sơ), nếu không sẽ không nhận được mật khẩu mới. Giới hạn: 1 lần/10 phút/tài khoản, 5 lần/giờ/IP.
