/* Trình phát video Facebook (chỉ video công khai), bọc lại cho giống trình phát YouTube để phần còn lại của app dùng chung. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { FB?: any; fbAsyncInit?: () => void }
}

const ready = new Map<string, (instance: any) => void>() // id khung → nhận trình phát khi Facebook dựng xong
let sdk: Promise<void> | null = null
let seq = 0

function loadSdk(): Promise<void> {
  if (sdk) return sdk
  sdk = new Promise<void>((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB.init({ xfbml: false, version: 'v21.0' })
      window.FB.Event.subscribe('xfbml.ready', (m: any) => { if (m.type === 'video') { ready.get(m.id)?.(m.instance); ready.delete(m.id) } })
      resolve()
    }
    const s = document.createElement('script')
    s.src = 'https://connect.facebook.net/vi_VN/sdk.js'
    s.onerror = () => { sdk = null; s.remove(); reject(new Error('sdk')) }
    document.head.appendChild(s)
  })
  return sdk
}

const WIDTH = 1920 // dựng ở cỡ Full HD rồi co lại cho vừa khung: Facebook chọn độ nét theo cỡ trình phát

/** Dựng video vào el. Trả về đối tượng có cùng các hàm như YT.Player. */
export function mountFacebook(el: HTMLElement, url: string, onPlayer: (p: any) => void) {
  const id = `fbv-${++seq}`
  let dead = false
  let observer: ResizeObserver | null = null
  const box = document.createElement('div')
  box.className = 'fb-box'
  const note = document.createElement('div')
  note.className = 'fb-note'
  note.textContent = 'Đang tải video Facebook…'
  el.append(box, note)
  const fail = () => { if (!dead) note.textContent = 'Không mở được video Facebook này. Video phải để Công khai; nếu đúng rồi thì kiểm tra mạng hoặc trình chặn quảng cáo.' }
  const timer = window.setTimeout(fail, 20000)

  const fit = () => {
    const h = box.offsetHeight
    if (h) box.style.transform = `translate(-50%, -50%) scale(${Math.min(el.clientWidth / WIDTH, el.clientHeight / h)})`
  }

  void loadSdk().then(() => {
    if (dead) return
    const v = document.createElement('div')
    v.className = 'fb-video'
    v.id = id
    Object.entries({ href: url, width: String(WIDTH), allowfullscreen: 'false', autoplay: 'false', 'show-text': 'false', 'show-captions': 'false' })
      .forEach(([k, val]) => v.setAttribute(`data-${k}`, val))
    box.appendChild(v)
    observer = new ResizeObserver(fit)
    observer.observe(el); observer.observe(box)
    ready.set(id, (inst) => {
      if (dead) return
      clearTimeout(timer); note.remove(); fit()
      onPlayer(wrap(inst, () => { dead = true; clearTimeout(timer); observer?.disconnect(); ready.delete(id); el.innerHTML = '' }))
    })
    window.FB.XFBML.parse(box)
  }).catch(fail)

  return { destroy: () => { dead = true; clearTimeout(timer); observer?.disconnect(); ready.delete(id) } }
}

function wrap(inst: any, destroy: () => void) {
  let state = -1            // cùng mã với YouTube: -1 chưa phát, 0 hết, 1 đang phát, 2 dừng, 3 đang tải
  let base = 0, raw = 0, at = performance.now()
  let started = false
  let wanted: number | null = null // tua trước khi video chạy lần đầu: tua lại lúc bắt đầu chạy
  let before = -1
  const set = (s: number) => { state = s; at = performance.now() }
  inst.subscribe('startedPlaying', () => {
    if (!started) {
      started = true
      try { if (inst.isMuted()) inst.unmute() } catch { /* bỏ qua */ }
      if (wanted !== null) inst.seek(wanted)
      wanted = null
    }
    set(1)
  })
  inst.subscribe('paused', () => set(2))
  inst.subscribe('finishedPlaying', () => set(0))
  inst.subscribe('startedBuffering', () => { if (state !== 3) before = state; set(3) })
  inst.subscribe('finishedBuffering', () => { if (state === 3) set(before) })
  return {
    getCurrentTime(): number {
      const now = performance.now()
      const r = Number(inst.getCurrentPosition()) || 0
      if (r !== raw) { raw = r; base = r; at = now }
      // Facebook cập nhật vị trí thưa hơn YouTube: nội suy giữa hai lần để đánh dấu và quay video không bị khựng.
      return state === 1 ? base + Math.min((now - at) / 1000, 0.4) : base
    },
    getDuration: (): number => Number(inst.getDuration()) || 0,
    getPlayerState: () => state,
    seekTo(t: number) {
      inst.seek(t)
      if (!started) wanted = t
      raw = Number(inst.getCurrentPosition()) || 0; base = t; at = performance.now()
    },
    playVideo: () => inst.play(),
    pauseVideo: () => inst.pause(),
    destroy,
  }
}
