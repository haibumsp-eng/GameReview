import { useShallow } from 'zustand/react/shallow'
import { useState } from 'react'
import { useData, useUi, selectGame, myOrgRole, toast, isJetSquad, isJetGame, isStreamSquad } from '../store'
import { defaultLabel, parseYouTubeId, toLoginEmail } from '../util'
import { Panel } from './Panel'
import { confirmDialog, promptDialog, formDialog, alertDialog } from '../lib/dialog'

export function Library() {
  const { squads, games, videos, addSquad, addGame, removeGame, addMember } = useData()
  const { orgId, squadId, gameId, set } = useUi(useShallow((s) => ({ orgId: s.orgId, squadId: s.squadId, gameId: s.gameId, set: s.set })))
  const isOwner = useData((s) => s.isSuper) || myOrgRole(orgId) === 'owner'
  // Giải JET là mục riêng: không lẫn vào tuyến đội / trận thường (trừ khi đang mở đúng trận JET đó).
  const orgSquads = squads.filter((s) => s.orgId === orgId && !isStreamSquad(s) && (!isJetSquad(s) || s.id === squadId))
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [links, setLinks] = useState<string[]>(['', '', '', ''])
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [err, setErr] = useState('')

  const squadGames = games.filter((g) => g.squadId === squadId && (!isJetGame(g, squads) || g.id === gameId))
  // Mỗi ô một hiệp; ô để trống thì bỏ qua.
  const slots = links.map((l, i) => ({ label: defaultLabel(i + 1), raw: l.trim(), id: parseYouTubeId(l) }))
  const filled = slots.filter((x) => x.raw)
  const bad = filled.filter((x) => !x.id)

  const submit = () => {
    if (!filled.length) return setErr('Hãy dán ít nhất một link YouTube (ô Hiệp 1).')
    if (bad.length) return setErr(`Link ở ô ${bad.map((x) => x.label).join(', ')} không phải link YouTube hợp lệ.`)
    const { gameId: gid } = addGame({ squadId, title: title.trim() || 'Trận mới', date }, filled.map((x) => ({ label: x.label, youtubeId: x.id! })))
    selectGame(gid)
    setAdding(false); setTitle(''); setLinks(['', '', '', '']); setErr('')
  }

  return (
    <Panel
      title="Thư viện"
      actions={
        <>
          <button className="btn sm" onClick={() => set({ overview: true })} title="Danh sách tất cả trận, có tìm kiếm">Tất cả trận</button>
        </>
      }
    >
      <label className="field-label">Tuyến đội</label>
      <div className="row">
        <select
          value={squadId}
          onChange={(e) => { set({ squadId: e.target.value }); selectGame(null) }}
        >
          {orgSquads.length === 0 && <option value="">— chưa có tuyến đội —</option>}
          {orgSquads.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button
          className="btn sm"
          title="Mời HLV vào tuyến này (theo tên đăng nhập hoặc email)"
          disabled={!squadId}
          onClick={async () => {
            const r = await formDialog({
              title: 'Mời HLV vào tuyến', message: 'Người được mời phải đăng ký tài khoản trước.', okText: 'Mời',
              fields: [
                { key: 'login', label: 'Tên đăng nhập hoặc email', placeholder: 'vd: coachminh' },
                { key: 'role', label: 'Vai trò', options: [{ value: 'coach', label: 'HLV (sửa được)' }, { value: 'viewer', label: 'Chỉ xem' }] },
              ],
              validate: (v) => (v.login?.trim() ? null : 'Nhập tên đăng nhập hoặc email'),
            })
            if (!r) return
            const err = await addMember(squadId, toLoginEmail(r.login), r.role)
            if (err) await alertDialog({ title: 'Chưa mời được', message: err })
            else toast('Đã thêm thành viên vào tuyến')
          }}
        >👤</button>
        {isOwner && (
          <button
            className="btn sm"
            title="Thêm tuyến đội (chủ trung tâm)"
            onClick={async () => {
              const n = await promptDialog({ title: 'Thêm tuyến đội', label: 'Tên tuyến đội', placeholder: 'vd: U14 Nữ', okText: 'Thêm', validate: (x) => (x.trim() ? null : 'Nhập tên tuyến đội') })
              if (n && orgId) { set({ squadId: addSquad(n, orgId) }); selectGame(null) }
            }}
          >+</button>
        )}
      </div>

      {orgSquads.length === 0 && (
        <div className="card muted">
          {isOwner ? 'Trung tâm chưa có tuyến đội. Bấm nút + bên cạnh ô Tuyến đội để tạo tuyến đầu tiên (vd: U12, U14 Nữ).'
                   : 'Bạn chưa được mời vào tuyến đội nào. Hãy nhờ chủ trung tâm mời bạn bằng nút 👤.'}
        </div>
      )}
      <label className="field-label">Trận đấu ({squadGames.length})</label>
      <ul className="list">
        {squadGames.length === 0 && <li className="empty">Chưa có trận. Bấm nút xanh “+ Thêm trận” bên dưới.</li>}
        {squadGames.map((g) => {
          const n = videos.filter((v) => v.gameId === g.id).length
          return (
            <li
              key={g.id}
              className={g.id === gameId ? 'item active' : 'item'}
              onClick={() => selectGame(g.id)}
            >
              <div>
                <div className="item-title">{g.title}</div>
                <div className="muted">{g.date}{n > 1 ? ` · ${n} hiệp` : ''}</div>
              </div>
              <button
                className="icon-btn"
                title="Xoá trận"
                onClick={async (e) => {
                  e.stopPropagation()
                  if (await confirmDialog({ title: `Xoá trận “${g.title}”?`, message: 'Toàn bộ video, mark, bình luận và thống kê của trận này sẽ bị xoá. Không khôi phục được.', okText: 'Xoá trận', danger: true })) {
                    removeGame(g.id)
                    if (g.id === gameId) selectGame(null)
                  }
                }}
              >×</button>
            </li>
          )
        })}
      </ul>
      {adding && (
        <div className="card stack" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
          <input placeholder="Tên trận (vd: vs Hà Nội, vòng 3)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <label className="field-label">Link YouTube từng hiệp (dán vào đúng ô, ô nào không có thì để trống)</label>
          {slots.map((x, i) => (
            <div key={i} className="link-row">
              <span className="link-label">{x.label}</span>
              <input
                placeholder={i === 0 ? 'Dán link YouTube… (cả trận 1 video thì chỉ dán ô này)' : 'Dán link YouTube…'}
                value={links[i]}
                onChange={(e) => setLinks(links.map((v, j) => (j === i ? e.target.value : v)))}
              />
              <span className={`link-ok ${x.raw ? (x.id ? 'ok' : 'bad') : ''}`}>{x.raw ? (x.id ? '✓' : '✗') : ''}</span>
            </div>
          ))}
          <div className="row">
            <button className="btn sm" onClick={() => setLinks([...links, ''])}>+ Thêm OT</button>
            {links.length > 4 && <button className="btn sm" onClick={() => setLinks(links.slice(0, -1))}>− Bớt OT</button>}
          </div>
          {err && <div className="err">{err}</div>}
          <div className="row">
            <button className="btn" onClick={() => { setAdding(false); setErr('') }}>Huỷ</button>
            <button className="btn primary grow-btn" onClick={submit}>Lưu trận</button>
          </div>
        </div>
      )}

      {!adding && squadId && (
        <button className="btn add-game" onClick={() => setAdding(true)}>+ Thêm trận</button>
      )}
    </Panel>
  )
}
