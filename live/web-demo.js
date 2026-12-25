// Dựng bản web xem thử (một file HTML): giao diện y như app, không phát live, dữ liệu giả.
const fs = require('fs')
const path = require('path')
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8')

const mock = `
const demo = {
  user: 'xem-thu', cloudError: '', webUrl: '', boards: [{ id: 'b1', name: 'Sân 1' }],
  settings: { source: 'studio', quality: '1080', kbps: 6000, record: false, cameras: [], mic: 'auto', logo: '', ytMode: 'key', fbMode: 'key', privacy: 'public', titleTemplate: '{home} vs {away} | {league}', has: {} },
  matches: [['Sao Mai', 'Hà Đông'], ['Cầu Giấy', 'Ba Đình']].map(([home, away], i) => ({ id: 'm' + i, home, away, league: 'Giải trẻ', boardId: 'b1', status: 'pending', links: {} })),
  relay: { server: 'rtmp://127.0.0.1:1935/live', key: 'obs', input: true, inputError: '', kbps: 6000, outputs: [] },
  session: { busy: false, matchId: null },
}
const onAir = (m) => {
  demo.matches.forEach((x) => { if (x.status === 'live') x.status = 'done' })
  demo.session.matchId = m ? m.id : null
  if (m) m.status = 'live'
  demo.relay.outputs = m ? [{ name: 'youtube', state: 'live' }, { name: 'facebook', state: 'live' }] : []
}
const pending = () => demo.matches.find((m) => m.status === 'pending')
window.live = {
  call: async (name, a = {}) => {
    if (name === 'state') return structuredClone(demo)
    if (name === 'start') onAir(demo.matches.find((m) => m.id === a.id))
    else if (name === 'stop') onAir(null)
    else if (name === 'next') onAir(pending())
    else if (name === 'removeMatch') demo.matches = demo.matches.filter((m) => m.id !== a.id)
    else if (name === 'saveStudio') Object.assign(demo.settings, a.patch)
    else if (name === 'saveSettings') Object.assign(demo.settings, a.settings)
    else if (name === 'addMatches') {
      const list = a.text.split('\\n').map((l) => l.split(/\\s+(?:vs|-)\\s+/i)).filter((x) => x.length === 2)
      list.forEach(([home, away]) => demo.matches.push({ id: 'm' + Math.random(), home, away, league: a.league, boardId: a.boardId, status: 'pending', links: {} }))
      return { added: list.length, bad: [] }
    } else if (name === 'setOverlay') { overlayOn = !!a.boardId; board() }
    else if (name === 'boardState') { const m = demo.matches.find((x) => x.status === 'live') || pending() || {}; return { ...sb, name: 'Sân 1', home: m.home || 'HOME', away: m.away || 'AWAY', clock: now() } }
    else if (name === 'boardAct') act(a)
    else if (name === 'panel') sb.panel = a.panel
    else return { warnings: ['Bản web xem thử: nút này chỉ chạy trong app.'] }
    return { warnings: [] }
  },
  frame() {}, restart() {}, onStatus() {}, onOverlay(fn) { window.demoOverlay = fn },
}
window.confirm = () => true // khung xem thử không cho hộp xác nhận của trình duyệt
/* Camera mẫu: một sân bóng vẽ sẵn (khung xem thử không được dùng camera thật). */
const court = document.createElement('canvas')
court.width = 1280; court.height = 720
let step = 0
setInterval(() => {
  const x = court.getContext('2d'); step++
  x.fillStyle = '#a86b32'; x.fillRect(0, 0, 1280, 720)
  x.strokeStyle = '#f4e3c8'; x.lineWidth = 6; x.strokeRect(80, 120, 1120, 520)
  x.beginPath(); x.moveTo(640, 120); x.lineTo(640, 640); x.stroke()
  x.beginPath(); x.arc(640, 380, 90, 0, 7); x.stroke()
  for (const [cx, dir] of [[80, 1], [1200, -1]]) { x.strokeRect(dir > 0 ? cx : cx - 190, 290, 190, 180); x.beginPath(); x.arc(cx, 380, 250, -Math.PI / 2, Math.PI / 2, dir < 0); x.stroke() }
  x.fillStyle = '#ff8a1f'; x.beginPath(); x.arc(640 + 420 * Math.sin(step / 40), 380 + 150 * Math.cos(step / 23), 16, 0, 7); x.fill()
}, 33)
const devices = [{ kind: 'videoinput', deviceId: 'demo', groupId: 'g', label: 'Capture card (mẫu)' }, { kind: 'audioinput', deviceId: 'demo-mic', groupId: 'g', label: 'Tiếng capture card (mẫu)' }]
Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
  enumerateDevices: async () => devices,
  getUserMedia: async (c) => { if (!c.video) throw new Error('bản xem thử không có micro'); return court.captureStream(30) },
} })
/* Bảng tỉ số mẫu: bấm điểm / giờ là thấy đổi ngay trên hình. */
const sb = { score: { home: 0, away: 0 }, fouls: { home: 0, away: 0 }, period: 1, clock: 600, running: false, panel: '' }
let since = 0, overlayOn = false
const now = () => Math.max(0, sb.running ? sb.clock - (Date.now() - since) / 1000 : sb.clock)
function act({ action, arg, side }) {
  if (action === 'score') sb.score[side] = Math.max(0, sb.score[side] + arg)
  else if (action === 'foul') sb.fouls[side] = Math.max(0, sb.fouls[side] + arg)
  else if (action === 'start') { since = Date.now(); sb.running = true }
  else if (action === 'stop') { sb.clock = now(); sb.running = false }
  else if (action === 'set_clock') { sb.clock = arg; since = Date.now() }
  else if (action === 'period') Object.assign(sb, { period: arg, clock: arg > 4 ? 300 : 600, running: false })
  else Object.assign(sb, { score: { home: 0, away: 0 }, fouls: { home: 0, away: 0 }, period: 1, clock: 600, running: false })
  board()
}
/* Ảnh gửi dạng BGRA, giống bảng thật từ app. */
function board() {
  if (!window.demoOverlay) return
  if (!overlayOn) return window.demoOverlay(null)
  const m = demo.matches.find((x) => x.status === 'live') || pending() || {}
  const c = new OffscreenCanvas(900, 90), x = c.getContext('2d')
  x.fillStyle = '#121214'; x.fillRect(0, 0, 900, 90); x.fillStyle = '#bedf00'; x.fillRect(0, 0, 12, 90); x.fillStyle = '#9aa0ff'; x.fillRect(888, 0, 12, 90)
  x.fillStyle = '#fff'; x.font = '800 34px system-ui'; x.textAlign = 'center'
  const t = now(), time = Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
  x.fillText((m.home || 'HOME') + '  ' + sb.score.home + '     Q' + sb.period + ' ' + time + '     ' + sb.score.away + '  ' + (m.away || 'AWAY'), 450, 58, 860)
  const d = x.getImageData(0, 0, 900, 90).data
  for (let i = 0; i < d.length; i += 4) { const r = d[i]; d[i] = d[i + 2]; d[i + 2] = r }
  window.demoOverlay({ x: 510, y: 960, width: 900, height: 90, data: d })
}
setInterval(() => sb.running && board(), 500)
`

