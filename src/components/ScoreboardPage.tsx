import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { useShallow } from 'zustand/react/shallow'
import { supabase } from '../supabase'
import { today } from '../util'
import { useData, useUi, myOrgRole, selectGame, isStreamSquad } from '../store'
import { StatsPage } from './StatsPage'
import { confirmDialog, promptDialog } from '../lib/dialog'
import { BoardOverlay } from './Board'
import { ScorePad } from './ScorePad'
import { STREAM_STATS } from '../features'
import { fileToLogo } from '../scoreboard/image'
import { sbPanel, useSbState, type Panel } from '../scoreboard/api'

const SWATCHES = ['#bedf00', '#9aa0ff', '#e5483b', '#ff8a1f', '#ffd23f', '#2ecc71', '#2f80ff', '#ff5fa2', '#f2f2f2', '#1f1f23']

interface Board {
  id: string; name: string; league: string; home: string; away: string; periodLen: number; controlToken: string; viewToken: string
  homeColor: string; awayColor: string; homeLogo: string | null; awayLogo: string | null; gameId: string | null
  homeAbbr: string; awayAbbr: string; leagueFont: string; leagueLogo: string | null
  viewCfg: ViewCfg | null
}
export interface ViewCfg { pos: 'top' | 'bottom'; scale: number; align: 'left' | 'center' | 'right'; theme: 'nba' | 'hkbc'; lines: 1 | 2; ht?: number }
const fromRow = (r: any): Board => ({ id: r.id, name: r.name, league: r.league, home: r.home_name, away: r.away_name, periodLen: r.period_len, controlToken: r.control_token, viewToken: r.view_token, homeColor: r.home_color, awayColor: r.away_color, homeLogo: r.home_logo, awayLogo: r.away_logo, gameId: r.game_id ?? null, leagueLogo: r.league_logo ?? null, homeAbbr: r.home_abbr ?? '', awayAbbr: r.away_abbr ?? '', leagueFont: r.league_font ?? '', viewCfg: r.view_cfg && typeof r.view_cfg === 'object' ? r.view_cfg : null })
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

