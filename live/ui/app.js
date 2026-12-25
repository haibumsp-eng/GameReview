const $ = (id) => document.getElementById(id)
const call = window.live.call
let S = null
let studioKey = '', boardShown = null, cardOn = false, micDevice = ''
const studio = window.createStudio({ canvas: $('preview'), send: (f) => window.live.frame(f), onInfo: (i) => i.error && say(i.error) })
window.live.onOverlay((p) => studio.setOverlay(p))

/** Danh sách camera / micro máy đang thấy. */
async function devices() {
  let all = await navigator.mediaDevices.enumerateDevices()
  if (all.some((d) => d.deviceId && !d.label)) { // chưa được cấp quyền thì tên thiết bị trống
    try { (await navigator.mediaDevices.getUserMedia({ video: true, audio: true })).getTracks().forEach((t) => t.stop()); all = await navigator.mediaDevices.enumerateDevices() } catch { /* không có camera / micro */ }
  }
  return { video: all.filter((d) => d.kind === 'videoinput'), audio: all.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications') }
}

/** Thiết bị tiếng thật sự dùng. 'auto' = đường tiếng đi cùng camera (capture card HDMI có cả hai). */
function pickMic(audio, camera) {
  const want = S.settings.mic
  if (want === '' ) return ''
  if (audio.some((d) => d.deviceId === want)) return want
  const stem = (label) => label.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\b(video|audio|camera|microphone)\b/gi, '').trim().toLowerCase()
  const same = camera && (audio.find((d) => d.groupId && d.groupId === camera.groupId) || audio.find((d) => stem(camera.label) && stem(d.label).includes(stem(camera.label))))
  return (same || audio[0])?.deviceId || ''
}

/** Camera đang dùng: các camera đã tích còn cắm, chưa tích gì thì lấy camera đầu tiên. */
function chosen(video) {
  const picked = (S.settings.cameras || []).filter((id) => video.some((d) => d.deviceId === id))
  return picked.length ? picked : video.slice(0, 1).map((d) => d.deviceId)
}

async function pickCamera(id) {
  cardOn = false
  studio.setScene('match')
  try { await studio.useCamera(id) } catch (e) { say(`Không mở được camera: ${e.message}`) }
  markScene()
}

function markScene() {
  for (const b of $('cams').children) b.classList.toggle('on', !cardOn && b.dataset.id === studio.state().cam)
  $('sceneCard').classList.toggle('on', cardOn)
  $('sceneMatch').classList.toggle('on', !cardOn)
}

async function renderDevices() {
  const { video, audio } = await devices()
  const use = chosen(video)
  const name = (d, i) => d.label || `Camera ${i + 1}`
  $('cams').replaceChildren(...use.map((id, i) => {
    const b = el('button', { type: 'button', textContent: `${i + 1}. ${name(video.find((d) => d.deviceId === id), i)}`, onclick: () => void pickCamera(id) })
    b.dataset.id = id
    return b
  }))
  $('camList').replaceChildren(...(video.length ? video.map((d, i) => {
    const box = el('input', { type: 'checkbox', checked: use.includes(d.deviceId), value: d.deviceId })
    box.onchange = () => {
      const ids = [...$('camList').querySelectorAll('input:checked')].map((x) => x.value).slice(0, 4)
      void run(async () => { await call('saveStudio', { patch: { cameras: ids } }) }).then(renderDevices)
    }
    return el('label', {}, box, name(d, i))
  }) : [el('div', { className: 'muted', textContent: 'Chưa thấy camera nào. Cắm webcam hoặc capture card.' })]))
  micDevice = pickMic(audio, video.find((d) => d.deviceId === use[0]))
  $('mic').replaceChildren(el('option', { value: 'auto', textContent: 'Tự động: tiếng của capture card / camera' }), el('option', { value: '', textContent: 'Không thu tiếng' }), ...audio.map((d, i) => el('option', { value: d.deviceId, textContent: d.label || `Micro ${i + 1}` })))
  $('mic').value = audio.some((d) => d.deviceId === S.settings.mic) || S.settings.mic === '' ? S.settings.mic : 'auto'
  if (!use.includes(studio.state().cam) && S.settings.source === 'studio') await pickCamera(use[0] || '')
  else markScene()
}

