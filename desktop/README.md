# GameReview Desktop (macOS + Windows)

Vỏ Electron mở bản web GameReview đã triển khai (địa chỉ trong `config.json`). Web cập nhật thì app tự có bản mới, không phải cài lại. Camera / micro, ghi hình và toàn màn hình hoạt động như trên trình duyệt; liên kết ngoài mở bằng trình duyệt máy.

## Lấy file cài đặt (không cần máy Mac hay Windows để build)
1. Lên GitHub → tab **Actions** → **Desktop app** → **Run workflow**. Khoảng 5–10 phút sau, vào lần chạy đó, mục **Artifacts** có `GameReview-macOS` (file `.dmg`) và `GameReview-Windows` (file `.exe`).
2. Muốn có trang tải công khai: đẩy tag, ví dụ `git tag desktop-v1.0.0 && git push origin desktop-v1.0.0`. Workflow tạo Release kèm hai file để gửi link cho người dùng.

## Cài đặt
- **Windows:** chạy file `.exe`. Nếu hiện "Windows protected your PC", bấm **More info → Run anyway** (app chưa mua chứng chỉ ký số).
- **macOS:** nếu báo "đã hỏng" (không có nút Open), chạy `xattr -cr /Applications/GameReview.app` trong Terminal rồi mở lại. Mở `.dmg`, kéo GameReview vào Applications. Lần đầu bấm chuột phải → **Open** (hoặc System Settings → Privacy & Security → **Open Anyway**), vì app chưa được Apple ký. Chọn bản **arm64** cho Mac chip M, **x64** cho Mac Intel.

Muốn hết cảnh báo cần chứng chỉ ký số: Apple Developer (99 USD/năm, kèm notarize) và chứng chỉ code signing cho Windows.

## Chạy thử / build trên máy
```bash
cd desktop
npm install
npm start                 # mở app
GAMEREVIEW_URL=http://localhost:5173/ npm start   # trỏ tới bản dev cục bộ
npm run dist:mac          # chỉ build được trên máy Mac
npm run dist:win          # build trên Windows
```
Vào địa chỉ gốc bằng trình duyệt sẽ được chuyển sang website /download/; app nhận diện qua UA "GameReviewDesktop" nên vào thẳng. Nút Đăng nhập trên website (/?web=1) mở web app và trình duyệt đó nhớ cho lần sau.

Đổi địa chỉ web trong `config.json`. Icon app là `build/icon.png` (1024×1024).