/** Trang "Bảng tỉ số": riêng hoàn toàn với mổ băng và Live Stats. */
export function ScoreboardPage({ stream }: { stream?: boolean } = {}) {
  const { orgId } = useUi(useShallow((s) => ({ orgId: s.orgId })))
  const isSuper = useData((s) => s.isSuper)
  const canEdit = isSuper || ['owner', 'coach'].includes(myOrgRole(orgId) ?? '')
  const [boards, setBoards] = useState<Board[]>([])
  const [sel, setSel] = useState('')
  const [err, setErr] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [tab, setTab] = useState<'board' | 'stats'>('board')

  const load = useCallback(async () => {
    if (!orgId || !canEdit) { setLoaded(true); return }
    const { data, error } = await supabase.from('scoreboards').select('*').eq('org_id', orgId).order('created_at')
    if (error) { setErr(error.message); setLoaded(true); return }
    const list = (data ?? []).map(fromRow)
    setBoards(list); setErr(''); setLoaded(true)
    setSel((cur) => (list.some((b) => b.id === cur) ? cur : list[0]?.id ?? ''))
  }, [orgId, canEdit])
  useEffect(() => { void load() }, [load])

  const add = async () => {
    const n = await promptDialog({ title: 'Bảng tỉ số mới', label: 'Tên bảng (chỉ để bạn phân biệt)', placeholder: 'vd: Sân 1, Giải hè', okText: 'Tạo', validate: (x) => (x.trim() ? null : 'Nhập tên bảng') })
    if (!n) return
    const { data, error } = await supabase.from('scoreboards').insert({ org_id: orgId, name: n }).select('*').single()
    if (error) return setErr(error.message)
    setBoards((b) => [...b, fromRow(data)]); setSel(data.id)
  }
  const remove = async (b: Board) => {
    if (!(await confirmDialog({ title: `Xoá bảng “${b.name}”?`, message: 'Các địa chỉ OBS và điện thoại đang dùng bảng này sẽ ngừng hoạt động.', okText: 'Xoá', danger: true }))) return
    const { error } = await supabase.from('scoreboards').delete().eq('id', b.id)
    if (error) return setErr(error.message)
    setBoards((l) => l.filter((x) => x.id !== b.id)); setSel('')
    void load()
  }
  const patch = async (b: Board, p: Partial<Board>) => {
    const row: Record<string, unknown> = {}
    if (p.name !== undefined) row.name = p.name
    if (p.league !== undefined) row.league = p.league
    if (p.home !== undefined) row.home_name = p.home
    if (p.away !== undefined) row.away_name = p.away
    if (p.periodLen !== undefined) row.period_len = p.periodLen
    if (p.controlToken !== undefined) row.control_token = p.controlToken
    if (p.viewToken !== undefined) row.view_token = p.viewToken
    if (p.homeColor !== undefined) row.home_color = p.homeColor
    if (p.awayColor !== undefined) row.away_color = p.awayColor
    if (p.homeLogo !== undefined) row.home_logo = p.homeLogo
    if (p.awayLogo !== undefined) row.away_logo = p.awayLogo
    if (p.gameId !== undefined) row.game_id = p.gameId
    if (p.homeAbbr !== undefined) row.home_abbr = p.homeAbbr
    if (p.awayAbbr !== undefined) row.away_abbr = p.awayAbbr
    if (p.leagueFont !== undefined) row.league_font = p.leagueFont
    if (p.leagueLogo !== undefined) row.league_logo = p.leagueLogo
    if (p.viewCfg !== undefined) row.view_cfg = p.viewCfg
    setBoards((l) => l.map((x) => (x.id === b.id ? { ...x, ...p } : x)))
    const { error } = await supabase.from('scoreboards').update(row).eq('id', b.id)
    if (error) { setErr(error.message); void load() }
  }

  const cur = boards.find((b) => b.id === sel)
  const statsOn = STREAM_STATS && !!stream && !!cur?.gameId
  const sGame = useData((st) => st.games.find((g) => g.id === cur?.gameId))
  // Mở giao diện bấm stats: chọn đúng trận livestream của bảng này.
  useEffect(() => {
    if (!statsOn || tab !== 'stats' || !sGame) return
    useUi.getState().set({ squadId: sGame.squadId }); selectGame(sGame.id)
  }, [statsOn, tab, sGame])
  useEffect(() => { if (!statsOn) setTab('board') }, [statsOn])

  return (
    <>
    {statsOn && (
      <div className="sb-stream-tabs seg-toggle">
        <button className={tab === 'board' ? 'on' : ''} onClick={() => setTab('board')}>📺 Bảng tỉ số</button>
        <button className={tab === 'stats' ? 'on' : ''} onClick={() => setTab('stats')}>📊 Ghi stats &amp; phân tích</button>
      </div>
    )}
    {statsOn && tab === 'stats' ? <StatsPage stream /> : (
    <div className="sb">
      <div className="sb-side card stack">
        <div className="row"><b className="grow">Bảng tỉ số</b>{canEdit && <button className="btn sm primary" onClick={add}>+ Bảng mới</button>}</div>
        <ul className="list">
          {boards.map((b) => (
            <li key={b.id} className={b.id === sel ? 'item active' : 'item'} onClick={() => setSel(b.id)}>
              <span className="grow">{b.name}</span>
              {canEdit && <button className="icon-btn" title="Xoá" onClick={(e) => { e.stopPropagation(); void remove(b) }}>×</button>}
            </li>
          ))}
          {loaded && boards.length === 0 && canEdit && <li className="empty">Chưa có bảng nào. Bấm “+ Bảng mới”.</li>}
        </ul>
        {!canEdit && <div className="muted small-note">Chỉ chủ đơn vị và HLV mới dùng được bảng tỉ số.</div>}
        <div className="muted small-note">Bảng tỉ số hoạt động độc lập: không cần có trận hay stats. Chỉ có tên đội, tên giải, điểm và đồng hồ.</div>
      </div>

      <div className="sb-main">
        {err && <div className="card err" onClick={() => setErr('')}>{err}</div>}
        {cur ? <BoardDetail key={cur.id} b={cur} stream={stream} onPatch={(p) => patch(cur, p)} onOpenStats={() => setTab('stats')} /> : loaded && canEdit && boards.length > 0 && <div className="card muted">Chọn một bảng bên trái.</div>}
      </div>
    </div>
    )}
    </>
  )
}

