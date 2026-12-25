// Điều phối một trận: tạo live trên từng nền tảng, đổi bảng tỉ số, mở luồng đẩy; kết thúc thì đóng lại.
const DEFAULT_TITLE = '{home} vs {away} | {league}'

function renderTitle(template, m) {
  return (template || DEFAULT_TITLE)
    .replace(/\{(home|away|league)\}/g, (_, k) => m[k] || '')
    .replace(/\s*[|·–-]\s*$/, '').trim()
}

const NAMES = { youtube: 'YouTube', facebook: 'Facebook' }

/**
 * deps: relay, cloud, store { matches(), saveMatch(m), settings() },
 * platforms() → { youtube?: client, facebook?: client }  (client: create(info), end(id))
 */
function createSession({ relay, cloud, store, platforms, extraOutputs = () => [], sleep = (ms) => new Promise((r) => setTimeout(r, ms)), onChange = () => {} }) {
  let busy = false
  let current = null // { matchId, lives: [{ name, id, client }], gameId, videoId, pushedAt }

  const exclusive = async (fn) => {
    if (busy) throw new Error('Đang xử lý lệnh trước, chờ một chút.')
    busy = true; onChange()
    try { return await fn() } finally { busy = false; onChange() }
  }

  async function doStart(matchId) {
    if (current) throw new Error('Đang có trận phát. Bấm Kết thúc hoặc Trận tiếp theo.')
    const m = store.matches().find((x) => x.id === matchId)
    if (!m) throw new Error('Không tìm thấy trận.')
    if (!relay.status().input) throw new Error('Chưa có hình. Chọn camera (hoặc bấm Start Streaming trong OBS nếu dùng OBS).')
    const s = store.settings()
    const clients = platforms()
    if (!Object.keys(clients).length) throw new Error('Chưa bật nơi phát nào trong Cài đặt.')
    const title = renderTitle(s.titleTemplate, m)
    const info = { title, description: s.description || '', privacy: s.privacy || 'public', madeForKids: !!s.madeForKids }
    const warnings = []
    const lives = []
    await Promise.all(Object.entries(clients).map(async ([name, client]) => {
      try { lives.push({ name, client, ...(await client.create(info)) }) }
      catch (e) { warnings.push(`${NAMES[name]}: ${e.message}`) }
    }))
    if (!lives.length) throw new Error(warnings.join('\n'))

    const yt = lives.find((l) => l.name === 'youtube')
    let linked = {}
    try { linked = await cloud.prepareMatch(m, { title, youtubeId: yt?.videoId ?? yt?.id ?? null }) }
    catch (e) { warnings.push(`Bảng tỉ số / Live Stats: ${e.message}`) }

    await relay.startOutputs([...lives.map((l) => ({ name: l.name, url: l.url })), ...extraOutputs(m)])
    current = { matchId, lives, gameId: linked.gameId || null, videoId: linked.videoId || null, pushedAt: Date.now() }
    store.saveMatch({ ...m, status: 'live', links: Object.fromEntries(lives.filter((l) => l.watchUrl).map((l) => [l.name, l.watchUrl])), gameId: current.gameId })
    return { warnings }
  }

  async function doStop() {
    if (!current) return { warnings: [] }
    const c = current
    const warnings = []
    await relay.stopOutputs()
    await sleep(2000) // chờ máy chủ nhận nốt đoạn cuối trước khi đóng live
    let startedAt = c.pushedAt
    await Promise.all(c.lives.map(async (l) => {
      if (!l.id) return // phát bằng stream key: không có gì để đóng qua API
      try {
        const r = await l.client.end(l.id)
        if (l.name === 'youtube' && r?.startedAt) startedAt = r.startedAt
      } catch (e) { warnings.push(`${NAMES[l.name]}: chưa đóng được live (${e.message}). Kiểm tra trên trang của nền tảng.`) }
    }))
    if (c.gameId && c.videoId) {
      try { await cloud.syncStats(c.gameId, c.videoId, startedAt) }
      catch (e) { warnings.push(`Khớp mốc Live Stats: ${e.message}`) }
    }
    const m = store.matches().find((x) => x.id === c.matchId)
    if (m) store.saveMatch({ ...m, status: 'done' })
    current = null
    return { warnings }
  }

  const nextPending = () => store.matches().find((x) => x.status === 'pending')

  return {
    start: (id) => exclusive(() => doStart(id)),
    stop: () => exclusive(doStop),
    next: () => exclusive(async () => {
      const a = await doStop()
      const m = nextPending()
      if (!m) return { warnings: [...a.warnings, 'Đã hết trận trong danh sách.'] }
      const b = await doStart(m.id)
      return { warnings: [...a.warnings, ...b.warnings] }
    }),
    state: () => ({ busy, matchId: current?.matchId ?? null, since: current?.pushedAt ?? null }),
  }
}

module.exports = { createSession, renderTitle, DEFAULT_TITLE }
