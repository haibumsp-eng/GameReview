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
    const list = buildSuggestions(stats.filter((e) => e.gameId === gameId), gps, ours, pre, post, order)
    return { list, ours }
  }, [gameId, pre, post, chosen, stats, gps, videos]) // eslint-disable-line react-hooks/exhaustive-deps
}