/** Bật / khởi động lại bộ mã hoá khi đổi nguồn, chất lượng, micro. */
async function syncStudio() {
  const s = S.settings
  const key = s.source === 'studio' ? `${s.quality}|${s.kbps}|${s.mic}` : ''
  for (const n of document.querySelectorAll('.studio-only')) n.hidden = s.source !== 'studio'
  $('preview').hidden = s.source !== 'studio'
  $('obsHelp').hidden = s.source !== 'obs'
  if (key === studioKey) return
  studioKey = key
  window.live.restart()
  if (!key) return studio.stop()
  const hd = s.quality !== '720'
  await studio.setLogo(s.logo)
  await renderDevices()
  await studio.start({ width: hd ? 1920 : 1280, height: hd ? 1080 : 720, kbps: Math.min(9000, Math.max(1500, +s.kbps || 6000)), mic: micDevice })
}

/** Bảng tỉ số và màn chờ đi theo trận đang phát (hoặc trận sắp phát). */
function syncMatch() {
  const m = S.matches.find((x) => x.id === S.session.matchId) || S.matches.find((x) => x.status === 'pending')
  const boardId = S.settings.source === 'studio' ? m?.boardId || '' : ''
  watchBoard(S.user ? m?.boardId || '' : '')
  studio.setScene(cardOn ? 'card' : 'match', { title: m ? `${m.home}  vs  ${m.away}` : 'Sắp phát sóng', sub: m?.league || '' })
  if (boardId !== boardShown && (!boardId || S.user)) {
    boardShown = boardId
    void call('setOverlay', { boardId }).catch((e) => { boardShown = null; say(e.message) })
  }
}

/* ---------- Ô điều khiển điểm và đồng hồ ---------- */
let ctl = '', st = null, stAt = 0, resetArmed = 0
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const clockNow = () => (st ? Math.max(0, st.running ? st.clock - (Date.now() - stAt) / 1000 : st.clock) : 0)

function watchBoard(id) {
  if (id === ctl) return
  ctl = id
  st = null
  drawBoard()
  void pollBoard()
}

async function pollBoard() {
  const id = ctl
  if (!id) return
  try {
    const next = await call('boardState', { boardId: id })
    if (id !== ctl) return
    st = next; stAt = Date.now()
    drawBoard()
  } catch (e) { if (id === ctl) $('boardName').textContent = `· ${e.message}` }
}

function drawBoard() {
  $('boardBox').hidden = !st
  $('boardEmpty').hidden = !!st
  if (!st) { $('boardName').textContent = ''; return }
  $('boardName').textContent = st.linked ? `· ${st.name} · điểm từ Live Stats` : `· ${st.name}`
  for (const side of ['home', 'away']) {
    $(`${side}Name`).textContent = st[side]
    $(`${side}Score`).textContent = st.score[side]
    $(`${side}Fouls`).textContent = st.fouls?.[side] ?? 0
  }
  $('period').textContent = st.period <= 4 ? `Q${st.period}` : `OT${st.period - 4}`
  $('go').textContent = st.running ? '❚❚ Dừng giờ' : '▶ Chạy giờ'
  $('go').classList.toggle('danger', !!st.running)
  for (const b of document.querySelectorAll('[data-panel]')) b.classList.toggle('on', !!b.dataset.panel && st.panel === b.dataset.panel)
  tickClock()
}

function tickClock() { if (st && document.activeElement !== $('time')) $('time').value = mmss(clockNow()) }

/** Gửi một lệnh rồi đọc lại ngay để hai bên khớp nhau. */
async function boardCmd(action, arg = null, side = null) {
  if (!ctl) return say('Trận sắp phát chưa chọn bảng tỉ số.')
  try { await call('boardAct', { boardId: ctl, action, arg, side }) } catch (e) { say(e.message) }
  await pollBoard()
}