const html = read('ui/index.html')
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('<script src='))
const js = (code) => `<script>\n${code.replace(/<\/script/gi, '<\\/script')}\n</script>`
const out = `<!DOCTYPE html>
<meta charset="utf-8">
<title>GameReview Live (xem thử)</title>
<meta name="claude:search" content="Bản xem thử giao diện phần mềm livestream thể thao, bố cục kiểu OBS. Bấm thử cảnh, nguồn, âm thanh, lịch phát và nút điều khiển với dữ liệu mẫu, không phát live thật.">
<style>${read('ui/style.css')}
html, body { height: 100vh; margin: 0; }
.demo-note { padding: 4px 12px; background: #3a3200; color: #ffe27a; font-size: 12px; }</style>
<div class="demo-note">Bản web xem thử giao diện: không phát live thật, dữ liệu và bảng tỉ số là mẫu.</div>
${body}
${js(mock)}
${js(read('ui/studio.js'))}
${js(`const make = window.createStudio
window.createStudio = (o) => make({ ...o, onInfo: () => {} }) // bản xem thử: bỏ qua cảnh báo mã hoá / micro`)}
${js(`(() => {\n${read('ui/app.js')}\n})()`)}
`
const dest = process.argv[2] || path.join(__dirname, 'release', 'web-demo.html')
fs.mkdirSync(path.dirname(dest), { recursive: true })
fs.writeFileSync(dest, out)
console.log(dest)
