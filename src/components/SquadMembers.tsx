import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { myOrgRole, selectGame, toast, useData, useUi, wrote } from '../store'
import { toLoginEmail } from '../util'
import { confirmDialog } from '../lib/dialog'

type Role = 'admin' | 'coach' | 'viewer'
const ROLES: Record<Role, string> = { coach: 'HLV (sửa được)', viewer: 'Chỉ xem', admin: 'Quản lý tuyến (mời được HLV khác)' }

/** Ai đang ở trong tuyến đội: xem danh sách, đổi vai trò, gỡ, mời thêm, xoá tuyến. */
export function SquadMembersModal({ squadId, onClose }: { squadId: string; onClose: () => void }) {
  const { squads, games, profiles, session, isSuper, addMember, removeSquad } = useData()
  const squad = squads.find((s) => s.id === squadId)
  const me = session?.user.id
  const [rows, setRows] = useState<{ userId: string; role: Role }[] | null>(null)
  const [login, setLogin] = useState('')
  const [role, setRole] = useState<Role>('coach')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const owner = isSuper || myOrgRole(squad?.orgId ?? '') === 'owner'
  const canManage = owner || rows?.some((r) => r.userId === me && r.role === 'admin')
  const hasGames = games.some((g) => g.squadId === squadId)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('members').select('user_id, role').eq('squad_id', squadId)
    if (error) return setErr(error.message)
    setRows((data ?? []).map((r: { user_id: string; role: Role }) => ({ userId: r.user_id, role: r.role })))
  }, [squadId])
  useEffect(() => { void load() }, [load])

  const name = (id: string) => profiles[id] || 'Thành viên'
  const invite = async () => {
    if (!login.trim()) return setErr('Nhập tên đăng nhập hoặc email.')
    setBusy(true); setErr('')
    const e = await addMember(squadId, toLoginEmail(login), role)
    setBusy(false)
    if (e) return setErr(e)
    setLogin(''); toast('Đã thêm vào tuyến')
    void useData.getState().loadBase(); void load()
  }
  const change = async (id: string, r: Role) => {
    const e = await wrote(supabase.from('members').update({ role: r }).eq('squad_id', squadId).eq('user_id', id).select('user_id'))
    setErr(e ?? ''); void load()
  }
  const kick = async (id: string) => {
    if (!(await confirmDialog({ title: `Gỡ ${name(id)} khỏi tuyến?`, message: 'Họ sẽ không xem được các trận của tuyến này nữa. Tài khoản và các đơn vị khác không đổi.', okText: 'Gỡ', danger: true }))) return
    const e = await wrote(supabase.from('members').delete().eq('squad_id', squadId).eq('user_id', id).select('user_id'))
    setErr(e ?? ''); void load()
  }
  const del = async () => {
    if (!(await confirmDialog({ title: `Xoá tuyến “${squad?.name}”?`, message: 'Danh sách cầu thủ của tuyến cũng bị xoá. Không khôi phục được.', okText: 'Xoá tuyến', danger: true }))) return
    const e = await removeSquad(squadId)
    if (e) return setErr(e)
    selectGame(null); useUi.getState().set({ squadId: '' }); toast('Đã xoá tuyến đội'); onClose()
  }

  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal card stack" role="dialog" aria-modal="true">
        <div className="row"><b className="grow">HLV trong tuyến · {squad?.name}</b><button className="icon-btn" title="Đóng" onClick={onClose}>×</button></div>
        <div className="muted small-note">Chủ đơn vị luôn xem và sửa được mọi tuyến, kể cả khi không có tên ở đây.</div>
        {!rows && !err && <div className="muted">Đang tải…</div>}
        <ul className="list">
          {rows?.length === 0 && <li className="empty">Chưa mời ai vào tuyến này.</li>}
          {rows?.map((r) => (
            <li key={r.userId} className="item" style={{ cursor: 'default' }}>
              <span className="grow"><b>{name(r.userId)}</b>{r.userId === me && <span className="muted"> (bạn)</span>}</span>
              {canManage && r.userId !== me ? <>
                <select style={{ width: 230 }} value={r.role} onChange={(e) => void change(r.userId, e.target.value as Role)}>
                  {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <button className="icon-btn" title="Gỡ khỏi tuyến" onClick={() => void kick(r.userId)}>×</button>
              </> : <span className="tag">{ROLES[r.role] ?? r.role}</span>}
            </li>
          ))}
        </ul>
        {canManage && (
          <div className="card stack">
            <label className="field-label">Mời thêm (người được mời phải đăng ký tài khoản trước)</label>
            <div className="row">
              <input placeholder="Tên đăng nhập hoặc email" value={login} onChange={(e) => setLogin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void invite()} />
              <select style={{ width: 170 }} value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="btn primary" disabled={busy} onClick={() => void invite()}>Mời</button>
            </div>
          </div>
        )}
        {err && <div className="err">{err}</div>}
        {owner && !squad?.league && (
          <div className="row"><span className="muted small-note grow">{hasGames ? 'Muốn xoá tuyến thì phải xoá hết trận trong tuyến trước.' : ''}</span>
            <button className="btn sm danger" disabled={hasGames} onClick={() => void del()}>Xoá tuyến đội</button></div>
        )}
      </div>
    </div>
  )
}
