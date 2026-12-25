const $ = (id) => document.getElementById(id)
const call = window.live.call
let S = null

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n }
const say = (text) => { $('msg').textContent = text || ''; $('msg').hidden = !text }
const NAMES = { youtube: 'YouTube', facebook: 'Facebook' }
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

async function refresh() { S = await call('state'); render() }

function renderStatus() {
  const { relay, session } = S
  $('obs').textContent = relay.input ? `OBS: đang gửi ${(relay.kbps / 1000).toFixed(1)} Mbps` : relay.inputError || 'OBS: chờ kết nối'
  $('obs').className = `pill ${relay.input ? 'ok' : relay.inputError ? 'bad' : ''}`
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
      ...(board ? [btn('Tỉ số', () => run(() => call('scorepad', { boardId: board.id }))), btn('Link OBS', () => run(() => call('overlayUrl', { boardId: board.id })), { title: 'Copy địa chỉ bảng tỉ số cho Browser Source' })] : []),
      ...(m.status === 'pending' && !S.session.matchId ? [btn('Phát', () => run(() => call('start', { id: m.id })), { disabled: S.session.busy || !S.relay.input })] : []),
      ...(m.status !== 'live' ? [btn('×', () => run(() => call('removeMatch', { id: m.id })), { title: 'Xoá khỏi lịch' })] : []))
  }), ...(S.matches.length ? [] : [el('li', { className: 'muted', textContent: 'Chưa có trận nào.' })]))
}

const FIELDS = ['ytMode', 'fbMode', 'ytClientId', 'fbPageId', 'privacy', 'titleTemplate', 'description']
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
  return { warnings: r.bad.length ? ['Các dòng còn lại chưa đúng dạng "Đội A - Đội B".'] : [] }
})
$('msg').onclick = () => say('')
for (const b of document.querySelectorAll('[data-copy]')) b.onclick = () => call('copy', { text: $(b.dataset.copy).textContent })

window.live.onStatus((s) => {
  if (!S) return
  const changed = S.session.busy !== s.session.busy || S.session.matchId !== s.session.matchId || S.relay.input !== s.relay.input
  S.relay = s.relay; S.session = s.session
  if (changed) render(); else renderStatus()
})

void refresh().then(() => { if (!S.user) { fillSettings(); $('settings').showModal() } }).catch((e) => say(e.message))
