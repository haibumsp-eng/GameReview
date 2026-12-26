// Tạm tắt, sẽ phát triển sau. Đổi thành true để hiện lại.
export const PHONE_ENTRY = false   // nút ghi stats bằng điện thoại trong Live Stats
export const STREAM_STATS = false  // ghi stats và biên bản cho bảng tỉ số trong khu Livestream
// Điều khiển bảng tỉ số bằng điện thoại (mã QR) luôn bật.

// Người vào địa chỉ gốc bằng trình duyệt được chuyển sang website giới thiệu /download/. Đổi thành false để địa chỉ gốc mở lại web app.
// App desktop, link OBS, link playlist vẫn vào thẳng. Nút Đăng nhập trên website mở web app ở /?web=1.
export const WEB_GATE = true

// Bản app tải về mới nhất mà người dùng cần có. App cũ hơn sẽ hiện thẻ "Cần tải bản app mới".
// Chỉ tăng số này SAU KHI GitHub build xong bản mới (desktop/package.json), và chỉ khi thật sự cần mọi người cài lại.
export const DESKTOP_VERSION = '1.0.1'
