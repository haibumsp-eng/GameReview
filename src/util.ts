export const uid = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
  Math.random().toString(36).slice(2) + Date.now().toString(36)

/** Ngày hôm nay theo giờ của máy (yyyy-mm-dd). toISOString() dùng giờ quốc tế nên trước 7 giờ sáng ở Việt Nam sẽ ra ngày hôm qua. */
export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Bỏ dấu tiếng Việt và viết thường, để tìm "ha noi" ra "Hà Nội". */
export const foldVi = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()

export function fmt(t: number): string {
  if (!isFinite(t) || t < 0) t = 0
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = Math.floor(t % 60)
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? h + ':' : ''}${mm}:${String(s).padStart(2, '0')}`
}

/** Link video → mã lưu trong cơ sở dữ liệu: mã YouTube 11 ký tự, hoặc "fb:<link Facebook>". */
export function parseVideoId(input: string): string | null {
  return parseYouTubeId(input) ?? parseFacebook(input)
}
export const videoLink = (id: string) => (id.startsWith('fb:') ? id.slice(3) : `https://youtu.be/${id}`)
export const VIDEO_LINK_HINT = 'Dùng link YouTube, hoặc link video Facebook công khai (mở video rồi copy địa chỉ trên thanh trình duyệt; link fb.watch và /share/ chưa dùng được).'

function parseFacebook(input: string): string | null {
  const s = input.trim().replace(/^fb:/, '')
  try {
    const u = new URL(s)
    if (!/(^|\.)facebook\.com$/.test(u.hostname)) return null
    const root = 'fb:https://www.facebook.com'
    const v = u.searchParams.get('v')
    if (/^\/(watch(\/live)?\/?|video\.php)$/.test(u.pathname)) return v && /^\d+$/.test(v) ? `${root}/watch/?v=${v}` : null
    const reel = u.pathname.match(/^\/reel\/(\d+)/)
    if (reel) return `${root}/reel/${reel[1]}`
    const page = u.pathname.match(/^\/([\w.-]+)\/videos\/(?:[^/]+\/)?(\d+)/)
    return page ? `${root}/${page[1]}/videos/${page[2]}/` : null
  } catch {
    return null
  }
}

export function parseYouTubeId(input: string): string | null {
  const s = input.trim()
  if (/^[\w-]{11}$/.test(s)) return s
  try {
    const u = new URL(s)
    if (u.hostname === 'youtu.be') return u.pathname.slice(1, 12) || null
    if (u.hostname.endsWith('youtube.com')) {
      const v = u.searchParams.get('v')
      if (v) return v.slice(0, 11)
      const m = u.pathname.match(/\/(embed|live|shorts)\/([\w-]{11})/)
      if (m) return m[2]
    }
  } catch {
    /* not a URL */
  }
  return null
}

/** Nhãn mặc định cho video thứ n của trận: Hiệp 1..4, rồi OT1, OT2… */
export function defaultLabel(n: number): string {
  return n <= 4 ? `Hiệp ${n}` : `OT${n - 4}`
}

/** Tên đăng nhập (không có @) được đổi thành email nội bộ để dùng với Supabase Auth. */
export const USERNAME_DOMAIN = (import.meta.env.VITE_USERNAME_DOMAIN as string | undefined) || 'vercel.app'
export function toLoginEmail(input: string): string {
  const s = input.trim()
  return s.includes('@') ? s : `${s.toLowerCase()}@${USERNAME_DOMAIN}`
}
