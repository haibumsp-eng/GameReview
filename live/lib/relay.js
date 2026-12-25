// Trạm trung chuyển: OBS đẩy RTMP vào máy này một lần, app chép lại (không mã hoá lại) lên nhiều nơi.
// OBS giữ kết nối cả ngày; chuyển trận chỉ tắt / mở các luồng đẩy ra.
const { spawn } = require('child_process')
const { EventEmitter } = require('events')

const MAX_BACKLOG = 30 * 1024 * 1024 // mạng nghẽn quá mức này thì ngắt và nối lại luồng đó

/** Tách dòng FLV thành từng tag. */
function createFlvParser(onTag) {
  let buf = Buffer.alloc(0)
  let header = false
  return (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk
    if (!header) {
      if (buf.length < 13) return
      if (buf.toString('latin1', 0, 3) !== 'FLV') throw new Error('Dữ liệu vào không phải FLV')
      buf = buf.subarray(13)
      header = true
    }
    while (buf.length >= 11) {
      const size = buf.readUIntBE(1, 3)
      const total = 11 + size + 4
      if (buf.length < total) return
      const tag = buf.subarray(0, total)
      const ts = buf.readUIntBE(4, 3) + buf[7] * 0x1000000
      const type = buf[0] & 0x1f
      const d = tag.subarray(11, 11 + size)
      buf = buf.subarray(total)
      onTag({ type, ts, tag: Buffer.from(tag), ...classify(type, d) })
    }
  }
}

function classify(type, d) {
  if (type === 9 && d.length > 1) {
    if (d[0] & 0x80 || (d[0] & 0x0f) !== 7) return { unsupported: true } // chỉ nhận H.264
    return { config: d[1] === 0, key: d[1] === 1 && d[0] >> 4 === 1 }
  }
  if (type === 8 && d.length > 1) return { config: d[0] >> 4 === 10 && d[1] === 0 }
  return { config: type === 18 }
}

function withTs(tag, ts) {
  const t = Buffer.from(tag)
  t.writeUIntBE(ts & 0xffffff, 4, 3)
  t[7] = (ts >>> 24) & 0xff
  return t
}

const FLV_HEADER = Buffer.from([0x46, 0x4c, 0x56, 1, 5, 0, 0, 0, 9, 0, 0, 0, 0])

/** Ẩn stream key trong thông báo lỗi. */
const redact = (s, url) => {
  const key = url.split('/').pop()
  return key && key.length > 3 ? s.split(key).join('***') : s
}

class Relay extends EventEmitter {
  constructor({ ffmpeg, port = 1935, app = 'live', key = 'obs', retryMs = 3000, connectMs = 15000 }) {
    super()
    this.ffmpeg = ffmpeg
    this.port = port
    this.app = app
    this.key = key
    this.retryMs = retryMs
    this.connectMs = connectMs
    this.outputs = new Map()
    this.config = {} // metadata + cấu hình H.264 / AAC, gửi lại cho mỗi luồng mới
    this.inputLive = false
    this.inputError = ''
    this.kbps = 0
    this.closed = true
  }

  get server() { return `rtmp://127.0.0.1:${this.port}/${this.app}` }

  start() {
    if (!this.closed) return
    this.closed = false
    this.listen()
    let bytes = 0
    this.on('bytes', (n) => { bytes += n })
    this.meter = setInterval(() => { this.kbps = Math.round((bytes * 8) / 2000); bytes = 0; this.changed() }, 2000)
  }

