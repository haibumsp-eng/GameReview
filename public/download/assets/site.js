(() => {
  const $ = (s, r = document) => [...r.querySelectorAll(s)], root = document.documentElement
  root.classList.add('js')
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches

  // Hiện dần khi cuộn tới
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { rootMargin: '0px 0px -8% 0px' })
  $('.rv').forEach((e) => io.observe(e))

  // Video chỉ tải và chạy khi nằm trong màn hình
  const vo = new IntersectionObserver((es) => es.forEach(({ target: v, isIntersecting: on }) => {
    if (calm) { v.controls = true; return }
    if (on) v.play().catch(() => {}); else v.pause()
  }), { threshold: .15 })
  $('video').forEach((v) => vo.observe(v))

  // Bấm vào hình hướng dẫn để xem toàn màn hình, bấm lần nữa để thoát
  $('.shotbox video').forEach((v) => {
    v.title = 'Bấm để xem to hơn'
    v.addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else if (v.requestFullscreen) v.requestFullscreen().catch(() => {}); else v.webkitEnterFullscreen?.() })
  })

  // Menu: thu gọn khi cuộn xuống, mở lại khi cuộn lên, đổi màu theo nền
  const nav = document.querySelector('.nav'), tones = $('[data-tone]')
  const burger = document.querySelector('.burger')
  burger.onclick = () => burger.setAttribute('aria-expanded', nav.classList.toggle('open'))
  $('.links a').forEach((a) => a.addEventListener('click', () => nav.classList.remove('open')))
  const screen = document.querySelector('.screen'), clock = document.querySelector('.clock'), scrub = document.querySelector('.scrub .bar')
  const steps = $('.steps li'), frames = $('.stage .frame'), tocs = $('.toc a'), secs = tocs.map((a) => document.querySelector(a.hash))
  const float = $('.w')
  const clamp = (x) => Math.min(1, Math.max(0, x))
  const through = (el, a = .9, b = .25) => { const h = innerHeight; return clamp((h * a - el.getBoundingClientRect().top) / (h * (a - b))) }
  let last = scrollY, tick = 0
  const paint = () => {
    tick = 0
    const y = scrollY, h = innerHeight
    if (Math.abs(y - last) > 6) { nav.classList.toggle('min', y > 260 && y > last); if (y !== last) last = y; if (y > 80) nav.classList.remove('open') }
    let light = false
    for (const t of tones) { const r = t.getBoundingClientRect(); if (r.top <= 46 && r.bottom > 46) light = t.dataset.tone === 'light' }
    nav.classList.toggle('on-light', light)
    if (screen && !calm) {
      const wide = innerWidth > 1180, p = clamp(y / (h * .75)), s0 = wide ? .6 : .9
      screen.style.setProperty('--p', p); screen.style.setProperty('--s', s0 + (1 - s0) * p)
      float.forEach((f, i) => { f.style.transform = `translateY(${-y * [.12, .22, .3, .16][i % 4]}px)` })
    }
    if (clock) { const m = Math.round(through(clock, .85, .3) * 240 / 5) * 5; clock.textContent = String((21 + Math.floor(m / 60)) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') }
    if (scrub) scrub.style.setProperty('--x', 6 + through(scrub, .95, .15) * 82 + '%')
    if (steps.length) {
      let k = 0; steps.forEach((s, i) => { if (s.getBoundingClientRect().top < h * .5) k = i })
      steps.forEach((s, i) => s.classList.toggle('on', i === k))
      frames.forEach((f, i) => { f.classList.toggle('prev', i < k); f.classList.toggle('next', i > k) })
    }
    if (secs.length) { let k = -1; secs.forEach((s, i) => { if (s.getBoundingClientRect().top < h * .4) k = i }); tocs.forEach((a, i) => a.classList.toggle('on', i === k)) }
  }
  addEventListener('scroll', () => { tick ||= requestAnimationFrame(paint) }, { passive: true })
  addEventListener('resize', paint); paint()

  // Sơ đồ sân: rải cú ném của trận mẫu, chạm vào sân để thêm cú mới
  const NS = 'http://www.w3.org/2000/svg'
  const SHOTS = [[.31,.62,1],[.66,.44,0],[.04,.11,0],[.3,.63,1],[.28,.2,0],[.5,.29,0],[.71,.61,1],[.27,.21,0],[.67,.44,1],[.58,.15,1],[.3,.17,0],[.42,.15,1],[.39,.43,0],[.4,.11,0],[.15,.46,0],[.97,.11,1],[.49,.68,1],[.62,.25,1],[.52,.2,0],[.14,.52,0],[.5,.25,1]]
  const draw = (svg, x, y, made) => {
    const g = document.createElementNS(NS, made ? 'circle' : 'path'), X = x * 150, Y = y * 140
    if (made) { g.setAttribute('cx', X); g.setAttribute('cy', Y); g.setAttribute('r', 3.3); g.setAttribute('class', 'shot made') }
    else { g.setAttribute('d', `M${X - 2.8} ${Y - 2.8}l5.6 5.6M${X + 2.8} ${Y - 2.8}l-5.6 5.6`); g.setAttribute('class', 'shot miss') }
    svg.append(g)
  }
  const co = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return
    co.unobserve(e.target); SHOTS.forEach((s, i) => setTimeout(() => draw(e.target, ...s), calm ? 0 : 200 + i * 70))
  }), { threshold: .3 })
  $('.court').forEach((c) => {
    co.observe(c); let n = 0
    if (c.closest('.w')) return
    c.addEventListener('click', (e) => { const r = c.getBoundingClientRect(); draw(c, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, n++ % 3 !== 2) })
  })

  if (calm) return
  // Bảng nút và bộ lọc tự chạy như đang có người bấm
  const pads = $('.pad i'), order = [0, 8, 2, 6, 9, 4, 12, 1, 7]
  let k = 0
  if (pads.length) setInterval(() => { pads.forEach((b) => b.classList.remove('hit')); const b = pads[order[k++ % order.length]]; b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 420) }, 900)
  const filt = document.querySelector('.filt'), who = ['7', '4', '23']
  let w = 0
  const pick = () => { const id = who[w++ % who.length]; $('.chip', filt).forEach((c) => c.classList.toggle('on', c.dataset.p === id)); $('.clip', filt).forEach((c) => c.classList.toggle('off', !c.dataset.p.split(' ').includes(id))) }
  if (filt) { pick(); setInterval(pick, 2600) }
})()
