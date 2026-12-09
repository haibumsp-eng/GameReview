import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { abbrOf, inkOn, mmss, qLabel, rgba, safeFont, useCompare, useSbLogos, useSbState, type BestPlayer, type Compare, type TeamTotals } from '../scoreboard/api'

/**
 * Bảng tỉ số cho livestream (OBS → Browser Source). Nền trong suốt, không cần đăng nhập.
 * Địa chỉ: <trang>#board=<view_token>&pos=top|bottom&scale=1.2
 * Chỉ ĐỌC. Bảng gọn: [đội nhà · giờ/hiệp · đội khách] + dải tên giải và lỗi đồng đội.
 * Phòng live bật "so sánh chỉ số" thì thêm bảng so sánh 2 đội và cầu thủ nổi bật (cần nối bảng với trận Live Stats).
 */
export function BoardOverlay({ token, pos, scale, inline, bonus }: { token: string; pos: 'top' | 'bottom'; scale: number; inline?: boolean; bonus?: { home: number; away: number } }) {
  const { st, err, clock } = useSbState(token, 1000)
  const logos = useSbLogos(token, st)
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
      const w = wrapRef.current?.clientWidth, i = innerRef.current?.offsetWidth
      if (w && i) setFit(Math.min(1, (w - 24) / (i * scale)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (wrapRef.current) ro.observe(wrapRef.current)
    if (innerRef.current) ro.observe(innerRef.current)
    return () => ro.disconnect()
  }, [scale, !!st]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (inline) return // xem trước ngay trong app: không đổi nền cả trang
    document.documentElement.classList.add('obs')
    return () => document.documentElement.classList.remove('obs')
  }, [inline])

  // Điểm hiển thị = điểm thật (+ điểm thử khi xem trước). Tăng lên thì chạy hiệu ứng.
  const shownH = (st?.score.home ?? 0) + (bonus?.home ?? 0), shownA = (st?.score.away ?? 0) + (bonus?.away ?? 0)
  useEffect(() => {
    if (!st) return
    const pv = prev.current
    if (pv) {
      const dh = shownH - pv.home, da = shownA - pv.away
      if (dh > 0 || da > 0) setFx({ side: dh >= da ? 'home' : 'away', pts: Math.max(dh, da), n: ++fxN.current })
    }
    prev.current = { home: shownH, away: shownA }
  }, [shownH, shownA]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!fx) return
    const t = setTimeout(() => setFx(null), fx.pts >= 3 ? 2500 : fx.pts === 2 ? 1800 : 1300)
    return () => clearTimeout(t)
  }, [fx])

  // Bảng so sánh: vào bằng hiệu ứng trượt, ra có hiệu ứng rồi mới gỡ.
  const wantCompare = st?.panel === 'compare'
  const [showCompare, setShowCompare] = useState(false)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (wantCompare) { setShowCompare(true); setLeaving(false); return }
    if (!showCompare) return
    setLeaving(true)
    const t = setTimeout(() => { setShowCompare(false); setLeaving(false) }, 450)
    return () => clearTimeout(t)
  }, [wantCompare]) // eslint-disable-line react-hooks/exhaustive-deps
  const compare = useCompare(token, showCompare)

  if (!st) return err ? <div className="obs-err">{err}</div> : null
  const tier = fx ? Math.min(3, fx.pts) : 0
  const hAbbr = abbrOf(st.home, st.homeAbbr), aAbbr = abbrOf(st.away, st.awayAbbr)
  const font = safeFont(st.leagueFont)
  const side = (s: 'home' | 'away') => {
    const hit = fx?.side === s
    const abbr = s === 'home' ? hAbbr : aAbbr
    const logo = logos[s]
    const score = s === 'home' ? shownH : shownA
    return (
      <div className={`nb-team ${s} ${hit ? `fx fx${tier}` : ''}`} key={`t${s}${hit ? fx!.n : 0}`}>
        <span className="nb-abbr">{abbr}</span>
        <div className="nb-body">
          {logo && <img className="nb-logo" src={logo} alt="" />}
          <span className="nb-score"><span className="nb-num" key={score}>{score}</span></span>
        </div>
        {hit && (
          <div className={`nb-fly ${s} t${tier}`}>
            {logo && <img className="nb-fly-logo" src={logo} alt="" />}
            <b className="nb-fly-pts">+{fx!.pts}</b>
          </div>
        )}
      </div>
    )
  }
  const foulCell = (n: number | undefined, s: 'home' | 'away') =>
    <span className={`nb-fouls ${s} ${n != null && n >= 5 ? 'bonus' : ''}`}>{n != null ? `FOULS ${n}${n >= 5 ? ' · BONUS' : ''}` : ''}</span>
  const fouls = st.fouls

  return (
    <div ref={wrapRef} className={`obs-wrap ${pos} ${inline ? 'inline' : ''}`} style={{
      ['--home' as string]: st.homeColor, ['--home-ink' as string]: inkOn(st.homeColor), ['--home-g' as string]: rgba(st.homeColor, 0.8),
      ['--away' as string]: st.awayColor, ['--away-ink' as string]: inkOn(st.awayColor), ['--away-g' as string]: rgba(st.awayColor, 0.8),
    }}>
      <div ref={innerRef} className={`obs-fit nb-stack ${pos}`} style={{ transform: `translateX(-50%) scale(${scale * fit})`, transformOrigin: pos === 'top' ? 'top center' : 'bottom center' }}>
        {pos === 'bottom' && showCompare && <ComparePanel st={{ home: hAbbr, away: aAbbr, hc: st.homeColor, ac: st.awayColor }} data={compare} leaving={leaving} pos={pos} />}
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
            <span className="nb-league" style={font ? { fontFamily: `'${font}', var(--font-display)` } : undefined}>{st.league}</span>
            {foulCell(fouls?.away, 'away')}
          </div>
        </div>
        {pos === 'top' && showCompare && <ComparePanel st={{ home: hAbbr, away: aAbbr, hc: st.homeColor, ac: st.awayColor }} data={compare} leaving={leaving} pos={pos} />}
        {err && <div className="obs-err small">{err}</div>}
      </div>
    </div>
  )
}

