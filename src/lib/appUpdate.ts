import { DESKTOP_VERSION } from '../features'

/** Tên file JS/CSS chính trong một trang HTML. Vite đổi tên file khi nội dung đổi, nên tên khác nghĩa là app có bản mới (sửa riêng website thì không báo). */
const assetsOf = (html: string) => [...new Set(html.match(/\/assets\/index-[\w-]+\.(?:js|css)/g) ?? [])].sort().join('|')
const running = assetsOf([...document.querySelectorAll('head script[src], head link[rel=stylesheet]')].map((e) => e.outerHTML).join(''))

const EVERY = 5 * 60_000
const CONFIRM = 30_000

/**
 * Theo dõi bản mới của app: 5 phút một lần và khi quay lại cửa sổ. Phải thấy cùng một bản mới hai lần liên tiếp mới báo,
 * vì trong lúc Cloudflare đang thay bản, máy chủ có thể lúc trả bản cũ lúc trả bản mới.
 */
export function watchUpdate(onNew: () => void) {
  if (import.meta.env.DEV || !running) return () => {}
  let seen = ''
  let last = Date.now()
  let timer = 0
  const plan = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(check, ms) }
  async function check() {
    last = Date.now()
    let next = EVERY
    try {
      const r = await fetch('/', { cache: 'no-store' })
      const now = r.ok ? assetsOf(await r.text()) : ''
      if (now && now !== running) {
        if (now === seen) onNew()
        else { seen = now; next = CONFIRM }
      } else if (now) seen = ''
    } catch { /* mất mạng: thử lại lần sau */ }
    plan(next)
  }
  const onShow = () => { if (!document.hidden && Date.now() - last > 60_000) void check() }
  document.addEventListener('visibilitychange', onShow)
  window.addEventListener('focus', onShow)
  // Bản đang mở cần một file đã bị bản mới thay: báo ngay.
  window.addEventListener('vite:preloadError', onNew)
  plan(EVERY)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onShow)
    window.removeEventListener('focus', onShow)
    window.removeEventListener('vite:preloadError', onNew)
  }
}

/** App tải về đang dùng vỏ cũ hơn DESKTOP_VERSION: phải tải file cài mới. */
export function desktopOutdated() {
  const have = navigator.userAgent.match(/GameReviewDesktop\/(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number)
  if (!have) return false
  const need = DESKTOP_VERSION.split('.').map(Number)
  const i = need.findIndex((n, k) => n !== have[k])
  return i >= 0 && have[i] < need[i]
}

const FILES = 'https://github.com/haibumsp-eng/GameReview/releases/download/desktop-latest/GameReview-'
export const isMac = /Mac/.test(navigator.userAgent)

/** Link file cài đúng loại máy. Không đoán được chip của máy Mac thì mở trang tải để tự chọn. */
export async function installerUrl() {
  if (!isMac) return `${FILES}win-x64.exe`
  try {
    const uad = (navigator as { userAgentData?: { getHighEntropyValues(k: string[]): Promise<{ architecture?: string }> } }).userAgentData
    const arch = (await uad?.getHighEntropyValues(['architecture']))?.architecture
    if (arch === 'arm') return `${FILES}mac-arm64.dmg`
    if (arch === 'x86') return `${FILES}mac-x64.dmg`
  } catch { /* dùng trang tải */ }
  return '/download/tai-app'
}
