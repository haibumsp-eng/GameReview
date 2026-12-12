import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'

export interface SbState {
  name: string; league: string; home: string; away: string
  score: { home: number; away: number }
  period: number; periodLen: number; clock: number; running: boolean; canControl: boolean; linked?: boolean
  homeAbbr?: string; awayAbbr?: string; leagueFont?: string; fouls?: { home: number; away: number } | null; panel?: Panel; studium?: boolean
  cfg?: { pos?: 'top' | 'bottom'; scale?: number; align?: 'left' | 'center' | 'right'; theme?: 'nba' | 'hkbc'; lines?: number; ht?: number } | null
  homeColor: string; awayColor: string; homeLogoV: string; awayLogoV: string; leagueLogoV?: string
}

export const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`
export const qLabel = (n: number) => (n <= 4 ? `Q${n}` : `OT${n - 4}`)

export async function sbAct(token: string, action: string, arg?: number | null, side?: 'home' | 'away'): Promise<string> {
  const { data, error } = await supabase.rpc('sb_act', { p_token: token, p_action: action, p_arg: arg ?? null, p_side: side ?? null })
  return error ? error.message : (data as string)
}

/** Hỏi trạng thái bảng định kỳ (không cần đăng nhập). Đồng hồ chạy tiếp ở máy giữa các lần hỏi. */
export function useSbState(token: string, everyMs: number) {
  const [st, setSt] = useState<SbState | null>(null)
  const [err, setErr] = useState('')
  const fetchedAt = useRef(Date.now())
  const [, tick] = useState(0)
  const alive = useRef(true)

  const reload = useCallback(async () => {
    if (!token) return
    const { data, error } = await supabase.rpc('sb_state', { p_token: token })
    if (!alive.current) return
    if (error) return setErr('Mất kết nối, đang thử lại…')
    const d = data as { error?: string } & SbState
    if (d?.error) { setSt(null); return setErr(d.error) }
    setErr(''); fetchedAt.current = Date.now(); setSt(d)
  }, [token])

  useEffect(() => {
    alive.current = true
    void reload()
    const iv = setInterval(() => { void reload() }, everyMs)
    const t = setInterval(() => tick((n) => n + 1), 200)
    return () => { alive.current = false; clearInterval(iv); clearInterval(t) }
  }, [reload, everyMs])

  const clock = st ? (st.running ? Math.max(0, st.clock - (Date.now() - fetchedAt.current) / 1000) : st.clock) : 0
  return { st, setSt, err, reload, clock }
}

/** Logo 2 đội: chỉ tải lại khi mã logo (md5) thay đổi. */
export function useSbLogos(token: string, st: SbState | null) {
  const [logos, setLogos] = useState<{ home: string | null; away: string | null; league: string | null }>({ home: null, away: null, league: null })
  const key = st ? `${st.homeLogoV}|${st.awayLogoV}|${st.leagueLogoV ?? ''}` : ''
  useEffect(() => {
    if (!st) return
    if (!st.homeLogoV && !st.awayLogoV && !st.leagueLogoV) { setLogos({ home: null, away: null, league: null }); return }
    let live = true
    void supabase.rpc('sb_logos', { p_token: token }).then(({ data }) => {
      if (live && data) setLogos({ home: (data as any).home ?? null, away: (data as any).away ?? null, league: (data as any).league ?? null })
    })
    return () => { live = false }
  }, [token, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return logos
}

/** Màu chữ đọc được trên nền màu đội. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return l > 0.6 ? '#0b0b0c' : '#ffffff'
}
export const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

export type Panel = '' | 'compare' | 'players' | 'half' | 'full'

export async function sbPanel(token: string, panel: Panel): Promise<string> {
  const { data, error } = await supabase.rpc('sb_panel', { p_token: token, p_panel: panel })
  return error ? error.message : (data as string)
}

export interface TeamTotals { pts?: number; fgm?: number; fga?: number; tpm?: number; tpa?: number; ftm?: number; fta?: number; reb?: number; oreb?: number; ast?: number; stl?: number; blk?: number; tov?: number; pf?: number }
export interface BestPlayer { number: number; name: string; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number }
export interface Compare { home: TeamTotals; away: TeamTotals; best: { home: BestPlayer | null; away: BestPlayer | null } }

/** Số liệu so sánh 2 đội (chỉ hỏi khi bảng đang hiện). */
export function useCompare(token: string, active: boolean) {
  const [data, setData] = useState<Compare | null>(null)
  useEffect(() => {
    if (!active) return
    let live = true
    const load = async () => {
      const { data: d, error } = await supabase.rpc('sb_compare', { p_token: token })
      if (live && !error && d && !(d as { error?: string }).error) setData(d as Compare)
    }
    void load()
    const iv = setInterval(() => { void load() }, 3000)
    return () => { live = false; clearInterval(iv) }
  }, [token, active])
  return data
}

/** Tên viết tắt hiển thị: lấy từ ô "viết tắt" nếu có, không thì rút từ tên đội (tối đa 4 ký tự). */
export function abbrOf(name: string, set?: string): string {
  if (set && set.trim()) return set.trim().toUpperCase().slice(0, 6)
  const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd')
  const words = plain.split(/[^A-Za-z0-9]+/).filter(Boolean)
  const w = words.length > 1 ? words[words.length - 1] : words[0] ?? ''
  return w.toUpperCase().slice(0, 4)
}

/** Chỉ nhận tên font gồm chữ, số, khoảng trắng, gạch (khớp ràng buộc ở cơ sở dữ liệu). */
export const safeFont = (f: string | undefined) => (f && /^[A-Za-z0-9 _-]{1,60}$/.test(f) ? f : '')
