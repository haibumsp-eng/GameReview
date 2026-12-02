/**
 * Cloudflare Worker: phục vụ web tĩnh (thư mục dist) và API "quên mật khẩu".
 *
 * POST /api/forgot-password  { login, email }
 *   login: chuỗi người dùng gõ (tên đăng nhập hoặc email); email: email đăng nhập đã quy đổi (tên ngắn → tên@miền-ẩn).
 *   1. Hỏi cơ sở dữ liệu (reset_prepare): tìm tài khoản, giới hạn 1 lần / 10 phút / tài khoản và 5 lần / giờ / IP.
 *   2. Chọn nơi nhận: nếu người dùng gõ chính email đăng nhập thì gửi tới đó, còn không thì gửi tới "email khôi phục" đã lưu.
 *   3. Tạo mật khẩu ngẫu nhiên, GỬI EMAIL trước, rồi mới đổi mật khẩu (email lỗi thì mật khẩu cũ vẫn dùng được).
 *   4. Đánh dấu bắt đổi mật khẩu ngay khi đăng nhập.
 * Luôn trả về cùng một thông báo, dù có hay không có tài khoản, để không lộ ai đã đăng ký.
 *
 * Biến môi trường (Cloudflare → Workers → gamereview → Settings → Variables and Secrets):
 *   SUPABASE_URL (biến thường), MAIL_FROM (biến thường, vd "GameReview <no-reply@tenmiencuaban.com>"),
 *   SUPABASE_SERVICE_ROLE_KEY (Secret), RESEND_API_KEY hoặc BREVO_API_KEY (Secret; Brevo không cần domain).
 */

const GENERIC = 'Nếu tài khoản này có email nhận được, mật khẩu mới đã được gửi. Hãy kiểm tra hộp thư (cả thư rác).'

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

/** Mật khẩu ngẫu nhiên 12 ký tự, bỏ các ký tự dễ nhầm (0 O o 1 l I), chia 3 nhóm cho dễ đọc. */
export function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const limit = 256 - (256 % alphabet.length) // loại bỏ giá trị lệch để mỗi ký tự có xác suất như nhau
  const out = []
  while (out.length < 12) {
    const buf = crypto.getRandomValues(new Uint8Array(24))
    for (const b of buf) { if (b < limit && out.length < 12) out.push(alphabet[b % alphabet.length]) }
  }
  return `${out.slice(0, 4).join('')}-${out.slice(4, 8).join('')}-${out.slice(8).join('')}`
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

async function rpc(env, name, body) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: sbHeaders(env),
    body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`rpc ${name}: ${r.status}`)
  const t = await r.text()
  return t ? JSON.parse(t) : null
}

// Key kiểu mới (sb_secret_...) không phải JWT: chỉ gửi qua header apikey. Key legacy (JWT service_role) gửi thêm Bearer.
function sbHeaders(env) {
  const k = env.SUPABASE_SERVICE_ROLE_KEY
  const h = { apikey: k, 'content-type': 'application/json' }
  if (!k.startsWith('sb_')) h.authorization = `Bearer ${k}`
  return h
}

async function sendMail(env, to, password) {
  const text = `Xin chào,\n\nMật khẩu mới của bạn trên GameReview là:\n\n    ${password}\n\nHãy đăng nhập bằng mật khẩu này, app sẽ yêu cầu bạn đặt lại mật khẩu riêng ngay.\nNếu bạn không yêu cầu, vẫn nên đăng nhập bằng mật khẩu trên rồi đổi mật khẩu của riêng bạn.\n\nKhông chuyển tiếp email này cho ai.`
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5"><p>Xin chào,</p><p>Mật khẩu mới của bạn trên <b>GameReview</b> là:</p><p style="font-size:22px;font-weight:700;letter-spacing:.04em;background:#f3f4f6;padding:12px 16px;border-radius:8px;display:inline-block">${esc(password)}</p><p>Hãy đăng nhập bằng mật khẩu này, app sẽ yêu cầu bạn đặt lại mật khẩu riêng ngay.<br>Nếu bạn không yêu cầu, vẫn nên đăng nhập bằng mật khẩu trên rồi đổi mật khẩu của riêng bạn.</p><p style="color:#6b7280">Không chuyển tiếp email này cho ai.</p></div>`
  const subject = 'Mật khẩu mới của bạn trên GameReview'
  let r
  if (env.BREVO_API_KEY) {
    // Brevo: không cần domain, chỉ cần xác minh địa chỉ người gửi. MAIL_FROM dạng "Tên <email@gmail.com>" hoặc "email@gmail.com"
    const m = /^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/.exec(env.MAIL_FROM)
    const sender = m ? { name: (m[1] || 'GameReview').trim(), email: m[2].trim() } : { name: 'GameReview', email: env.MAIL_FROM.trim() }
    r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender, to: [{ email: to }], subject, textContent: text, htmlContent: html }),
    })
  } else {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, html }),
    })
  }
  if (!r.ok) throw new Error(`gửi email: ${r.status}`)
}

async function forgot(request, env) {
  if (request.method !== 'POST') return json({ ok: false, message: 'Chỉ nhận yêu cầu POST.' }, 405)
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !(env.BREVO_API_KEY || env.RESEND_API_KEY) || !env.MAIL_FROM) {
    return json({ ok: false, message: 'Tính năng quên mật khẩu chưa được cấu hình (thiếu biến môi trường trên Cloudflare). Hãy liên hệ quản trị.' }, 503)
  }
  let body
  try { body = await request.json() } catch { return json({ ok: false, message: 'Yêu cầu không hợp lệ.' }, 400) }
  const login = typeof body?.login === 'string' ? body.login.trim().slice(0, 200) : ''
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : ''
  if (!login || !email.includes('@')) return json({ ok: false, message: 'Nhập tên đăng nhập hoặc email.' }, 400)
  const ip = request.headers.get('cf-connecting-ip') || 'unknown'
  try {
    const acc = await rpc(env, 'reset_prepare', { p_email: email, p_ip: ip })
    if (!acc?.id) return json({ ok: true, message: GENERIC })
    // Người dùng gõ chính email đăng nhập → gửi tới đó. Còn lại chỉ gửi tới email khôi phục đã lưu (không bao giờ tới địa chỉ do người gửi yêu cầu tự đưa vào).
    const typedEmail = login.includes('@') && login.toLowerCase() === email
    const to = typedEmail ? email : (acc.recovery_email || '')
    if (!to) return json({ ok: true, message: GENERIC })
    const password = randomPassword()
    await sendMail(env, to, password)
    const r = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${acc.id}`, {
      method: 'PUT',
      headers: sbHeaders(env),
      body: JSON.stringify({ password }),
    })
    if (!r.ok) throw new Error(`đổi mật khẩu: ${r.status}`)
    await rpc(env, 'reset_commit', { p_user: acc.id })
  } catch (e) {
    console.error('forgot-password:', e instanceof Error ? e.message : e) // không trả chi tiết ra ngoài
  }
  return json({ ok: true, message: GENERIC })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/api/forgot-password') return forgot(request, env)
    if (url.pathname.startsWith('/api/')) return json({ ok: false, message: 'Không có địa chỉ này.' }, 404)
    return env.ASSETS.fetch(request)
  },
}
