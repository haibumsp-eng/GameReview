import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { foreignSquad, isJetGame, isJetSquad, isStreamSquad, myOrgRole, toast, useData, useUi } from '../store'
import { defaultLabel, foldVi, parseYouTubeId } from '../util'
import { alertDialog, confirmDialog } from '../lib/dialog'

interface VideoDraft { key: string; id?: string; label: string; link: string }
const linkOf = (id: string) => `https://youtu.be/${id}`

/** Mở cửa sổ sửa thông tin trận (tên, ngày, tên hai đội, link từng hiệp). */
export const editGame = (gameId: string) => useUi.getState().set({ editGameId: gameId })

/** Đặt một lần ở gốc trang; mở bằng editGame(). */
export function GameEditHost() {
  const id = useUi((s) => s.editGameId)
  const found = useData((s) => !!id && s.games.some((g) => g.id === id))
  return id && found ? <GameEditModal key={id} gameId={id} onClose={() => useUi.getState().set({ editGameId: null })} /> : null
}

function GameEditModal({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const { games, squads, orgs, saveGame, moveGame } = useData()
  const game = games.find((g) => g.id === gameId)!
  const squad = squads.find((s) => s.id === game.squadId)
  const stream = isStreamSquad(squad)
  const [f, setF] = useState({ title: game.title, date: game.date, home: game.homeName ?? '', away: game.awayName ?? '' })
  const [vids, setVids] = useState<VideoDraft[]>(() => useData.getState().videos.filter((v) => v.gameId === gameId)
    .sort((a, b) => a.position - b.position).map((v) => ({ key: v.id, id: v.id, label: v.label, link: linkOf(v.youtubeId) })))
  const [err, setErr] = useState('')
  const [squadId, setSquadId] = useState(game.squadId)
  // Chỉ chuyển giữa các tuyến thường của cùng đơn vị (không gồm Giải JET, Livestream).
  const canMove = !stream && !foreignSquad(game.squadId) && !isJetSquad(squad) && !isJetGame(game, squads) && myOrgRole(squad?.orgId ?? '') !== 'viewer'
  const targets = squads.filter((s) => s.orgId === squad?.orgId && !isStreamSquad(s) && !isJetSquad(s))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.dialog-back')) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const patch = (i: number, p: Partial<VideoDraft>) => setVids(vids.map((v, j) => (j === i ? { ...v, ...p } : v)))
  const move = (i: number, d: number) => { const l = [...vids]; [l[i], l[i + d]] = [l[i + d], l[i]]; setVids(l) }
  const remove = async (i: number) => {
    const v = vids[i]
    if (v.id) {
      const { data } = await supabase.from('clips').select('id').eq('video_id', v.id)
      const n = data?.length ?? 0
      if (!(await confirmDialog({
        title: `Xoá “${v.label}”?`, okText: 'Xoá', danger: true,
        message: `${n ? `${n} tình huống đã đánh dấu trong video này cũng bị xoá. ` : ''}Nếu chỉ dán nhầm link, hãy sửa ô link thay vì xoá. Video chỉ bị xoá khi bạn bấm Lưu.`,
      }))) return
    }
    setVids((l) => l.filter((x) => x.key !== v.key))
  }

  /** Ghép cầu thủ đã gắn trong trận với cầu thủ cùng tên ở tuyến mới. null = người dùng huỷ. */
  const matchPlayers = async (): Promise<Record<string, string> | null> => {
    const [cl, gp, pl] = await Promise.all([
      supabase.from('clips').select('clip_players(player_id)').eq('game_id', gameId).limit(5000),
      supabase.from('game_players').select('player_id').eq('game_id', gameId),
      supabase.from('playlists').select('player_ids').eq('game_id', gameId),
    ])
    if (cl.error || gp.error || pl.error) throw new Error((cl.error ?? gp.error ?? pl.error)!.message)
    const used = new Set<string>([
      ...((cl.data ?? []) as { clip_players: { player_id: string }[] }[]).flatMap((c) => c.clip_players.map((x) => x.player_id)),
      ...((gp.data ?? []) as { player_id: string | null }[]).flatMap((x) => (x.player_id ? [x.player_id] : [])),
      ...((pl.data ?? []) as { player_ids: string[] | null }[]).flatMap((x) => x.player_ids ?? []),
    ])
    const players = useData.getState().players
    const there = players.filter((p) => p.squadId === squadId)
    const map: Record<string, string> = {}
    const missing: string[] = []
    for (const p of players.filter((x) => used.has(x.id) && x.squadId === game.squadId)) {
      const same = there.filter((x) => foldVi(x.name.trim()) === foldVi(p.name.trim()))
      const hit = same.length > 1 ? same.find((x) => x.number === p.number) : same[0]
      if (hit) map[p.id] = hit.id
      else missing.push(p.name)
    }
    if (missing.length && !(await confirmDialog({
      title: 'Chuyển trận sang tuyến khác?', okText: 'Chuyển',
      message: `Tuyến mới chưa có ${missing.join(', ')}. Các tình huống vẫn giữ tên những người này, nhưng bộ lọc theo cầu thủ của tuyến mới sẽ không có họ. Muốn gắn lại đầy đủ thì thêm họ vào tuyến mới trước rồi hãy chuyển.`,
    }))) return null
    return map
  }

  const save = async () => {
    const title = f.title.trim()
    if (!title) return setErr('Nhập tên trận.')
    const bad = vids.filter((v) => !parseYouTubeId(v.link))
    if (bad.length) return setErr(`Link ở ô ${bad.map((v) => v.label.trim() || 'chưa đặt tên').join(', ')} không phải link YouTube hợp lệ.`)
    // Trận có chữ "JET" trong tên được xếp vào mục Giải JET: đơn vị không có mục này sẽ không thấy trận nữa.
    const toJet = !isJetGame(game, squads) && isJetGame({ ...game, title }, squads)
    if (toJet && !orgs.find((o) => o.id === squad?.orgId)?.jetEnabled) return setErr('Tên trận không được có chữ “JET” (dành riêng cho Giải JET).')
    const moving = squadId !== game.squadId
    const next = squads.find((s) => s.id === squadId)
    let map: Record<string, string> | null = {}
    if (moving) {
      try { map = await matchPlayers() } catch (x) { return setErr((x as Error).message) }
      if (!map) return
    }
    setBusy(true); setErr('')
    // Tên đội nhà đang là tên tuyến cũ thì đổi theo tuyến mới.
    const home = moving && next && f.home.trim() === squad?.name ? next.name : f.home.trim()
    let e = await saveGame(gameId, { title, date: f.date, homeName: home, awayName: f.away.trim() },
      vids.map((v, i) => ({ id: v.id, label: v.label.trim() || defaultLabel(i + 1), youtubeId: parseYouTubeId(v.link)! })))
    if (!e && moving) {
      e = await moveGame(gameId, squadId, map)
      const moved = useData.getState().games.find((g) => g.id === gameId)?.squadId === squadId
      if (moved) {
        if (useUi.getState().gameId === gameId) useUi.getState().set({ squadId })
        onClose()
        if (e) await alertDialog({ title: 'Đã chuyển trận', message: e })
        else toast(`Đã chuyển trận sang tuyến ${next?.name}`)
        return
      }
    }
    setBusy(false)
    if (e) return setErr(e)
    toast(toJet ? 'Đã lưu. Trận có chữ “JET” nên chuyển sang mục Giải JET.' : 'Đã lưu thông tin trận')
    onClose()
  }

  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="modal card stack ge-modal" role="dialog" aria-modal="true" aria-label="Sửa thông tin trận">
        <div className="row"><b className="grow">Sửa thông tin trận</b><button className="icon-btn" title="Đóng" onClick={onClose}>×</button></div>
        <div className="ge-grid">
          <label>Tên trận<input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void save()} /></label>
          <label>Ngày<input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label>Đội nhà<input placeholder={stream ? 'HOME' : squad?.name ?? 'HOME'} value={f.home} onChange={(e) => setF({ ...f, home: e.target.value })} /></label>
          <label>Đội khách<input placeholder="AWAY" value={f.away} onChange={(e) => setF({ ...f, away: e.target.value })} /></label>
        </div>
        {canMove && targets.length > 1 && (
          <label className="ge-squad">Tuyến đội
            <select value={squadId} onChange={(e) => setSquadId(e.target.value)}>
              {targets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
        {!stream && <>
          <label className="field-label">Video từng hiệp</label>
          {vids.length === 0 && <div className="muted small-note">Trận này chưa có video. Thêm link YouTube để mổ băng.</div>}
          {vids.map((v, i) => {
            const ok = !!parseYouTubeId(v.link)
            return (
              <div key={v.key} className="ge-video">
                <input aria-label="Tên hiệp" value={v.label} onChange={(e) => patch(i, { label: e.target.value })} />
                <input aria-label={`Link YouTube ${v.label}`} placeholder="Dán link YouTube…" value={v.link} onChange={(e) => patch(i, { link: e.target.value })} />
                <span className={`link-ok ${v.link.trim() ? (ok ? 'ok' : 'bad') : ''}`}>{v.link.trim() ? (ok ? '✓' : '✗') : ''}</span>
                <button className="icon-btn edit" title="Đưa lên trước" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button className="icon-btn edit" title="Đưa xuống sau" disabled={i === vids.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button className="icon-btn" title={`Xoá ${v.label}`} onClick={() => void remove(i)}>×</button>
              </div>
            )
          })}
          <div className="row"><button className="btn sm" onClick={() => setVids([...vids, { key: `n${Date.now()}`, label: defaultLabel(vids.length + 1), link: '' }])}>+ Thêm hiệp / OT</button></div>
          {vids.some((v) => v.id) && <div className="muted small-note">Đổi link thì các tình huống đã đánh dấu vẫn giữ nguyên mốc thời gian. Video mới lệch giờ so với video cũ thì các mốc sẽ lệch theo.</div>}
        </>}
        {err && <div className="err">{err}</div>}
        <div className="row"><button className="btn" onClick={onClose}>Huỷ</button><button className="btn primary grow-btn" disabled={busy} onClick={() => void save()}>{busy ? 'Đang lưu…' : 'Lưu'}</button></div>
      </div>
    </div>
  )
}
