import { create } from 'zustand'
import { useMemo } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { alertDialog } from './lib/dialog'
import type { Clip, Comment, Game, GamePlayer, GameVideo, LineupEvent, Org, OrgMember, Player, Playlist, Side, SpotBox, Squad, StatEvent, TeamSide } from './types'
import { toLoginEmail, uid } from './util'

/* ---------- Dữ liệu (Supabase) ---------- */
import type { Tag } from './lib/possessions'
export type ShareRole = 'view' | 'comment' | 'edit'
/** Quyền trên một trận: 'full' = người của đơn vị (như trước), còn lại là quyền được chia sẻ. */
export type Access = 'full' | ShareRole
interface DataState {
  ready: boolean
  session: Session | null
  squads: Squad[]
  players: Player[]
  games: Game[]
  videos: GameVideo[]
  isSuper: boolean // quản trị hệ thống: xem được mọi đơn vị
  orgs: Org[]
  orgMembers: OrgMember[]
  baseLoaded: boolean
  clips: Clip[] // chỉ của trận đang mở
  comments: Comment[] // chỉ của trận đang mở
  playlists: Playlist[] // chỉ của trận đang mở
  gamePlayers: GamePlayer[] // cầu thủ 2 đội của trận đang mở
  stats: StatEvent[] // các pha thống kê của trận đang mở
  lineups: LineupEvent[] // vào / ra sân của trận đang mở
  profiles: Record<string, string>
  /** Trận được người khác chia sẻ cho tôi: gameId → quyền. */
  shares: Record<string, ShareRole>
  error: string
  init: () => void
  signIn: (login: string, password: string) => Promise<string | null>
  signUp: (login: string, password: string, name: string, joinCode?: string, recoveryEmail?: string) => Promise<string | null>
  joinOrg: (code: string) => Promise<string | null>
  regenCode: (orgId: string) => Promise<string | null>
  signOut: () => Promise<void>
  loadBase: () => Promise<void>
  loadGame: (gameId: string | null) => Promise<void>
  addSquad: (name: string, orgId: string) => string
  renameSquad: (id: string, name: string) => Promise<string | null>
  removeSquad: (id: string) => Promise<string | null>
  ensureStreamSquad: (orgId: string) => Promise<string>
  createOrg: (name: string, ownerLogin: string, plan: string, maxSquads: number | null, expiresOn: string | null) => Promise<string | null>
  updateOrg: (id: string, patch: Partial<Org>) => Promise<string | null>
  addOrgMember: (orgId: string, login: string, role: string) => Promise<string | null>
  setOrgRole: (orgId: string, userId: string, role: string) => void
  removeOrgMember: (orgId: string, userId: string) => void
  addMember: (squadId: string, email: string, role: string) => Promise<string | null>
  addPlayer: (squadId: string, number: number, name: string) => void
  addPlayers: (squadId: string, list: { number: number | null; name: string }[]) => void
  removePlayer: (id: string) => void
  editPlayer: (id: string, patch: { number: number | null; name: string }) => Promise<string | null>
  updatePlayer: (id: string, patch: { number?: number; name?: string }) => void
  addGame: (g: Omit<Game, 'id'>, videos: { label: string; youtubeId: string }[]) => { gameId: string; videoId: string }
  saveGame: (id: string, patch: { title: string; date: string; homeName: string; awayName: string }, videos: { id?: string; label: string; youtubeId: string }[]) => Promise<string | null>
  /** Chuyển trận sang tuyến khác. map: cầu thủ tuyến cũ → cầu thủ cùng tên ở tuyến mới. */
  moveGame: (id: string, squadId: string, map: Record<string, string>) => Promise<string | null>
  removeGame: (id: string) => void
  addVideo: (gameId: string, label: string, youtubeId: string) => string
  removeVideo: (id: string) => void
  renameVideo: (id: string, label: string) => void
  setVideoStart: (videoId: string, patch: { markT0?: number | null; statsT0?: number | null }) => Promise<void>
  loadVideoStarts: (gameId: string) => Promise<void>
  addClip: (gameId: string, videoId: string, start: number, end: number, side: Side) => string
  updateClip: (id: string, patch: Partial<Clip>) => void
  removeClip: (id: string) => void
  addComment: (clipId: string, text: string) => void
  updateComment: (id: string, text: string) => void
  removeComment: (id: string) => void
  addPlaylist: (gameId: string, name: string, f: Filter) => string
  renamePlaylist: (id: string, name: string) => Promise<string | null>
  removePlaylist: (id: string) => void
  setTeamNames: (gameId: string, home: string, away: string) => void
  setGameAwaySquad: (gameId: string, squadId: string | null) => void
  setJumpWinner: (gameId: string, side: TeamSide | null) => void
  spendArrow: (gameId: string, reason: string, period: number, clockS: number | null) => void
  undoArrow: (gameId: string) => void
  addGamePlayers: (gameId: string, side: TeamSide, list: { number: number; name: string; playerId?: string | null }[]) => void
  removeGamePlayer: (id: string) => void
  updateGamePlayer: (id: string, patch: { number?: number; name?: string }) => void
  addStat: (e: Omit<StatEvent, 'id' | 'createdAt'>) => string
  removeStat: (id: string) => void
  updateStat: (id: string, patch: StatPatch) => void
  setStatVideo: (id: string, videoId: string, videoT: number) => void
  setClock: (gameId: string, patch: Partial<Pick<Game, 'periodLen' | 'clockPeriod' | 'clockRemaining' | 'clockRunning' | 'clockStartedAt'>>) => void
  addLineup: (e: Omit<LineupEvent, 'id' | 'createdAt'>) => void
  removeLineup: (id: string) => void
  updateLineup: (id: string, patch: LineupPatch) => void
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Chạy một lệnh sửa / xoá có .select(): trả về câu báo lỗi, hoặc null nếu đã lưu.
 * Khi không có quyền, máy chủ không báo lỗi mà chỉ không sửa dòng nào, nên phải đếm số dòng.
 */
export async function wrote(q: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<string | null> {
  const { data, error } = await q
  if (error && !/row-level security/i.test(error.message)) return error.message
  return error || !data?.length ? 'Chưa lưu được: tài khoản này không có quyền sửa mục này. Nhờ chủ đơn vị hoặc quản lý tuyến cấp quyền.' : null
}
const pending = new Map<string, Partial<Clip>>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()
let reloadTimer: ReturnType<typeof setTimeout> | undefined
// Đếm lần sửa tình huống + số lần ghi đang bay: dùng để bỏ kết quả tải cũ, tránh đè chữ đang gõ.
let editSeq = 0
let inflight = 0
let autoJoinTried = false

export const useData = create<DataState>((set, get) => {
  const fail = (e: { message: string } | null) => {
    if (e) {
      console.error(e)
      set({ error: /row-level security/i.test(e.message)
        ? 'Tài khoản này chỉ được XEM ở tuyến đội này, không được sửa. Nhờ admin tuyến mời bạn với vai trò coach.'
        : e.message })
    }
    return !!e
  }
  const reloadSoon = () => {
    clearTimeout(reloadTimer)
    reloadTimer = setTimeout(() => {
      if (pending.size || inflight) return reloadSoon() // đang gõ dở hoặc đang ghi: chờ xong
      get().loadBase()
      get().loadGame(useUi.getState().gameId)
    }, 300)
  }

  const flushClip = async (id: string) => {
    const patch = pending.get(id)
    pending.delete(id); timers.delete(id)
    if (!patch) return
    inflight++
    try { await writeClip(id, patch) } finally { inflight--; editSeq++ }
  }
  const writeClip = async (id: string, patch: Partial<Clip>) => {
    const row: Record<string, unknown> = {}
    if (patch.start !== undefined) row.start_s = patch.start
    if (patch.end !== undefined) row.end_s = patch.end
    if (patch.side !== undefined) row.side = patch.side
    if (patch.teamWide !== undefined) row.team_wide = patch.teamWide
    if (patch.playType !== undefined) row.play_type = patch.playType
    if (patch.note !== undefined) row.note = patch.note
    if (patch.spotlight !== undefined) row.spotlight = patch.spotlight
    if (Object.keys(row).length && fail((await supabase.from('clips').update(row).eq('id', id)).error)) return
    if (patch.playerIds) {
      if (fail((await supabase.from('clip_players').delete().eq('clip_id', id)).error)) return
      if (patch.playerIds.length)
        fail((await supabase.from('clip_players').insert(patch.playerIds.map((player_id) => ({ clip_id: id, player_id })))).error)
    }
  }

  return {
    ready: false,
    session: null,
    squads: [], players: [], games: [], videos: [], isSuper: false, orgs: [], orgMembers: [], baseLoaded: false, clips: [], comments: [], playlists: [], gamePlayers: [], stats: [], lineups: [],
    profiles: {},
    shares: {},
    error: '',

    init: () => {
      supabase.auth.getSession().then(({ data }) => {
        set({ session: data.session, ready: true })
        if (data.session) get().loadBase()
      })
      supabase.auth.onAuthStateChange((_e, session) => {
        set({ session })
        if (session) get().loadBase()
        else set({ squads: [], players: [], games: [], videos: [], isSuper: false, orgs: [], orgMembers: [], baseLoaded: false, clips: [], comments: [], playlists: [] })
      })
      supabase
        .channel('gamereview')
        .on('postgres_changes', { event: '*', schema: 'public' }, reloadSoon)
        .subscribe()
    },

    signIn: async (login, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(login), password })
      return error?.message ?? null
    },
    signUp: async (login, password, name, joinCode, recoveryEmail) => {
      const code = joinCode?.trim() || undefined
      const { data, error } = await supabase.auth.signUp({
        email: toLoginEmail(login), password,
        // Lưu mã vào hồ sơ để tự vào đơn vị khi đăng nhập lần đầu (kể cả khi cần xác nhận email).
        options: { data: { name: name || login.split('@')[0], ...(code ? { join_code: code } : {}), ...(recoveryEmail?.trim() ? { recovery_email: recoveryEmail.trim() } : {}) } },
      })
      if (error) return error.message
      if (!data.session) return 'Đã gửi email xác nhận. Hãy bấm link trong email rồi đăng nhập.'
      if (code) {
        autoJoinTried = true // tránh tự vào lần nữa khi tải dữ liệu
        const err = await get().joinOrg(code)
        if (err) return `Đã tạo tài khoản, nhưng chưa vào được đơn vị: ${err}`
      }
      return null
    },
    joinOrg: async (code) => {
      const { data, error } = await supabase.rpc('join_org_by_code', { p_code: code.trim() })
      if (error) return error.message
      const msg: Record<string, string | null> = {
        ok: null,
        already: 'Tài khoản này đã thuộc một đơn vị.',
        bad_code: 'Mã đơn vị không đúng. Hãy hỏi lại chủ đơn vị.',
        too_many: 'Nhập sai quá nhiều lần. Hãy thử lại sau 1 giờ.',
        auth: 'Bạn cần đăng nhập trước.',
      }
      const res = msg[data as string] ?? 'Không vào được đơn vị.'
      if (!res) await get().loadBase()
      return res
    },
    regenCode: async (orgId) => {
      const { error } = await supabase.rpc('regen_join_code', { p_org: orgId })
      if (!error) await get().loadBase()
      return error?.message ?? null
    },
    signOut: async () => { await supabase.auth.signOut() },

    loadBase: async () => {
      const uidNow = get().session?.user.id
      // Chưa chạy supabase/share.sql thì bảng chưa có: bỏ qua, mọi thứ khác vẫn chạy.
      const sh = uidNow ? await supabase.from('game_shares').select('game_id, role').eq('user_id', uidNow) : null
      const [sq, pl, ga, pr, gv, ad, og, om] = await Promise.all([
        supabase.from('squads').select('*').order('created_at'),
        supabase.from('players').select('*'),
        supabase.from('games').select('*').order('played_on', { ascending: false }),
        supabase.from('profiles').select('*'),
        supabase.from('game_videos').select('*').order('position'),
        uidNow ? supabase.from('app_admins').select('user_id').eq('user_id', uidNow) : Promise.resolve({ data: [], error: null }),
        supabase.from('orgs').select('*').order('name'),
        supabase.from('org_members').select('*'),
      ])
      if ([sq, pl, ga, pr, gv, ad, og, om].some((r) => fail(r.error))) return
      set({
        shares: Object.fromEntries((sh?.data ?? []).map((r: any) => [r.game_id, r.role])),
        squads: (sq.data ?? []).map((r: any) => ({ id: r.id, name: r.name, orgId: r.org_id, league: r.league ?? null, jetLegacy: !!r.jet_legacy, season: r.season ?? '', coach: r.coach ?? '' })),
        orgs: (og.data ?? []).map((r: any) => ({ id: r.id, name: r.name, plan: r.plan, maxSquads: r.max_squads, expiresOn: r.expires_on, joinCode: r.join_code ?? '', jetEnabled: !!r.jet_enabled, studium: !!r.studium_enabled, areas: r.areas === 'coach' || r.areas === 'stream' ? r.areas : 'both' })),
        orgMembers: (om.data ?? []).map((r: any) => ({ orgId: r.org_id, userId: r.user_id, role: r.role })),
        baseLoaded: true,
        players: (pl.data ?? []).map((r: any) => ({ id: r.id, squadId: r.squad_id, number: r.number, name: r.name })),
        games: (ga.data ?? []).map((r: any) => ({ id: r.id, squadId: r.squad_id, title: r.title, date: r.played_on ?? '', homeName: r.home_name ?? '', awayName: r.away_name ?? '', awaySquadId: r.away_squad_id ?? null, jumpWinner: r.jump_winner ?? null, arrowLog: Array.isArray(r.arrow_log) ? r.arrow_log : [],
          periodLen: r.period_len ?? 600, clockPeriod: r.clock_period ?? 1, clockRemaining: r.clock_remaining ?? null,
          clockRunning: !!r.clock_running, clockStartedAt: r.clock_started_at ? new Date(r.clock_started_at).getTime() : null,
          startMarkedAt: r.start_marked_at ? new Date(r.start_marked_at).getTime() : null, startMarkClock: r.start_mark_clock ?? null })),
        videos: (gv.data ?? []).map((r: any) => ({ id: r.id, gameId: r.game_id, label: r.label, youtubeId: r.youtube_id, position: r.position, markT0: r.mark_t0 ?? null, statsT0: r.stats_t0 ?? null })),
        isSuper: (ad.data ?? []).length > 0,
        profiles: Object.fromEntries((pr.data ?? []).map((r: any) => [r.id, r.name])),
      })
      const st = get(), me = st.session?.user
      const pendingCode = me?.user_metadata?.join_code as string | undefined
      if (me && pendingCode && !st.isSuper && !st.orgMembers.some((m) => m.userId === me.id) && !autoJoinTried) {
        autoJoinTried = true
        const err = await get().joinOrg(pendingCode)
        if (err && !err.startsWith('Tài khoản này đã thuộc')) set({ error: err })
      }
    },

    loadGame: async (gameId) => {
      const seq0 = editSeq
      if (!gameId) return set({ clips: [], comments: [], playlists: [], gamePlayers: [], stats: [], lineups: [] })
      const { data: cl, error } = await supabase
        .from('clips').select('*, clip_players(player_id)').eq('game_id', gameId).limit(5000)
      if (fail(error)) return
      const clipIds = (cl ?? []).map((c: any) => c.id)
      const { data: cm, error: e2 } = clipIds.length
        ? await supabase.from('comments').select('*').in('clip_id', clipIds).order('created_at')
        : { data: [], error: null }
      if (fail(e2)) return
      // Giữ lại thay đổi cục bộ chưa ghi xong.
      const clips: Clip[] = (cl ?? []).map((r: any) => ({
        id: r.id, gameId: r.game_id, videoId: r.video_id ?? '', start: r.start_s, end: r.end_s, side: r.side,
        teamWide: r.team_wide, playerIds: r.clip_players.map((x: any) => x.player_id),
        playType: r.play_type ?? '', note: r.note ?? '', author: r.author ?? '', spotlight: r.spotlight ?? null,
        ...pending.get(r.id),
      }))
      const [plr, gpr, ser, ler] = await Promise.all([
        supabase.from('playlists').select('*').eq('game_id', gameId).order('created_at'),
        supabase.from('game_players').select('*').eq('game_id', gameId),
        supabase.from('stat_events').select('*').eq('game_id', gameId).order('created_at').limit(10000),
        supabase.from('lineup_events').select('*').eq('game_id', gameId).order('created_at').limit(5000),
      ])
      if (fail(plr.error) || fail(gpr.error) || fail(ser.error) || fail(ler.error)) return
      // Trong lúc tải, người dùng đang gõ / vừa ghi: kết quả này đã cũ, áp vào sẽ làm mất hoặc nhảy chữ. Tải lại sau.
      if (editSeq !== seq0 || pending.size || inflight) { reloadSoon(); return }
      const pl = plr.data
      set({
        gamePlayers: (gpr.data ?? []).map((r: any) => ({ id: r.id, gameId: r.game_id, side: r.side, number: r.number, name: r.name, playerId: r.player_id ?? null })),
        stats: (ser.data ?? []).map((r: any) => ({
          id: r.id, gameId: r.game_id, side: r.side, gamePlayerId: r.game_player_id ?? null, type: r.type, period: r.period,
          videoId: r.video_id ?? null, videoT: r.video_t ?? null, clockS: r.clock_s ?? null, viaRemote: !!r.via_remote, paint: !!r.paint, fastBreak: !!r.fast_break, openLook: !!r.open_look, drawnBy: r.drawn_by ?? null, linkedId: r.linked_id ?? null, tovKind: r.tov_kind ?? null, foulBy: r.foul_by ?? null, shotX: r.shot_x ?? null, shotY: r.shot_y ?? null, pending: !!r.pending, ftOpen: !!r.ft_open, ftCount: r.ft_count ?? null, createdAt: new Date(r.created_at).getTime(),
        })),
        lineups: (ler.data ?? []).map((r: any) => ({
          id: r.id, gameId: r.game_id, side: r.side, gamePlayerId: r.game_player_id, kind: r.kind, period: r.period, clockS: r.clock_s,
          createdAt: new Date(r.created_at).getTime(),
        })),
        playlists: (pl ?? []).map((r: any) => ({
          id: r.id, gameId: r.game_id, name: r.name, side: r.side,
          playType: r.play_type ?? '', playerIds: r.player_ids ?? [],
        })),
        clips,
        comments: (cm ?? []).map((r: any) => ({ id: r.id, clipId: r.clip_id, author: r.author ?? '', text: r.body, createdAt: new Date(r.created_at).getTime(), editedAt: r.edited_at ? new Date(r.edited_at).getTime() : null })),
      })
    },

    addSquad: (name, orgId) => {
      const id = uid()
      set((s) => ({ squads: [...s.squads, { id, name, orgId }] }))
      supabase.rpc('create_squad', { p_id: id, p_name: name, p_org: orgId }).then(({ error }) => {
        if (!error) return
        console.error(error)
        alertDialog({ title: 'Chưa tạo được tuyến đội', message: error.message })
        get().loadBase()
      })
      return id
    },
    renameSquad: async (id, name) => {
      const err = await wrote(supabase.from('squads').update({ name }).eq('id', id).select('id'))
      if (!err) set((s) => ({ squads: s.squads.map((q) => (q.id === id ? { ...q, name } : q)) }))
      return err
    },
    removeSquad: async (id) => {
      const err = await wrote(supabase.from('squads').delete().eq('id', id).select('id'))
      if (!err) set((s) => ({ squads: s.squads.filter((q) => q.id !== id), players: s.players.filter((p) => p.squadId !== id) }))
      return err
    },
    // Tuyến ẩn dành riêng cho phần Livestream: chứa các trận ghi stats của bảng tỉ số, tách khỏi mổ băng / Live Stats.
    ensureStreamSquad: async (orgId) => {
      const have = get().squads.find((q) => q.orgId === orgId && isStreamSquad(q))
      if (have) return have.id
      const id = uid()
      const { error } = await supabase.rpc('create_squad', { p_id: id, p_name: STREAM_SQUAD, p_org: orgId })
      if (error) { alertDialog({ title: 'Chưa tạo được khu ghi stats Livestream', message: error.message }); return '' }
      set((s) => ({ squads: [...s.squads, { id, name: STREAM_SQUAD, orgId }] }))
      return id
    },
    createOrg: async (name, ownerLogin, plan, maxSquads, expiresOn) => {
      const { error } = await supabase.rpc('create_org', { p_name: name, p_owner_email: ownerLogin.trim() ? toLoginEmail(ownerLogin) : '', p_plan: plan, p_max_squads: maxSquads, p_expires: expiresOn })
      if (!error) get().loadBase()
      return error?.message ?? null
    },
    updateOrg: async (id, p) => {
      const row: Record<string, unknown> = {}
      if (p.name !== undefined) row.name = p.name
      if (p.plan !== undefined) row.plan = p.plan
      if (p.maxSquads !== undefined) row.max_squads = p.maxSquads
      if (p.expiresOn !== undefined) row.expires_on = p.expiresOn
      if (p.jetEnabled !== undefined) row.jet_enabled = p.jetEnabled
      if (p.areas !== undefined) row.areas = p.areas
      if (p.studium !== undefined) row.studium_enabled = p.studium
      const { error } = await supabase.from('orgs').update(row).eq('id', id)
      if (!error) get().loadBase()
      return error?.message ?? null
    },
    addOrgMember: async (orgId, login, role) => {
      const { error } = await supabase.rpc('add_org_member', { p_org: orgId, p_email: toLoginEmail(login), p_role: role })
      if (!error) get().loadBase()
      return error?.message ?? null
    },
    setOrgRole: (orgId, userId, role) => {
      set((s) => ({ orgMembers: s.orgMembers.map((m) => (m.orgId === orgId && m.userId === userId ? { ...m, role: role as OrgMember['role'] } : m)) }))
      supabase.from('org_members').update({ role }).eq('org_id', orgId).eq('user_id', userId).then(({ error }) => { if (fail(error)) get().loadBase() })
    },
    removeOrgMember: (orgId, userId) => {
      set((s) => ({ orgMembers: s.orgMembers.filter((m) => !(m.orgId === orgId && m.userId === userId)) }))
      supabase.from('org_members').delete().eq('org_id', orgId).eq('user_id', userId).then(({ error }) => { if (fail(error)) get().loadBase() })
    },
    addMember: async (squadId, email, role) => {
      const { error } = await supabase.rpc('add_member', { p_squad: squadId, p_email: email, p_role: role })
      return error?.message ?? null
    },
    addPlayer: (squadId, number, name) => {
      const id = uid()
      set((s) => ({ players: [...s.players, { id, squadId, number, name }] }))
      supabase.from('players').insert({ id, squad_id: squadId, number, name }).then(({ error }) => { if (fail(error)) get().loadBase() })
    },
    addPlayers: (squadId, list) => {
      const rows = list.map((p) => ({ id: uid(), squadId, number: p.number, name: p.name }))
      set((s) => ({ players: [...s.players, ...rows] }))
      supabase.from('players').insert(rows.map((r) => ({ id: r.id, squad_id: squadId, number: r.number, name: r.name })))
        .then(({ error }) => { if (fail(error)) get().loadBase() })
    },
    updatePlayer: (id, patch) => {
      set((s) => ({ players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
      supabase.from('players').update(patch).eq('id', id).then(({ error }) => { if (fail(error)) get().loadBase() })
    },
    // Sửa cầu thủ của tuyến. Tên mới áp dụng cho cả các trận đã có cầu thủ này; số áo từng trận giữ nguyên.
    editPlayer: async (id, p) => {
      const old = get().players.find((x) => x.id === id)
      const err = await wrote(supabase.from('players').update(p).eq('id', id).select('id'))
      if (err) return err
      set((s) => ({ players: s.players.map((x) => (x.id === id ? { ...x, ...p } : x)) }))
      if (old?.name === p.name) return null
      const { error } = await supabase.from('game_players').update({ name: p.name }).eq('player_id', id)
      if (error) return `Đã đổi tên trong tuyến, nhưng chưa đổi được trong các trận: ${error.message}`
      set((s) => ({ gamePlayers: s.gamePlayers.map((g) => (g.playerId === id ? { ...g, name: p.name } : g)) }))
      return null
    },
    removePlayer: (id) => {
      set((s) => ({
        players: s.players.filter((p) => p.id !== id),
        clips: s.clips.map((c) => ({ ...c, playerIds: c.playerIds.filter((x) => x !== id) })),
      }))
      supabase.from('players').delete().eq('id', id).then(({ error }) => fail(error))
    },
    addGame: (g, vids) => {
      const id = uid()
      const rows: GameVideo[] = vids.map((v, i) => ({ id: uid(), gameId: id, label: v.label, youtubeId: v.youtubeId, position: i + 1 }))
      set((s) => ({ games: [...s.games, { ...g, id }], videos: [...s.videos, ...rows] }))
      supabase.from('games').insert({
        id, squad_id: g.squadId, title: g.title, played_on: g.date || null,
        ...(g.homeName !== undefined ? { home_name: g.homeName } : {}), ...(g.awayName !== undefined ? { away_name: g.awayName } : {}),
      })
        .then(async ({ error }) => {
          if (fail(error)) return get().loadBase()
          if (!rows.length) return
          const r2 = await supabase.from('game_videos').insert(rows.map((v) => ({ id: v.id, game_id: id, label: v.label, youtube_id: v.youtubeId, position: v.position })))
          if (fail(r2.error)) get().loadBase()
        })
      return { gameId: id, videoId: rows[0]?.id ?? '' }
    },
    addVideo: (gameId, label, youtubeId) => {
      const id = uid()
      const position = Math.max(0, ...get().videos.filter((v) => v.gameId === gameId).map((v) => v.position)) + 1
      set((s) => ({ videos: [...s.videos, { id, gameId, label, youtubeId, position }] }))
      supabase.from('game_videos').insert({ id, game_id: gameId, label, youtube_id: youtubeId, position })
        .then(({ error }) => { if (fail(error)) get().loadBase() })
      return id
    },
    removeVideo: (id) => {
      set((s) => ({ videos: s.videos.filter((v) => v.id !== id), clips: s.clips.filter((c) => c.videoId !== id) }))
      supabase.from('game_videos').delete().eq('id', id).then(({ error }) => fail(error))
    },
    renameVideo: (id, label) => {
      set((s) => ({ videos: s.videos.map((v) => (v.id === id ? { ...v, label } : v)) }))
      supabase.from('game_videos').update({ label }).eq('id', id).then(({ error }) => fail(error))
    },
    // Sửa thông tin trận và danh sách video (đúng thứ tự). Video giữ nguyên id nên các tình huống không mất.
    saveGame: async (id, p, list) => {
      const err = await wrote(supabase.from('games').update({ title: p.title, played_on: p.date || null, home_name: p.homeName, away_name: p.awayName }).eq('id', id).select('id'))
      if (err) return err
      const old = get().videos.filter((v) => v.gameId === id)
      // Đổi link thì mốc "hiệp bắt đầu" trên video cũ không còn đúng: bỏ để chọn lại.
      const next: GameVideo[] = list.map((v, i) => {
        const o = old.find((x) => x.id === v.id)
        return { id: v.id ?? uid(), gameId: id, label: v.label, youtubeId: v.youtubeId, position: i + 1, statsT0: o?.statsT0 ?? null, markT0: o && o.youtubeId === v.youtubeId ? o.markT0 ?? null : null }
      })
      const row = (v: GameVideo) => ({ label: v.label, youtube_id: v.youtubeId, position: v.position })
      const gone = old.filter((o) => !next.some((v) => v.id === o.id)).map((o) => o.id)
      const changed = next.filter((v) => { const o = old.find((x) => x.id === v.id); return o && (o.label !== v.label || o.youtubeId !== v.youtubeId || o.position !== v.position) })
      const added = next.filter((v) => !old.some((o) => o.id === v.id))
      const res = await Promise.all([
        ...changed.map((v) => wrote(supabase.from('game_videos').update({ ...row(v), ...(v.markT0 == null && old.find((o) => o.id === v.id)?.markT0 != null ? { mark_t0: null } : {}) }).eq('id', v.id).select('id'))),
        ...(gone.length ? [wrote(supabase.from('game_videos').delete().in('id', gone).select('id'))] : []),
        ...(added.length ? [wrote(supabase.from('game_videos').insert(added.map((v) => ({ id: v.id, game_id: id, ...row(v) }))).select('id'))] : []),
      ])
      const bad = res.find((x) => x)
      if (bad) { void get().loadBase(); return bad }
      set((s) => ({
        games: s.games.map((g) => (g.id === id ? { ...g, ...p } : g)),
        videos: [...s.videos.filter((v) => v.gameId !== id), ...next],
        clips: s.clips.filter((c) => !gone.includes(c.videoId)),
      }))
      return null
    },
    setVideoStart: async (videoId, patch) => {
      set((s) => ({ videos: s.videos.map((v) => (v.id === videoId ? { ...v, ...patch } : v)) }))
      const row: Record<string, unknown> = {}
      if (patch.markT0 !== undefined) row.mark_t0 = patch.markT0
      if (patch.statsT0 !== undefined) row.stats_t0 = patch.statsT0
      const err = await wrote(supabase.from('game_videos').update(row).eq('id', videoId).select('id'))
      if (err) set({ error: /mark_t0|stats_t0/.test(err) ? 'Mốc đầu hiệp chưa lưu được (tải lại trang sẽ mất): hãy chạy file supabase/open.sql trong Supabase.' : err })
    },
    // Lấy lại mốc đầu hiệp (người bấm stats có thể vừa đặt ở máy khác).
    loadVideoStarts: async (gameId) => {
      const { data, error } = await supabase.from('game_videos').select('id, mark_t0, stats_t0').eq('game_id', gameId)
      if (error || !data) return
      const at = new Map(data.map((r: any) => [r.id, r]))
      set((s) => ({ videos: s.videos.map((v) => { const r = at.get(v.id) as any; return r ? { ...v, markT0: r.mark_t0 ?? null, statsT0: r.stats_t0 ?? null } : v }) }))
    },
    moveGame: async (id, squadId, map) => {
      const err = await wrote(supabase.from('games').update({ squad_id: squadId }).eq('id', id).select('id'))
      if (err) return err
      set((s) => ({ games: s.games.map((g) => (g.id === id ? { ...g, squadId } : g)) }))
      const olds = Object.keys(map)
      let bad = ''
      const note = (e: { message: string } | null) => { if (e) bad = e.message }
      if (olds.length) {
        const [cl, pl] = await Promise.all([
          supabase.from('clips').select('id, clip_players(player_id)').eq('game_id', id).limit(5000),
          supabase.from('playlists').select('id, player_ids').eq('game_id', id),
        ])
        note(cl.error); note(pl.error)
        const clips = (cl.data ?? []) as { id: string; clip_players: { player_id: string }[] }[]
        // Ghi liên kết mới trước rồi mới gỡ liên kết cũ, lỗi giữa chừng cũng không mất cầu thủ đã gắn.
        const add = clips.flatMap((c) => {
          const have = new Set(c.clip_players.map((x) => x.player_id))
          return [...new Set([...have].filter((p) => map[p] && !have.has(map[p])).map((p) => map[p]))].map((player_id) => ({ clip_id: c.id, player_id }))
        })
        if (add.length) note((await supabase.from('clip_players').insert(add)).error)
        if (!bad) {
          for (const old of olds) {
            const ids = clips.filter((c) => c.clip_players.some((x) => x.player_id === old)).map((c) => c.id)
            if (ids.length) note((await supabase.from('clip_players').delete().eq('player_id', old).in('clip_id', ids)).error)
            note((await supabase.from('game_players').update({ player_id: map[old] }).eq('game_id', id).eq('player_id', old)).error)
          }
          for (const p of (pl.data ?? []) as { id: string; player_ids: string[] | null }[]) {
            const ids = p.player_ids ?? []
            if (ids.some((x) => map[x])) note((await supabase.from('playlists').update({ player_ids: [...new Set(ids.map((x) => map[x] ?? x))] }).eq('id', p.id)).error)
          }
        }
      }
      if (useUi.getState().gameId === id) await get().loadGame(id)
      return bad ? `Đã chuyển trận, nhưng chưa chuyển được hết cầu thủ đã gắn: ${bad}` : null
    },
    removeGame: (id) => {
      set((s) => ({ games: s.games.filter((g) => g.id !== id), videos: s.videos.filter((v) => v.gameId !== id), clips: s.clips.filter((c) => c.gameId !== id) }))
      supabase.from('games').delete().eq('id', id).then(({ error }) => fail(error))
    },
    addClip: (gameId, videoId, start, end, side) => {
      const id = uid()
      const clip: Clip = {
        id, gameId, videoId, side,
        start: Math.max(0, start), end: Math.max(start + 1, end),
        teamWide: false, playerIds: [], playType: '', note: '',
        author: get().session?.user.id ?? '',
      }
      set((s) => ({ clips: [...s.clips, clip] }))
      supabase.from('clips').insert({
        id, game_id: gameId, video_id: videoId, side, start_s: clip.start, end_s: clip.end,
      }).then(({ error }) => { if (fail(error)) get().loadGame(gameId) })
      return id
    },
    updateClip: (id, patch) => {
      editSeq++
      set((s) => ({ clips: s.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) }))
      pending.set(id, { ...pending.get(id), ...patch })
      clearTimeout(timers.get(id))
      timers.set(id, setTimeout(() => flushClip(id), 400))
    },
    removeClip: (id) => {
      pending.delete(id); clearTimeout(timers.get(id)); timers.delete(id)
      set((s) => ({ clips: s.clips.filter((c) => c.id !== id), comments: s.comments.filter((c) => c.clipId !== id) }))
      supabase.from('clips').delete().eq('id', id).then(({ error }) => fail(error))
    },
    addPlaylist: (gameId, name, f) => {
      const id = uid()
      const row: Playlist = { id, gameId, name, side: f.side, playType: f.playType, playerIds: f.playerIds }
      set((s) => ({ playlists: [...s.playlists, row] }))
      supabase.from('playlists').insert({
        id, game_id: gameId, name, side: f.side, play_type: f.playType, player_ids: f.playerIds,
      }).then(({ error }) => { if (fail(error)) get().loadGame(gameId) })
      return id
    },
    setTeamNames: (gameId, home, away) => {
      set((s) => ({ games: s.games.map((g) => (g.id === gameId ? { ...g, homeName: home, awayName: away } : g)) }))
      supabase.from('games').update({ home_name: home, away_name: away }).eq('id', gameId).then(({ error }) => fail(error))
    },
    // Nhảy bóng: đội thắng nhảy bóng. Mũi tên bóng luân phiên ban đầu thuộc đội còn lại. Đổi người thắng thì xoá nhật ký dùng mũi tên.
    setJumpWinner: (gameId, side) => {
      set((s) => ({ games: s.games.map((g) => (g.id === gameId ? { ...g, jumpWinner: side, arrowLog: [] } : g)) }))
      supabase.from('games').update({ jump_winner: side, arrow_log: [] }).eq('id', gameId).then(({ error }) => fail(error))
    },
    // Dùng mũi tên: đội đang giữ mũi tên được giao bóng, rồi mũi tên đổi hướng.
    spendArrow: (gameId, reason, period, clockS) => {
      const g = get().games.find((x) => x.id === gameId)
      if (!g?.jumpWinner) return
      const log = g.arrowLog ?? []
      const side: TeamSide = arrowHolder(g.jumpWinner, log.length)
      const next = [...log, { side, period, clockS, reason, at: Date.now() }]
      set((s) => ({ games: s.games.map((x) => (x.id === gameId ? { ...x, arrowLog: next } : x)) }))
      supabase.from('games').update({ arrow_log: next }).eq('id', gameId).then(({ error }) => fail(error))
    },
    undoArrow: (gameId) => {
      const g = get().games.find((x) => x.id === gameId)
      const log = g?.arrowLog ?? []
      if (!log.length) return
      const next = log.slice(0, -1)
      set((s) => ({ games: s.games.map((x) => (x.id === gameId ? { ...x, arrowLog: next } : x)) }))
      supabase.from('games').update({ arrow_log: next }).eq('id', gameId).then(({ error }) => fail(error))
    },
    setGameAwaySquad: (gameId, squadId) => {
      set((s) => ({ games: s.games.map((g) => (g.id === gameId ? { ...g, awaySquadId: squadId } : g)) }))
      supabase.from('games').update({ away_squad_id: squadId }).eq('id', gameId).then(({ error }) => fail(error))
    },
    addGamePlayers: (gameId, side, list) => {
      const rows: GamePlayer[] = list.map((p) => ({ id: uid(), gameId, side, number: p.number, name: p.name, playerId: p.playerId ?? null }))
      set((s) => ({ gamePlayers: [...s.gamePlayers, ...rows] }))
      supabase.from('game_players').insert(rows.map((r) => ({ id: r.id, game_id: gameId, side, number: r.number, name: r.name, player_id: r.playerId })))
        .then(({ error }) => { if (fail(error)) get().loadGame(gameId) })
    },
    updateGamePlayer: (id, p) => {
      set((s) => ({ gamePlayers: s.gamePlayers.map((x) => (x.id === id ? { ...x, ...p } : x)) }))
      supabase.from('game_players').update(p).eq('id', id).then(({ error }) => { if (fail(error)) get().loadGame(useUi.getState().gameId) })
    },
    removeGamePlayer: (id) => {
      set((s) => ({ gamePlayers: s.gamePlayers.filter((p) => p.id !== id), stats: s.stats.filter((e) => e.gamePlayerId !== id), lineups: s.lineups.filter((e) => e.gamePlayerId !== id) }))
      supabase.from('game_players').delete().eq('id', id).then(({ error }) => fail(error))
    },
    addStat: (e) => {
      const id = uid()
      set((s) => ({ stats: [...s.stats, { ...e, id, createdAt: Date.now() }] }))
      // Chỉ gửi các cột mở rộng khi thật sự có giá trị: pha thường vẫn lưu được kể cả khi chưa chạy lại schema mới nhất.
      const row: Record<string, unknown> = {
        id, game_id: e.gameId, side: e.side, game_player_id: e.gamePlayerId, type: e.type, period: e.period,
        video_id: e.videoId, video_t: e.videoT, clock_s: e.clockS ?? null,
      }
      if (e.paint) row.paint = true
      if (e.fastBreak) row.fast_break = true
      if (e.openLook) row.open_look = true
      if (e.drawnBy) row.drawn_by = e.drawnBy
      if (e.linkedId) row.linked_id = e.linkedId
      if (e.tovKind) row.tov_kind = e.tovKind
      if (e.foulBy) row.foul_by = e.foulBy
      if (e.shotX != null) row.shot_x = e.shotX
      if (e.shotY != null) row.shot_y = e.shotY
      if (e.pending) row.pending = true
      if (e.ftOpen) row.ft_open = true
      if (e.ftCount != null) row.ft_count = e.ftCount
      supabase.from('stat_events').insert(row).then(async ({ error }) => {
        // Chưa chạy supabase/open.sql: vẫn lưu pha, chỉ bỏ cờ Open.
        if (error && row.open_look && /open_look/.test(error.message)) {
          delete row.open_look
          const again = await supabase.from('stat_events').insert(row)
          if (!fail(again.error)) return set({ error: 'Đã lưu pha, nhưng chưa lưu được dấu Open: hãy chạy file supabase/open.sql trong Supabase.' })
        } else if (!fail(error)) return
        get().loadGame(e.gameId)
      })
      return id
    },
    setClock: (gameId, p) => {
      set((s) => ({ games: s.games.map((g) => (g.id === gameId ? { ...g, ...p } : g)) }))
      const row: Record<string, unknown> = {}
      if (p.periodLen !== undefined) row.period_len = p.periodLen
      if (p.clockPeriod !== undefined) row.clock_period = p.clockPeriod
      if (p.clockRemaining !== undefined) row.clock_remaining = p.clockRemaining
      if (p.clockRunning !== undefined) row.clock_running = p.clockRunning
      if (p.clockStartedAt !== undefined) row.clock_started_at = p.clockStartedAt ? new Date(p.clockStartedAt).toISOString() : null
      supabase.from('games').update(row).eq('id', gameId).then(({ error }) => fail(error))
    },
    addLineup: (e) => {
      const id = uid()
      set((s) => ({ lineups: [...s.lineups, { ...e, id, createdAt: Date.now() }] }))
      supabase.from('lineup_events').insert({ id, game_id: e.gameId, side: e.side, game_player_id: e.gamePlayerId, kind: e.kind, period: e.period, clock_s: e.clockS })
        .then(({ error }) => { if (fail(error)) get().loadGame(e.gameId) })
    },
    updateLineup: (id, patch) => {
      set((s) => ({ lineups: s.lineups.map((e) => (e.id === id ? { ...e, ...patch } : e)) }))
      const row: Record<string, unknown> = {}
      if (patch.gamePlayerId !== undefined) row.game_player_id = patch.gamePlayerId
      if (patch.side !== undefined) row.side = patch.side
      if (patch.kind !== undefined) row.kind = patch.kind
      if (patch.period !== undefined) row.period = patch.period
      if (patch.clockS !== undefined) row.clock_s = patch.clockS
      editSeq++; inflight++
      supabase.from('lineup_events').update(row).eq('id', id).then(({ error }) => {
        inflight--; editSeq++
        if (fail(error)) get().loadGame(useUi.getState().gameId)
      })
    },
    removeLineup: (id) => {
      set((s) => ({ lineups: s.lineups.filter((e) => e.id !== id) }))
      supabase.from('lineup_events').delete().eq('id', id).then(({ error }) => fail(error))
    },
    setStatVideo: (id, videoId, videoT) => {
      set((s) => ({ stats: s.stats.map((e) => (e.id === id ? { ...e, videoId, videoT } : e)) }))
      supabase.from('stat_events').update({ video_id: videoId, video_t: videoT }).eq('id', id).then(({ error }) => fail(error))
    },
    updateStat: (id, patch) => {
      set((s) => ({ stats: s.stats.map((e) => (e.id === id ? { ...e, ...patch } : e)) }))
      const row: Record<string, unknown> = {}
      if (patch.drawnBy !== undefined) row.drawn_by = patch.drawnBy
      if (patch.linkedId !== undefined) row.linked_id = patch.linkedId
      if (patch.tovKind !== undefined) row.tov_kind = patch.tovKind
      if (patch.foulBy !== undefined) row.foul_by = patch.foulBy
      if (patch.gamePlayerId !== undefined) row.game_player_id = patch.gamePlayerId
      if (patch.side !== undefined) row.side = patch.side
      if (patch.type !== undefined) row.type = patch.type
      if (patch.paint !== undefined) row.paint = patch.paint
      if (patch.fastBreak !== undefined) row.fast_break = patch.fastBreak
      if (patch.openLook !== undefined) row.open_look = patch.openLook
      if (patch.shotX !== undefined) row.shot_x = patch.shotX
      if (patch.shotY !== undefined) row.shot_y = patch.shotY
      if (patch.pending !== undefined) row.pending = patch.pending
      if (patch.ftOpen !== undefined) row.ft_open = patch.ftOpen
      if (patch.ftCount !== undefined) row.ft_count = patch.ftCount
      if (patch.clockS !== undefined) row.clock_s = patch.clockS
      if (patch.period !== undefined) row.period = patch.period
      // Trong lúc đang ghi sửa, bỏ qua kết quả tải lại cũ để không làm chữ / số nhảy về giá trị trước.
      editSeq++; inflight++
      supabase.from('stat_events').update(row).eq('id', id).then(({ error }) => {
        inflight--; editSeq++
        if (fail(error)) get().loadGame(useUi.getState().gameId)
      })
    },
    removeStat: (id) => {
      set((s) => ({ stats: s.stats.filter((e) => e.id !== id) }))
      supabase.from('stat_events').delete().eq('id', id).then(({ error }) => fail(error))
    },
    removePlaylist: (id) => {
      set((s) => ({ playlists: s.playlists.filter((p) => p.id !== id) }))
      supabase.from('playlists').delete().eq('id', id).then(({ error }) => fail(error))
    },
    renamePlaylist: async (id, name) => {
      const err = await wrote(supabase.from('playlists').update({ name }).eq('id', id).select('id'))
      if (!err) set((s) => ({ playlists: s.playlists.map((p) => (p.id === id ? { ...p, name } : p)) }))
      return err
    },
    updateComment: (id, text) => {
      const at = Date.now()
      set((s) => ({ comments: s.comments.map((c) => (c.id === id ? { ...c, text, editedAt: at } : c)) }))
      supabase.from('comments').update({ body: text, edited_at: new Date(at).toISOString() }).eq('id', id)
        .then(({ error }) => { if (fail(error)) get().loadGame(useUi.getState().gameId) })
    },
    removeComment: (id) => {
      set((s) => ({ comments: s.comments.filter((c) => c.id !== id) }))
      supabase.from('comments').delete().eq('id', id).then(({ error }) => { if (fail(error)) get().loadGame(useUi.getState().gameId) })
    },
    addComment: (clipId, text) => {
      const id = uid()
      const author = get().session?.user.id ?? ''
      set((s) => ({ comments: [...s.comments, { id, clipId, author, text, createdAt: Date.now() }] }))
      supabase.from('comments').insert({ id, clip_id: clipId, body: text, author })
        .then(({ error }) => { if (fail(error)) get().loadGame(useUi.getState().gameId) })
    },
  }
})

/* ---------- Trạng thái giao diện (không lưu) ---------- */
export type Corner = 'tl' | 'tr' | 'bl' | 'br'
/**
 * hold: số giây dừng hình ở khung đầu của tình huống để hiện ĐẦY ĐỦ lời nhận xét trước khi chạy (0 = không dừng, -1 = tự tính theo độ dài chữ).
 * after: khi tình huống đang chạy, thẻ nhận xét ở góc: thu gọn (chỉ tên người, loại), giữ nguyên lời nhận xét, hoặc ẩn.
 */
export interface Caption { on: boolean; pos: Corner; hold: number; after: 'compact' | 'full' | 'hide' }
function loadCaption(): Caption {
  const d: Caption = { on: true, pos: 'bl', hold: 3, after: 'compact' }
  try {
    const c = JSON.parse(localStorage.getItem('gr-caption') ?? '')
    if (c && typeof c.on === 'boolean' && ['tl', 'tr', 'bl', 'br'].includes(c.pos)) {
      return { ...d, on: c.on, pos: c.pos, hold: typeof c.hold === 'number' ? c.hold : d.hold, after: ['compact', 'full', 'hide'].includes(c.after) ? c.after : d.after }
    }
  } catch { /* chưa lưu hoặc trình duyệt chặn */ }
  return d
}
/** Số giây dừng để đọc lời nhận xét của một tình huống (0 nếu không có lời nhận xét hoặc đã tắt). */
export function introSeconds(c: { note: string }, cap: Caption): number {
  if (!cap.on || cap.hold === 0 || !c.note.trim()) return 0
  if (cap.hold < 0) return Math.min(15, Math.max(3, 3 + c.note.trim().length / 60))
  return cap.hold
}
export function setCaption(c: Caption) {
  useUi.getState().set({ caption: c })
  try { localStorage.setItem('gr-caption', JSON.stringify(c)) } catch { /* bỏ qua */ }
}
export interface RecState {
  phase: 'recording' | 'waiting' | 'hidden' | 'done' | 'error'
  index: number // đoạn đang ghi (bắt đầu từ 1)
  total: number
  remain: number // số giây còn phải ghi (ước tính)
  msg: string
  url?: string
  size?: number
  ext?: string
  title?: string
}
export interface Filter { side: Side | null; playerIds: string[]; playType: string }
interface UiState {
  orgId: string // đơn vị đang xem (quản trị hệ thống chọn được)
  squadId: string
  gameId: string | null
  videoId: string | null // video (hiệp) đang xem
  clipId: string | null
  filter: Filter
  clipSource: 'marks' | 'stats' // danh sách tình huống đang xem: đã đánh dấu hay gợi ý từ Live Stats
  sugTag: Tag | null // lọc kết quả của gợi ý
  ourSide: TeamSide | null // đội vừa được chọn là "đội mình" (mỗi trận nhớ riêng)
  pre: number
  post: number
  time: number
  duration: number
  playing: boolean
  playlist: boolean
  playlistId: string
  inPoint: number | null // điểm Vào (phím I) đang chờ điểm Ra
  spotEdit: { clipId: string; t: number; hold: number; boxes: SpotBox[] } | null // đang vẽ khung khoanh
  spotHold: { boxes: SpotBox[]; frame: string | null } | null // đang dừng hình tại điểm khoanh
  captionHold: { clipId: string } | null // đang dừng ở khung đầu để hiện đầy đủ lời nhận xét
  spotPreview: string | null // clipId đang xem thử khoanh
  lastSide: Side
  pending: { t: number; play: boolean } | null // tua tới đây sau khi video mới tải xong
  overview: boolean // màn hình tổng quan trận đấu
  editGameId: string | null // trận đang mở cửa sổ sửa thông tin
  shareGameId: string | null // trận đang mở cửa sổ chia sẻ
  autoNext: boolean // hết hiệp tự sang hiệp sau
  toast: string // thông báo xanh ngắn (tự ẩn)
  caption: Caption // thẻ nhận xét trên video khi quay / phát playlist
  rec: RecState | null // trạng thái quay màn hình
  theater: boolean // chế độ xem rộng: ẩn Timeline và danh sách tình huống để khung video to hơn (nhớ lại giữa các lần mở)
  exportOpen: boolean // cửa sổ "Tải video" (chế độ quay màn hình) đang mở: mổ băng tự phóng to khung video
  set: (p: Partial<UiState>) => void
}
export const useUi = create<UiState>((set) => ({
  orgId: '',
  squadId: '',
  gameId: null,
  videoId: null,
  clipId: null,
  filter: { side: null, playerIds: [], playType: '' },
  clipSource: 'marks',
  sugTag: null,
  ourSide: null,
  pre: 5,
  post: 8,
  time: 0,
  duration: 0,
  playing: false,
  playlist: false,
  playlistId: '',
  inPoint: null,
  spotEdit: null,
  spotHold: null,
  captionHold: null,
  spotPreview: null,
  lastSide: 'ATK',
  pending: null,
  overview: false,
  editGameId: null,
  shareGameId: null,
  autoNext: true,
  toast: '',
  caption: loadCaption(),
  rec: null,
  exportOpen: false,
  theater: (() => { try { return localStorage.getItem('gr-theater') === '1' } catch { return false } })(),
  set: (p) => set(p),
}))

export function matches(c: Clip, f: Filter): boolean {
  if (f.side && c.side !== f.side) return false
  if (f.playType && c.playType !== f.playType) return false
  if (f.playerIds.length && !f.playerIds.some((id) => c.playerIds.includes(id))) return false
  return true
}

/** Video theo thứ tự hiệp của một trận. */
export function videosOf(gameId: string | null): GameVideo[] {
  if (!gameId) return []
  return useData.getState().videos.filter((v) => v.gameId === gameId).sort((a, b) => a.position - b.position)
}

/** Mở một trận: chọn video đầu tiên và xoá trạng thái của trận cũ. */
export function selectGame(gameId: string | null) {
  useUi.getState().set({
    gameId, videoId: videosOf(gameId)[0]?.id ?? null, clipId: null,
    inPoint: null, playlist: false, playlistId: '', pending: null, clipSource: 'marks', sugTag: null,
  })
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
/** Thông báo ngắn ở cuối màn hình, tự ẩn sau 2,5 giây. */
export function toast(msg: string) {
  useUi.getState().set({ toast: msg })
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => useUi.getState().set({ toast: '' }), 2500)
}

/** Vai trò của tôi trong đơn vị (owner / coach / viewer), hoặc null. */
export function myOrgRole(orgId: string): OrgMember['role'] | null {
  const d = useData.getState()
  const me = d.session?.user.id
  return d.orgMembers.find((m) => m.orgId === orgId && m.userId === me)?.role ?? null
}
export function orgExpired(o: Org | undefined): boolean {
  return !!o?.expiresOn && o.expiresOn < new Date().toISOString().slice(0, 10)
}

/** Các trường của một lần vào / ra sân có thể sửa. */
export type LineupPatch = Partial<Pick<LineupEvent, 'gamePlayerId' | 'side' | 'kind' | 'period' | 'clockS'>>
/** Các trường của một pha có thể sửa sau khi ghi. */
export type StatPatch = Partial<Pick<StatEvent, 'gamePlayerId' | 'side' | 'type' | 'paint' | 'fastBreak' | 'openLook' | 'drawnBy' | 'linkedId' | 'tovKind' | 'foulBy' | 'shotX' | 'shotY' | 'pending' | 'ftOpen' | 'ftCount' | 'clockS' | 'period'>>

/** Đội đang giữ mũi tên bóng luân phiên: ban đầu là đội THUA nhảy bóng, mỗi lần dùng thì đổi hướng. */
export const arrowHolder = (winner: TeamSide, used: number): TeamSide => ((used % 2 === 0) === (winner === 'home') ? 'away' : 'home')

/* ---------- Khu Livestream (bảng tỉ số + stats riêng) tách khỏi mổ băng / Live Stats ---------- */
export const STREAM_SQUAD = '[Livestream] Ghi stats'
export const isStreamSquad = (s: { name: string } | undefined): boolean => !!s && s.name === STREAM_SQUAD

/* ---------- Giải JET tách riêng khỏi tuyến đội / trận thường ---------- */
/** Tuyến thuộc Giải JET: đội giải (có league) hoặc tuyến cũ có chữ "JET" trong tên. */
export const isJetSquad = (s: { name: string; league?: string | null } | undefined): boolean => !!s && !isStreamSquad(s) && (!!s.league || /jet/i.test(s.name))
/** Trận thuộc Giải JET: nằm trong tuyến JET hoặc có chữ "JET" trong tên trận. */
export function isJetGame(g: { squadId: string; title: string }, squads: { id: string; name: string; league?: string | null }[]): boolean {
  const sq = squads.find((s) => s.id === g.squadId)
  if (isStreamSquad(sq)) return false
  return /jet/i.test(g.title) || isJetSquad(sq)
}

/* ---------- Trận được chia sẻ ---------- */
/** Tuyến của đơn vị khác (chỉ thấy được nhờ chia sẻ). */
export function foreignSquad(squadId: string): boolean {
  const d = useData.getState()
  if (d.isSuper) return false
  const sq = d.squads.find((s) => s.id === squadId)
  const me = d.session?.user.id
  return !!sq && !d.orgMembers.some((m) => m.userId === me && m.orgId === sq.orgId)
}
export function accessOf(gameId: string | null): Access {
  const d = useData.getState()
  const g = d.games.find((x) => x.id === gameId)
  return g && foreignSquad(g.squadId) ? d.shares[g.id] ?? 'view' : 'full'
}
/** Quyền trên trận đang mở. canEdit: đánh dấu, ghi stats, sửa. */
export function useAccess() {
  const gameId = useUi((s) => s.gameId)
  useData((s) => s.shares); useData((s) => s.games); useData((s) => s.squads)
  const access = accessOf(gameId)
  return { access, canEdit: access === 'full' || access === 'edit', canComment: access !== 'view' }
}

/* ---------- Số áo theo trận ---------- */
/** Số áo của cầu thủ (tuyến) trong trận đang mở: theo danh sách trận nếu đã đặt, không thì số mặc định của tuyến. */
export function numberIn(p: Player, gps: GamePlayer[]): number | null {
  return gps.find((g) => g.playerId === p.id)?.number ?? p.number
}
/** Cầu thủ của tuyến, số áo đã đổi theo trận đang mở (baseNumber = số mặc định). */
export function useSquadPlayers(squadId: string): (Player & { baseNumber: number | null })[] {
  const players = useData((s) => s.players)
  const gps = useData((s) => s.gamePlayers)
  return useMemo(() => players.filter((p) => p.squadId === squadId)
    .map((p) => ({ ...p, number: numberIn(p, gps), baseNumber: p.number }))
    .sort((a, b) => (a.number ?? 999) - (b.number ?? 999)), [players, gps, squadId])
}
/** "#số tên" theo số áo của trận đang mở. */
export function playerLabel(id: string): string | undefined {
  const d = useData.getState()
  const p = d.players.find((x) => x.id === id)
  if (!p) return undefined
  const n = numberIn(p, d.gamePlayers)
  return n == null ? p.name : `#${n} ${p.name}`
}
