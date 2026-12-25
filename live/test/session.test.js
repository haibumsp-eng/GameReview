const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { createSession, renderTitle } = require('../lib/session')
const { createStore } = require('../lib/store')
const { parseSchedule } = require('../lib/matches')
const { youtubeClient } = require('../lib/youtube')
const { facebookClient } = require('../lib/facebook')
const { videoTime, discoverConfig, loginEmail } = require('../lib/cloud')

const plain = { encrypt: (v) => 'x' + v, decrypt: (v) => v.slice(1) }
const newStore = () => createStore(fs.mkdtempSync(path.join(os.tmpdir(), 'st-')), plain)

function setup({ fbFails = false } = {}) {
  const log = []
  const store = newStore()
  store.addMatches(parseSchedule('A - B\nC vs D | Chung kết', { league: 'U16', boardId: 'b1', stats: true }).matches)
  const relay = {
    status: () => ({ input: true }),
    startOutputs: async (o) => { log.push(['push', o.map((x) => x.name).sort().join(',')]) },
    stopOutputs: async () => { log.push(['cut']) },
  }
  const client = (name, fail) => ({
    create: async (i) => { if (fail) throw new Error('hết quyền'); log.push(['create', name, i.title]); return { id: `${name}-id`, url: 'rtmp://x/y', watchUrl: 'https://w' } },
    end: async (id) => { log.push(['end', id]); return name === 'youtube' ? { startedAt: 1000 } : {} },
  })
  const cloud = {
    prepareMatch: async (m, x) => { log.push(['board', m.home, x.youtubeId]); return { gameId: `g-${m.home}`, videoId: 'v' } },
    syncStats: async (g, v, at) => { log.push(['sync', g, at]) },
  }
  const session = createSession({ relay, cloud, store, sleep: async () => {}, platforms: () => ({ youtube: client('youtube'), facebook: client('facebook', fbFails) }) })
  return { log, store, session }
}

test('đổi trận: cắt luồng, đóng live cũ, khớp stats, mở live mới', async () => {
  const { log, store, session } = setup()
  await session.start(store.matches()[0].id)
  log.length = 0
  await session.next()
  assert.deepStrictEqual(log.map((l) => l[0]), ['cut', 'end', 'end', 'sync', 'create', 'create', 'board', 'push'])
  assert.deepStrictEqual(log[3], ['sync', 'g-A', 1000])
  assert.strictEqual(log[4][2], 'C vs D | Chung kết')
  assert.deepStrictEqual(store.matches().map((m) => m.status), ['done', 'live'])
})

test('một nền tảng lỗi vẫn phát nơi còn lại và báo cho người dùng', async () => {
  const { log, store, session } = setup({ fbFails: true })
  const r = await session.start(store.matches()[0].id)
  assert.match(r.warnings[0], /Facebook: hết quyền/)
  assert.deepStrictEqual(log.at(-1), ['push', 'youtube'])
})

test('không cho bấm chồng lệnh', async () => {
  const { store, session } = setup()
  const first = session.start(store.matches()[0].id)
  await assert.rejects(session.stop(), /Đang xử lý/)
  await first
})

test('lịch, tiêu đề, mốc video, tên đăng nhập', () => {
  const r = parseSchedule('Sao Mai - Hà Đông\nchỉ một đội\n', {})
  assert.strictEqual(r.matches.length, 1)
  assert.deepStrictEqual(r.bad, ['chỉ một đội'])
  assert.strictEqual(renderTitle('', { home: 'A', away: 'B', league: '' }), 'A vs B')
  assert.strictEqual(videoTime(new Date(61000).toISOString(), 1000), 55)
  assert.strictEqual(videoTime(new Date(2000).toISOString(), 1000), 0)
  assert.strictEqual(loginEmail('HaiNam'), 'hainam@vercel.app')
})

test('cài đặt lưu lại được sau khi mở lại, mã bí mật không nằm trần', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'))
  const enc = { encrypt: (v) => Buffer.from(v).toString('base64'), decrypt: (v) => Buffer.from(v, 'base64').toString() }
  createStore(dir, enc).setSecret('fbToken', 'bi-mat')
  assert.strictEqual(createStore(dir, enc).secret('fbToken'), 'bi-mat')
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'live.json'), 'utf8'), /bi-mat/)
})

const reply = (body, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => body, text: async () => body })

test('YouTube: tạo stream một lần, mỗi trận một broadcast gắn vào stream đó', async () => {
  const seen = []
  let saved = ''
  const fetch = async (url, opt = {}) => {
    const u = new URL(url)
    if (u.host === 'oauth2.googleapis.com') return reply({ access_token: 't', expires_in: 3600 })
    seen.push(`${opt.method} ${u.pathname.replace('/youtube/v3/', '')}`)
    if (u.pathname.endsWith('/liveStreams')) return reply({ id: 'S', cdn: { ingestionInfo: { rtmpsIngestionAddress: 'rtmps://yt/live2', streamName: 'KEY' } } })
    if (u.pathname.endsWith('/bind')) { assert.strictEqual(u.searchParams.get('streamId'), 'S'); return reply({}) }
    if (u.pathname.endsWith('/transition')) return reply({ error: { message: 'x', errors: [{ reason: 'redundantTransition' }] } }, false)
    if (opt.method === 'GET') return reply({ items: [{ snippet: { actualStartTime: '2026-01-01T00:00:00Z' } }] })
    return reply({ id: 'B' })
  }
  const yt = youtubeClient({ clientId: 'c', clientSecret: 's', refreshToken: 'r', saveStreamId: (i) => { saved = i }, fetch })
  const live = await yt.create({ title: 'A <vs> B' })
  assert.deepStrictEqual(live, { id: 'B', url: 'rtmps://yt/live2/KEY', watchUrl: 'https://youtu.be/B' })
  assert.strictEqual(saved, 'S')
  assert.deepStrictEqual(seen, ['POST liveStreams', 'POST liveBroadcasts', 'POST liveBroadcasts/bind'])
  assert.strictEqual((await yt.end('B')).startedAt, Date.parse('2026-01-01T00:00:00Z'))
})

test('Facebook: tạo và đóng live trên Page', async () => {
  const seen = []
  const fetch = async (url, opt) => { seen.push([url, Object.fromEntries(opt.body)]); return reply({ id: '9', secure_stream_url: 'rtmps://fb/rtmp/k' }) }
  const fb = facebookClient({ pageId: '123', pageToken: 'P', fetch })
  assert.strictEqual((await fb.create({ title: 'A vs B' })).url, 'rtmps://fb/rtmp/k')
  await fb.end('9')
  assert.match(seen[0][0], /\/123\/live_videos$/)
  assert.strictEqual(seen[0][1].status, 'LIVE_NOW')
  assert.strictEqual(seen[1][1].end_live_video, 'true')
})

test('đọc cấu hình Supabase từ bản web', async () => {
  const fetch = async (u) => reply(String(u).endsWith('.js') ? 'a("https://abc.supabase.co","sb_publishable_xyz")' : '<script type="module" src="/assets/i.js"></script>')
  assert.deepStrictEqual(await discoverConfig('https://web.test/', fetch), { url: 'https://abc.supabase.co', key: 'sb_publishable_xyz' })
})
