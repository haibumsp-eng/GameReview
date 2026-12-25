// GameReview Live: app riêng cho livestream. Giao diện nằm ngay trong app; đăng nhập và dữ liệu dùng chung với GameReview.
const { app, BrowserWindow, ipcMain, safeStorage, shell, clipboard, dialog, powerSaveBlocker, session: electronSession, systemPreferences } = require('electron')
const path = require('path')
const { pathToFileURL } = require('url')
const { Relay } = require('./lib/relay')
const { createStore } = require('./lib/store')
const { createCloud } = require('./lib/cloud')
const { createSession, DEFAULT_TITLE } = require('./lib/session')
const { authorize, youtubeClient } = require('./lib/youtube')
const { facebookClient } = require('./lib/facebook')
const { parseSchedule } = require('./lib/matches')
const { createOverlay } = require('./lib/overlay')
const fs = require('fs')
const cfg = require('./config.json')

const WEB = process.env.GAMEREVIEW_URL || cfg.webUrl
const UI = pathToFileURL(path.join(__dirname, 'ui', 'index.html')).href
const SECRET_KEYS = ['ytClientSecret', 'ytRefresh', 'ytKey', 'fbToken', 'fbKey']
const ffmpeg = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked')

let win = null, relay, store, cloud, session, overlay, blocker = null
let quitOk = false

/** Đang phát mà đóng app thì hỏi lại trước khi ngắt luồng. */
function confirmQuit() {
  if (quitOk || !session?.state().matchId) return true
  quitOk = dialog.showMessageBoxSync({ type: 'warning', buttons: ['Ở lại', 'Thoát, ngắt phát'], defaultId: 0, cancelId: 0, message: 'Đang phát trực tiếp.', detail: 'Thoát app sẽ ngắt luồng lên YouTube / Facebook.' }) === 1
  return quitOk
}

if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })

const crypt = {
  encrypt: (v) => (safeStorage.isEncryptionAvailable() ? 'e:' + safeStorage.encryptString(v).toString('base64') : 'p:' + v),
  decrypt: (v) => (v.startsWith('e:') ? safeStorage.decryptString(Buffer.from(v.slice(2), 'base64')) : v.slice(2)),
}

/** Các nơi phát đang bật. mode 'api' tự tạo live mỗi trận; 'key' đẩy vào stream key dán sẵn. */
function platforms() {
  const s = store.settings()
  const out = {}
  const byKey = (url) => ({ create: async () => ({ url }), end: async () => ({}) })
  const join = (server, fallback, key) => `${(/^rtmps?:\/\//.test(server ?? '') ? server : fallback).replace(/\/+$/, '')}/${key}`
  if (s.ytMode === 'api') {
    out.youtube = youtubeClient({
      clientId: s.ytClientId, clientSecret: store.secret('ytClientSecret'), refreshToken: store.secret('ytRefresh'),
      streamId: s.ytStreamId, saveStreamId: (id) => store.saveSettings({ ytStreamId: id }),
    })
  } else if (s.ytMode === 'key' && store.secret('ytKey')) out.youtube = byKey(join(s.ytServer, 'rtmps://a.rtmps.youtube.com/live2', store.secret('ytKey')))
  if (s.fbMode === 'api') out.facebook = facebookClient({ pageId: s.fbPageId, pageToken: store.secret('fbToken') })
  else if (s.fbMode === 'key' && store.secret('fbKey')) out.facebook = byKey(join(s.fbServer, 'rtmps://live-api-s.facebook.com:443/rtmp', store.secret('fbKey')))
  return out
}

const toUi = (channel, data) => { if (win && !win.isDestroyed()) win.webContents.send(channel, data) }
const send = () => toUi('live:status', { relay: relay.status(), session: session.state() })

/** Đang phát thì không cho máy ngủ. */
function onSessionChange() {
  const live = !!session.state().matchId
  if (live && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep')
  if (!live && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null }
  send()
}

const recordDir = () => path.join(app.getPath('videos'), 'GameReview Live')
function recording(m) {
  if (!store.settings().record) return []
  fs.mkdirSync(recordDir(), { recursive: true })
  const name = `${new Date().toLocaleDateString('sv')} ${m.home} vs ${m.away}`.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 80)
  return [{ name: 'record', url: () => path.join(recordDir(), `${name} ${Date.now().toString(36)}.mp4`) }]
}

async function snapshot() {
  let user = '', boards = [], cloudError = ''
  try { user = await cloud.user(); if (user) boards = await cloud.boards() }
  catch (e) { cloudError = e.message }
  const s = store.settings()
  return {
    user, cloudError, webUrl: WEB,
    boards: boards.map((b) => ({ id: b.id, name: b.name })),
    settings: { source: 'studio', quality: '1080', kbps: 6000, record: false, cameras: [], mic: 'auto', ytMode: 'off', fbMode: 'off', privacy: 'public', titleTemplate: DEFAULT_TITLE, ...s, has: Object.fromEntries(SECRET_KEYS.map((k) => [k, !!store.secret(k)])) },
    matches: store.matches(), relay: relay.status(), session: session.state(),
  }
}