function BoardDetail({ b, stream, onPatch, onOpenStats }: { b: Board; stream?: boolean; onPatch: (p: Partial<Board>) => void; onOpenStats: () => void }) {
  const [f, setF] = useState({ name: b.name, league: b.league, home: b.home, away: b.away, homeAbbr: b.homeAbbr, awayAbbr: b.awayAbbr, font: b.leagueFont, mins: String(Math.round(b.periodLen / 60)) })
  const [qr, setQr] = useState('')
  const [pos, setPos] = useState<'top' | 'bottom'>(b.viewCfg?.pos ?? 'bottom')
  const [scale, setScale] = useState(b.viewCfg?.scale ?? 1)
  const [htLogo, setHtLogo] = useState(b.viewCfg?.ht ?? 1)
  const [lines, setLinesState] = useState<1 | 2>(() => { if (b.viewCfg) return b.viewCfg.lines === 2 ? 2 : 1; try { return localStorage.getItem(`gr-sb-lines-${b.id}`) === '2' ? 2 : 1 } catch { return 1 } })
  const setLines = (n: 1 | 2) => { setLinesState(n); try { localStorage.setItem(`gr-sb-lines-${b.id}`, String(n)) } catch { /* bỏ qua */ } }
  const [logoErr, setLogoErr] = useState('')
  const [align, setAlign] = useState<'left' | 'center' | 'right'>(b.viewCfg?.align ?? 'center')
  const [bonus, setBonus] = useState({ home: 0, away: 0 })
  const { orgId: myOrg } = useUi(useShallow((u) => ({ orgId: u.orgId })))
  const studiumOk = useData((d) => d.orgs.find((o) => o.id === myOrg)?.studium === true)
  const [themePick, setThemeState] = useState<'nba' | 'hkbc'>(() => { if (b.viewCfg) return b.viewCfg.theme === 'hkbc' ? 'hkbc' : 'nba'; try { return ['hkbc', 'studium'].includes(localStorage.getItem(`gr-sb-theme-${b.id}`) ?? '') ? 'hkbc' : 'nba' } catch { return 'nba' } })
  const theme: 'nba' | 'hkbc' = studiumOk ? themePick : 'nba' // kiểu Stu.dium chỉ dành cho đơn vị được bật
  const setTheme = (t: 'nba' | 'hkbc') => { setThemeState(t); try { localStorage.setItem(`gr-sb-theme-${b.id}`, t) } catch { /* bỏ qua */ } }
  const [copied, setCopied] = useState('')
  // Bật / tắt bảng so sánh chỉ số ngay tại phần set up live (cùng nút với trang điều khiển điện thoại).
  const { st: live, reload: reloadLive, setSt: setLive } = useSbState(b.viewToken, 1500)
  const [panelMsg, setPanelMsg] = useState('')
  const setPanel = async (kind: Panel) => {
    const next: Panel = live?.panel === kind ? '' : kind // bấm lại nút đang bật = ẩn
    setLive((x) => (x ? { ...x, panel: next } : x))
    const r = await sbPanel(b.controlToken, next)
    setPanelMsg(r === 'ok' ? '' : r); await reloadLive()
  }
  const compareOn = !!live?.panel
  const base = `${location.origin}${location.pathname}`
  const padUrl = `${base}#scorepad=${b.controlToken}`
  // Lưu cỡ / vị trí / góc / kiểu / số dòng lên máy chủ: bảng đang chạy trong OBS đổi theo ngay, không phải dán lại link.
  useEffect(() => {
    const c = b.viewCfg
    if (c && c.pos === pos && c.scale === scale && c.align === align && c.theme === theme && c.lines === lines && (c.ht ?? 1) === htLogo) return
    if (!c && pos === 'bottom' && scale === 1 && align === 'center' && theme === 'nba' && lines === 1 && htLogo === 1) return
    const t = setTimeout(() => onPatch({ viewCfg: { pos, scale: Math.round(scale * 10) / 10, align, theme, lines, ht: Math.round(htLogo * 10) / 10 } }), 500)
    return () => clearTimeout(t)
  }, [pos, scale, align, theme, lines, htLogo]) // eslint-disable-line react-hooks/exhaustive-deps
  const obsUrl = `${base}#board=${b.viewToken}${theme === 'hkbc' ? '&theme=hkbc' : ''}${pos === 'top' ? '&pos=top' : ''}${lines === 2 ? '&lines=2' : ''}${align !== 'center' ? `&align=${align}` : ''}${scale !== 1 ? `&scale=${scale.toFixed(1)}` : ''}`

  useEffect(() => { void QRCode.toDataURL(padUrl, { width: 260, margin: 1, errorCorrectionLevel: 'M' }).then(setQr) }, [padUrl])
  const copy = (k: string, v: string) => navigator.clipboard?.writeText(v).then(() => { setCopied(k); setTimeout(() => setCopied(''), 1500) })
  const save = (k: 'name' | 'league' | 'home' | 'away' | 'homeAbbr' | 'awayAbbr') => { if (f[k] !== b[k]) onPatch({ [k]: f[k].trim() } as Partial<Board>) }
  const saveFont = (v: string) => {
    const font = v.trim()
    if (font && !/^[A-Za-z0-9 _-]{1,60}$/.test(font)) return
    setF((x) => ({ ...x, font })); if (font !== b.leagueFont) onPatch({ leagueFont: font })
  }
  const saveMins = () => {
    const m = Math.max(1, Math.min(60, Math.round(+f.mins || 10)))
    setF((x) => ({ ...x, mins: String(m) }))
    if (m * 60 !== b.periodLen) onPatch({ periodLen: m * 60 })
  }
  const regen = async () => {
    if (!(await confirmDialog({ title: 'Đổi mã?', message: 'Địa chỉ OBS và điện thoại cũ sẽ ngừng hoạt động. Bạn phải dán địa chỉ mới.', okText: 'Đổi mã', danger: true }))) return
    onPatch({ controlToken: newToken(), viewToken: newToken() })
  }

  return (
    <>
      <div className="card stack">
        <b>Thông tin hiển thị</b>
        <div className="sb-form">
          <label>Tên bảng (để phân biệt)<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} onBlur={() => save('name')} /></label>
          <label>Tên giải (hiện trên bảng)<input placeholder="vd: Giải Bóng Rổ Học Sinh" value={f.league} onChange={(e) => setF({ ...f, league: e.target.value })} onBlur={() => save('league')} /></label>
          <label>Đội nhà<input value={f.home} onChange={(e) => setF({ ...f, home: e.target.value })} onBlur={() => save('home')} /></label>
          <label>Đội khách<input value={f.away} onChange={(e) => setF({ ...f, away: e.target.value })} onBlur={() => save('away')} /></label>
          <label>Viết tắt đội nhà (hiện trên bảng)<input maxLength={6} placeholder="vd: SAT" value={f.homeAbbr} onChange={(e) => setF({ ...f, homeAbbr: e.target.value })} onBlur={() => save('homeAbbr')} /></label>
          <label>Viết tắt đội khách<input maxLength={6} placeholder="vd: NEP" value={f.awayAbbr} onChange={(e) => setF({ ...f, awayAbbr: e.target.value })} onBlur={() => save('awayAbbr')} /></label>
          <label>Font tên giải và chữ viết tắt (trống = SVN-Avengeance của JET)
            <div className="row"><input placeholder="để trống = SVN-Avengeance" value={f.font} onChange={(e) => setF({ ...f, font: e.target.value })} onBlur={() => saveFont(f.font)} />
              <button className="btn sm" type="button" onClick={() => saveFont('SVN-Avengeance')}>Font JET</button></div></label>
          <label>Phút mỗi hiệp<input type="number" min={1} max={60} value={f.mins} onChange={(e) => setF({ ...f, mins: e.target.value })} onBlur={saveMins} /></label>
        </div>
      </div>

      <div className="card stack">
        <b>Logo giải (hiện trên bảng cạnh tên giải)</b>
        <div className="sb-logo-row">
          <div className="sb-logo">{b.leagueLogo ? <img src={b.leagueLogo} alt="" /> : 'Chưa có logo giải'}</div>
          <label className="btn sm">Chọn ảnh…<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { setLogoErr(''); onPatch({ leagueLogo: await fileToLogo(f) }) } catch (er) { setLogoErr((er as Error).message) } }} /></label>
          {b.leagueLogo && <button className="btn sm ghost" onClick={() => onPatch({ leagueLogo: null })}>Bỏ logo</button>}
        </div>
        {!b.leagueLogo && theme === 'hkbc' && <div className="muted small-note">Kiểu Stu.dium tự dùng logo HKBC mặc định khi chưa tải logo giải.</div>}
        {logoErr && <div className="err">{logoErr}</div>}
      </div>

      {!stream ? <GameLink b={b} onPatch={onPatch} />
        : STREAM_STATS ? <StreamStatsBox b={b} onPatch={onPatch} onOpenStats={onOpenStats} />
        : b.gameId && (
          <div className="card stack">
            <div className="muted small-note">Bảng này còn đang lấy điểm từ một trận stats cũ. Ngắt để tự bấm điểm và đồng hồ; dữ liệu stats vẫn được giữ.</div>
            <button className="btn" onClick={() => onPatch({ gameId: null })}>Ngắt khỏi stats</button>
          </div>
        )}

      <div className="sb-cols">
        <TeamStyle title={b.home || 'Đội nhà'} teamName={b.home} color={b.homeColor} logo={b.homeLogo} onColor={(c) => onPatch({ homeColor: c })} onLogo={(l) => onPatch({ homeLogo: l })} onApply={(c, l) => onPatch({ homeColor: c, homeLogo: l })} />
        <TeamStyle title={b.away || 'Đội khách'} teamName={b.away} color={b.awayColor} logo={b.awayLogo} onColor={(c) => onPatch({ awayColor: c })} onLogo={(l) => onPatch({ awayLogo: l })} onApply={(c, l) => onPatch({ awayColor: c, awayLogo: l })} />
      </div>

      <div className="sb-cols">
        <div className="card stack">
          <b>📱 Điều khiển bằng điện thoại</b>
          <div className="muted small-note">Quét mã để mở bảng điều khiển tỉ số và đồng hồ. Không cần đăng nhập.</div>
          {qr && <img className="remote-qr" src={qr} alt="Mã QR điều khiển" />}
          <div className="row"><input readOnly value={padUrl} onFocus={(e) => e.currentTarget.select()} /><button className="btn sm" onClick={() => copy('pad', padUrl)}>{copied === 'pad' ? '✓' : 'Copy'}</button></div>
          <div className="muted small-note">Ai có địa chỉ này đều điều khiển được bảng. Chỉ đưa cho người cầm bảng.</div>
        </div>

        <div className="card stack">
          <b>⌨ Điều khiển ngay trên máy này</b>
          <ScorePad token={b.controlToken} embedded />
        </div>
      </div>

      <div className="card stack">
        <b>📺 Livestream OBS</b>
        <div className="sb-obs">
          <div className="stack">
            <div className="obs-preview" title="Xem trước (nền xanh giả làm hình video)">
              <div className="obs-stage"><BoardOverlay token={b.viewToken} pos={pos} scale={scale * 0.6} inline bonus={bonus} theme={theme} align={align} leagueLines={lines} htLogo={htLogo} /></div>
            </div>
            <div className="row wrap">
              {(!stream || STREAM_STATS || b.gameId) && <button className={`btn sm ${live?.panel === 'compare' ? 'primary' : ''}`} disabled={!b.gameId} onClick={() => void setPanel('compare')}>📊 So sánh đội{live?.panel === 'compare' ? ' · ĐANG HIỆN' : ''}</button>}
              {(!stream || STREAM_STATS || b.gameId) && <button className={`btn sm ${live?.panel === 'players' ? 'primary' : ''}`} disabled={!b.gameId} onClick={() => void setPanel('players')}>🏀 So sánh cầu thủ{live?.panel === 'players' ? ' · ĐANG HIỆN' : ''}</button>}
              <>
                <button className={`btn sm ${live?.panel === 'half' ? 'primary' : ''}`} onClick={() => void setPanel('half')}>⏸ Half time{live?.panel === 'half' ? ' · ĐANG HIỆN' : ''}</button>
                <button className={`btn sm ${live?.panel === 'full' ? 'primary' : ''}`} onClick={() => void setPanel('full')}>🏁 Full time{live?.panel === 'full' ? ' · ĐANG HIỆN' : ''}</button>
              </>
              {!b.gameId && (!stream || STREAM_STATS) && <span className="muted small-note">Cần nối với trận Live Stats (khung 🔗 ở trên) để có số liệu.</span>}
              {panelMsg && <span className="err small-note">{panelMsg}</span>}
            </div>
            <div className="row wrap">
              <span className="muted small-note">Thử hiệu ứng</span>
              {[1, 2, 3].map((n) => <button key={n} className="btn sm" onClick={() => setBonus((x) => ({ ...x, home: x.home + n }))}>HOME +{n}</button>)}
              {[1, 2, 3].map((n) => <button key={'a' + n} className="btn sm" onClick={() => setBonus((x) => ({ ...x, away: x.away + n }))}>AWAY +{n}</button>)}
              <button className="btn sm ghost" onClick={() => setBonus({ home: 0, away: 0 })}>Đặt lại</button>
            </div>
          </div>
          <div className="stack">
            <div className="row wrap">
              <label className="muted small-note">Tên giải</label>
              <select style={{ width: 'auto' }} value={lines} title="Tên giải dài thì chia 2 dòng" onChange={(e) => setLines(+e.target.value as 1 | 2)}><option value={1}>1 dòng</option><option value={2}>2 dòng</option></select>
              <label className="muted small-note">Kiểu bảng</label>
              <select style={{ width: 'auto' }} value={theme} onChange={(e) => setTheme(e.target.value as 'nba' | 'hkbc')}><option value="nba">Mặc định (JET)</option>{studiumOk && <option value="hkbc">Stu.dium (2 hàng, cam)</option>}</select>
              <label className="muted small-note">Vị trí</label>
              <select style={{ width: 'auto' }} value={pos} onChange={(e) => setPos(e.target.value as 'top' | 'bottom')}><option value="top">Phía trên</option><option value="bottom">Phía dưới</option></select>
              <select style={{ width: 'auto' }} value={align} title="Góc đặt bảng" onChange={(e) => setAlign(e.target.value as 'left' | 'center' | 'right')}><option value="center">Giữa</option><option value="left">Góc trái</option><option value="right">Góc phải</option></select>
            </div>
            <div className="sb-sliders">
              <label className="sb-sl"><span className="muted small-note">Cỡ bảng</span>
                <input type="range" min={0.6} max={1.6} step={0.1} value={scale} onChange={(e) => setScale(+e.target.value)} />
                <span className="muted small-note">{Math.round(scale * 100)}%</span></label>
              {theme === 'nba' && <label className="sb-sl" title="Cỡ logo giải ở graphic Half/Full time"><span className="muted small-note">Logo giải Half/Full</span>
                <input type="range" min={0.5} max={3} step={0.1} value={htLogo} onChange={(e) => setHtLogo(+e.target.value)} />
                <span className="muted small-note">{Math.round(htLogo * 100)}%</span></label>}
            </div>
            <div className="row"><input readOnly value={obsUrl} onFocus={(e) => e.currentTarget.select()} /><button className="btn sm" onClick={() => copy('obs', obsUrl)}>{copied === 'obs' ? '✓' : 'Copy'}</button></div>
            <ol className="muted small-note">
              <li>OBS → Sources → <b>+</b> → <b>Browser</b>.</li>
              <li>Dán địa chỉ vào ô <b>URL</b>, đặt Width <b>1920</b>, Height <b>1080</b>.</li>
              <li>Cỡ, vị trí, góc đặt và kiểu bảng được lưu: chỉnh ở đây là bảng trong OBS đổi theo ngay, không cần dán lại địa chỉ. Trong OBS nền trong suốt, ô xanh chỉ để xem trước.</li>
            </ol>
            <div className="muted small-note">Địa chỉ OBS chỉ <b>xem</b>, không điều khiển được. Có thể để lộ mà không sợ ai đổi tỉ số.</div>
            <button className="btn danger" onClick={regen}>Đổi mã (thu hồi địa chỉ cũ)</button>
          </div>
        </div>
      </div>
    </>
  )
}

