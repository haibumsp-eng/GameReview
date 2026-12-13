import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { abbrOf, inkOn, mmss, qLabel, rgba, safeFont, useCompare, useSbLogos, useSbState, type BestPlayer, type Compare, type Panel, type SbState, type TeamTotals } from '../scoreboard/api'

/**
 * Bảng tỉ số cho livestream (OBS → Browser Source). Nền trong suốt, không cần đăng nhập.
 * Địa chỉ: <trang>#board=<view_token>&pos=top|bottom&align=left|right&scale=1.2 (mặc định: bên dưới, giữa)
 * Chỉ ĐỌC. Bảng gọn: [đội nhà · giờ/hiệp · đội khách] + dải tên giải và lỗi đồng đội.
 * Phòng live bật "so sánh chỉ số" thì thêm bảng so sánh 2 đội và cầu thủ nổi bật (cần nối bảng với trận Live Stats).
 */
/** Màu số điểm trên nền trắng: giữ đúng màu đội; chỉ khi màu quá sáng (vàng, lime) mới sẫm bớt (vẫn cùng tông) cho dễ đọc. */
/** Chia tên giải làm 2 dòng cân nhau (cắt ở khoảng trắng gần giữa nhất). */
function leagueRows(name: string, lines: number): string[] {
  const t = name.trim()
  if (lines < 2 || !t.includes(' ')) return [t]
  let best = -1, bd = 1e9
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && Math.abs(i - t.length / 2) < bd) { best = i; bd = Math.abs(i - t.length / 2) }
  return [t.slice(0, best), t.slice(best + 1)]
}

/** Tên giải kiểu HKBC: một hộp chữ kéo tới tận logo; chữ tự co lại cho vừa chiều rộng hộp (tối đa `max` px). */
function FitLeague({ rows, font, max }: { rows: string[]; font?: string; max: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const text = rows.join('|')
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      let fs = max
      el.style.fontSize = `${fs}px`
      const w = el.clientWidth
      const widest = () => Math.max(0, ...Array.from(el.children).map((c) => (c as HTMLElement).offsetWidth))
      while (fs > 10 && widest() > w) { fs -= 1; el.style.fontSize = `${fs}px` }
    }
    fit()
    void document.fonts?.ready.then(fit)
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [text, max, font])
  return <span ref={ref} className="sd-league" style={font ? { fontFamily: `'${font}', var(--font-display)` } : undefined}>{rows.map((t, i) => <span key={i} className="nb-lrow">{t}</span>)}</span>
}

/** Thời điểm nhãn +N chạm hộp điểm (ms): khi đó số điểm mới nhảy. */
const landMs = (pts: number) => (pts >= 3 ? 1000 : pts === 2 ? 750 : 500)
const STARS3: [number, number, number, number][] = [[-74, -26, 24, 0.05], [-38, -40, 18, 0.12], [8, -44, 26, 0.02], [54, -34, 18, 0.16], [84, -6, 24, 0.08], [62, 30, 17, 0.2], [-22, 34, 21, 0.14], [-78, 18, 17, 0.1]]
const STARS2: [number, number, number, number][] = [[-52, -30, 13, 0.05], [34, -38, 12, 0.1], [66, 4, 11, 0.15], [-34, 32, 11, 0.12]]

function numOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return '#111'
  const n = parseInt(m[1], 16)
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  if (lum <= 0.72) return hex
  const k = 0.62 / lum
  const h = (v: number) => Math.round(v * k).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

export type BoardTheme = 'nba' | 'hkbc'

