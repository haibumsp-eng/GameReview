import { useMemo } from 'react'
import { useData, useUi, videosOf } from './store'
import { buildSuggestions, guessOurSide } from './lib/possessions'
import type { TeamSide } from './types'

const key = (gameId: string) => `gr-ourside:${gameId}`
export function setOurSide(gameId: string, side: TeamSide) {
  try { localStorage.setItem(key(gameId), side) } catch { /* bỏ qua */ }
  useUi.getState().set({ ourSide: side })
}

/** Gợi ý từ Live Stats của trận đang mở, cùng đội đang coi là "đội mình". */
export function useSuggestions() {
  const gameId = useUi((s) => s.gameId)
  const pre = useUi((s) => s.pre)
  const post = useUi((s) => s.post)
  const chosen = useUi((s) => s.ourSide) // đổi để tính lại khi người dùng chọn đội
  const stats = useData((s) => s.stats)
  const gps = useData((s) => s.gamePlayers)
  const videos = useData((s) => s.videos)
  return useMemo(() => {
    let saved: string | null = null
    try { saved = gameId ? localStorage.getItem(key(gameId)) : null } catch { /* bỏ qua */ }
    const ours: TeamSide = saved === 'home' || saved === 'away' ? saved : guessOurSide(gps.filter((p) => p.gameId === gameId))
    const order = new Map(videosOf(gameId).map((v) => [v.id, v.position]))
    // Chỉ video đã chọn mốc đầu hiệp mới có gợi ý; giây của pha được dời theo độ lệch giữa hai bản video.
    const shift = new Map(videosOf(gameId).filter((v) => v.markT0 != null).map((v) => [v.id, v.markT0! - (v.statsT0 ?? v.markT0!)]))
    const mine = stats.filter((e) => e.gameId === gameId && e.videoId && e.videoT != null)
    const shown = mine.filter((e) => shift.has(e.videoId!)).map((e) => ({ ...e, videoT: Math.max(0, e.videoT! + shift.get(e.videoId!)!) }))
    const list = buildSuggestions(shown, gps, ours, pre, post, order)
    const perVideo = new Map<string, number>()
    mine.forEach((e) => perVideo.set(e.videoId!, (perVideo.get(e.videoId!) ?? 0) + 1))
    return { list, ours, events: mine.length, perVideo, shift, total: stats.filter((e) => e.gameId === gameId).length }
  }, [gameId, pre, post, chosen, stats, gps, videos]) // eslint-disable-line react-hooks/exhaustive-deps
}
