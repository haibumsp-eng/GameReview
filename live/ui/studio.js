// Phòng dựng hình: camera + bảng tỉ số + logo → mã hoá H.264 / AAC → gửi vào trạm đẩy trong app (thay cho OBS).
window.createStudio = ({ canvas, send, onInfo = () => {} }) => {
  const ctx = canvas.getContext('2d', { alpha: false })
  const overlay = new OffscreenCanvas(1920, 1080)
  const octx = overlay.getContext('2d')
  const cameras = new Map() // deviceId → { video, stream }
  let cam = '', scene = 'match', card = { title: '', sub: '' }, logo = null
  let volume = 1, muted = false, show = { board: true, logo: true }, gain = null, meter = null
  let opts = { width: 1920, height: 1080, fps: 30, kbps: 6000, mic: '' }
  let venc = null, aenc = null, audio = null, timer = null, t0 = 0, lastKey = 0, sent = 0, meterAt = 0, fps = 0, run = 0

  /** Ảnh BGRA đã nhân alpha từ cửa sổ ẩn → vẽ lên lớp bảng tỉ số. */
  function setOverlay(p) {
    if (!p) return octx.clearRect(0, 0, 1920, 1080)
    const src = p.data, out = new Uint8ClampedArray(p.width * p.height * 4)
    for (let i = 0; i < out.length; i += 4) {
      const a = src[i + 3]
      if (!a) continue
      const k = a === 255 ? 1 : 255 / a
      out[i] = src[i + 2] * k; out[i + 1] = src[i + 1] * k; out[i + 2] = src[i] * k; out[i + 3] = a
    }
    octx.putImageData(new ImageData(out, p.width, p.height), p.x, p.y)
  }

  function dropCamera(id) {
    const c = cameras.get(id)
    if (!c) return
    c.stream.getTracks().forEach((t) => t.stop())
    cameras.delete(id)
  }

  /** Mở camera (giữ luôn để lần sau chuyển tức thì). */
  async function useCamera(id) {
    cam = id
    if (!id || cameras.has(id)) return
    const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: id }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } })
    if (cameras.has(id)) return stream.getTracks().forEach((t) => t.stop())
    const video = Object.assign(document.createElement('video'), { muted: true, srcObject: stream })
    cameras.set(id, { video, stream })
    stream.getVideoTracks()[0].onended = () => { dropCamera(id); onInfo({ error: 'Mất tín hiệu camera. Cắm lại rồi bấm chọn camera.' }) }
    await video.play()
  }

  function text(s, y, size, color, w) {
    ctx.fillStyle = color
    ctx.font = `800 ${size}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.fillText(s, w / 2, y, w * 0.9)
  }

  function draw() {
    const { width: w, height: h } = canvas
    ctx.fillStyle = '#0b0b0c'
    ctx.fillRect(0, 0, w, h)
    if (scene === 'card') {
      text(card.title, h * 0.48, h * 0.075, '#f2f2f2', w)
      text(card.sub, h * 0.6, h * 0.042, '#bedf00', w)
    } else {
      const v = cameras.get(cam)?.video
      if (v?.videoWidth) {
        const k = Math.min(w / v.videoWidth, h / v.videoHeight)
        ctx.drawImage(v, (w - v.videoWidth * k) / 2, (h - v.videoHeight * k) / 2, v.videoWidth * k, v.videoHeight * k)
      } else text('Chưa có hình camera', h / 2, h * 0.04, '#8b8b93', w)
      if (show.board) ctx.drawImage(overlay, 0, 0, w, h)
    }
    if (logo && show.logo) {
      const lw = w * 0.11, lh = lw * (logo.height / logo.width)
      ctx.drawImage(logo, w - lw - w * 0.02, h * 0.035, lw, lh)
    }
  }

  async function setLogo(dataUrl) {
    if (!dataUrl) { logo = null; return }
    const img = new Image()
    img.src = dataUrl
    logo = await img.decode().then(() => img, () => null)
  }

  async function videoEncoder() {
    const base = { codec: 'avc1.640028', width: opts.width, height: opts.height, bitrate: opts.kbps * 1000, bitrateMode: 'constant', framerate: opts.fps, latencyMode: 'realtime', avc: { format: 'avc' } }
    let config = null
    for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) {
      for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
        const c = { ...base, codec, hardwareAcceleration }
        if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break }
      }
      if (config) break
    }
    if (!config) throw new Error('Máy này không mã hoá được H.264.')
    const enc = new VideoEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig?.description) send({ kind: 'video', config: true, ts: 0, data: new Uint8Array(meta.decoderConfig.description) })
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        send({ kind: 'video', key: chunk.type === 'key', ts: Math.round(chunk.timestamp / 1000), data })
      },
      error: (e) => onInfo({ error: `Lỗi mã hoá hình: ${e.message}` }),
    })
    enc.configure(config)
    return enc
  }

  /** Micro trộn với một nguồn im lặng, để luồng luôn có tiếng kể cả khi không chọn micro. */
  async function startAudio(mine) {
    const context = new AudioContext({ sampleRate: 48000 })
    const dest = context.createMediaStreamDestination()
    const silence = context.createOscillator(), mute = context.createGain()
    mute.gain.value = 0
    silence.connect(mute).connect(dest)
    silence.start()
    let mic = null
    if (opts.mic) {
      try {
        mic = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: opts.mic }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
        gain = context.createGain()
        gain.gain.value = muted ? 0 : volume
        meter = context.createAnalyser()
        meter.fftSize = 512
        context.createMediaStreamSource(mic).connect(gain).connect(meter)
        gain.connect(dest)
      } catch (e) { onInfo({ error: `Không mở được micro: ${e.message}` }) }
    }
    // Trên trình duyệt, tiếng chỉ chạy sau một cú bấm: không đứng chờ, hình vẫn lên ngay.
    void context.resume()
    if (context.state !== 'running') document.addEventListener('pointerdown', () => void context.resume(), { once: true })
    audio = { context, mic, reader: null }
    const config = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 }
    if (!('AudioEncoder' in window) || !(await AudioEncoder.isConfigSupported(config).catch(() => ({}))).supported) {
      return onInfo({ error: 'Máy này không mã hoá được tiếng AAC: luồng phát sẽ không có tiếng.' })
    }
    let first = null, offset = 0
    aenc = new AudioEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig?.description) send({ kind: 'audio', config: true, ts: 0, data: new Uint8Array(meta.decoderConfig.description) })
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        send({ kind: 'audio', ts: Math.round(chunk.timestamp / 1000), data })
      },
      error: (e) => onInfo({ error: `Lỗi mã hoá tiếng: ${e.message}` }),
    })
    aenc.configure(config)
    const reader = new MediaStreamTrackProcessor({ track: dest.stream.getAudioTracks()[0] }).readable.getReader()
    audio.reader = reader
    void (async () => {
      for (;;) {
        const { value, done } = await reader.read()
        if (done || run !== mine) { value?.close(); break }
        // Đưa giờ của luồng tiếng về cùng mốc với hình.
        if (first === null) { first = value.timestamp; offset = (performance.now() - t0) * 1000 }
        if (aenc.state === 'configured') {
          const size = value.numberOfFrames, channels = value.numberOfChannels
          const planar = new Float32Array(size * 2)
          for (let c = 0; c < 2; c++) value.copyTo(planar.subarray(c * size, (c + 1) * size), { planeIndex: Math.min(c, channels - 1), format: 'f32-planar' })
          const d = new AudioData({ format: 'f32-planar', sampleRate: value.sampleRate, numberOfFrames: size, numberOfChannels: 2, timestamp: Math.round(value.timestamp - first + offset), data: planar })
          aenc.encode(d)
          d.close()
        }
        value.close()
      }
    })()
  }

  function tick(mine) {
    if (run !== mine) return
    draw()
    if (venc?.state === 'configured' && venc.encodeQueueSize < 8) { // máy không kịp thì bỏ bớt khung
      const at = performance.now() - t0
      const frame = new VideoFrame(canvas, { timestamp: Math.round(at * 1000) })
      // Keyframe mỗi 2 giây theo đồng hồ (không theo số khung): máy chậm vẫn đúng yêu cầu của YouTube / Facebook.
      const keyFrame = at - lastKey >= 1990
      if (keyFrame) lastKey = at
      venc.encode(frame, { keyFrame })
      frame.close()
      sent++
    }
    const now = performance.now()
    if (now - meterAt >= 2000) { fps = Math.round(sent * 1000 / (now - meterAt)); sent = 0; meterAt = now }
    const next = t0 + (Math.floor((performance.now() - t0) * opts.fps / 1000) + 1) * 1000 / opts.fps
    timer = setTimeout(() => tick(mine), Math.max(1, next - performance.now()))
  }

  function stop() {
    run++
    clearTimeout(timer)
    for (const e of [venc, aenc]) if (e && e.state !== 'closed') e.close()
    venc = aenc = null
    void audio?.reader?.cancel().catch(() => {})
    gain = meter = null
    audio?.mic?.getTracks().forEach((t) => t.stop())
    void audio?.context.close()
    audio = null
  }

  async function start(next = {}) {
    stop()
    const mine = run
    opts = { ...opts, ...next }
    canvas.width = opts.width
    canvas.height = opts.height
    // Không mã hoá được thì vẫn hiện khung xem trước, kèm báo lỗi.
    const enc = await videoEncoder().catch((e) => { onInfo({ error: e.message }); return null })
    if (run !== mine) return enc?.close()
    venc = enc
    t0 = meterAt = performance.now()
    lastKey = -Infinity
    sent = fps = 0
    await startAudio(mine).catch((e) => onInfo({ error: `Không bật được tiếng: ${e.message}` }))
    if (run === mine) tick(mine)
  }

  /** Mức tiếng hiện tại 0..1 (đỉnh), cho vạch âm lượng. */
  function level() {
    if (!meter) return 0
    const d = new Float32Array(meter.fftSize)
    meter.getFloatTimeDomainData(d)
    return Math.min(1, d.reduce((m, v) => Math.max(m, Math.abs(v)), 0))
  }
  function setAudio(next) {
    if ('volume' in next) volume = next.volume
    if ('muted' in next) muted = next.muted
    if (gain) gain.gain.value = muted ? 0 : volume
  }

  return {
    level, setAudio, setShow: (next) => { show = { ...show, ...next } },
    start, stop, setOverlay, setLogo, useCamera,
    setScene: (s, c) => { scene = s; if (c) card = c },
    state: () => ({ scene, cam, fps }),
  }
}
