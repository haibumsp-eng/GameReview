import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { isJetGame, isStreamSquad, toast, useData, useUi } from '../store'
import { defaultLabel, parseYouTubeId } from '../util'
import { confirmDialog } from '../lib/dialog'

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
  const { games, squads, orgs, saveGame } = useData()
  const game = games.find((g) => g.id === gameId)!
  const squad = squads.find((s) => s.id === game.squadId)
  const stream = isStreamSquad(squad)
  const [f, setF] = useState({ title: game.title, date: game.date, home: game.homeName ?? '', away: game.awayName ?? '' })
  const [vids, setVids] = useState<VideoDraft[]>(() => useData.getState().videos.filter((v) => v.gameId === gameId)
    .sort((a, b) => a.position - b.position).map((v) => ({ key: v.id, id: v.id, label: v.label, link: linkOf(v.youtubeId) })))
  const [err, setErr] = useState('')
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

  const save = async () => {
    const title = f.title.trim()
    if (!title) return setErr('Nhập tên trận.')
    const bad = vids.filter((v) => !parseYouTubeId(v.link))
    if (bad.length) return setErr(`Link ở ô ${bad.map((v) => v.label.trim() || 'chưa đặt tên').join(', ')} không phải link YouTube hợp lệ.`)
    // Trận có chữ "JET" trong tên được xếp vào mục Giải JET: đơn vị không có mục này sẽ không thấy trận nữa.
    const toJet = !isJetGame(game, squads) && isJetGame({ ...game, title }, squads)
    if (toJet && !orgs.find((o) => o.id === squad?.orgId)?.jetEnabled) return setErr('Tên trận không được có chữ “JET” (dành riêng cho Giải JET).')
    setBusy(true); setErr('')
    const e = await saveGame(gameId, { title, date: f.date, homeName: f.home.trim(), awayName: f.away.trim() },
      vids.map((v, i) => ({ id: v.id, label: v.label.trim() || defaultLabel(i + 1), youtubeId: parseYouTubeId(v.link)! })))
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
