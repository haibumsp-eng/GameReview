import { useShallow } from 'zustand/react/shallow'
import { useState } from 'react'
import { useData, useUi, selectGame, myOrgRole, toast, STREAM_SQUAD, foreignSquad, accessOf, isJetSquad, isJetGame, isStreamSquad } from '../store'
import { defaultLabel, parseVideoId, today, VIDEO_LINK_HINT } from '../util'
import { Panel } from './Panel'
import { confirmDialog, promptDialog, alertDialog } from '../lib/dialog'
import { editGame } from './GameEdit'
import { SquadMembersModal } from './SquadMembers'
import { shareGame, SHARE_ROLES } from './Share'

export function Library() {
  const { orgs, squads, games, videos, addSquad, renameSquad, addGame, removeGame } = useData()
  const { orgId, squadId, gameId, set } = useUi(useShallow((s) => ({ orgId: s.orgId, squadId: s.squadId, gameId: s.gameId, set: s.set })))
  const isOwner = useData((s) => s.isSuper) || myOrgRole(orgId) === 'owner'
  // Giải JET là mục riêng: không lẫn vào tuyến đội / trận thường (trừ khi đang mở đúng trận JET đó).
  const orgSquads = squads.filter((s) => s.orgId === orgId && !isStreamSquad(s) && (!isJetSquad(s) || s.id === squadId))
  const squad = squads.find((s) => s.id === squadId)
  const foreign = foreignSquad(squadId)
  const canEdit = !foreign && (isOwner || myOrgRole(orgId) !== 'viewer')
  const shares = useData((s) => s.shares)
  const sharedGames = games.filter((g) => shares[g.id] && foreignSquad(g.squadId))
  const [members, setMembers] = useState(false)
  // Tên có chữ "JET" được xếp vào mục Giải JET nên sẽ biến mất khỏi danh sách này.
  const checkSquad = (x: string) => {
    const n = x.trim()
    if (!n) return 'Nhập tên tuyến đội'
    if (n === STREAM_SQUAD || /jet/i.test(n)) return 'Tên tuyến không được có chữ “JET” (dành riêng cho Giải JET).'
    if (orgSquads.some((s) => s.id !== squadId && s.name.toLowerCase() === n.toLowerCase())) return 'Đơn vị đã có tuyến tên này.'
    return null
  }
  const rename = async () => {
    if (!squad) return
    const n = await promptDialog({ title: 'Đổi tên tuyến đội', label: 'Tên tuyến đội', value: squad.name, validate: checkSquad })
    if (!n || n === squad.name) return
    const e = await renameSquad(squad.id, n)
    if (e) await alertDialog({ title: 'Chưa đổi được tên', message: e })
    else toast('Đã đổi tên tuyến đội')
  }
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [links, setLinks] = useState<string[]>(['', '', '', ''])
  const [date, setDate] = useState(today())
  const [err, setErr] = useState('')

  const squadGames = games.filter((g) => g.squadId === squadId && (!isJetGame(g, squads) || g.id === gameId))
  // Mỗi ô một hiệp; ô để trống thì bỏ qua.
  const slots = links.map((l, i) => ({ label: defaultLabel(i + 1), raw: l.trim(), id: parseVideoId(l) }))
  const filled = slots.filter((x) => x.raw)
  const bad = filled.filter((x) => !x.id)

  const submit = () => {
    if (!filled.length) return setErr('Hãy dán ít nhất một link YouTube hoặc Facebook (ô Hiệp 1).')
    if (/jet/i.test(title) && !orgs.find((o) => o.id === orgId)?.jetEnabled) return setErr('Tên trận không được có chữ “JET” (dành riêng cho Giải JET).')
    if (bad.length) return setErr(`Link ở ô ${bad.map((x) => x.label).join(', ')} không hợp lệ. ${VIDEO_LINK_HINT}`)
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
          {foreign && <option value={squadId}>{squad?.name} (được chia sẻ)</option>}
          {orgSquads.length === 0 && <option value="">— chưa có tuyến đội —</option>}
          {orgSquads.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {isOwner && !foreign && squad && !squad.league && <button className="btn sm" title="Đổi tên tuyến đội" onClick={() => void rename()}>✎</button>}
        <button className="btn sm" title="HLV trong tuyến: xem, mời thêm, đổi vai trò, gỡ" disabled={!squadId || foreign} onClick={() => setMembers(true)}>👤</button>
        {isOwner && (
          <button
            className="btn sm"
            title="Thêm tuyến đội (chủ đơn vị)"
            onClick={async () => {
              const n = await promptDialog({ title: 'Thêm tuyến đội', label: 'Tên tuyến đội', placeholder: 'vd: U14 Nữ', okText: 'Thêm', validate: (x) => (orgSquads.some((s) => s.name.toLowerCase() === x.trim().toLowerCase()) ? 'Đơn vị đã có tuyến tên này.' : checkSquad(x)) })
              if (n && orgId) { set({ squadId: addSquad(n, orgId) }); selectGame(null) }
            }}
          >+</button>
        )}
      </div>

      {orgSquads.length === 0 && !sharedGames.length && (
        <div className="card muted">
          {isOwner ? 'Đơn vị chưa có tuyến đội. Bấm nút + bên cạnh ô Tuyến đội để tạo tuyến đầu tiên (vd: U12, U14 Nữ).'
                   : 'Bạn chưa được mời vào tuyến đội nào. Hãy nhờ chủ đơn vị mời bạn bằng nút 👤.'}
        </div>
      )}
      {!foreign && <>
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
              <span className="item-acts">{canEdit && <button className="icon-btn edit" title="Chia sẻ trận này" onClick={(e) => { e.stopPropagation(); shareGame(g.id) }}>⤴</button>}
              {accessOf(g.id) === 'edit' && <button className="icon-btn edit" title="Sửa tên trận, ngày, link video" onClick={(e) => { e.stopPropagation(); editGame(g.id) }}>✎</button>}
              {canEdit && <button className="icon-btn edit" title="Sửa tên trận, ngày, link video" onClick={(e) => { e.stopPropagation(); editGame(g.id) }}>✎</button>}
              {canEdit && <button
                className="icon-btn"
                title="Xoá trận"
                onClick={async (e) => {
                  e.stopPropagation()
                  if (await confirmDialog({ title: `Xoá trận “${g.title}”?`, message: 'Toàn bộ video, mark, bình luận và thống kê của trận này sẽ bị xoá. Không khôi phục được.', okText: 'Xoá trận', danger: true })) {
                    removeGame(g.id)
                    if (g.id === gameId) selectGame(null)
                  }
                }}
              >×</button>}</span>
            </li>
          )
        })}
      </ul>
      </>}
      {adding && (
        <div className="card stack" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>
          <input placeholder="Tên trận (vd: vs Hà Nội, vòng 3)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <label className="field-label">Link YouTube / Facebook từng hiệp (dán vào đúng ô, ô nào không có thì để trống)</label>
          {slots.map((x, i) => (
            <div key={i} className="link-row">
              <span className="link-label">{x.label}</span>
              <input
                placeholder={i === 0 ? 'Dán link video… (cả trận 1 video thì chỉ dán ô này)' : 'Dán link video…'}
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

      {sharedGames.length > 0 && <>
        <label className="field-label">Được chia sẻ với tôi ({sharedGames.length})</label>
        <ul className="list">
          {sharedGames.map((g) => (
            <li key={g.id} className={g.id === gameId ? 'item active' : 'item'} onClick={() => { set({ squadId: g.squadId }); selectGame(g.id) }}>
              <div>
                <div className="item-title">{g.title}</div>
                <div className="muted">{g.date} · {SHARE_ROLES[shares[g.id]]}</div>
              </div>
            </li>
          ))}
        </ul>
      </>}

      {!adding && squadId && !foreign && (
        <button className="btn add-game" onClick={() => { setDate(today()); setAdding(true) }}>+ Thêm trận</button>
      )}
      {members && <SquadMembersModal squadId={squadId} onClose={() => setMembers(false)} />}
    </Panel>
  )
}
