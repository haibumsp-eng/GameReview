// YouTube Live Streaming API: đăng nhập OAuth (app máy tính, PKCE) và tạo / kết thúc live cho từng trận.
const crypto = require('crypto')
const http = require('http')

const API = 'https://www.googleapis.com/youtube/v3'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SCOPE = 'https://www.googleapis.com/auth/youtube'

const clean = (s, max) => String(s).replace(/[<>]/g, '').slice(0, max)

async function json(res) {
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = new Error(body.error_description || body.error?.message || `YouTube trả lỗi ${res.status}`)
    e.reason = body.error?.errors?.[0]?.reason || body.error
    throw e
  }
  return body
}

const tokenRequest = (fetch, params) => fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams(params) }).then(json)

/** Mở trình duyệt để chủ kênh đồng ý, trả về refresh token. */
function authorize({ clientId, clientSecret, openUrl, fetch = global.fetch, timeoutMs = 300000 }) {
  const verifier = crypto.randomBytes(48).toString('base64url')
  const state = crypto.randomBytes(16).toString('hex')
  return new Promise((resolve, reject) => {
    let redirect = ''
    const server = http.createServer(async (req, res) => {
      const q = new URL(req.url, 'http://127.0.0.1').searchParams
      if (q.get('state') !== state) { res.writeHead(404).end(); return }
      const done = (err, token) => {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(`<p>${err ? 'Không kết nối được. Quay lại GameReview Live để xem lỗi.' : 'Đã kết nối YouTube. Bạn có thể đóng tab này.'}</p>`)
        clearTimeout(timer); server.close()
        err ? reject(err) : resolve(token)
      }
      try {
        if (!q.get('code')) throw new Error(q.get('error') || 'Bạn đã từ chối cấp quyền.')
        const t = await tokenRequest(fetch, { client_id: clientId, client_secret: clientSecret, code: q.get('code'), code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect })
        if (!t.refresh_token) throw new Error('Google không trả refresh token.')
        done(null, t.refresh_token)
      } catch (e) { done(e) }
    })
    const timer = setTimeout(() => { server.close(); reject(new Error('Quá thời gian chờ đăng nhập Google.')) }, timeoutMs)
    server.listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${server.address().port}`
      openUrl('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', state,
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
      }))
    })
  })
}

function youtubeClient({ clientId, clientSecret, refreshToken, streamId, saveStreamId = () => {}, fetch = global.fetch }) {
  let access = '', expires = 0

  async function token() {
    if (access && Date.now() < expires) return access
    try {
      const t = await tokenRequest(fetch, { client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' })
      access = t.access_token
      expires = Date.now() + (t.expires_in - 60) * 1000
      return access
    } catch (e) {
      if (e.reason === 'invalid_grant') throw new Error('Phiên YouTube đã hết hạn. Vào Cài đặt → Kết nối YouTube lại.')
      throw e
    }
  }

  async function call(method, path, query, body) {
    const res = await fetch(`${API}/${path}?${new URLSearchParams(query)}`, {
      method, headers: { authorization: `Bearer ${await token()}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    return json(res)
  }

  /** Một stream key dùng lại cho mọi trận; tạo lần đầu nếu chưa có. */
  async function stream() {
    let s = streamId ? (await call('GET', 'liveStreams', { part: 'id,cdn', id: streamId })).items?.[0] : null
    if (!s) {
      s = await call('POST', 'liveStreams', { part: 'snippet,cdn,contentDetails' }, {
        snippet: { title: 'GameReview Live' },
        cdn: { ingestionType: 'rtmp', resolution: 'variable', frameRate: 'variable' },
        contentDetails: { isReusable: true },
      })
      streamId = s.id
      saveStreamId(s.id)
    }
    const i = s.cdn.ingestionInfo
    return { id: s.id, url: `${i.rtmpsIngestionAddress || i.ingestionAddress}/${i.streamName}` }
  }

  return {
    async create({ title, description = '', privacy = 'public', madeForKids = false }) {
      const s = await stream()
      const b = await call('POST', 'liveBroadcasts', { part: 'snippet,status,contentDetails' }, {
        snippet: { title: clean(title, 100), description: clean(description, 4900), scheduledStartTime: new Date().toISOString() },
        status: { privacyStatus: privacy, selfDeclaredMadeForKids: madeForKids },
        contentDetails: { enableAutoStart: true, enableAutoStop: true, monitorStream: { enableMonitorStream: false } },
      })
      await call('POST', 'liveBroadcasts/bind', { id: b.id, streamId: s.id, part: 'id' })
      return { id: b.id, url: s.url, watchUrl: `https://youtu.be/${b.id}` }
    },
    async end(id) {
      let b
      try {
        b = await call('POST', 'liveBroadcasts/transition', { broadcastStatus: 'complete', id, part: 'snippet,status' })
      } catch (e) {
        if (e.reason !== 'redundantTransition') throw e // đã tự kết thúc (auto stop)
        b = (await call('GET', 'liveBroadcasts', { part: 'snippet,status', id })).items?.[0]
      }
      return { startedAt: b?.snippet?.actualStartTime ? Date.parse(b.snippet.actualStartTime) : null }
    },
  }
}

module.exports = { authorize, youtubeClient }