const pct = (m?: number, a?: number) => (a ? `${Math.round(((m ?? 0) / a) * 100)}%` : '–')

function ComparePanel({ st, data, leaving, pos }: { st: { home: string; away: string; hc: string; ac: string }; data: Compare | null; leaving: boolean; pos: 'top' | 'bottom' }) {
  if (!data) return null
  const h: TeamTotals = data.home ?? {}, a: TeamTotals = data.away ?? {}
  type Row = { label: string; hv: number; av: number; hs: string; as: string; lowerBetter?: boolean }
  const n = (v?: number) => v ?? 0
  const rows: Row[] = [
    { label: 'ĐIỂM', hv: n(h.pts), av: n(a.pts), hs: String(n(h.pts)), as: String(n(a.pts)) },
    { label: 'NÉM RỔ', hv: n(h.fga) ? n(h.fgm) / n(h.fga) : 0, av: n(a.fga) ? n(a.fgm) / n(a.fga) : 0, hs: `${n(h.fgm)}/${n(h.fga)} · ${pct(h.fgm, h.fga)}`, as: `${n(a.fgm)}/${n(a.fga)} · ${pct(a.fgm, a.fga)}` },
    { label: '3 ĐIỂM', hv: n(h.tpa) ? n(h.tpm) / n(h.tpa) : 0, av: n(a.tpa) ? n(a.tpm) / n(a.tpa) : 0, hs: `${n(h.tpm)}/${n(h.tpa)}`, as: `${n(a.tpm)}/${n(a.tpa)}` },
    { label: 'NÉM PHẠT', hv: n(h.fta) ? n(h.ftm) / n(h.fta) : 0, av: n(a.fta) ? n(a.ftm) / n(a.fta) : 0, hs: `${n(h.ftm)}/${n(h.fta)}`, as: `${n(a.ftm)}/${n(a.fta)}` },
    { label: 'REBOUND', hv: n(h.reb), av: n(a.reb), hs: String(n(h.reb)), as: String(n(a.reb)) },
    { label: 'KIẾN TẠO', hv: n(h.ast), av: n(a.ast), hs: String(n(h.ast)), as: String(n(a.ast)) },
    { label: 'CƯỚP BÓNG', hv: n(h.stl), av: n(a.stl), hs: String(n(h.stl)), as: String(n(a.stl)) },
    { label: 'CHẮN BÓNG', hv: n(h.blk), av: n(a.blk), hs: String(n(h.blk)), as: String(n(a.blk)) },
    { label: 'MẤT BÓNG', hv: n(h.tov), av: n(a.tov), hs: String(n(h.tov)), as: String(n(a.tov)), lowerBetter: true },
  ]
  const player = (p: BestPlayer | null, s: 'home' | 'away') => p && (
    <div className={`nc-player ${s}`}>
      <span className="nc-pno">#{p.number}</span>
      <span className="nc-pname">{p.name}</span>
      <span className="nc-pstat"><b>{p.pts}</b> ĐIỂM · <b>{p.reb}</b> REB · <b>{p.ast}</b> AST{p.stl ? <> · <b>{p.stl}</b> STL</> : null}{p.blk ? <> · <b>{p.blk}</b> BLK</> : null}</span>
    </div>
  )
  return (
    <div className={`nc ${pos} ${leaving ? 'out' : 'in'}`}>
      <div className="nc-head"><span style={{ color: st.hc }}>{st.home}</span><b>SO SÁNH CHỈ SỐ</b><span style={{ color: st.ac }}>{st.away}</span></div>
      {rows.map((r, i) => {
        const tot = r.hv + r.av
        const hw = tot ? (r.hv / tot) * 100 : 50
        const hGood = r.lowerBetter ? r.hv <= r.av : r.hv >= r.av, aGood = r.lowerBetter ? r.av <= r.hv : r.av >= r.hv
        return (
          <div className="nc-row" key={r.label} style={{ ['--i' as string]: i }}>
            <span className={`nc-v home ${hGood ? 'lead' : ''}`}>{r.hs}</span>
            <span className="nc-mid"><span className="nc-label">{r.label}</span>
              <span className="nc-bar"><i className="home" style={{ width: `${hw}%` }} /><i className="away" style={{ width: `${100 - hw}%` }} /></span></span>
            <span className={`nc-v away ${aGood ? 'lead' : ''}`}>{r.as}</span>
          </div>
        )
      })}
      {(data.best?.home || data.best?.away) && (
        <div className="nc-best"><div className="nc-bhead">CẦU THỦ NỔI BẬT</div>{player(data.best.home, 'home')}{player(data.best.away, 'away')}</div>
      )}
    </div>
  )
}