export function BoardOverlay({ token, pos: posP, scale: scaleP, inline, bonus, theme: themeP = 'nba', align: alignP = 'center', leagueLines: linesP = 1, htLogo: htLogoP = 1 }: { token: string; pos: 'top' | 'bottom'; scale: number; inline?: boolean; bonus?: { home: number; away: number }; theme?: BoardTheme; align?: 'left' | 'center' | 'right'; leagueLines?: 1 | 2 | number; htLogo?: number }) {
  const { st, err, clock } = useSbState(token, 1000)
  const logos = useSbLogos(token, st)
  // Cỡ / vị trí / kiểu lưu trên máy chủ (đặt ở trang quản lý) thắng tham số trong link; xem trước trong app dùng giá trị đang chỉnh.
  const cfg = inline ? null : st?.cfg
  const htLogo = inline ? htLogoP : (cfg?.ht ?? htLogoP)
  const pos = cfg?.pos ?? posP, scale = cfg?.scale ?? scaleP, theme = cfg?.theme ?? themeP, align = cfg?.align ?? alignP, leagueLines = cfg?.lines ?? linesP
  const prev = useRef<{ home: number; away: number } | null>(null)
  // Hiệu ứng ghi điểm: ô logo + "+N" trượt từ mép ngoài vào che ô đội, giữ một lúc rồi trượt ra. 3 điểm nhiều hiệu ứng hơn 2 điểm.
  const [fx, setFx] = useState<{ side: 'home' | 'away'; pts: number; n: number } | null>(null)
  const fxN = useRef(0)
  // Tự thu nhỏ nếu bảng rộng hơn khung OBS (nguồn Browser mặc định chỉ 800×600): không bao giờ bị cắt mép.
  const wrapRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  useLayoutEffect(() => {
    const measure = () => {
      const w = wrapRef.current?.clientWidth, i = innerRef.current?.offsetWidth, ih = innerRef.current?.offsetHeight
      const H = inline ? wrapRef.current?.parentElement?.clientHeight : window.innerHeight
      if (w && i) {
        const fw = (w - (align === 'center' ? 24 : 48)) / (i * scale)
        const fh = H && ih ? (H - 24) / (ih * scale) : 1
        setFit(Math.min(1, fw, fh)) // vừa cả chiều ngang lẫn chiều dọc khung: bảng to (so sánh) không bị cắt
      }
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (wrapRef.current) ro.observe(wrapRef.current)
    if (innerRef.current) ro.observe(innerRef.current)
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [scale, !!st]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (inline) return // xem trước ngay trong app: không đổi nền cả trang
    document.documentElement.classList.add('obs')
    return () => document.documentElement.classList.remove('obs')
  }, [inline])

  // Điểm thật (+ điểm thử khi xem trước). Điểm HIỂN THỊ chậm hơn một nhịp khi ghi điểm: nhãn +N bật lên, sao nổ, logo sáng,
  // rồi nhãn rơi xuống hộp điểm thì số mới nhảy thêm. Giảm điểm / sửa điểm thì đổi ngay.
  const realH = (st?.score.home ?? 0) + (bonus?.home ?? 0), realA = (st?.score.away ?? 0) + (bonus?.away ?? 0)
  const [disp, setDisp] = useState<{ home: number; away: number } | null>(null)
  const latest = useRef({ home: 0, away: 0 })
  const landT = useRef<ReturnType<typeof setTimeout> | null>(null)
  latest.current = { home: realH, away: realA }
  const hasSt = !!st
  useEffect(() => {
    if (!hasSt) return
    const pv = prev.current
    const dh = pv ? realH - pv.home : 0, da = pv ? realA - pv.away : 0
    if (pv && (dh > 0 || da > 0)) {
      const pts = Math.max(dh, da)
      setFx({ side: dh >= da ? 'home' : 'away', pts, n: ++fxN.current })
      if (landT.current) clearTimeout(landT.current)
      landT.current = setTimeout(() => { landT.current = null; setDisp({ ...latest.current }) }, landMs(pts))
    } else if (!landT.current) setDisp({ home: realH, away: realA })
    prev.current = { home: realH, away: realA }
  }, [realH, realA, hasSt]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (landT.current) clearTimeout(landT.current) }, [])
  const shownH = disp?.home ?? realH, shownA = disp?.away ?? realA
  useEffect(() => {
    if (!fx) return
    const t = setTimeout(() => setFx(null), fx.pts >= 3 ? 2300 : fx.pts === 2 ? 1700 : 1300)
    return () => clearTimeout(t)
  }, [fx])

  // Bảng so sánh (đội hoặc cầu thủ): trượt lên khi hiện, trượt xuống khi ẩn. Mỗi lúc hiện một bảng.
  const wantPanel: Panel = st?.panel ?? ''
  const [shown, setShown] = useState<Panel>('')
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (wantPanel) { setShown(wantPanel); setLeaving(false); return }
    if (!shown) return
    setLeaving(true)
    const t = setTimeout(() => { setShown(''); setLeaving(false) }, shown === 'half' || shown === 'full' ? 1000 : 600)
    return () => clearTimeout(t)
  }, [wantPanel]) // eslint-disable-line react-hooks/exhaustive-deps
  const compare = useCompare(token, shown === 'compare' || shown === 'players')

  if (!st) return err ? <div className="obs-err">{err}</div> : null
  const tier = fx ? Math.min(3, fx.pts) : 0
  const leagueLogo = logos.league || (theme === 'hkbc' ? '/hkbc-logo.png' : null) // HKBC: logo HKBC mặc định nếu chưa tải logo giải
  const hAbbr = abbrOf(st.home, st.homeAbbr), aAbbr = abbrOf(st.away, st.awayAbbr)
  // Font tên giải + chữ viết tắt: mặc định JET = SVN-Avengeance (đóng gói sẵn); kiểu Stu.dium = SVN-Heathergreen.
  const saved = safeFont(st.leagueFont)
  const font = !saved || /^svn-aveng[ae]+nce$/i.test(saved) ? (theme === 'hkbc' ? 'SVN-Heathergreen' : 'SVN-Avengeance') : saved
  const side = (s: 'home' | 'away') => {
    const hit = fx?.side === s
    const abbr = s === 'home' ? hAbbr : aAbbr
    const logo = logos[s]
    const score = s === 'home' ? shownH : shownA
    return (
      <div className={`nb-team ${s} ${hit && tier >= 2 ? `fx fx${tier}` : ''}`} key={`t${s}${hit ? fx!.n : 0}`} style={{ ['--land' as string]: `${landMs(fx?.pts ?? 1)}ms` }}>
        <span className="nb-abbr">{abbr}</span>
        {logo ? <img className="nb-logo" src={logo} alt="" /> : <span className="nb-logo-ph" />}
        <svg className="nb-div" viewBox="0 0 10 30" aria-hidden><path d="M2 1 L7 15 L2 29" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <div className="nb-sbw">
          <div className="nb-scorebox">
            <span className="nb-score"><span className={`nb-num ${hit && score === (s === 'home' ? realH : realA) ? 'land' : ''}`} key={score}>{score}</span></span>
          </div>
          {hit && <span className={`nb-chip t${tier}`} key={`c${fx!.n}`}>+{fx!.pts}</span>}
          {hit && tier >= 2 && (tier >= 3 ? STARS3 : STARS2).map(([x, y, sz, d], i) => (
            <i key={`s${fx!.n}-${i}`} className="nb-star" style={{ ['--x' as string]: `${s === 'home' ? x : -x}px`, ['--y' as string]: `${y}px`, fontSize: sz, animationDelay: `${d}s` }}>✦</i>
          ))}
        </div>
      </div>
    )
  }
  // Kiểu Stu.dium: hai hàng [thanh cam: logo + tên đội | ô xanh: điểm], dưới là tên giải và ô xám đồng hồ + hiệp.
  const sdRow = (s: 'home' | 'away') => {
    const hit = fx?.side === s
    const logo = logos[s]
    const score = s === 'home' ? shownH : shownA
    const name = (s === 'home' ? st.home : st.away) || (s === 'home' ? 'HOME' : 'AWAY')
    const f = st.fouls?.[s]
    return (
      <div className={`sd-row ${s} ${hit && tier >= 2 ? `fx fx${tier}` : ''}`} key={`r${s}${hit ? fx!.n : 0}`} style={{ ['--land' as string]: `${landMs(fx?.pts ?? 1)}ms` }}>
        <div className="sd-bar">
          {logo && <img className="sd-logo" src={logo} alt="" />}
          <div className="sd-nm">
            <span className="sd-name">{name}</span>
            <span className="sd-dashes">{[0, 1, 2, 3, 4].map(i => <i key={i} className={i < (f ?? 0) ? 'on' : ''} />)}</span>
          </div>
        </div>
        <div className="sd-sbw">
          <div className="sd-score">
            <span className={`nb-num ${hit && score === (s === 'home' ? realH : realA) ? 'land' : ''}`} key={score}>{score}</span>
          </div>
          {hit && <span className={`nb-chip t${tier}`} key={`c${fx!.n}`}>+{fx!.pts}</span>}
          {hit && tier >= 2 && (tier >= 3 ? STARS3 : STARS2).map(([x, y, sz, d], i) => (
            <i key={`s${fx!.n}-${i}`} className="nb-star" style={{ ['--x' as string]: `${x * 0.8}px`, ['--y' as string]: `${y * 0.9}px`, fontSize: sz, animationDelay: `${d}s` }}>✦</i>
          ))}
        </div>
      </div>
    )
  }
  const foulCell = (n: number | undefined, s: 'home' | 'away') =>
    <span className={`nb-fouls ${s} ${n != null && n >= 5 ? 'bonus' : ''}`}>{n != null && (st.linked || n > 0) ? `FOULS ${n}${n >= 5 ? ' · BONUS' : ''}` : ''}</span>
  const fouls = st.fouls
  const info: Info = { home: st.home, away: st.away, hc: st.homeColor, ac: st.awayColor, hl: logos.home, al: logos.away }
  const panelEl = shown === 'compare' ? <TeamPanel key="t" st={info} data={compare} leaving={leaving} pos={pos} />
    : shown === 'players' ? <PlayerPanel key="p" st={info} data={compare} leaving={leaving} pos={pos} /> : null
  const htEl = (shown === 'half' || shown === 'full') ? (theme === 'hkbc'
    ? <HalfTime key={shown} kind={shown} st={st} logos={logos} league={st.league} leaving={leaving} scale={inline ? 1 : scale} inline={!!inline} />
    : <HalfTimeJet key={shown} kind={shown} st={st} logos={logos} leaving={leaving} scale={inline ? 1 : scale} inline={!!inline} logoScale={htLogo} />) : null

  return (
    <>
    <div ref={wrapRef} className={`obs-wrap ${pos} ${inline ? 'inline' : ''} ${align === 'center' ? 'ac' : ''}`} style={{
      ['--home' as string]: st.homeColor, ['--home-ink' as string]: inkOn(st.homeColor), ['--home-g' as string]: rgba(st.homeColor, 0.8), ['--home-num' as string]: numOn(st.homeColor),
      ['--lg-font' as string]: `'${font}', var(--font-display)`,
      ['--away' as string]: st.awayColor, ['--away-ink' as string]: inkOn(st.awayColor), ['--away-g' as string]: rgba(st.awayColor, 0.8), ['--away-num' as string]: numOn(st.awayColor),
    }}>
      <div ref={innerRef} className={`obs-fit nb-stack ${pos} ${(shown === 'half' || shown === 'full') && !leaving ? 'ht-hide' : ''}`} style={{
        // Không dùng translateX(-50%) (nửa điểm ảnh làm chữ mờ) và bỏ hẳn transform khi cỡ = 100%: chữ sắc nét.
        transform: Math.abs(scale * fit - 1) < 0.001 ? 'none' : `scale(${scale * fit})`,
        transformOrigin: `${pos === 'top' ? 'top' : 'bottom'} ${align}`,
        ...(align === 'left' ? { margin: '0 0 0 24px' } : align === 'right' ? { margin: '0 24px 0 auto' } : {}),
      }}>
        {pos === 'bottom' && panelEl}
        {theme === 'hkbc' ? (
          <div className="sd">
            <div className="sd-panel">
            {sdRow('home')}
            {sdRow('away')}
            <div className="sd-foot">
              <div className="sd-info">
                <span className="sd-q">{st.period <= 4 ? <>{st.period}<sup>{['ST', 'ND', 'RD', 'TH'][st.period - 1]}</sup></> : `OT${st.period - 4}`}</span>
                <span className={`sd-time ${st.running ? 'run' : ''}`}>{mmss(clock)}</span>
              </div>
              {leagueLogo && <img className="sd-llogo" src={leagueLogo} alt="" />}
            </div>
            </div>
          </div>
        ) : (
        <div className={`nb ${fx ? `fx${tier} ${fx.side}` : ''}`}>
          <div className="nb-row">
            {side('home')}
            <div className="nb-mid">
              <span className={`nb-clock ${st.running ? 'run' : ''}`}>{mmss(clock)}</span>
              <span className="nb-q">{qLabel(st.period)}</span>
            </div>
            {side('away')}
          </div>
          <div className="nb-strip">
            {foulCell(fouls?.home, 'home')}
            <span className="nb-leaguebox">
              {leagueLogo && <img className="nb-llogo" src={leagueLogo} alt="" />}
              <span className="nb-league" style={font ? { fontFamily: `'${font}', var(--font-display)` } : undefined}>{leagueRows(st.league, leagueLines).map((t, i) => <span key={i} className="nb-lrow">{t}</span>)}</span>
            </span>
            {foulCell(fouls?.away, 'away')}
          </div>
        </div>
        )}
        {pos === 'top' && panelEl}
        {err && <div className="obs-err small">{err}</div>}
      </div>
      {!inline && htEl}
    </div>
    {inline && htEl}
    </>
  )
}