interface SavedTeam { id: string; name: string; color: string; logo: string | null }

function TeamStyle(props: { title: string; teamName: string; color: string; logo: string | null; onColor: (c: string) => void; onLogo: (l: string | null) => void; onApply: (c: string, l: string | null) => void }) {
  const orgId = useUi((s) => s.orgId)
  const [saved, setSaved] = useState<SavedTeam[]>([])
  const [note, setNote] = useState('')
  const loadSaved = useCallback(async () => {
    if (!orgId) return
    const { data } = await supabase.from('team_styles').select('id,name,color,logo').eq('org_id', orgId).order('name')
    setSaved((data ?? []) as SavedTeam[])
  }, [orgId])
  useEffect(() => { void loadSaved() }, [loadSaved])
  const saveTeam = async () => {
    const name = props.teamName.trim()
    if (!name) return setNote('Hãy nhập tên đội ở phần Thông tin hiển thị trước.')
    const old = saved.find((t) => t.name.toLowerCase() === name.toLowerCase())
    const row = { org_id: orgId, name, color: props.color, logo: props.logo }
    const { error } = old ? await supabase.from('team_styles').update(row).eq('id', old.id) : await supabase.from('team_styles').insert(row)
    if (error) return setNote(error.message)
    setNote(`Đã lưu "${name}".`); void loadSaved()
  }
  const [err, setErr] = useState('')
  const [c, setC] = useState(props.color)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => { setC(props.color) }, [props.color])
  // Kéo bảng màu sinh ra rất nhiều giá trị: chờ dừng tay rồi mới lưu.
  const setColor = (v: string, now?: boolean) => {
    setC(v); clearTimeout(timer.current)
    if (now) props.onColor(v); else timer.current = setTimeout(() => props.onColor(v), 350)
  }
  const pick = async (f: File | undefined) => {
    if (!f) return
    try { setErr(''); props.onLogo(await fileToLogo(f)) } catch (e) { setErr((e as Error).message) }
  }
  return (
    <div className="card sb-team">
      <b>{props.title}: logo và màu áo</b>
      <div className="row">
        <select style={{ flex: 1 }} value="" onChange={(e) => { const t = saved.find((x) => x.id === e.target.value); if (t) { props.onApply(t.color, t.logo); setNote(`Đã áp dụng "${t.name}".`) } }}>
          <option value="">{saved.length ? 'Chọn đội đã lưu…' : 'Chưa có đội nào được lưu'}</option>
          {saved.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <button className="btn sm" onClick={() => void saveTeam()} title="Lưu logo + màu này theo tên đội để dùng lại">💾 Lưu đội này</button>
      </div>
      {note && <div className="muted small-note">{note}</div>}
      <div className="sb-logo-row">
        <div className="sb-logo">{props.logo ? <img src={props.logo} alt="" /> : 'Chưa có logo'}</div>
        <label className="btn sm">Chọn ảnh…<input type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} /></label>
        {props.logo && <button className="btn sm ghost" onClick={() => props.onLogo(null)}>Bỏ logo</button>}
      </div>
      {err && <div className="err">{err}</div>}
      <div className="sb-swatches">
        {SWATCHES.map((sw) => <button key={sw} className={`sb-sw ${c.toLowerCase() === sw ? 'on' : ''}`} style={{ background: sw }} title={sw} onClick={() => setColor(sw, true)} />)}
        <input className="sb-color" type="color" value={c} onChange={(e) => setColor(e.target.value)} title="Chọn màu khác" />
      </div>
      <div className="muted small-note">Màu này dùng cho ô điểm, viền đội và hiệu ứng ghi điểm trên bảng.</div>
    </div>
  )
}

