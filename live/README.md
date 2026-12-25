# GameReview Live

App livestream riêng (không nằm trong app GameReview), dùng chung tài khoản và dữ liệu. App lấy hình từ camera / capture card, gắn bảng tỉ số, đẩy lên YouTube và Facebook, mỗi trận một live. Không cần OBS (vẫn chọn được OBS làm nguồn hình).

## Mac + capture card + 1 camera
1. Camera → HDMI → capture card → Mac. Tắt OBS và các app khác đang dùng capture card.
2. Mở app, đồng ý cho dùng Camera và Micro (System Settings → Privacy & Security nếu lỡ từ chối).
3. **Thiết lập hình và tiếng**: tích đúng capture card (nếu Mac còn webcam sẵn, bỏ tích nó). Tiếng để **Tự động**.
4. Thấy hình trong khung xem trước là phát được. Ô **Bảng tỉ số · đồng hồ** ở hàng dưới: điểm, lỗi đội, hiệp, giờ (phím Space chạy / dừng), Half time, Full time.
5. Camera nên xuất HDMI sạch (tắt chữ thông số trên màn hình máy quay).

## Cài đặt
GitHub → **Actions** → **Live app** → lần chạy mới nhất → **Artifacts**. App chưa ký số: xem cách mở trong `../desktop/README.md` (tên app là `GameReview Live`).

## Mỗi ngày thi đấu
1. Mở app, kiểm tra hình và tiếng.
2. Nhập lịch, mỗi dòng một trận `Đội A - Đội B`, chọn bảng tỉ số, bấm **Thêm**.
3. **Phát trận kế tiếp** → hết trận bấm **Trận tiếp theo** → trận cuối bấm **Kết thúc trận**.

## Dùng OBS làm nguồn hình (tuỳ chọn)
Đổi **Nguồn hình** sang OBS rồi:
- Settings → Stream → Service **Custom**, Server `rtmp://127.0.0.1:1935/live`, Stream Key `obs`.
- Output: H.264, 6000 Kbps, keyframe 2 giây, 1080p30. Upload mạng nên từ 20 Mbps khi phát hai nơi.
- Bảng tỉ số trong OBS: bấm **Link OBS** ở một trận → dán vào Browser Source 1920×1080. Với nguồn camera trong app, bảng tự gắn sẵn.

## Kết nối YouTube (tự tạo live)
1. console.cloud.google.com → tạo project → bật **YouTube Data API v3**.
2. Google Auth Platform → tạo màn hình đồng ý (External), thêm email của bạn vào Test users.
3. Clients → Create client → loại **Desktop app** → dán Client ID, Client secret vào app → **Kết nối kênh YouTube**.
4. Kênh phải được bật phát trực tiếp (lần đầu YouTube có thể bắt chờ 24 giờ).

Project ở chế độ Testing: cứ 7 ngày phải kết nối lại.

## Kết nối Facebook (tự tạo live trên Page)
Cần Page ID và Page access token dài hạn có quyền `publish_video`, `pages_manage_posts`, `pages_read_engagement` (tạo app tại developers.facebook.com, lấy token bằng Graph API Explorer). Meta có thể yêu cầu App Review và xác minh doanh nghiệp.

## Chưa xin được API
Chọn **Server URL + Stream key** cho nền tảng đó rồi dán cả hai (YouTube Studio → Phát trực tiếp: "URL luồng" và "Khoá luồng"; để trống URL thì dùng địa chỉ mặc định). App vẫn đẩy hai nơi, nhưng không tự tạo / đóng live: bạn thao tác trong YouTube Studio / Live Producer.

## Liên kết với Live Stats
Chọn bảng tỉ số: khi phát, app đổi tên đội, logo đã lưu và đặt lại điểm. Tích **Ghi Live Stats**: app tạo trận trong khu Livestream của GameReview và gắn video YouTube. Khi kết thúc, các pha đã bấm được gắn mốc video (giờ bấm lùi 5 giây).

Đăng nhập cần tài khoản chủ đơn vị hoặc HLV. Lịch phát lưu trên máy này.

## Xem thử giao diện trên web
`node web-demo.js` → `release/web-demo.html`: mở bằng Chrome, dữ liệu mẫu, không phát live (trình duyệt không đẩy được RTMP).

## Chạy từ mã nguồn (cập nhật nhanh, không phải tải bản cài)
Cần Node 22+. Lần đầu: `git clone -b claude/pensive-gauss-nsfj7f https://github.com/haibumsp-eng/GameReview && cd GameReview/live && npm install && npm start`.
Các lần sau: `git pull && npm start`.

## Phát triển
```bash
cd live
npm install
npm test     # chạy FFmpeg thật: giả lập OBS và hai máy nhận
npm run test:studio   # Electron + camera giả: mã hoá trong app, soi hình nhận được
npm start
```
