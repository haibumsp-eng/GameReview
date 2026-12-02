import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useData } from '../store'
import { USERNAME_DOMAIN, toLoginEmail } from '../util'
import { confirmDialog } from '../lib/dialog'

const ROLE: Record<string, string> = { owner: 'Chủ trung tâm', coach: 'HLV', viewer: 'Chỉ xem', jet_ref: 'Trọng tài JET', jet_coach: 'HLV JET' }

/** Quy tắc mật khẩu mới: tối thiểu 8 ký tự, có cả chữ và số. Trả về lời nhắc nếu chưa đạt. */
export function passwordProblem(p: string): string | null {
  if (p.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.'
  if (!/[A-Za-zÀ-ỹ]/.test(p) || !/\d/.test(p)) return 'Mật khẩu cần có cả chữ và số.'
  return null
}

/**
 * Hồ sơ và bảo mật: thông tin, email khôi phục, đổi mật khẩu, đăng xuất thiết bị khác.
 * force = đang dùng mật khẩu tạm (vừa được gửi qua email): không đóng được cho tới khi đổi mật khẩu.
 */
export function ProfileModal({ force, onClose, onPasswordChanged }: { force: boolean; onClose: () => void; onPasswordChanged: () => void }) {
  const { session, profiles, orgs, orgMembers, isSuper, signOut } = useData()
  const uid = session?.user.id ?? ''
  const email = session?.user.email ?? ''
  const isShortName = email.toLowerCase().endsWith(`@${USERNAME_DOMAIN.toLowerCase()}`)
  const loginName = isShortName ? email.split('@')[0] : email
  const myMember = orgMembers.find((m) => m.userId === uid)
  const org = orgs.find((o) => o.id === myMember?.orgId)

  const [name, setName] = useState(profiles[uid] ?? '')
  const [nameMsg, setNameMsg] = useState('')
  const [rec, setRec] = useState('')
  const [recMsg, setRecMsg] = useState('')
  const [cur, setCur] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [secMsg, setSecMsg] = useState('')

  useEffect(() => {
    void supabase.rpc('my_security').then(({ data }) => { const d = data as { recoveryEmail?: string | null } | null; if (d) setRec(d.recoveryEmail ?? '') })
  }, [])

  const saveName = async () => {
    const n = name.trim()
    if (!n) return setNameMsg('Nhập tên hiển thị.')
    const { error } = await supabase.from('profiles').update({ name: n }).eq('id', uid)
    if (error) return setNameMsg(error.message)
    useData.setState((s) => ({ profiles: { ...s.profiles, [uid]: n } }))
    setNameMsg('Đã lưu.')
  }
  const saveRec = async () => {
    const { data, error } = await supabase.rpc('set_recovery_email', { p_email: rec })
    setRecMsg(error ? error.message : data === 'ok' ? (rec.trim() ? 'Đã lưu. Khi quên mật khẩu, mật khẩu mới sẽ gửi tới email này.' : 'Đã xoá email khôi phục.') : String(data))
  }
  const changePw = async () => {
    setPwMsg(null)
    const bad = passwordProblem(pw)
    if (!cur) return setPwMsg({ ok: false, t: 'Nhập mật khẩu hiện tại.' })
    if (bad) return setPwMsg({ ok: false, t: bad })
    if (pw === cur) return setPwMsg({ ok: false, t: 'Mật khẩu mới phải khác mật khẩu hiện tại.' })
    if (pw !== pw2) return setPwMsg({ ok: false, t: 'Hai lần nhập mật khẩu mới chưa khớp.' })
    setBusy(true)
    // Xác minh mật khẩu hiện tại trước khi đổi.
    const check = await supabase.auth.signInWithPassword({ email: email || toLoginEmail(loginName), password: cur })
    if (check.error) { setBusy(false); return setPwMsg({ ok: false, t: 'Mật khẩu hiện tại chưa đúng.' }) }
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) { setBusy(false); return setPwMsg({ ok: false, t: error.message }) }
    await supabase.rpc('password_changed')
    setBusy(false); setCur(''); setPw(''); setPw2('')
    setPwMsg({ ok: true, t: 'Đã đổi mật khẩu.' })
    onPasswordChanged()
  }
  const others = async () => {
    if (!(await confirmDialog({ title: 'Đăng xuất khỏi các thiết bị khác?', message: 'Mọi điện thoại, máy tính khác đang đăng nhập tài khoản này sẽ bị đăng xuất. Thiết bị này vẫn giữ đăng nhập.', okText: 'Đăng xuất thiết bị khác' }))) return
    const { error } = await supabase.auth.signOut({ scope: 'others' })
    setSecMsg(error ? error.message : 'Đã đăng xuất khỏi các thiết bị khác.')
  }
  const last = session?.user.last_sign_in_at ? new Date(session.user.last_sign_in_at).toLocaleString('vi-VN') : ''

  return (
    <div className="modal-back" onClick={() => !force && onClose()}>
      <div className="modal card stack profile" onClick={(e) => e.stopPropagation()}>
        <div className="row"><b className="grow">{force ? 'Đặt mật khẩu mới' : 'Hồ sơ & bảo mật'}</b>{!force && <button className="icon-btn" onClick={onClose}>×</button>}</div>
        {force && <div className="warn-box">Bạn đang dùng <b>mật khẩu tạm</b> được gửi qua email. Hãy đặt mật khẩu riêng của bạn để tiếp tục.</div>}

        {!force && (
          <section className="stack">
            <div className="sp-group-label">THÔNG TIN</div>
            <label className="field-label">Tên hiển thị (hiện khi bình luận)</label>
            <div className="row"><input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void saveName()} /><button className="btn sm primary" onClick={() => void saveName()}>Lưu</button></div>
            {nameMsg && <div className="muted small-note">{nameMsg}</div>}
            <div className="kv"><span>Tên đăng nhập</span><b>{loginName}</b></div>
            <div className="kv"><span>Trung tâm · vai trò</span><b>{isSuper ? 'Quản trị toàn hệ thống' : org ? `${org.name} · ${ROLE[myMember?.role ?? ''] ?? myMember?.role}` : 'Chưa thuộc trung tâm nào'}</b></div>
            {last && <div className="kv"><span>Đăng nhập lần này lúc</span><b>{last}</b></div>}
          </section>
        )}

        {!force && (
          <section className="stack">
            <div className="sp-group-label">EMAIL KHÔI PHỤC</div>
            <div className="muted small-note">Khi bấm “Quên mật khẩu”, mật khẩu mới được gửi tới email này. {isShortName ? 'Tài khoản đăng nhập bằng tên ngắn cần có email khôi phục thì mới lấy lại được mật khẩu.' : 'Nếu để trống, mật khẩu mới được gửi tới chính email đăng nhập.'}</div>
            <div className="row"><input type="email" placeholder="email@cuaban.com" value={rec} onChange={(e) => setRec(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void saveRec()} /><button className="btn sm primary" onClick={() => void saveRec()}>Lưu</button></div>
            {recMsg && <div className="muted small-note">{recMsg}</div>}
          </section>
        )}

        <section className="stack">
          <div className="sp-group-label">ĐỔI MẬT KHẨU</div>
          <input type="password" autoComplete="current-password" placeholder={force ? 'Mật khẩu tạm trong email' : 'Mật khẩu hiện tại'} value={cur} onChange={(e) => setCur(e.target.value)} />
          <input type="password" autoComplete="new-password" placeholder="Mật khẩu mới (ít nhất 8 ký tự, có chữ và số)" value={pw} onChange={(e) => setPw(e.target.value)} />
          <input type="password" autoComplete="new-password" placeholder="Nhập lại mật khẩu mới" value={pw2} onChange={(e) => setPw2(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void changePw()} />
          {pwMsg && <div className={pwMsg.ok ? 'ok-box' : 'err'}>{pwMsg.t}</div>}
          <button className="btn primary" disabled={busy || !cur || !pw || !pw2} onClick={() => void changePw()}>{busy ? 'Đang đổi…' : 'Đổi mật khẩu'}</button>
        </section>

        {!force && (
          <section className="stack">
            <div className="sp-group-label">BẢO MẬT</div>
            <button className="btn" onClick={() => void others()}>Đăng xuất khỏi các thiết bị khác</button>
            {secMsg && <div className="muted small-note">{secMsg}</div>}
            <button className="btn ghost" onClick={() => void signOut()}>Đăng xuất thiết bị này</button>
          </section>
        )}
        {force && <button className="btn ghost" onClick={() => void signOut()}>Đăng xuất</button>}
      </div>
    </div>
  )
}
