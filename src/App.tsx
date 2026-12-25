import { dialogOpen } from './lib/dialog'
import { useShallow } from 'zustand/react/shallow'
import { Logo } from './components/Logo'
import { useEffect, useRef, useState } from 'react'
import { useData, useUi, selectGame, myOrgRole, orgExpired, isJetSquad, isStreamSquad, foreignSquad, accessOf, useAccess } from './store'
import { ProfileModal } from './components/Profile'
import { supabase } from './supabase'
import { OrgAdminModal, OrgMembersModal } from './components/Orgs'
import { playClip, cancelIntro, toggleFullscreen, toggleTheater } from './nav'
import { yt } from './youtube'
import { Library } from './components/Library'
import { Roster } from './components/Roster'
import { PlayerPanel } from './components/PlayerPanel'
import { Timeline } from './components/Timeline'
import { MarkPanel, markNow, markIn, markOut, removeClipAsk, setSelectedIn, setSelectedOut } from './components/MarkPanel'
import { ClipList, useFilteredClips } from './components/ClipList'
import { Comments } from './components/Comments'
import { StatsPage } from './components/StatsPage'
import { Login } from './components/Login'
import { Overview } from './components/Overview'
import { GameEditHost } from './components/GameEdit'
import { ShareHost } from './components/Share'
import { ScoreboardPage } from './components/ScoreboardPage'
import { JetPage } from './components/JetPage'
import { RecordHud } from './components/RecordHud'
import { SpotlightRunner } from './components/Spotlight'
import { Gutter, SplitV } from './components/Gutter'
import { useLayout, clamp } from './layout'

function Hotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen() || document.querySelector('.modal-back')) return // đang mở cửa sổ khác: phím tắt mổ băng tạm nghỉ
      const t = e.target as HTMLElement
      const typing = t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable ||
        (t.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'range', 'file'].includes((t as HTMLInputElement).type))
      if (typing) {
        if (e.key === 'Escape') t.blur() // Esc: thoát ô nhập để dùng phím tắt
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      const access = accessOf(useUi.getState().gameId)
      if (access !== 'full' && access !== 'edit' && ['a', 'd', 'i', 'o', 'delete', 'backspace'].includes(k)) return
      if (k === ' ') { e.preventDefault(); yt.toggle() }
      else if (k === 'j' || k === 'arrowleft') yt.seek(yt.time() - 5)
      else if (k === 'l' || k === 'arrowright') yt.seek(yt.time() + 5)
      else if (k === 'f') toggleFullscreen()
      else if (k === 't') toggleTheater()
      else if (k === 'a') markNow('ATK')
      else if (k === 'd') markNow('DEF')
      else if (k === 'i') (e.shiftKey ? setSelectedIn : markIn)()
      else if (k === 'o') (e.shiftKey ? setSelectedOut : markOut)()
      else if (k === 'escape') useUi.getState().set({ inPoint: null })
      else if (k === 'delete' || k === 'backspace') {
        const id = useUi.getState().clipId
        if (id) void removeClipAsk(id)
      }
    }
    // Bấm vào khung YouTube sẽ kéo bàn phím vào trong đó; lấy lại ngay để phím tắt vẫn chạy.
    // Trình duyệt không phải lúc nào cũng báo sự kiện, nên kiểm tra thêm mỗi 0,1 giây.
    const reclaim = () => {
      const el = document.activeElement
      if (el instanceof HTMLIFrameElement) { el.blur(); window.focus() }
    }
    const onBlur = () => setTimeout(reclaim, 0)
    const iv = setInterval(reclaim, 100)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', onBlur)
    return () => { clearInterval(iv); window.removeEventListener('keydown', onKey); window.removeEventListener('blur', onBlur) }
  }, [])
  return null
}