/** Nối bảng với một trận Live Stats: điểm, đội, hiệp và đồng hồ lấy từ trận, không cần bấm hai nơi. */
function GameLink({ b, onPatch }: { b: Board; onPatch: (p: Partial<Board>) => void }) {
  const games = useData((s) => s.games)
  const squads = useData((s) => s.squads)
  const orgId = useUi((s) => s.orgId)
  const orgSquads = new Set(squads.filter((q) => q.orgId === orgId).map((q) => q.id))
  const list = games.filter((g) => orgSquads.has(g.squadId)).sort((a, c) => (c.date || '').localeCompare(a.date || ''))
  const name = (id: string) => squads.find((q) => q.id === id)?.name ?? ''
  const label = (g: (typeof games)[number]) => {
    const h = g.homeName || name(g.squadId), a = g.awayName || (g.awaySquadId ? name(g.awaySquadId) : '')
    return `${g.date ? g.date + ' · ' : ''}${h && a ? `${h} vs ${a}` : g.title}`
  }
  return (
    <div className="card stack">
      <b>🔗 Nối với Live Stats</b>
      <select value={b.gameId ?? ''} onChange={(e) => onPatch({ gameId: e.target.value || null })}>
        <option value="">Không nối (bảng chạy độc lập, tự bấm điểm)</option>
        {list.map((g) => <option key={g.id} value={g.id}>{label(g)}</option>)}
      </select>
      {b.gameId
        ? <div className="ok-box">Đang nối: điểm lấy từ các pha ghi điểm bạn bấm trong Live Stats (2 điểm, 3 điểm, ném phạt), tên đội, hiệp và đồng hồ lấy từ chính trận đó. Sửa hoặc xoá một pha thì tỉ số trên livestream đổi theo. Phòng live vẫn bấm được ĐỒNG HỒ và HIỆP (trên điện thoại hoặc ô điều khiển bên dưới), đó chính là đồng hồ của trận nên người bấm stats cũng thấy cùng giờ. Nút cộng/trừ điểm bị ẩn.</div>
        : <div className="muted small-note">Chọn trận đang bấm Live Stats để tỉ số trên màn hình livestream tự đổi theo. Đội, hiệp và đồng hồ cũng lấy từ trận.</div>}
    </div>
  )
}