const pct = (m?: number, a?: number) => (a ? `${Math.round(((m ?? 0) / a) * 100)}%` : '–')
const n0 = (v?: number) => v ?? 0

/** Số chạy từ 0 lên giá trị thật (mỗi lần số đổi chạy lại từ số cũ). */
function Count({ to, delay = 0, fmt }: { to: number; delay?: number; fmt?: (v: number) => string }) {
  const [v, setV] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    const start = from.current, t0 = performance.now() + delay
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 700))
      const e = 1 - Math.pow(1 - k, 3)
      setV(start + (to - start) * e)
      if (k < 1) raf = requestAnimationFrame(tick); else from.current = to
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, delay])
  return <>{fmt ? fmt(v) : Math.round(v)}</>
}

/** Tiêu đề: từng chữ nảy ra lần lượt. */
function PopTitle({ text }: { text: string }) {
  return <b className="nc-title">{Array.from(text).map((c, i) => <span key={i} style={{ ['--k' as string]: i }}>{c === ' ' ? ' ' : c}</span>)}</b>
}

type Info = { home: string; away: string; hc: string; ac: string; hl: string | null; al: string | null }
type Row = { label: string; hv: number; av: number; hs: string | number; as: string | number; lowerBetter?: boolean; hf?: (v: number) => string; af?: (v: number) => string }