  listen() {
    const p = spawn(this.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-listen', '1', '-i', `${this.server}/${this.key}`,
      '-map', '0', '-c', 'copy', '-flush_packets', '1', '-f', 'flv', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] })
    this.input = p
    let err = ''
    const parse = createFlvParser((t) => this.tag(t))
    p.stdout.on('data', (c) => {
      this.emit('bytes', c.length)
      try { parse(c) } catch (e) { this.inputError = e.message; p.kill('SIGKILL') }
    })
    p.stderr.on('data', (c) => { err = (err + c).slice(-2000) })
    p.on('error', (e) => { this.inputError = `Không chạy được FFmpeg: ${e.message}`; this.changed() })
    p.on('close', () => {
      const was = this.inputLive
      this.inputLive = false
      this.config = {}
      if (this.closed) return
      if (!was && /Address already in use|Cannot assign|Permission denied/i.test(err)) this.inputError = `Cổng ${this.port} đang bị phần mềm khác dùng.`
      // OBS ngắt: đóng các luồng đẩy ra, chờ OBS nối lại thì tự đẩy tiếp.
      for (const o of this.outputs.values()) this.closeProc(o)
      this.changed()
      this.relisten = setTimeout(() => this.listen(), 500)
    })
  }

  tag(t) {
    if (t.unsupported) {
      this.inputError = 'OBS đang dùng codec khác H.264. Vào Settings → Output, chọn encoder H.264.'
      return
    }
    if (!this.inputLive) { this.inputLive = true; this.inputError = ''; this.changed() }
    if (t.config) { this.config[t.type] = t.tag; return }
    for (const o of this.outputs.values()) this.feed(o, t)
  }

  feed(o, t) {
    if (!o.proc) {
      // Bắt đầu ở khung hình chính để người xem không thấy hình vỡ.
      if (!t.key || (o.retryAt && Date.now() < o.retryAt)) return
      this.openProc(o, t.ts)
    }
    const stdin = o.proc.stdin
    if (stdin.writableLength > MAX_BACKLOG) {
      o.error = 'Mạng upload không theo kịp, đang nối lại.'
      o.retryAt = Date.now() + this.retryMs
      o.proc.kill('SIGKILL')
      o.proc = null
      o.state = 'retrying'
      return this.changed()
    }
    if (stdin.writable) stdin.write(withTs(t.tag, Math.max(0, t.ts - o.base)))
  }

  openProc(o, base) {
    const p = spawn(this.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-analyzeduration', '1000000', '-probesize', '1000000',
      '-progress', 'pipe:1', '-nostats', '-f', 'flv', '-i', 'pipe:0', '-map', '0', '-c', 'copy', '-f', 'flv', o.url], { stdio: ['pipe', 'pipe', 'pipe'] })
    o.proc = p
    o.base = base
    o.startedAt = Date.now()
    o.state = 'connecting' // chỉ báo "đang phát" khi đã có dữ liệu đi ra
    o.stderr = ''
    const giveUp = setTimeout(() => { o.stderr = 'Không kết nối được máy chủ. Kiểm tra mạng và stream key.'; p.kill('SIGKILL') }, this.connectMs)
    p.stdout.on('data', (c) => {
      if (o.proc !== p || o.state === 'live' || !/total_size=[1-9]/.test(c)) return
      clearTimeout(giveUp)
      o.state = 'live'
      o.error = ''
      this.changed()
    })
    p.stdin.on('error', () => {})
    p.stderr.on('data', (c) => { o.stderr = (o.stderr + c).slice(-500) })
    p.on('error', (e) => { o.error = e.message })
    p.on('close', () => {
      clearTimeout(giveUp)
      if (o.proc !== p) return // đã chủ động đóng
      o.proc = null
      o.state = 'retrying'
      o.error = redact(o.stderr.trim().split('\n').pop() || 'Máy chủ ngắt kết nối.', o.url)
      o.retryAt = Date.now() + this.retryMs
      this.changed()
    })
    p.stdin.write(FLV_HEADER)
    for (const type of [18, 9, 8]) if (this.config[type]) p.stdin.write(withTs(this.config[type], 0))
    this.changed()
  }

  /** Đóng một luồng đẩy ra một cách êm (máy chủ nhận đủ dữ liệu), quá 5 giây thì ép tắt. */
  closeProc(o) {
    const p = o.proc
    o.proc = null
    o.state = 'waiting'
    if (!p || p.exitCode !== null) return Promise.resolve()
    return new Promise((resolve) => {
      const t = setTimeout(() => p.kill('SIGKILL'), 5000)
      p.once('close', () => { clearTimeout(t); resolve() })
      p.stdin.end()
    })
  }

  /** outputs: [{ name, url }] */
  async startOutputs(outputs) {
    await this.stopOutputs()
    for (const { name, url } of outputs) this.outputs.set(name, { name, url, proc: null, state: 'waiting', error: '' })
    this.changed()
  }

  async stopOutputs() {
    const all = [...this.outputs.values()]
    this.outputs.clear()
    await Promise.all(all.map((o) => this.closeProc(o)))
    this.changed()
  }

  status() {
    return {
      server: this.server, key: this.key, input: this.inputLive, inputError: this.inputError, kbps: this.kbps,
      outputs: [...this.outputs.values()].map((o) => ({ name: o.name, state: o.state, error: o.error })),
    }
  }

  changed() { this.emit('status', this.status()) }

  async close() {
    this.closed = true
    clearInterval(this.meter)
    clearTimeout(this.relisten)
    this.removeAllListeners('bytes')
    await this.stopOutputs()
    this.input?.kill('SIGKILL')
    this.inputLive = false
  }
}

module.exports = { Relay, createFlvParser }
