import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { toast, useData, useUi, wrote, type ShareRole } from '../store'
import { toLoginEmail } from '../util'
import { confirmDialog } from '../lib/dialog'

export const SHARE_ROLES: Record<ShareRole, string> = { view: 'Chỉ xem', comment: 'Xem và bình luận', edit: 'Chỉnh sửa' }
export const shareGame = (gameId: string) => useUi.getState().set({ shareGameId: gameId })

export function ShareHost() {
  const id = useUi((s) => s.shareGameId)
  return id ? <ShareModal key={id} gameId={id} onClose={() => useUi.getState().set({ shareGameId: null })} /> : null
}

/** Chia sẻ một trận: link theo từng quyền, mời theo tài khoản, danh sách người đang được xem. */
function ShareModal({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const title = useData((s) => s.games.find((g) => g.id === gameId)?.title ?? '')
  const [role, setRole] = useState<ShareRole>('view')
  const [links, setLinks] = useState<Partial<Record<ShareRole, string>>>({})
  const [people, setPeople] = useState<{ userId: string; role: ShareRole; name: string }[] | null>(null)
  const [login, setLogin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const fail = (m: string) => setErr(/game_share|share_game|schema cache|does not exist/i.test(m)
    ? 'Cơ sở dữ liệu chưa bật tính năng chia sẻ. Chủ hệ thống cần chạy file supabase/share.sql trong Supabase.' : m)

  const load = useCallback(async () => {
    const [s, l] = await Promise.all([
      supabase.from('game_shares').select('user_id, role').eq('game_id', gameId).order('created_at'),
      supabase.from('game_share_links').select('token, role').eq('game_id', gameId),
    ])
    if (s.error || l.error) return fail((s.error ?? l.error)!.message)
    setLinks(Object.fromEntries((l.data ?? []).map((r: { token: string; role: ShareRole }) => [r.role, r.token])))
    const rows = (s.data ?? []) as { user_id: string; role: ShareRole }[]
    const { data: pr } = rows.length ? await supabase.from('profiles').select('id, name').in('id', rows.map((r) => r.user_id)) : { data: [] }
    const names = Object.fromEntries((pr ?? []).map((r: { id: string; name: string }) => [r.id, r.name]))
    setPeople(rows.map((r) => ({ userId: r.user_id, role: r.role, name: names[r.user_id] || 'Người dùng' })))
  }, [gameId])
  useEffect(() => { void load() }, [load])

  const url = (token: string) => `${location.origin}/#share=${token}`
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast('Đã copy link') } catch { setErr('Không copy được, hãy bôi đen link rồi copy.') }
  }
  const makeLink = async () => {
    setBusy(true); setErr('')
    const { data, error } = await supabase.from('game_share_links').insert({ game_id: gameId, role }).select('token').single()
    setBusy(false)
    if (error) return fail(error.message)
    setLinks((l) => ({ ...l, [role]: data.token }))
    void copy(url(data.token))
  }
  const offLink = async () => {
    if (!(await confirmDialog({ title: 'Tắt link này?', message: 'Link cũ không dùng được nữa. Người đã mở link vẫn còn trong danh sách bên dưới, muốn chặn thì gỡ họ.', okText: 'Tắt link' }))) return
    const e = await wrote(supabase.from('game_share_links').delete().eq('game_id', gameId).eq('role', role).select('token'))
    if (e) return fail(e)
    setLinks((l) => ({ ...l, [role]: undefined }))
  }
  const invite = async () => {
    if (!login.trim()) return setErr('Nhập tên đăng nhập hoặc email.')
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('share_game', { p_game: gameId, p_email: toLoginEmail(login), p_role: role })
    setBusy(false)
    if (error) return fail(error.message)
    setLogin(''); toast('Đã chia sẻ'); void load()
  }
  const change = async (userId: string, r: ShareRole) => {
    const e = await wrote(supabase.from('game_shares').update({ role: r }).eq('game_id', gameId).eq('user_id', userId).select('user_id'))
    if (e) fail(e)
    void load()
  }
  const remove = async (userId: string) => {
    const e = await wrote(supabase.from('game_shares').delete().eq('game_id', gameId).eq('user_id', userId).select('user_id'))
    if (e) fail(e)
    void load()
  }

  const link = links[role]
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal card stack share-modal" role="dialog" aria-modal="true">
        <div className="row"><b className="grow">Chia sẻ · {title}</b><button className="icon-btn" title="Đóng" onClick={onClose}>×</button></div>
        <label className="field-label">Người nhận được làm gì</label>
        <div className="seg-toggle">
          {(Object.keys(SHARE_ROLES) as ShareRole[]).map((r) => <button key={r} className={role === r ? 'on' : ''} onClick={() => { setRole(r); setErr('') }}>{SHARE_ROLES[r]}</button>)}
        </div>

        <label className="field-label">Gửi link</label>
        {link ? (
          <div className="row">
            <input readOnly value={url(link)} onFocus={(e) => e.target.select()} />
            <button className="btn primary" onClick={() => void copy(url(link))}>Copy</button>
            <button className="btn ghost" onClick={() => void offLink()}>Tắt</button>
          </div>
        ) : <button className="btn primary" disabled={busy} onClick={() => void makeLink()}>Tạo link “{SHARE_ROLES[role]}”</button>}
        <div className="muted small-note">Ai có link và đăng nhập (hoặc đăng ký mới) đều vào được trận này với quyền “{SHARE_ROLES[role]}”. Chỉ gửi cho người bạn tin.</div>

        <label className="field-label">Hoặc thêm theo tài khoản</label>
        <div className="row">
          <input placeholder="Tên đăng nhập hoặc email" value={login} onChange={(e) => setLogin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void invite()} />
          <button className="btn" disabled={busy} onClick={() => void invite()}>Thêm</button>
        </div>
        {err && <div className="err">{err}</div>}

        <label className="field-label">Đang được chia sẻ ({people?.length ?? 0})</label>
        <ul className="list">
          {people?.length === 0 && <li className="empty">Chưa có ai ngoài tuyến đội.</li>}
          {people?.map((p) => (
            <li key={p.userId} className="item" style={{ cursor: 'default' }}>
              <span className="grow">{p.name}</span>
              <select style={{ width: 190 }} value={p.role} onChange={(e) => void change(p.userId, e.target.value as ShareRole)}>
                {Object.entries(SHARE_ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="icon-btn" title="Gỡ" onClick={() => void remove(p.userId)}>×</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
