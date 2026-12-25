import { useState } from 'react'
import { toast, useData, useUi, useAccess, foreignSquad, useSquadPlayers } from '../store'
import { GameRosterModal } from './GameRoster'
import { Panel } from './Panel'
import { alertDialog, confirmDialog, formDialog } from '../lib/dialog'

export function Roster() {
  const { players, addPlayer, addPlayers, removePlayer, editPlayer } = useData()
  const squadId = useUi((s) => s.squadId)
  const gameId = useUi((s) => s.gameId)
  const shown = useSquadPlayers(squadId)
  const gamePlayers = useData((s) => s.gamePlayers)
  const inGame = new Set(gamePlayers.filter((g) => g.side === 'home' && g.playerId).map((g) => g.playerId))
  const hasGameRoster = inGame.size > 0
  // Trận được chia sẻ: chỉ xem danh sách của tuyến người ta; quyền sửa được chỉnh số áo trận đó.
  const { canEdit } = useAccess()
  const foreign = foreignSquad(squadId)
  const [rosterOpen, setRosterOpen] = useState(false)
  const [num, setNum] = useState('')
  const [name, setName] = useState('')
  const [bulk, setBulk] = useState(false)
  const [text, setText] = useState('')
  const list = players.filter((p) => p.squadId === squadId).sort((a, b) => (a.number ?? 999) - (b.number ?? 999))

  const add = () => {
    const n = parseInt(num, 10)
    if (isNaN(n)) return toast('Nhập số áo')
    if (!name.trim()) return toast('Nhập tên cầu thủ')
    const dup = list.find((p) => p.number === n)
    if (dup) return toast(`Số ${n} đã có trong tuyến (${dup.name})`)
    addPlayer(squadId, n, name.trim())
    setNum(''); setName('')
  }

  const edit = async (id: string) => {
    const p = list.find((x) => x.id === id)
    if (!p) return
    const num = (v: string) => (/^\d{1,3}$/.test(v.trim()) ? parseInt(v, 10) : null)
    const r = await formDialog({
      title: 'Sửa cầu thủ', message: `Tên mới áp dụng cho cả các trận đã có cầu thủ này.${gameId ? ' Muốn đổi số áo riêng cho một trận thì bấm “Số áo trận này”.' : ''}`,
      fields: [{ key: 'name', label: 'Tên', value: p.name }, { key: 'number', label: 'Số áo mặc định của tuyến', value: p.number?.toString() ?? '', inputMode: 'numeric' }],
      validate: (v) => {
        if (!v.name?.trim()) return 'Nhập tên cầu thủ'
        if (!v.number?.trim() && p.number == null) return null // đội JET: không có số mặc định
        const n = num(v.number ?? '')
        if (n == null) return 'Số áo phải là số'
        const dup = list.find((x) => x.id !== id && x.number === n)
        return dup ? `Số ${n} đã có trong tuyến (${dup.name})` : null
      },
    })
    if (!r) return
    const e = await editPlayer(id, { name: r.name.trim(), number: num(r.number) })
    if (e) await alertDialog({ title: 'Chưa sửa được', message: e })
    else toast('Đã lưu cầu thủ')
  }

  // Mỗi dòng: "số  tên" — ngăn cách bằng dấu cách, tab (dán từ Excel/Sheets), dấu phẩy, gạch hoặc dấu chấm.
  const existing = new Set(list.map((p) => p.number))
  const parsed = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^#?(\d{1,3})\s*[\t,;.\-–:]*\s*(.+)$/)
    return m ? { number: parseInt(m[1], 10), name: m[2].trim() } : null
  })
  const valid = parsed.filter((x): x is { number: number; name: string } => !!x && !existing.has(x.number))
  const bad = parsed.length - parsed.filter(Boolean).length
  const dup = parsed.filter((x) => x && existing.has(x.number)).length

  const importAll = () => {
    if (!valid.length) return
    addPlayers(squadId, valid)
    setText(''); setBulk(false)
  }

  return (
    <Panel
      title="Cầu thủ"
      className="roster-panel"

      actions={<>
        {gameId && canEdit && <button className="btn sm primary" title="Ai ra sân trận này và mặc số áo nào" onClick={() => setRosterOpen(true)}>Số áo trận này</button>}
        {!foreign && <button className="btn sm" onClick={() => setBulk((v) => !v)}>Nhập danh sách</button>}
      </>}
    >
      {bulk && (
        <div className="card stack">
          <textarea
            rows={6}
            placeholder={'Mỗi dòng một cầu thủ: số áo rồi tên\n4 Minh\n5 Hùng\n7 Nam\n\n(Có thể dán thẳng 2 cột từ Excel / Google Sheets)'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="muted">
            {valid.length} cầu thủ hợp lệ
            {dup > 0 && ` · bỏ ${dup} dòng trùng số áo`}
            {bad > 0 && ` · ${bad} dòng không đọc được`}
          </div>
          <button className="btn primary" disabled={!valid.length} onClick={importAll}>Thêm {valid.length} cầu thủ</button>
        </div>
      )}
      {!foreign && <div className="row">
        <input className="num" placeholder="#" value={num} onChange={(e) => setNum(e.target.value)} />
        <input
          placeholder="Tên"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button className="btn sm" onClick={add}>+</button>
      </div>}
      <ul className="list">
        {shown.map((p) => (
          <li key={p.id} className={`item ${hasGameRoster && !inGame.has(p.id) ? 'gr-absent' : ''}`} title={hasGameRoster && !inGame.has(p.id) ? 'Không có trong danh sách trận này' : undefined}>
            <span><b className="jersey">{p.number}</b> {p.name}{p.number !== p.baseNumber && <span className="muted small-note"> · mặc định #{p.baseNumber}</span>}</span>
            {!foreign && <span className="item-acts"><button className="icon-btn edit" title="Sửa tên, số áo" onClick={() => void edit(p.id)}>✎</button>
            <button className="icon-btn" title="Xoá cầu thủ" onClick={async () => { if (await confirmDialog({ title: `Xoá #${p.number} ${p.name}?`, message: 'Cầu thủ sẽ bị gỡ khỏi danh sách của tuyến và khỏi các tình huống đã gắn.', okText: 'Xoá', danger: true })) removePlayer(p.id) }}>×</button></span>}
          </li>
        ))}
      </ul>
      {rosterOpen && <GameRosterModal onClose={() => setRosterOpen(false)} />}
    </Panel>
  )
}