/** Khu Livestream: hỏi có ghi live stats không. Có thì tạo trận riêng (tách khỏi mổ băng / Live Stats của HLV) và nối với bảng. */
function StreamStatsBox({ b, onPatch, onOpenStats }: { b: Board; onPatch: (p: Partial<Board>) => void; onOpenStats: () => void }) {
  const orgId = useUi((s) => s.orgId)
  const { games, squads, ensureStreamSquad, addGame, setClock } = useData()
  const key = `gr-sb-nostats-${b.id}`
  const [declined, setDeclined] = useState(() => { try { return localStorage.getItem(key) === '1' } catch { return false } })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const old = games.filter((g) => isStreamSquad(squads.find((q) => q.id === g.squadId)) && squads.find((q) => q.id === g.squadId)?.orgId === orgId)
    .sort((a, c) => (c.date || '').localeCompare(a.date || ''))
  const setDecl = (v: boolean) => { setDeclined(v); try { localStorage.setItem(key, v ? '1' : '0') } catch { /* bỏ qua */ } }
  const start = async () => {
    setBusy(true); setMsg('')
    const sq = await ensureStreamSquad(orgId)
    if (!sq) { setBusy(false); return }
    const { gameId } = addGame({ squadId: sq, title: `${b.home || 'HOME'} vs ${b.away || 'AWAY'}`, date: today(), homeName: b.home, awayName: b.away }, [])
    // Chờ trận có trên máy chủ rồi mới nối với bảng.
    let ok = false
    for (let i = 0; i < 8 && !ok; i++) {
      await new Promise((r) => setTimeout(r, 500))
      const { data } = await supabase.from('games').select('id').eq('id', gameId).maybeSingle()
      ok = !!data
    }
    if (!ok) { setBusy(false); return setMsg('Chưa tạo được trận stats, thử lại.') }
    setClock(gameId, { periodLen: b.periodLen, clockPeriod: 1, clockRemaining: b.periodLen, clockRunning: false, clockStartedAt: null })
    onPatch({ gameId }); setBusy(false); setDecl(false); onOpenStats()
  }
  if (b.gameId) {
    return (
      <div className="card stack">
        <b>📊 Đang ghi live stats cho bảng này</b>
        <div className="ok-box">Tỉ số, hiệp, đồng hồ và các bảng so sánh lấy từ stats bạn bấm. Dữ liệu nằm riêng trong phần Livestream, không lẫn vào mổ băng / Live Stats của đội.</div>
        <div className="row wrap">
          <button className="btn primary" onClick={onOpenStats}>Mở giao diện bấm stats</button>
          <button className="btn ghost" onClick={() => onPatch({ gameId: null })}>Tắt ghi stats (giữ dữ liệu)</button>
        </div>
      </div>
    )
  }
  return (
    <div className="card stack">
      <b>📊 Bạn có muốn ghi live stats cho trận này không?</b>
      {declined ? (
        <div className="row wrap"><span className="muted small-note">Bảng chạy độc lập: tự bấm điểm và đồng hồ.</span><button className="btn sm" onClick={() => setDecl(false)}>Đổi ý, ghi stats</button></div>
      ) : (
        <>
          <div className="muted small-note">Chọn “Có” sẽ mở thêm giao diện bấm stats và các chỉ số phân tích riêng cho trận livestream này. Tỉ số trên màn hình tự đổi theo.</div>
          <div className="row wrap">
            <button className="btn primary" disabled={busy} onClick={start}>{busy ? 'Đang tạo…' : 'Có, ghi live stats'}</button>
            <button className="btn" disabled={busy} onClick={() => setDecl(true)}>Không, chỉ dùng bảng tỉ số</button>
          </div>
          {old.length > 0 && (
            <select value="" onChange={(e) => e.target.value && onPatch({ gameId: e.target.value })}>
              <option value="">Hoặc nối lại một trận stats livestream cũ…</option>
              {old.map((g) => <option key={g.id} value={g.id}>{g.date ? `${g.date} · ` : ''}{g.title}</option>)}
            </select>
          )}
        </>
      )}
      {msg && <div className="err small-note">{msg}</div>}
    </div>
  )
}