/** Phát lần lượt các đoạn đã lọc (qua nhiều hiệp), không cắt file thật. */
function PlaylistRunner() {
  const { playlist, clipId, videoId, time, pending, set } = useUi(useShallow((s) => ({ playlist: s.playlist, clipId: s.clipId, videoId: s.videoId, time: s.time, pending: s.pending, set: s.set })))
  const list = useFilteredClips()
  useEffect(() => {
    if (!playlist || pending) return // đang chờ video hiệp khác tải xong
    const i = list.findIndex((c) => c.id === clipId)
    if (i < 0) return set({ playlist: false })
    const c = list[i]
    if (c.videoId !== videoId) return
    if (time >= c.end) {
      const next = list[i + 1]
      if (next) playClip(next)
      else { set({ playlist: false }); yt.pause() }
    } else if (time < c.start - 1) {
      yt.seek(c.start)
    }
  }, [time, playlist, clipId, videoId, pending, list, set])
  // Tắt playlist giữa chừng thì huỷ luôn lần dừng đọc nhận xét đang chạy.
  useEffect(() => { if (!playlist) cancelIntro() }, [playlist])
  return null
}

export default function App() {
  const { ready, session, error, squads, games, playlists, isSuper, orgs, orgMembers, baseLoaded, init, signOut, loadGame, profiles, shares } = useData()
  const { access } = useAccess()
  const { orgId, squadId, gameId, overview, inPoint, toastMsg, focusPlayer, theater, set } = useUi(useShallow((s) => ({ orgId: s.orgId, squadId: s.squadId, gameId: s.gameId, overview: s.overview, inPoint: s.inPoint, toastMsg: s.toast,
    // Tải video (quay màn hình): ẩn các module khác để khung video to nhất có thể, trả lại như cũ khi xong.
    focusPlayer: s.exportOpen || (!!s.rec && s.rec.phase !== 'done' && s.rec.phase !== 'error'), theater: s.theater, set: s.set })))
  const [modal, setModal] = useState<'' | 'members' | 'orgs'>('')
  const [profileOpen, setProfileOpen] = useState(false)
  const [mustChange, setMustChange] = useState(false) // đang dùng mật khẩu tạm (vừa nhận qua email): bắt đổi ngay
  const uid = session?.user.id
  useEffect(() => {
    if (!uid) { setMustChange(false); return }
    void supabase.rpc('my_security').then(({ data }) => setMustChange(!!(data as { mustChange?: boolean } | null)?.mustChange))
  }, [uid])
  // Hai trang: Mổ băng (video) và Live Stats (thống kê). Nhớ trang đang mở; link #stats mở thẳng trang stats.
  const [view, setViewState] = useState<'review' | 'stats' | 'jet'>(() => {
    if (location.hash.includes('stats')) return 'stats'
    try { const v = localStorage.getItem('gr-view'); return v === 'stats' || v === 'jet' ? v : 'review' } catch { return 'review' }
  })
  const setView = (v: 'review' | 'stats' | 'jet') => { setViewState(v); try { localStorage.setItem('gr-view', v) } catch { /* bỏ qua */ } }
  // Hai khu vực tách hẳn: "Mổ băng & Live Stats" và "Livestream" (bảng tỉ số + stats riêng). Chọn ở màn hình đầu, nhớ lại lần sau.
  const [area, setAreaState] = useState<'coach' | 'stream' | null>(() => {
    try { const v = localStorage.getItem('gr-area'); return v === 'coach' || v === 'stream' ? v : null } catch { return null }
  })
  const setArea = (a: 'coach' | 'stream' | null) => { setAreaState(a); try { if (a) localStorage.setItem('gr-area', a); else localStorage.removeItem('gr-area') } catch { /* bỏ qua */ } }
  const landed = useRef(false)
  const L = useLayout()

  useEffect(() => { init() }, [init])
  // Đơn vị đang xem: HLV/chủ đơn vị luôn là đơn vị của mình; quản trị hệ thống chọn được.
  const myOrgId = orgMembers.find((m) => m.userId === session?.user.id)?.orgId ?? ''
  useEffect(() => {
    if (!isSuper) { if (myOrgId !== orgId) set({ orgId: myOrgId }) }
    else if (orgs.length && !orgs.some((o) => o.id === orgId)) {
      let saved = ''
      try { saved = localStorage.getItem('gr-org') ?? '' } catch { /* trình duyệt chặn lưu */ }
      set({ orgId: orgs.some((o) => o.id === saved) ? saved : orgs[0].id })
    }
  }, [isSuper, myOrgId, orgs, orgId, set])
  // Chọn tuyến đội đầu tiên của đơn vị khi chưa có / không còn tồn tại.
  useEffect(() => {
    // Tuyến JET không nằm trong danh sách tuyến thường: không tự chọn, nhưng giữ nếu đang mở trận JET.
    if (area === 'stream' || (!isSuper && orgs.find((o) => o.id === orgId)?.areas === 'stream')) return // khu Livestream tự chọn tuyến / trận ẩn của nó
    // Đang mở trận được chia sẻ từ đơn vị khác: giữ nguyên.
    const openGame = games.find((g) => g.id === gameId)
    if (openGame && openGame.squadId === squadId && foreignSquad(squadId)) return
    const mine = squads.filter((s) => s.orgId === orgId && !isStreamSquad(s))
    const cur = mine.find((s) => s.id === squadId)
    if (cur && (!isJetSquad(cur) || games.some((g) => g.id === gameId && g.squadId === cur.id))) return
    set({ squadId: mine.find((s) => !isJetSquad(s))?.id ?? '' }); selectGame(null)
  }, [squads, games, gameId, orgId, squadId, area, orgs, isSuper, set])
  useEffect(() => { loadGame(gameId) }, [gameId, loadGame])

  // Link chia sẻ: #g=<gameId>&p=<playlistId>
  const deep = useRef(new URLSearchParams(location.hash.slice(1)))
  useEffect(() => {
    const g = deep.current.get('g')
    const game = g ? games.find((x) => x.id === g) : undefined
    const sq = game && squads.find((s) => s.id === game.squadId)
    if (game && sq) { set({ orgId: sq.orgId, squadId: game.squadId }); selectGame(game.id); deep.current.delete('g') }
  }, [games, squads, set])
  // Mở lại trận đang xem dở sau khi tải lại trang (vd: bấm "Cập nhật ngay") hoặc mở lại app.
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current || !baseLoaded || area === 'stream') return
    restored.current = true
    if (deep.current.get('g')) return
    let id: string | null = null
    try { id = sessionStorage.getItem('gr-open') ?? (isSuper ? null : localStorage.getItem('gr-open')) } catch { /* trình duyệt chặn lưu */ }
    const g = games.find((x) => x.id === id), sq = squads.find((s) => s.id === g?.squadId)
    if (!g || !sq || isStreamSquad(sq) || (!isSuper && sq.orgId !== myOrgId && !shares[g.id])) return
    landed.current = true
    set({ ...(isSuper ? { orgId: sq.orgId } : {}), squadId: sq.id }); selectGame(g.id)
  }, [baseLoaded, area, games, squads, isSuper, myOrgId, shares, set])
  // Mở link chia sẻ (#share=…): nhận quyền rồi mở đúng trận. main.tsx đã cất mã link để còn đó sau khi đăng nhập.
  useEffect(() => {
    if (!uid) return
    let token = ''
    try { token = localStorage.getItem('gr-share') ?? '' } catch { /* bỏ qua */ }
    if (!token) return
    void supabase.rpc('claim_share', { p_token: token }).then(async ({ data, error }) => {
      try { localStorage.removeItem('gr-share') } catch { /* bỏ qua */ }
      if (error) return useData.setState({ error: 'Chưa mở được link chia sẻ: ' + error.message })
      if (!data) return useData.setState({ error: 'Link chia sẻ đã bị tắt hoặc không đúng. Nhờ người gửi tạo link mới.' })
      await useData.getState().loadBase()
      const g = useData.getState().games.find((x) => x.id === data)
      if (!g) return
      restored.current = true; landed.current = true
      set({ squadId: g.squadId, overview: false }); selectGame(g.id)
      setView('review'); setArea('coach')
    })
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!gameId || isStreamSquad(squads.find((s) => s.id === games.find((g) => g.id === gameId)?.squadId))) return
    try { sessionStorage.setItem('gr-open', gameId); localStorage.setItem('gr-open', gameId) } catch { /* bỏ qua */ }
  }, [gameId, games, squads])
  // Tài khoản quản trị: mở thẳng màn hình tổng quan để chọn trận.
  useEffect(() => {
    if (isSuper && !landed.current && !deep.current.get('g')) { landed.current = true; set({ overview: true }) }
  }, [isSuper, set])
  useEffect(() => {
    const p = deep.current.get('p')
    const pl = p ? playlists.find((x) => x.id === p) : undefined
    if (pl) { set({ filter: { side: pl.side, playerIds: pl.playerIds, playType: pl.playType }, playlistId: pl.id }); deep.current.delete('p') }
  }, [playlists, set])

  if (!ready) return <div className="login muted">Đang tải…</div>
  if (!session) return <Login />

  const me = profiles[session.user.id] || session.user.email || ''
  const org = orgs.find((o) => o.id === orgId)
  const role = isSuper ? 'owner' : myOrgRole(orgId)
  const ROLE: Record<string, string> = { owner: 'Chủ đơn vị', coach: 'HLV', viewer: 'Chỉ xem', jet_ref: 'Trọng tài JET', jet_coach: 'HLV JET' }
  // Trọng tài JET / HLV JET chỉ làm việc trong Giải JET (và Live Stats của trận JET), không thấy mổ băng hay bảng tỉ số.
  const jetOnly = !isSuper && (role === 'jet_ref' || role === 'jet_coach')
  const cur = jetOnly && view === 'review' ? 'jet' : view
  // Đơn vị có thể chỉ dùng một khu: "Livestream" riêng hoặc "Mổ băng & Live Stats" riêng. Quản trị hệ thống thấy cả hai.
  const areas = isSuper ? 'both' : org?.areas ?? 'both'
  const canStream = areas !== 'coach' && (isSuper || role === 'owner' || role === 'coach')
  const canCoach = areas !== 'stream' || jetOnly
  const forced = jetOnly ? 'coach' : !canCoach ? 'stream' : !canStream ? 'coach' : null // chỉ có một khu: vào thẳng, không hỏi
  const where = forced ?? area

  // Tài khoản chưa thuộc đơn vị nào.
  if (baseLoaded && !isSuper && !myOrgId && !Object.keys(shares).length) {
    return (
      <div className="no-org">
        <div className="card stack">
          <Logo />
          <b>Tài khoản “{me}” chưa thuộc đơn vị nào.</b>
          <JoinByCode />
          <div className="muted small-note">Chưa có mã? Hỏi chủ đơn vị / CLB. Nếu bạn là chủ đơn vị mới, hãy liên hệ để được tạo đơn vị.</div>
          <div className="row">
            <button className="btn ghost" onClick={() => location.reload()}>Tải lại</button>
            <button className="btn ghost" onClick={() => setProfileOpen(true)}>👤 Hồ sơ</button>
            <button className="btn ghost" onClick={signOut}>Đăng xuất</button>
          </div>
        </div>
        {(profileOpen || mustChange) && <ProfileModal force={mustChange} onClose={() => setProfileOpen(false)} onPasswordChanged={() => setMustChange(false)} />}
      </div>
    )
  }
  if (where === null) {
    return (
      <div className="no-org area-pick">
        <div className="stack area-wrap">
          <Logo />
          <b className="area-hi">Xin chào {me}. Bạn muốn dùng phần nào?</b>
          <div className="area-cards">
            <button className="area-card" onClick={() => setArea('coach')}>
              <span className="area-ico">🎬</span><b>Mổ băng &amp; Live Stats</b>
              <span className="muted">Phân tích video, đánh dấu tình huống, bấm Live Stats cho trận của đội{org?.jetEnabled ? ' và Giải JET' : ''}.</span>
            </button>
            <button className="area-card" onClick={() => setArea('stream')}>
              <span className="area-ico">📺</span><b>Livestream</b>
              <span className="muted">Bảng tỉ số cho OBS. Có thể bật thêm ghi live stats và bảng so sánh riêng cho trận livestream.</span>
            </button>
          </div>
          <div className="row">
            <button className="btn ghost" onClick={() => setProfileOpen(true)}>👤 Hồ sơ</button>
            <button className="btn ghost" onClick={signOut}>Đăng xuất</button>
          </div>
        </div>
        {(profileOpen || mustChange) && <ProfileModal force={mustChange} onClose={() => setProfileOpen(false)} onPasswordChanged={() => setMustChange(false)} />}
      </div>
    )
  }
  if (where === 'stream') {
    return (
      <div className="app">
        <header className="topbar">
          <Logo />
          <span className="pill live">📺 LIVESTREAM</span>
          {isSuper ? (
            <select className="org-select" value={orgId} onChange={(e) => { set({ orgId: e.target.value }); try { localStorage.setItem('gr-org', e.target.value) } catch { /* bỏ qua */ } }}>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          ) : org && <span className="org-pill">{org.name}<span className="role">{ROLE[role ?? ''] ?? ''}</span></span>}
          {isSuper && <button className="btn sm ghost" onClick={() => setModal('orgs')}>Quản lý đơn vị</button>}
          {role === 'owner' && <button className="btn sm ghost" onClick={() => setModal('members')}>Thành viên</button>}
          <span className="spacer" />
          {error && <span className="banner" title="Bấm để ẩn" onClick={() => useData.setState({ error: '' })}>{error}</span>}
          {!forced && <button className="btn sm ghost" onClick={() => setArea(null)}>⇄ Đổi phần</button>}
          <button className="btn sm ghost me-btn" title="Hồ sơ và bảo mật (đổi mật khẩu)" onClick={() => setProfileOpen(true)}>👤 <span className="me">{me}</span></button>
          <button className="btn sm ghost" onClick={signOut}>Đăng xuất</button>
        </header>
        {(profileOpen || mustChange) && <ProfileModal force={mustChange} onClose={() => setProfileOpen(false)} onPasswordChanged={() => setMustChange(false)} />}
        {modal === 'members' && <OrgMembersModal onClose={() => setModal('')} />}
        {modal === 'orgs' && <OrgAdminModal onClose={() => setModal('')} />}
        {orgExpired(org) && <div className="expired-bar">Gói của {org?.name} đã hết hạn ngày {org?.expiresOn}: bạn vẫn xem được nhưng không thêm/sửa được. Liên hệ để gia hạn.</div>}
        {toastMsg && <div className="toast">{toastMsg}</div>}
        <ScoreboardPage stream />
      </div>
    )
  }
  return (
    <div className="app">
      {cur === 'review' && <><Hotkeys /><PlaylistRunner /><SpotlightRunner /></>}
      <header className="topbar">
        <Logo />
        <div className="seg-toggle view-switch">
          {!jetOnly && <button className={cur === 'review' ? 'on' : ''} onClick={() => setView('review')}>Mổ băng</button>}
          <button className={cur === 'stats' ? 'on' : ''} onClick={() => setView('stats')}>Live Stats</button>
          {org?.jetEnabled && <button className={cur === 'jet' ? 'on' : ''} onClick={() => setView('jet')}>Giải JET</button>}
        </div>
        {isSuper ? (
          <select className="org-select" value={orgId} onChange={(e) => { set({ orgId: e.target.value }); try { localStorage.setItem('gr-org', e.target.value) } catch { /* bỏ qua */ } }}>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        ) : org && <span className="org-pill">{org.name}<span className="role">{ROLE[role ?? ''] ?? ''}</span></span>}
        {isSuper && <button className="btn sm ghost" onClick={() => setModal('orgs')}>Quản lý đơn vị</button>}
        {(role === 'owner') && <button className="btn sm ghost" onClick={() => setModal('members')}>Thành viên</button>}
        <span className="spacer" />
        {error && <span className="banner" title="Bấm để ẩn" onClick={() => useData.setState({ error: '' })}>{error}</span>}
        {cur === 'review' && <div className="keys-help">
          <button className="btn sm ghost">⌨ Phím tắt</button>
          <div className="keys-pop">
            <div><kbd>Space</kbd> Phát / dừng</div>
            <div><kbd>J</kbd> <kbd>L</kbd> Lùi / tới 5 giây</div>
            <div><kbd>A</kbd> Đánh dấu tấn công</div>
            <div><kbd>D</kbd> Đánh dấu phòng thủ</div>
            <div><kbd>I</kbd> Điểm vào · <kbd>O</kbd> Điểm ra</div>
            <div><kbd>⇧I</kbd> <kbd>⇧O</kbd> Sửa vào/ra tình huống đang chọn</div>
            <div><kbd>Esc</kbd> Huỷ / thoát ô nhập · <kbd>Del</kbd> Xoá mark</div>
          </div>
        </div>}
        {!forced && <button className="btn sm ghost" onClick={() => setArea(null)}>⇄ Đổi phần</button>}
        {!jetOnly && <button className="btn sm primary" onClick={() => set({ overview: true })}>Tất cả trận</button>}
{cur === 'review' && <button className="btn sm ghost" title="Đưa các module về kích thước mặc định" onClick={L.reset}>Đặt lại bố cục</button>}
        <button className="btn sm ghost me-btn" title="Hồ sơ và bảo mật (đổi mật khẩu)" onClick={() => setProfileOpen(true)}>👤 <span className="me">{me}</span></button>
        {isSuper && <span className="pill live">ADMIN</span>}
        <button className="btn sm ghost" onClick={signOut}>Đăng xuất</button>
      </header>
      {overview && <Overview />}
      <GameEditHost />
      <ShareHost />
      {(profileOpen || mustChange) && <ProfileModal force={mustChange} onClose={() => setProfileOpen(false)} onPasswordChanged={() => setMustChange(false)} />}
      {modal === 'members' && <OrgMembersModal onClose={() => setModal('')} />}
      {modal === 'orgs' && <OrgAdminModal onClose={() => setModal('')} />}
      {orgExpired(org) && <div className="expired-bar">Gói của {org?.name} đã hết hạn ngày {org?.expiresOn}: bạn vẫn xem được nhưng không thêm/sửa được. Liên hệ để gia hạn.</div>}
      <RecordHud />
      {toastMsg && inPoint == null && <div className="toast">{toastMsg}</div>}
      {inPoint != null && <div className="inpoint-flag">Đang chờ điểm Ra… bấm <kbd>O</kbd> để kết thúc, <kbd>Esc</kbd> để huỷ</div>}
      {cur === 'stats' ? <StatsPage /> : cur === 'jet' && org?.jetEnabled ? <JetPage onOpenStats={() => setView('stats')} /> : (
      <div className={`workspace ${focusPlayer ? 'focus' : ''} ${theater ? 'theater' : ''}`}>
        <div className="col" style={{ width: `min(${L.left}px, 21vw)` }}>
          <SplitV frac={L.leftSplit} setFrac={(f) => L.set({ leftSplit: f })} top={<Library />} bottom={<Roster />} />
        </div>
        <Gutter dir="col" begin={() => L.left} move={(s, dx) => L.set({ left: clamp(s + dx, 200, 520) })} />

        <div className="col center">
          <div className="slot grow"><PlayerPanel /></div>
          <Gutter dir="row" begin={() => L.tlH} move={(s, _dx, dy) => L.set({ tlH: clamp(s - dy, 70, 400) })} />
          <div className="slot" style={{ height: `min(${L.tlH}px, 18vh)` }}><Timeline /></div>
          <Gutter dir="row" begin={() => L.clipsH} move={(s, _dx, dy) => L.set({ clipsH: clamp(s - dy, 120, 700) })} />
          <div className="slot" style={{ height: `min(${L.clipsH}px, 28vh)` }}><ClipList /></div>
        </div>

        <Gutter dir="col" begin={() => L.right} move={(s, dx) => L.set({ right: clamp(s - dx, 260, 700) })} />
        <div className="col" style={{ width: `min(${L.right}px, 27vw)` }}>
          <SplitV frac={L.rightSplit} setFrac={(f) => L.set({ rightSplit: f })} top={<MarkPanel />} bottom={<Comments />} />
        </div>
      </div>
      )}
    </div>
  )
}

/** Ô nhập mã 6 số để vào đơn vị. */
function JoinByCode() {
  const joinOrg = useData((s) => s.joinOrg)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (!/^\d{6}$/.test(code)) return setMsg('Mã gồm 6 chữ số.')
    setBusy(true); setMsg('')
    const err = await joinOrg(code)
    setBusy(false)
    if (err) setMsg(err)
  }
  return (
    <div className="stack">
      <div className="row">
        <input inputMode="numeric" maxLength={6} placeholder="Mã đơn vị (6 số)" className="code-input" value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} onKeyDown={(e) => e.key === 'Enter' && go()} />
        <button className="btn primary" disabled={busy} onClick={go}>Tham gia</button>
      </div>
      {msg && <div className="err">{msg}</div>}
    </div>
  )
}