const toggleClock = () => st && boardCmd(st.running ? 'stop' : 'start')
for (const b of document.querySelectorAll('[data-pts]')) b.onclick = () => boardCmd('score', +b.dataset.pts, b.closest('.team').dataset.side)
for (const b of document.querySelectorAll('[data-foul]')) b.onclick = () => boardCmd('foul', +b.dataset.foul, b.closest('.team').dataset.side)
for (const b of document.querySelectorAll('[data-nudge]')) b.onclick = () => boardCmd('set_clock', Math.max(0, Math.round(clockNow() + +b.dataset.nudge)))
for (const b of document.querySelectorAll('[data-panel]')) b.onclick = () => {
  if (!ctl) return say('Trận sắp phát chưa chọn bảng tỉ số.')
  const panel = st?.panel === b.dataset.panel ? '' : b.dataset.panel // bấm lại nút đang bật = ẩn
  void run(() => call('panel', { boardId: ctl, panel })).then(pollBoard)
}
$('go').onclick = toggleClock
$('perDown').onclick = () => st && st.period > 1 && boardCmd('period', st.period - 1)
$('perUp').onclick = () => st && st.period < 12 && boardCmd('period', st.period + 1)
$('time').onkeydown = (e) => {
  if (e.key === 'Escape') return $('time').blur()
  if (e.key !== 'Enter') return
  const m = $('time').value.trim().match(/^(\d{1,2})(?::(\d{2}))?$/)
  if (!m) return say('Nhập giờ dạng 7:32')
  $('time').blur()
  void boardCmd('set_clock', +m[1] * 60 + +(m[2] ?? 0))
}
$('resetBoard').onclick = () => {
  // Bấm hai lần trong 3 giây mới đặt lại, tránh lỡ tay giữa trận.
  if (Date.now() > resetArmed) {
    resetArmed = Date.now() + 3000
    $('resetBoard').textContent = 'Bấm lần nữa để đặt lại'
    return setTimeout(() => { $('resetBoard').textContent = 'Đặt lại' }, 3000)
  }
  resetArmed = 0
  $('resetBoard').textContent = 'Đặt lại'
  void boardCmd('reset')
}
setInterval(pollBoard, 1000)
setInterval(tickClock, 200)

const saveStudio = (patch) => run(() => call('saveStudio', { patch })).then(() => syncStudio()).catch((e) => say(e.message))

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n }
const say = (text) => { $('msg').textContent = text || ''; $('msg').hidden = !text }
const NAMES = { youtube: 'YouTube', facebook: 'Facebook', record: 'Ghi file' }
const title = (m) => `${m.home} vs ${m.away}${m.league ? ` · ${m.league}` : ''}`

async function run(fn) {
  try {
    say('')
    const r = await fn()
    if (r?.warnings?.length) say(r.warnings.join('\n'))
    await refresh()
    return r
  } catch (e) { say(e.message); await refresh() }
}

async function refresh() { S = await call('state'); render(); syncMatch() }

function renderStatus() {
  const { relay, session } = S
  const from = S.settings.source === 'obs' ? 'OBS' : 'Camera'
  const fps = S.settings.source === 'studio' ? studio.state().fps : 0
  const slow = relay.input && fps > 0 && fps < 24
  $('obs').textContent = relay.input ? `${from}: ${(relay.kbps / 1000).toFixed(1)} Mbps${fps ? ` · ${fps} fps` : ''}${slow ? ' (máy không theo kịp, thử 720p)' : ''}` : relay.inputError || `${from}: chờ hình`
  $('obs').className = `pill ${slow || relay.inputError ? 'bad' : relay.input ? 'ok' : ''}`
  const state = { live: 'đang phát', connecting: 'đang kết nối', waiting: 'chờ hình', retrying: 'lỗi, đang nối lại' }
  $('outs').replaceChildren(...relay.outputs.map((o) => el('span', { className: `pill ${o.state === 'live' ? 'ok' : o.state === 'retrying' ? 'bad' : ''}`, title: o.error, textContent: `${NAMES[o.name]}: ${state[o.state]}` })))
  const cur = S.matches.find((m) => m.id === session.matchId)
  $('now').textContent = session.busy ? 'Đang xử lý…' : cur ? `● ${title(cur)}` : 'Chưa phát trận nào'
  $('start').hidden = !!cur
  $('next').hidden = $('stop').hidden = !cur
  $('start').disabled = session.busy || !relay.input || !S.matches.some((m) => m.status === 'pending')
  $('next').disabled = $('stop').disabled = session.busy
}