function Rows({ rows, base = 0 }: { rows: Row[]; base?: number }) {
  return (
    <>
      {rows.map((r, i) => {
        const tot = r.hv + r.av
        const hw = tot ? (r.hv / tot) * 100 : 50
        const hGood = r.lowerBetter ? r.hv <= r.av : r.hv >= r.av, aGood = r.lowerBetter ? r.av <= r.hv : r.av >= r.hv
        const d = base + i * 90
        return (
          <div className="nc-row" key={r.label} style={{ ['--i' as string]: i, animationDelay: `${d + 250}ms` }}>
            <span className={`nc-v home ${hGood ? 'lead' : ''}`}><Count to={r.hv} delay={d + 300} fmt={r.hf ?? (() => String(r.hs))} /></span>
            <span className="nc-mid"><span className="nc-label" style={{ animationDelay: `${d + 300}ms` }}>{r.label}</span>
              <span className="nc-bar"><i className="home" style={{ width: `${hw}%`, animationDelay: `${d + 350}ms` }} /><i className="away" style={{ width: `${100 - hw}%`, animationDelay: `${d + 350}ms` }} /></span></span>
            <span className={`nc-v away ${aGood ? 'lead' : ''}`}><Count to={r.av} delay={d + 300} fmt={r.af ?? (() => String(r.as))} /></span>
          </div>
        )
      })}
    </>
  )
}

