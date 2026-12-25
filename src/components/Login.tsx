import { useState } from 'react'
import { Logo } from './Logo'
import { useData } from '../store'
import { toLoginEmail } from '../util'
import { passwordProblem } from './Profile'

export function Login() {
  const { signIn, signUp } = useData()
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in')
  const [recEmail, setRecEmail] = useState('')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [newOwner, setNewOwner] = useState(false)
  // Vào từ link chia sẻ trận: đăng ký không cần mã đơn vị.
  const [invited] = useState(() => { try { return !!localStorage.getItem('gr-share') } catch { return false } })
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true); setMsg(null)
    if (mode === 'forgot') {
      // Gửi mật khẩu mới ngẫu nhiên qua email (xử lý ở Cloudflare Worker /api/forgot-password).
      try {
        const res = await fetch('/api/forgot-password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: login.trim(), email: toLoginEmail(login) }) })
        const ct = res.headers.get('content-type') ?? ''
        if (!ct.includes('json')) setMsg('Chức năng quên mật khẩu chỉ chạy trên bản đã triển khai (Cloudflare), không chạy được khi thử cục bộ.')
        else { const j = await res.json() as { message?: string }; setMsg(j.message ?? 'Đã xử lý.') }
      } catch { setMsg('Không kết nối được. Kiểm tra mạng rồi thử lại.') }
      setBusy(false); return
    }
    if (mode === 'up' && passwordProblem(password)) { setMsg(passwordProblem(password)); setBusy(false); return }
    if (mode === 'up' && recEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recEmail.trim())) { setMsg('Email khôi phục không hợp lệ.'); setBusy(false); return }
    if (mode === 'up' && !newOwner && !invited && !/^\d{6}$/.test(code.trim())) { setMsg('Nhập mã đơn vị gồm 6 chữ số (hỏi chủ đơn vị / CLB).'); setBusy(false); return }
    const r = mode === 'in' ? await signIn(login, password) : await signUp(login, password, name, newOwner || invited ? undefined : code, recEmail)
    setMsg(r); setBusy(false)
  }

  return (
    <div className="login login-hero">
      <div className="login-side">
        <div className="login-intro">
          <Logo size={46} />
          <h1>Mổ băng trận đấu<br /><span>cho HLV bóng rổ</span></h1>
          <p>Đánh dấu tình huống tấn công, phòng thủ theo từng hiệp. Lọc theo cầu thủ, bình luận và xem lại thành playlist.</p>
        </div>
      <div className="card stack login-card">
        <div className="login-title">{mode === 'in' ? 'Đăng nhập' : mode === 'up' ? 'Tạo tài khoản' : 'Quên mật khẩu'}</div>
        {invited && mode !== 'forgot' && <div className="muted small-note">Bạn được chia sẻ một trận đấu. Đăng nhập, hoặc bấm Đăng ký để tạo tài khoản rồi trận sẽ tự mở.</div>}
        {mode === 'up' && <input placeholder="Tên của bạn (hiển thị khi bình luận)" value={name} onChange={(e) => setName(e.target.value)} />}
        <input placeholder="Tên đăng nhập hoặc email" autoCapitalize="none" value={login} onChange={(e) => setLogin(e.target.value)} />
        {mode === 'forgot' && <div className="muted small-note">Nhập tên đăng nhập hoặc email. Mật khẩu mới (ngẫu nhiên) sẽ được gửi tới email khôi phục của tài khoản, hoặc tới chính email nếu bạn đăng nhập bằng email. Sau khi đăng nhập app sẽ yêu cầu bạn đổi lại mật khẩu.</div>}
        {mode !== 'forgot' && <input type="password" placeholder={mode === 'up' ? 'Mật khẩu (ít nhất 8 ký tự, có chữ và số)' : 'Mật khẩu'} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />}
        {mode === 'up' && !login.includes('@') && <input type="email" placeholder="Email khôi phục (để lấy lại mật khẩu khi quên)" value={recEmail} onChange={(e) => setRecEmail(e.target.value)} />}
        {mode === 'up' && !newOwner && !invited && (
          <input inputMode="numeric" maxLength={6} placeholder="Mã đơn vị (6 số, hỏi chủ đơn vị)" value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="code-input" />
        )}
        {mode === 'up' && !invited && (
          <label className="row tight muted small-note">
            <input type="checkbox" checked={newOwner} onChange={(e) => setNewOwner(e.target.checked)} />
            Tôi là chủ đơn vị mới, chưa có mã
          </label>
        )}
        {msg && <div className="err">{msg}</div>}
        <button className="btn primary" disabled={busy || !login || (mode !== 'forgot' && !password)} onClick={submit}>{mode === 'in' ? 'Đăng nhập' : mode === 'up' ? 'Tạo tài khoản' : busy ? 'Đang gửi…' : 'Gửi mật khẩu mới qua email'}</button>
        {mode === 'in' && <button className="btn sm ghost" onClick={() => { setMode('forgot'); setMsg(null) }}>Quên mật khẩu?</button>}
        {mode === 'forgot' && <button className="btn sm" onClick={() => { setMode('in'); setMsg(null) }}>← Quay lại đăng nhập</button>}
        {mode !== 'forgot' && (
          <button className="btn sm" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null) }}>
            {mode === 'in' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}
          </button>
        )}
        {mode === 'up' && <div className="muted">Dùng tên đăng nhập ngắn (vd: coachhai) hoặc email đều được.</div>}
      </div>
      </div>
    </div>
  )
}
