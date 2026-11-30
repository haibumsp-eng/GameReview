import { useState } from 'react'
import { useData, useUi, arrowHolder, toast } from '../store'
import { clockNow, mmss } from '../lib/minutes'
import { periodLabel } from '../lib/boxscore'
import { confirmDialog } from '../lib/dialog'
import type { TeamSide } from '../types'

const REASONS = ['Bóng tranh chấp', 'Đầu hiệp', 'Lỗi kỹ thuật / khác']

/**
 * Nhảy bóng đầu trận và bóng luân phiên (FIBA).
 * Ghi đội thắng nhảy bóng: mũi tên bóng luân phiên thuộc đội THUA nhảy bóng. Mỗi lần dùng mũi tên (bóng tranh chấp, đầu hiệp…)
 * đội đang giữ mũi tên được giao bóng, rồi mũi tên đổi hướng.
 */
export function Possession({ canEdit }: { canEdit: boolean }) {
  const gameId = useUi((s) => s.gameId)
  const game = useData((s) => s.games.find((g) => g.id === gameId))
  const { setJumpWinner, spendArrow, undoArrow } = useData.getState()
  const [reason, setReason] = useState(REASONS[0])
  if (!game) return null
  const name = (s: TeamSide) => (s === 'home' ? game.homeName || 'HOME' : game.awayName || 'AWAY')
  const jw = game.jumpWinner ?? null
  const log = game.arrowLog ?? []

  if (!jw) {
    return (
      <div className="poss">
        <b>🏀 Nhảy bóng đầu trận:</b><span className="muted">đội nào thắng nhảy bóng?</span>
        <button className="btn sm home" disabled={!canEdit} onClick={() => setJumpWinner(game.id, 'home')}>{name('home')} thắng</button>
        <button className="btn sm away" disabled={!canEdit} onClick={() => setJumpWinner(game.id, 'away')}>{name('away')} thắng</button>
        <span className="muted small-note">Đội thua nhảy bóng được mũi tên bóng luân phiên đầu tiên.</span>
      </div>
    )
  }
  const holder = arrowHolder(jw, log.length)
  const use = () => {
    spendArrow(game.id, reason, game.clockPeriod ?? 1, clockNow(game))
    toast(`Bóng luân phiên: ${name(holder)} được giao bóng. Mũi tên chuyển sang ${name(holder === 'home' ? 'away' : 'home')}.`)
  }
  const change = async () => {
    if (!(await confirmDialog({ title: 'Đổi đội thắng nhảy bóng?', message: log.length ? `Các lần dùng bóng luân phiên đã ghi (${log.length}) sẽ bị xoá để tính lại từ đầu.` : 'Mũi tên bóng luân phiên sẽ đổi sang đội còn lại.', okText: 'Đổi' }))) return
    setJumpWinner(game.id, jw === 'home' ? 'away' : 'home')
  }
  return (
    <div className="poss">
      <span>🏀 Nhảy bóng: <b className={jw}>{name(jw)}</b> thắng</span>
      <span className="poss-arrow">Mũi tên bóng luân phiên: <b className={holder}>{holder === 'home' ? '◀ ' : ''}{name(holder)}{holder === 'away' ? ' ▶' : ''}</b></span>
      {canEdit && (
        <>
          <select value={reason} onChange={(e) => setReason(e.target.value)} title="Lý do dùng bóng luân phiên">{REASONS.map((r) => <option key={r}>{r}</option>)}</select>
          <button className="btn sm primary" onClick={use} title={`${name(holder)} được giao bóng, mũi tên đổi hướng`}>Dùng bóng luân phiên</button>
          <button className="btn sm ghost" disabled={!log.length} onClick={() => undoArrow(game.id)} title="Hoàn tác lần dùng gần nhất">↶</button>
          <button className="btn sm ghost" onClick={() => void change()} title="Đổi đội thắng nhảy bóng">✎ Sửa nhảy bóng</button>
        </>
      )}
      {log.length > 0 && <span className="poss-log muted">Đã dùng: {log.map((u, i) => <i key={i}>{periodLabel(u.period)}{u.clockS != null ? ` ${mmss(u.clockS)}` : ''} → {name(u.side)} ({u.reason})</i>)}</span>}
    </div>
  )
}