function Shell({ title, st, leaving, pos, children }: { title: string; st: Info; leaving: boolean; pos: 'top' | 'bottom'; children: React.ReactNode }) {
  return (
    <div className={`nc ${pos} ${leaving ? 'out' : 'in'}`}>
      <div className="nc-head">
        <span className="nc-t home">{st.hl && <img src={st.hl} alt="" />}<span className="nc-tn" style={{ color: st.hc }}>{st.home}</span></span>
        <PopTitle text={title} />
        <span className="nc-t away"><span className="nc-tn" style={{ color: st.ac }}>{st.away}</span>{st.al && <img src={st.al} alt="" />}</span>
      </div>
      {children}
    </div>
  )
}

/** So sánh ĐỘI. */
function TeamPanel({ st, data, leaving, pos }: { st: Info; data: Compare | null; leaving: boolean; pos: 'top' | 'bottom' }) {
  if (!data) return null
  const h: TeamTotals = data.home ?? {}, a: TeamTotals = data.away ?? {}
  const ratio = (m?: number, x?: number) => (n0(x) ? n0(m) / n0(x) : 0)
  const rows: Row[] = [
    { label: 'ĐIỂM', hv: n0(h.pts), av: n0(a.pts), hs: n0(h.pts), as: n0(a.pts) },
    { label: 'NÉM RỔ', hv: ratio(h.fgm, h.fga), av: ratio(a.fgm, a.fga), hs: '', as: '', hf: () => `${n0(h.fgm)}/${n0(h.fga)} · ${pct(h.fgm, h.fga)}`, af: () => `${n0(a.fgm)}/${n0(a.fga)} · ${pct(a.fgm, a.fga)}` },
    { label: '3 ĐIỂM', hv: ratio(h.tpm, h.tpa), av: ratio(a.tpm, a.tpa), hs: '', as: '', hf: () => `${n0(h.tpm)}/${n0(h.tpa)}`, af: () => `${n0(a.tpm)}/${n0(a.tpa)}` },
    { label: 'NÉM PHẠT', hv: ratio(h.ftm, h.fta), av: ratio(a.ftm, a.fta), hs: '', as: '', hf: () => `${n0(h.ftm)}/${n0(h.fta)}`, af: () => `${n0(a.ftm)}/${n0(a.fta)}` },
    { label: 'REBOUND', hv: n0(h.reb), av: n0(a.reb), hs: n0(h.reb), as: n0(a.reb) },
    { label: 'KIẾN TẠO', hv: n0(h.ast), av: n0(a.ast), hs: n0(h.ast), as: n0(a.ast) },
    { label: 'CƯỚP BÓNG', hv: n0(h.stl), av: n0(a.stl), hs: n0(h.stl), as: n0(a.stl) },
    { label: 'CHẮN BÓNG', hv: n0(h.blk), av: n0(a.blk), hs: n0(h.blk), as: n0(a.blk) },
    { label: 'MẤT BÓNG', hv: n0(h.tov), av: n0(a.tov), hs: n0(h.tov), as: n0(a.tov), lowerBetter: true },
  ]
  return <Shell title="SO SÁNH ĐỘI" st={st} leaving={leaving} pos={pos}><Rows rows={rows} base={250} /></Shell>
}