function render() {
  renderStatus()
  $('user').textContent = S.user || 'Chưa đăng nhập'
  $('who').textContent = S.user
  $('loginBox').hidden = !!S.user
  $('logoutBox').hidden = !S.user
  $('source').value = S.settings.source
  $('source').disabled = !!S.session.matchId
  $('quality').value = S.settings.quality
  $('kbps').value = S.settings.kbps
  $('record').checked = !!S.settings.record
  for (const id of ['quality', 'kbps', 'mic']) $(id).disabled = !!S.session.matchId // đổi giữa chừng sẽ làm đứt live
  $('server').textContent = S.relay.server
  $('key').textContent = S.relay.key
  if (S.cloudError) say(S.cloudError)

  const picked = $('board').value
  $('board').replaceChildren(el('option', { value: '', textContent: S.boards.length ? 'Không dùng bảng tỉ số' : 'Đăng nhập để chọn bảng tỉ số' }),
    ...S.boards.map((b) => el('option', { value: b.id, textContent: b.name })))
  $('board').value = S.boards.some((b) => b.id === picked) ? picked : S.boards[0]?.id ?? ''

  $('matches').replaceChildren(...S.matches.map((m) => {
    const board = S.boards.find((b) => b.id === m.boardId)
    const btn = (text, fn, extra = {}) => el('button', { type: 'button', textContent: text, onclick: fn, ...extra })
    return el('li', { className: m.status },
      el('span', { className: 'grow', textContent: `${title(m)}${board ? ` — ${board.name}` : ''}${m.stats ? ' · stats' : ''}` }),
      ...Object.entries(m.links || {}).map(([k, url]) => btn(NAMES[k], () => run(() => call('open', { url })))),
      ...(board && S.settings.source === 'obs' ? [btn('Link OBS', () => run(() => call('overlayUrl', { boardId: board.id })), { title: 'Copy địa chỉ bảng tỉ số cho Browser Source' })] : []),
      ...(m.status === 'pending' && !S.session.matchId ? [btn('Phát', () => run(() => call('start', { id: m.id })), { disabled: S.session.busy || !S.relay.input })] : []),
      ...(m.status !== 'live' ? [btn('×', () => run(() => call('removeMatch', { id: m.id })), { title: 'Xoá khỏi lịch' })] : []))
  }), ...(S.matches.length ? [] : [el('li', { className: 'muted', textContent: 'Chưa có trận nào.' })]))
}

const FIELDS = ['ytMode', 'fbMode', 'ytServer', 'fbServer', 'ytClientId', 'fbPageId', 'privacy', 'titleTemplate', 'description']
const SECRETS = ['ytClientSecret', 'ytKey', 'fbToken', 'fbKey']
const showModes = () => {
  for (const n of document.querySelectorAll('[data-yt]')) n.hidden = n.dataset.yt !== $('ytMode').value
  for (const n of document.querySelectorAll('[data-fb]')) n.hidden = n.dataset.fb !== $('fbMode').value
}

function fillSettings() {
  const s = S.settings
  for (const k of FIELDS) $(k).value = s[k] ?? ''
  $('madeForKids').checked = !!s.madeForKids
  for (const k of SECRETS) { $(k).value = ''; if (s.has[k]) $(k).placeholder = 'Đã lưu (để trống nếu không đổi)' }
  $('ytState').textContent = s.has.ytRefresh ? 'Đã kết nối' : 'Chưa kết nối'
  showModes()
}

const collect = () => ({
  settings: { ...Object.fromEntries(FIELDS.map((k) => [k, $(k).value.trim()])), madeForKids: $('madeForKids').checked },
  secrets: Object.fromEntries(SECRETS.map((k) => [k, $(k).value])),
})

async function inDialog(fn) {
  $('setMsg').textContent = ''
  try { await fn(); await refresh(); fillSettings() }
  catch (e) { $('setMsg').textContent = e.message }
}

