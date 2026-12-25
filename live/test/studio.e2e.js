// Chạy trong Electron: camera giả + bảng tỉ số thử → mã hoá trong app → đẩy ra một máy nhận RTMP → soi file nhận được.
const { app, BrowserWindow, ipcMain } = require('electron')
const { spawn, spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { pathToFileURL } = require('url')
const ffmpeg = require('ffmpeg-static')
const { Relay } = require('../lib/relay')
const { createOverlay } = require('../lib/overlay')

app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-'))
const file = path.join(dir, 'out.flv')
const record = path.join(dir, 'record.mp4')
let failed = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }

setTimeout(() => { console.log('FAIL quá thời gian'); app.exit(1) }, 90000)

app.whenReady().then(async () => {
  const relay = new Relay({ ffmpeg, port: 19450, source: 'studio' })
  relay.start()
  const win = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false } })
  ipcMain.on('live:frame', (_e, f) => relay.push(f))
  const overlay = createOverlay({ send: (p) => { if (!win.isDestroyed()) win.webContents.send('live:overlay', p) } })
  await win.loadFile(path.join(__dirname, 'studio.html'))
  await overlay.show(pathToFileURL(path.join(__dirname, 'overlay.html')).href)
  await win.webContents.executeJavaScript('window.go()', true)
  overlay.refresh()

  const sink = spawn(ffmpeg, ['-loglevel', 'error', '-listen', '1', '-i', 'rtmp://127.0.0.1:19451/x/a', '-c', 'copy', '-y', file])
  const sunk = new Promise((r) => sink.on('close', r))
  await sleep(1500)
  check(relay.status().input, 'trạm đẩy nhận được hình từ camera trong app')
  await relay.startOutputs([{ name: 'youtube', url: 'rtmp://127.0.0.1:19451/x/a' }, { name: 'record', url: () => record }])
  await sleep(8000)
  check(relay.status().outputs.every((o) => o.state === 'live'), `hai luồng ra đang chạy ${JSON.stringify(relay.status().outputs)}`)
  console.log(`thông báo tốc độ: ${await win.webContents.executeJavaScript('window.fps()')} khung/giây`)
  await relay.stopOutputs()
  await sunk

  const errors = await win.webContents.executeJavaScript('window.errors')
  console.log('thông báo từ phòng dựng:', JSON.stringify(errors))
  const aac = process.platform !== 'linux' // Linux không có bộ mã hoá AAC
  for (const f of [file, record]) {
    const info = spawnSync(ffmpeg, ['-hide_banner', '-i', f, '-f', 'null', '-'], { encoding: 'utf8' }).stderr
    check(/Video: h264.*1280x720/s.test(info), `${path.basename(f)}: hình H.264 720p`)
    if (aac) check(/Audio: aac/.test(info), `${path.basename(f)}: tiếng AAC`)
    const d = info.match(/Duration: 00:00:(\d+\.\d+)/)
    check(d && +d[1] > 4 && +d[1] < 12, `${path.basename(f)}: dài ${d?.[1]} giây`)
    check(!/non-existing PPS|Invalid data found|corrupt/i.test(info), `${path.basename(f)}: giải mã sạch`)
  }
  // Điểm ảnh sát đáy phải là màu đỏ của bảng tỉ số thử.
  const px = spawnSync(ffmpeg, ['-loglevel', 'error', '-ss', '3', '-i', file, '-frames:v', '1', '-vf', 'crop=2:2:100:700', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']).stdout
  check(px[0] > 200 && px[1] < 60 && px[2] < 60, `bảng tỉ số được chèn vào hình (rgb ${px[0]},${px[1]},${px[2]})`)

  overlay.close()
  await relay.close()
  app.exit(failed ? 1 : 0)
}).catch((e) => { console.log('FAIL', e.message); app.exit(1) })
