// Vẽ bảng tỉ số của bản web trong một cửa sổ ẩn, nền trong suốt, và gửi phần vừa thay đổi sang màn hình dựng hình.
const { BrowserWindow } = require('electron')

function createOverlay({ send }) {
  let win = null, url = ''
  const close = () => { if (win && !win.isDestroyed()) win.destroy(); win = null; url = '' }
  return {
    async show(next) {
      if (next === url) return
      close()
      send(null) // xoá bảng cũ
      if (!next) return
      url = next
      const w = new BrowserWindow({
        show: false, width: 1920, height: 1080, useContentSize: true, frame: false, transparent: true,
        webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
      })
      win = w
      w.webContents.setFrameRate(15)
      w.webContents.on('paint', (_e, dirty, image) => {
        if (win !== w || !dirty.width || !dirty.height) return
        const size = image.getSize()
        const whole = size.width !== 1920 || size.height !== 1080 // màn hình phóng to: thu về 1920x1080
        const part = whole ? image.resize({ width: 1920, height: 1080 }) : image.crop(dirty)
        const r = whole ? { x: 0, y: 0, width: 1920, height: 1080 } : dirty
        send({ x: r.x, y: r.y, width: r.width, height: r.height, data: part.toBitmap() })
      })
      await w.loadURL(next).catch(() => { url = '' }) // mất mạng: lần sau thử lại
    },
    refresh() { if (win && !win.isDestroyed()) win.webContents.invalidate() },
    close,
  }
}

module.exports = { createOverlay }