const actions = {
  state: () => snapshot(),
  // Bảng tỉ số chèn vào hình (nguồn trong app).
  setOverlay: async ({ boardId }) => {
    if (!boardId) return overlay.show('')
    const b = (await cloud.boards()).find((x) => x.id === boardId)
    await overlay.show(b ? `${WEB}#board=${b.view_token}` : '')
    overlay.refresh()
  },
  panel: async ({ boardId, panel }) => cloud.panel(boardId, panel),
  saveStudio: ({ patch }) => {
    const before = store.settings().source ?? 'studio'
    for (const k of ['source', 'quality', 'kbps', 'record', 'cameras', 'mic', 'logo']) if (k in patch) store.saveSettings({ [k]: patch[k] })
    const source = store.settings().source ?? 'studio'
    if (source !== before) {
      if (session.state().matchId) { store.saveSettings({ source: before }); throw new Error('Đang phát, không đổi nguồn hình được.') }
      return setSource(source)
    }
  },
  openRecordings: () => { fs.mkdirSync(recordDir(), { recursive: true }); return shell.openPath(recordDir()) },
  login: ({ name, password }) => cloud.login(name, password),
  logout: () => cloud.logout(),
  saveSettings: ({ settings, secrets }) => {
    for (const k of ['ytServer', 'fbServer']) if (settings[k] && !/^rtmps?:\/\//.test(settings[k])) throw new Error('Server URL phải bắt đầu bằng rtmp:// hoặc rtmps://')
    store.saveSettings(settings)
    for (const k of SECRET_KEYS) if (k !== 'ytRefresh' && secrets?.[k]) store.setSecret(k, secrets[k].trim())
  },
  connectYouTube: async () => {
    const clientId = store.settings().ytClientId, clientSecret = store.secret('ytClientSecret')
    if (!clientId || !clientSecret) throw new Error('Nhập và lưu Client ID, Client secret trước.')
    store.setSecret('ytRefresh', await authorize({ clientId, clientSecret, openUrl: (u) => shell.openExternal(u) }))
    store.saveSettings({ ytStreamId: '' }) // kênh mới thì tạo stream key mới
  },
  addMatches: ({ text, league, boardId, stats }) => {
    const r = parseSchedule(text, { league, boardId, stats })
    store.addMatches(r.matches)
    return { added: r.matches.length, bad: r.bad }
  },
  removeMatch: ({ id }) => { if (session.state().matchId !== id) store.removeMatch(id) },
  start: ({ id }) => session.start(id),
  stop: () => session.stop(),
  next: () => session.next(),
  copy: ({ text }) => clipboard.writeText(String(text)),
  open: ({ url }) => { if (/^https:\/\//.test(url)) return shell.openExternal(url) },
  // Bảng điều khiển tỉ số và link OBS của sân: dùng lại đúng trang của bản web.
  scorepad: async ({ boardId }) => {
    const b = (await cloud.boards()).find((x) => x.id === boardId)
    if (!b) throw new Error('Không tìm thấy bảng tỉ số.')
    const pad = new BrowserWindow({ width: 440, height: 760, title: `Điều khiển: ${b.name}`, webPreferences: { sandbox: true, contextIsolation: true } })
    await pad.loadURL(`${WEB}#scorepad=${b.control_token}`)
  },
  overlayUrl: async ({ boardId }) => {
    const b = (await cloud.boards()).find((x) => x.id === boardId)
    if (!b) throw new Error('Không tìm thấy bảng tỉ số.')
    clipboard.writeText(`${WEB}#board=${b.view_token}`)
  },
}

async function setSource(source) {
  await relay.close()
  relay.source = source
  relay.config = {}
  relay.start()
  send()
}

app.whenReady().then(async () => {
  store = createStore(app.getPath('userData'), crypt)
  cloud = createCloud({ webUrl: WEB, storage: store.authStorage })
  relay = new Relay({ ffmpeg, port: Number(store.settings().port) || 1935, source: store.settings().source ?? 'studio' })
  session = createSession({ relay, cloud, store, platforms, extraOutputs: recording, onChange: () => onSessionChange() })
  overlay = createOverlay({ send: (p) => toUi('live:overlay', p) })
  // Camera / micro chỉ cho đúng giao diện của app.
  const media = (wc, permission) => permission === 'media' && wc?.getURL() === UI
  electronSession.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(media(wc, permission)))
  electronSession.defaultSession.setPermissionCheckHandler((wc, permission) => media(wc, permission))
  // Lần trước app tắt khi đang phát: coi như trận đó đã xong.
  for (const m of store.matches()) if (m.status === 'live') store.saveMatch({ ...m, status: 'done' })
  relay.on('status', send)
  relay.start()

  ipcMain.on('live:frame', (e, f) => { if (e.senderFrame?.url === UI && f?.data) relay.push(f) })
  ipcMain.on('live:restart', (e) => { if (e.senderFrame?.url === UI) relay.lost() })

  ipcMain.handle('live', async (e, name, args) => {
    if (e.senderFrame?.url !== UI || !Object.hasOwn(actions, name)) return { error: 'Không được phép.' }
    try { return { data: await actions[name](args ?? {}) } }
    catch (err) { return { error: err.message } }
  })

  win = new BrowserWindow({
    width: 1280, height: 900, minWidth: 900, minHeight: 600, title: 'GameReview Live', backgroundColor: '#0b0b0c', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.on('close', (e) => { if (!confirmQuit()) e.preventDefault() })
  win.on('closed', () => { overlay.close(); app.quit() })
  if (process.platform === 'darwin') for (const kind of ['camera', 'microphone']) await systemPreferences.askForMediaAccess(kind).catch(() => {})
  win.loadURL(UI)
})

let closing = false
app.on('before-quit', (e) => {
  if (closing || !relay) return
  e.preventDefault()
  if (!confirmQuit()) return
  closing = true
  void relay.close().finally(() => app.quit())
})
app.on('window-all-closed', () => app.quit())