/** So sánh CẦU THỦ nổi bật nhất của mỗi đội. */
function PlayerPanel({ st, data, leaving, pos }: { st: Info; data: Compare | null; leaving: boolean; pos: 'top' | 'bottom' }) {
  if (!data) return null
  const hp: BestPlayer | null = data.best?.home ?? null, ap: BestPlayer | null = data.best?.away ?? null
  const card = (p: BestPlayer | null, s: 'home' | 'away') => (
    <div className={`np-card ${s}`}>
      {p ? <>
        <span className="np-no">#{p.number}</span>
        <span className="np-name">{p.name}</span>
        <span className="np-team">{(s === 'home' ? st.hl : st.al) && <img src={(s === 'home' ? st.hl : st.al)!} alt="" />}{s === 'home' ? st.home : st.away}</span>
      </> : <span className="np-name np-none">CHƯA CÓ SỐ LIỆU</span>}
    </div>
  )
  const g = (v: (p: BestPlayer) => number) => [hp ? v(hp) : 0, ap ? v(ap) : 0] as const
  const mk = (label: string, v: (p: BestPlayer) => number, lowerBetter?: boolean): Row => { const [x, y] = g(v); return { label, hv: x, av: y, hs: x, as: y, lowerBetter } }
  const rows: Row[] = [mk('ĐIỂM', (p) => p.pts), mk('REBOUND', (p) => p.reb), mk('KIẾN TẠO', (p) => p.ast), mk('CƯỚP BÓNG', (p) => p.stl), mk('CHẮN BÓNG', (p) => p.blk), mk('MẤT BÓNG', (p) => p.tov, true)]
  return (
    <Shell title="SO SÁNH CẦU THỦ" st={st} leaving={leaving} pos={pos}>
      <div className="np-cards">{card(hp, 'home')}{card(ap, 'away')}</div>
      <Rows rows={rows} base={450} />
    </Shell>
  )
}

