import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { configError } from './supabase'
import { RemotePad } from './components/Remote'
import { CamPad } from './components/Cam'
import { RecCam } from './components/RecCam'
import { BoardOverlay } from './components/Board'
import { ScorePad } from './components/ScorePad'
import { DialogHost } from './components/DialogHost'
import { UpdateNotice } from './components/UpdateNotice'
import { WEB_GATE } from './features'
// Font đóng gói cùng app (đủ dấu tiếng Việt, không phụ thuộc máy người dùng).
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource/be-vietnam-pro/300.css'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import './styles.css'

// Điện thoại quét QR: #remote=<token> → chỉ hiện bảng bấm, không cần đăng nhập.
// Điện thoại máy quay: #cam=<token> → chỉ đồng hồ, thay người, +điểm, đánh dấu bắt đầu trận.
// Điện thoại quay hình có bảng tỉ số: #rec=<token>.
const recToken = location.hash.match(/rec=([0-9a-f]{16,64})/)?.[1]
const camToken = location.hash.match(/cam=([0-9a-f]{16,64})/)?.[1]
const remoteToken = location.hash.match(/remote=([0-9a-f]{16,64})/)?.[1]
// OBS: #board=<token>&pos=top|bottom&scale=1 → bảng tỉ số nền trong suốt.
// Điện thoại điều khiển bảng tỉ số: #scorepad=<control_token> (không đăng nhập).
const padToken = location.hash.match(/scorepad=([0-9a-f]{16,64})/)?.[1]
const boardToken = location.hash.match(/board=([0-9a-f]{16,64})/)?.[1]
const boardPos = /pos=top/.test(location.hash) ? 'top' : 'bottom' // mặc định: bên dưới
const boardAlign = location.hash.match(/align=(left|right)/)?.[1] === 'left' ? 'left' : location.hash.match(/align=(left|right)/)?.[1] === 'right' ? 'right' : 'center'
const boardTheme = /theme=(hkbc|studium)/.test(location.hash) ? 'hkbc' : 'nba'
const boardLines = /lines=2/.test(location.hash) ? 2 : 1
const boardScale = Math.min(3, Math.max(0.4, parseFloat(location.hash.match(/scale=([0-9.]+)/)?.[1] ?? '1') || 1))

// Địa chỉ gốc mở website giới thiệu: người dùng thường vào bằng trình duyệt sẽ được chuyển sang /download/.
// Vẫn mở bình thường: app desktop (UA có GameReviewDesktop), link không đăng nhập (OBS, điện thoại: #board= #scorepad= #cam= #rec= #remote=),
// link playlist chia sẻ (#g=), link xác nhận email của Supabase, máy dev, và nút Đăng nhập trên website (/?web=1). Không ghi nhớ: gõ địa chỉ gốc luôn ra website.
const query = new URLSearchParams(location.search)
// Link chia sẻ trận: #share=<mã>. Cất lại để còn dùng sau khi người nhận đăng nhập / đăng ký.
const shareToken = location.hash.match(/share=([0-9a-z-]{8,64})/)?.[1]
if (shareToken) { try { localStorage.setItem('gr-share', shareToken) } catch { /* bỏ qua */ } history.replaceState(null, '', '/?web=1') }
const webOk = !!shareToken || import.meta.env.DEV || /GameReviewDesktop/.test(navigator.userAgent) || query.has('web')
  || /(?:rec|cam|remote|scorepad|board)=[0-9a-f]{16,64}/.test(location.hash)
  || /(?:^#|&)(?:g|access_token|error_code)=/.test(location.hash) || query.has('code')
if (WEB_GATE && !webOk) { location.replace('/download/'); throw new Error('redirect') }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {configError ? <div className="login"><div className="card err" style={{ maxWidth: 480 }}>{configError}</div></div>
      : padToken ? <ScorePad token={padToken} />
      : boardToken ? <BoardOverlay token={boardToken} pos={boardPos} scale={boardScale} theme={boardTheme} align={boardAlign} leagueLines={boardLines} />
      : recToken ? <RecCam token={recToken} />
      : camToken ? <CamPad token={camToken} />
      : remoteToken ? <RemotePad token={remoteToken} /> : <><App /><DialogHost /><UpdateNotice /></>}
  </StrictMode>,
)
