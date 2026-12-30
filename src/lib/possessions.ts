/* Gom các pha Live Stats (đã gắn giây video) thành từng đợt bóng để HLV xem lại trong Mổ băng. */
import type { Clip, GamePlayer, StatEvent, TeamSide } from '../types'

export type Tag = 'score' | 'miss' | 'open' | 'tov' | 'conceded' | 'stop'
export const TAG_LABEL: Record<Tag, string> = { score: 'Ghi điểm', miss: 'Ném trượt', open: 'Open trượt', tov: 'Mất bóng', conceded: 'Thủng lưới', stop: 'Chặn được' }

/** Một đợt bóng: dùng được như một tình huống (xem, phát danh sách, tải video) nhưng chưa lưu. */
export type Suggestion = Clip & { tags: Tag[]; t: number; result: string }

const SHOTS = ['2PM', '2PX', '3PM', '3PX']
const FT = ['FTM', 'FTX']
const points = (e: StatEvent) => (e.type === '3PM' ? 3 : e.type === '2PM' ? 2 : e.type === 'FTM' ? 1 : 0)
const other = (s: TeamSide): TeamSide => (s === 'home' ? 'away' : 'home')

/** Đội "của mình": đội có nhiều cầu thủ lấy từ tuyến hơn (mặc định đội nhà). */
export function guessOurSide(gps: GamePlayer[]): TeamSide {
  const n = (s: TeamSide) => gps.filter((p) => p.side === s && p.playerId).length
  return n('away') > n('home') ? 'away' : 'home'
}

export function buildSuggestions(stats: StatEvent[], gps: GamePlayer[], ours: TeamSide, pre: number, post: number, videoOrder: Map<string, number>): Suggestion[] {
  const byId = new Map(gps.map((p) => [p.id, p]))
  const events = stats.filter((e) => e.videoId && e.videoT != null)
    .sort((a, b) => (videoOrder.get(a.videoId!) ?? 0) - (videoOrder.get(b.videoId!) ?? 0) || a.videoT! - b.videoT! || a.createdAt - b.createdAt)
  type Group = { side: TeamSide; events: StatEvent[] }
  const groups: Group[] = []
  const ofEvent = new Map<string, Group>()
  const push = (g: Group, e: StatEvent) => { g.events.push(e); ofEvent.set(e.id, g) }
  const open = (side: TeamSide, e: StatEvent) => { const g = { side, events: [] as StatEvent[] }; groups.push(g); push(g, e) }
  const stealHasTov = (s: StatEvent) => stats.some((e) => e.type === 'TOV' && (e.linkedId === s.id || s.linkedId === e.id))

  for (const e of events) {
    if (SHOTS.includes(e.type) || e.type === 'TOV') open(e.side, e)
    else if (e.type === 'STL' && !stealHasTov(e)) open(other(e.side), e) // chỉ ghi cướp bóng: vẫn là một lần mất bóng của đối phương
    else if (FT.includes(e.type)) {
      // Quả phạt đi chung với cú ném vào (2+1) hoặc loạt phạt ngay trước đó.
      const g = groups[groups.length - 1]
      const last = g?.events[g.events.length - 1]
      if (g && last && g.side === e.side && last.videoId === e.videoId && e.videoT! - last.videoT! <= 45 && ['2PM', '3PM', 'FTM', 'FTX'].includes(last.type)) push(g, e)
      else open(e.side, e)
    }
  }
  // Kiến tạo, cướp bóng, rebound, block: gắn vào đợt bóng liên quan.
  for (const e of events) {
    if (ofEvent.has(e.id) || !['AST', 'STL', 'OREB', 'DREB', 'BLK'].includes(e.type)) continue
    const linked = e.linkedId ? ofEvent.get(e.linkedId) : events.filter((x) => x.linkedId === e.id).map((x) => ofEvent.get(x.id))[0]
    const near = linked ?? [...groups].reverse().find((g) => g.events[0].videoId === e.videoId && Math.abs(e.videoT! - g.events[0].videoT!) <= 6)
    if (near) push(near, e)
  }

  return groups.map((g): Suggestion => {
    const first = g.events[0], times = g.events.filter((e) => e.type === first.type || FT.includes(e.type)).map((e) => e.videoT!)
    const t = first.videoT!, mine = g.side === ours
    const pts = g.events.reduce((a, e) => a + points(e), 0)
    const shot = g.events.find((e) => SHOTS.includes(e.type))
    const lost = first.type === 'TOV' || first.type === 'STL'
    const tags: Tag[] = mine
      ? pts ? ['score'] : lost ? ['tov'] : g.events.some((e) => e.openLook) ? ['miss', 'open'] : ['miss']
      : [pts ? 'conceded' : 'stop']
    const what = pts ? `+${pts}` : lost ? 'mất bóng' : shot ? `trượt ${shot.type[0]} điểm` : 'trượt ném phạt'
    const players = g.events.map((e) => byId.get(e.gamePlayerId ?? '')).filter((p) => p && p.side === ours && p.playerId).map((p) => p!.playerId!)
    return {
      id: `sug:${first.id}`, gameId: first.gameId, videoId: first.videoId!, side: mine ? 'ATK' : 'DEF',
      start: Math.max(0, t - pre), end: Math.max(...times) + post, teamWide: false, playerIds: [...new Set(players)],
      playType: '', note: '', author: '', tags, t,
      result: `${mine ? '' : 'Đối thủ '}${what}${g.events.some((e) => e.openLook) ? ' · open' : ''}`,
    }
  })
}

/** Đợt bóng nằm trong đoạn của một tình huống đã đánh dấu (ưu tiên cùng phía công / thủ). */
export function resultsFor(clip: Clip, all: Suggestion[]): Suggestion[] {
  const inside = all.filter((s) => s.videoId === clip.videoId && s.t >= clip.start && s.t <= clip.end)
  const same = inside.filter((s) => s.side === clip.side)
  return same.length ? same : inside
}
export const isKept = (s: Suggestion, clips: Clip[]) => clips.some((c) => c.videoId === s.videoId && c.side === s.side && s.t >= c.start && s.t <= c.end)
