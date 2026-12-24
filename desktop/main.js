// Vỏ Electron của GameReview: mở bản web đã triển khai (luôn là bản mới nhất, không phải cài lại khi web cập nhật).
const { app, BrowserWindow, Menu, session, shell } = require('electron')
const path = require('path')

const cfg = require('./config.json')
const START_URL = process.env.GAMEREVIEW_URL || cfg.url
const ORIGIN = new URL(START_URL).origin
let win = null

if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })

// Đánh dấu đây là app desktop: bản web chỉ cho app này vào, người dùng trình duyệt thường được chuyển sang trang tải.
app.userAgentFallback = `${app.userAgentFallback} GameReviewDesktop/${app.getVersion()}`

// Video / ghi hình tự phát không cần bấm trước.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

function create() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 640,
    title: 'GameReview', backgroundColor: '#0b0b0c', autoHideMenuBar: process.platform === 'win32',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  })
  win.loadURL(START_URL)
  // Liên kết ra ngoài (YouTube, trang khác...) mở bằng trình duyệt, không mở trong cửa sổ app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (new URL(url).origin === ORIGIN) return { action: 'allow' }
    void shell.openExternal(url); return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (new URL(url).origin !== ORIGIN && !url.startsWith('file:')) { e.preventDefault(); void shell.openExternal(url) }
  })
  // Mất mạng / máy chủ lỗi: hiện trang thử lại thay vì màn hình trắng.
  win.webContents.on('did-fail-load', (_e, code, _d, url, isMain) => {
    if (!isMain || code === -3) return
    void win.loadFile(path.join(__dirname, 'offline.html'), { hash: encodeURIComponent(url) })
  })
  win.on('closed', () => { win = null })
}

app.whenReady().then(() => {
  // Camera / micro (ghi hình, máy quay điện thoại), toàn màn hình, clipboard: chỉ cho chính trang GameReview.
  const allow = new Set(['media', 'fullscreen', 'clipboard-sanitized-write', 'display-capture', 'notifications'])
  const ok = (wc, permission) => allow.has(permission) && (() => { try { return new URL(wc.getURL()).origin === ORIGIN } catch { return false } })()
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(ok(wc, permission)))
  session.defaultSession.setPermissionCheckHandler((wc, permission) => !!wc && ok(wc, permission))
  // "Quay lại từ YouTube": Electron không có hộp chọn tab như Chrome, phải tự trả lời yêu cầu quay.
  // Chỉ đưa đúng trang GameReview đang mở (hình + tiếng), nên không cần quyền Screen Recording của macOS. Vẫn nghe được tiếng trong lúc quay.
  session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
    const f = req.frame
    const mine = f && f === f.top && req.userGesture && (() => { try { return new URL(f.url).origin === ORIGIN } catch { return false } })()
    try { cb(mine ? { video: f, ...(req.audioRequested ? { audio: f, enableLocalEcho: true } : {}) } : {}) } catch { /* từ chối: trang nhận lỗi và báo cho người dùng */ }
  })
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
    ]))
  }
  create()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) create() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