/** Graphic HALF TIME / FULL TIME (Stu.dium): nền xanh + vòng cam mở từ giữa ra hai bên, logo trượt ra hai đầu, hiện tên đội và tỉ số. Khung gốc 1500×560. */
function HalfTime({ kind, st, logos, league, leaving, scale, inline }: { kind: 'half' | 'full'; st: SbState; logos: { home: string | null; away: string | null }; league: string; leaving: boolean; scale: number; inline: boolean }) {
  const [k, setK] = useState(1)
  useEffect(() => {
    const m = () => setK(inline ? ((document.querySelector('.obs-stage') as HTMLElement | null)?.clientWidth ?? 960) / 1920 : Math.min(1, (window.innerWidth - 24) / 1500)) // xem trước: đúng tỉ lệ như khung OBS 1920
    m(); window.addEventListener('resize', m); return () => window.removeEventListener('resize', m)
  }, [inline])
  const team = (s: 'home' | 'away') => {
    const name = (s === 'home' ? st.home : st.away) || (s === 'home' ? 'HOME' : 'AWAY')
    const logo = logos[s]
    return (
      <>
        <div className={`ht-logo ${s}`}>{logo ? <img src={logo} alt="" /> : <span>{(s === 'home' ? st.homeAbbr : st.awayAbbr) || name.slice(0, 3)}</span>}</div>
        <div className={`ht-name ${s}`}><span style={{ fontSize: name.length > 18 ? 26 : name.length > 12 ? 32 : 38 }}>{name}</span></div>
      </>
    )
  }
  return (
    <div className={`ht-wrap ${leaving ? 'out' : 'in'}`} style={{ ['--k' as string]: k * scale }}>
      <div className="ht">
        <div className="ht-bg" />
        <div className="ht-orb" />
        <div className="ht-title">{league}</div>
        <div className="ht-label">{kind === 'half' ? 'HALF TIME' : 'FULL TIME'}</div>
        <div className="ht-score"><b>{st.score.home}</b><i>–</i><b>{st.score.away}</b></div>
        {team('home')}{team('away')}
      </div>
    </div>
  )
}

/** Graphic HALF / FULL TIME kiểu JET: logo league phía trên, dải đen bo góc [logo | điểm | HALF | điểm | logo] mở từ giữa ra hai bên. Khung gốc 1200 rộng. */
function HalfTimeJet({ kind, st, logos, leaving, scale, inline, logoScale }: { logoScale: number; kind: 'half' | 'full'; st: SbState; logos: { home: string | null; away: string | null; league: string | null }; leaving: boolean; scale: number; inline: boolean }) {
  const [k, setK] = useState(1)
  useEffect(() => {
    const m = () => setK(inline ? ((document.querySelector('.obs-stage') as HTMLElement | null)?.clientWidth ?? 960) / 1920 : Math.min(1, (window.innerWidth - 24) / 1200))
    m(); window.addEventListener('resize', m); return () => window.removeEventListener('resize', m)
  }, [inline])
  const logoCell = (s: 'home' | 'away') => {
    const name = (s === 'home' ? st.home : st.away) || (s === 'home' ? 'HOME' : 'AWAY')
    return <div className={`gt-logo ${s}`}>{logos[s] ? <img src={logos[s]!} alt="" /> : <span>{name}</span>}</div>
  }
  const num = (s: 'home' | 'away') => <div className={`gt-num ${s}`}><b style={{ color: numOn(s === 'home' ? st.homeColor : st.awayColor) }}>{s === 'home' ? st.score.home : st.score.away}</b></div>
  return (
    <div className={`gt-wrap ${leaving ? 'out' : 'in'}`} style={{ ['--k' as string]: k * scale }}>
      <div className="gt-top" style={{ transform: `scale(${logoScale})` }}><div className="gt-topin">{logos.league ? <img src={logos.league} alt="" /> : <span>{st.league}</span>}</div></div>
      <div className="gt-strip">
        {logoCell('home')}{num('home')}
        <div className="gt-mid"><span>{kind === 'half' ? 'HALF' : 'FULL'}</span></div>
        {num('away')}{logoCell('away')}
      </div>
    </div>
  )
}
