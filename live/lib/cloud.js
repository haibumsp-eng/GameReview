// Dùng chung tài khoản và dữ liệu với GameReview (Supabase): bảng tỉ số, đội đã lưu, trận ghi Live Stats.
const crypto = require('crypto')
const { createClient } = require('@supabase/supabase-js')

const STREAM_SQUAD = '[Livestream] Ghi stats' // trùng với src/store.ts
const LEAD_IN = 5 // giây: người ghi stats bấm sau khi pha bóng đã xảy ra

/** Lấy địa chỉ Supabase và khoá công khai từ chính bản web đã triển khai (khoá này vốn gửi cho mọi trình duyệt). */
async function discoverConfig(webUrl, fetch = global.fetch) {
  const html = await (await fetch(webUrl)).text()
  const src = [...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((m) => m[1])
  for (const s of src) {
    const js = await (await fetch(new URL(s, webUrl))).text()
    const url = js.match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0]
    const key = js.match(/sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/)?.[0]
    if (url && key) return { url, key }
  }
  throw new Error('Không đọc được cấu hình từ web GameReview.')
}

const must = ({ data, error }) => { if (error) throw new Error(error.message); return data }
const loginEmail = (s) => (s.includes('@') ? s.trim() : `${s.trim().toLowerCase()}@vercel.app`) // trùng src/util.ts

/** Mốc video cho các pha ghi trong lúc live: thời điểm bấm trừ giờ bắt đầu phát, lùi vài giây. */
const videoTime = (createdAt, startedAt) => Math.max(0, Math.round((Date.parse(createdAt) - startedAt) / 1000 - LEAD_IN))

function createCloud({ webUrl, storage, fetch = global.fetch }) {
  let client = null
  async function db() {
    if (client) return client
    const c = await discoverConfig(webUrl, fetch)
    client = createClient(c.url, c.key, { auth: { storage, persistSession: true, autoRefreshToken: true } })
    return client
  }

  const boards = async () => must(await (await db()).from('scoreboards').select('id,org_id,name,league,control_token,view_token,period_len').order('created_at'))

  async function streamSquad(sb, orgId) {
    const have = must(await sb.from('squads').select('id').eq('org_id', orgId).eq('name', STREAM_SQUAD).limit(1))
    if (have.length) return have[0].id
    const id = crypto.randomUUID()
    must(await sb.rpc('create_squad', { p_id: id, p_name: STREAM_SQUAD, p_org: orgId }))
    return id
  }

  const tokens = new Map() // boardId → mã điều khiển (hỏi trạng thái mỗi giây nên không đọc lại bảng)
  async function token(boardId) {
    if (!tokens.has(boardId)) for (const b of await boards()) tokens.set(b.id, b.control_token)
    if (!tokens.has(boardId)) throw new Error('Không tìm thấy bảng tỉ số.')
    return tokens.get(boardId)
  }
  const ACTIONS = ['score', 'foul', 'start', 'stop', 'set_clock', 'period', 'reset']

  return {
    async boardState(boardId) {
      const st = must(await (await db()).rpc('sb_state', { p_token: await token(boardId) }))
      if (st.error) { tokens.delete(boardId); throw new Error(st.error) }
      return st
    },
    async boardAct(boardId, action, arg, side) {
      if (!ACTIONS.includes(action)) throw new Error('Lệnh không hợp lệ.')
      const r = must(await (await db()).rpc('sb_act', { p_token: await token(boardId), p_action: action, p_arg: arg ?? null, p_side: side ?? null }))
      if (r !== 'ok') throw new Error(r)
    },
    async user() { return (await (await db()).auth.getSession()).data.session?.user.email ?? '' },
    async login(name, password) { must(await (await db()).auth.signInWithPassword({ email: loginEmail(name), password })) },
    async logout() { tokens.clear(); await (await db()).auth.signOut() },
    boards,
    async panel(boardId, panel) {
      const board = (await boards()).find((b) => b.id === boardId)
      if (!board) throw new Error('Không tìm thấy bảng tỉ số.')
      const r = must(await (await db()).rpc('sb_panel', { p_token: board.control_token, p_panel: panel }))
      if (r !== 'ok') throw new Error(r)
    },

    /** Đổi bảng tỉ số sang trận mới; nếu chọn ghi stats thì tạo trận riêng và gắn video livestream vào đó. */
    async prepareMatch(m, { title, youtubeId }) {
      if (!m.boardId) return {}
      const sb = await db()
      const board = (await boards()).find((b) => b.id === m.boardId)
      if (!board) throw new Error('Không tìm thấy bảng tỉ số của trận.')
      let gameId = null, videoId = null
      if (m.stats) {
        const squadId = await streamSquad(sb, board.org_id)
        gameId = crypto.randomUUID()
        must(await sb.from('games').insert({ id: gameId, squad_id: squadId, title, played_on: new Date().toLocaleDateString('sv') }))
        must(await sb.from('games').update({ home_name: m.home, away_name: m.away, period_len: board.period_len, clock_period: 1, clock_remaining: board.period_len, clock_running: false, clock_started_at: null }).eq('id', gameId))
        if (youtubeId) {
          videoId = crypto.randomUUID()
          must(await sb.from('game_videos').insert({ id: videoId, game_id: gameId, label: 'Livestream', youtube_id: youtubeId, position: 1 }))
        }
      }
      const styles = must(await sb.from('team_styles').select('name,color,logo').eq('org_id', board.org_id))
      const style = (team, side) => {
        const s = styles.find((x) => x.name.toLowerCase() === team.toLowerCase())
        return { [`${side}_color`]: s?.color ?? (side === 'home' ? '#bedf00' : '#9aa0ff'), [`${side}_logo`]: s?.logo ?? null }
      }
      must(await sb.from('scoreboards').update({
        home_name: m.home, away_name: m.away, home_abbr: '', away_abbr: '', league: m.league || board.league, game_id: gameId,
        ...style(m.home, 'home'), ...style(m.away, 'away'),
      }).eq('id', board.id))
      const r = must(await sb.rpc('sb_act', { p_token: board.control_token, p_action: 'reset' }))
      if (r !== 'ok') throw new Error(r)
      await sb.rpc('sb_panel', { p_token: board.control_token, p_panel: '' })
      return { gameId, videoId }
    },

    async syncStats(gameId, videoId, startedAt) {
      const sb = await db()
      const rows = must(await sb.from('stat_events').select('id,created_at').eq('game_id', gameId).is('video_id', null))
      for (const r of rows) must(await sb.from('stat_events').update({ video_id: videoId, video_t: videoTime(r.created_at, startedAt) }).eq('id', r.id))
      return rows.length
    },
  }
}

module.exports = { createCloud, discoverConfig, videoTime, loginEmail }