$('settingsBtn').onclick = () => { fillSettings(); $('settings').showModal() }
$('ytMode').onchange = $('fbMode').onchange = showModes
$('save').onclick = () => inDialog(() => call('saveSettings', collect()))
$('connect').onclick = () => inDialog(async () => { await call('saveSettings', collect()); $('ytState').textContent = 'Đang chờ bạn đồng ý trên trình duyệt…'; await call('connectYouTube') })
$('login').onclick = () => inDialog(async () => { await call('login', { name: $('loginName').value, password: $('loginPass').value }); $('loginPass').value = '' })
$('logout').onclick = () => inDialog(() => call('logout'))
$('start').onclick = () => { const m = S.matches.find((x) => x.status === 'pending'); if (m) void run(() => call('start', { id: m.id })) }
$('next').onclick = () => { if (confirm('Kết thúc live này và mở live cho trận tiếp theo?')) void run(() => call('next')) }
$('stop').onclick = () => { if (confirm('Kết thúc live của trận này?')) void run(() => call('stop')) }
$('add').onclick = () => run(async () => {
  const r = await call('addMatches', { text: $('lines').value, league: $('league').value.trim(), boardId: $('board').value, stats: $('stats').checked })
  $('lines').value = r.bad.join('\n')
  if (!r.bad.length) $('adder').close()
  return { warnings: r.bad.length ? ['Các dòng còn lại chưa đúng dạng "Đội A - Đội B".'] : [] }
})
$('msg').onclick = () => say('')
for (const b of document.querySelectorAll('[data-copy]')) b.onclick = () => call('copy', { text: $(b.dataset.copy).textContent })

window.live.onStatus((s) => {
  if (!S) return
  const changed = S.session.busy !== s.session.busy || S.session.matchId !== s.session.matchId || S.relay.input !== s.relay.input
  S.relay = s.relay; S.session = s.session
  if (changed) { render(); syncMatch() } else renderStatus()
})

$('source').onchange = () => void saveStudio({ source: $('source').value })
$('quality').onchange = () => void saveStudio({ quality: $('quality').value })
$('kbps').onchange = () => void saveStudio({ kbps: +$('kbps').value })
$('mic').onchange = () => void saveStudio({ mic: $('mic').value })
$('record').onchange = () => void saveStudio({ record: $('record').checked })
$('openRec').onclick = () => run(() => call('openRecordings'))
const setCard = (on) => { cardOn = on; syncMatch(); markScene() }
$('sceneCard').onclick = () => setCard(true)
$('sceneMatch').onclick = () => setCard(false)
$('addBtn').onclick = () => $('adder').showModal()
$('showBoard').onchange = () => studio.setShow({ board: $('showBoard').checked })
$('showLogo').onchange = () => studio.setShow({ logo: $('showLogo').checked })
let muted = false
$('volume').oninput = () => studio.setAudio({ volume: +$('volume').value })
$('mute').onclick = () => {
  muted = !muted
  studio.setAudio({ muted })
  $('mute').textContent = muted ? 'Đang tắt tiếng' : 'Tắt tiếng'
  $('mute').classList.toggle('danger', muted)
}
setInterval(() => { $('level').value = studio.level() }, 100)
$('logo').onchange = () => {
  const f = $('logo').files[0]
  if (!f) return
  if (f.size > 2_000_000) return say('Logo lớn quá, chọn ảnh dưới 2 MB.')
  const r = new FileReader()
  r.onload = () => void saveStudio({ logo: r.result }).then(() => studio.setLogo(r.result))
  r.readAsDataURL(f)
}
$('logoOff').onclick = () => void saveStudio({ logo: '' }).then(() => studio.setLogo(''))
document.addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector('dialog[open]')) return
  if (e.code === 'Space') { // Space: chạy / dừng giờ
    e.preventDefault()
    document.activeElement?.blur()
    if (!e.repeat) void toggleClock()
    return
  }
  const b = $('cams').children[+e.key - 1]
  if (b) b.click()
})
navigator.mediaDevices.ondevicechange = () => void renderDevices()

void refresh().then(syncStudio).then(() => { if (!S.user) { fillSettings(); $('settings').showModal() } }).catch((e) => say(e.message))
