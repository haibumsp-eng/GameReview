// Chạy thật với FFmpeg: giả lập OBS đẩy vào, hai "nền tảng" là hai máy nhận RTMP trên máy này.
const test = require('node:test')
const assert = require('node:assert')
const { spawn, spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const ffmpeg = require('ffmpeg-static')
const { Relay } = require('../lib/relay')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-'))

const sink = (port, name) => {
  const file = path.join(dir, `${name}.flv`)
  const p = spawn(ffmpeg, ['-loglevel', 'error', '-listen', '1', '-i', `rtmp://127.0.0.1:${port}/x/${name}`, '-c', 'copy', '-y', file])
  return { file, url: `rtmp://127.0.0.1:${port}/x/${name}`, done: new Promise((r) => p.on('close', r)), p }
}
const info = (file) => spawnSync(ffmpeg, ['-hide_banner', '-i', file, '-map', '0:v', '-f', 'null', '-'], { encoding: 'utf8' }).stderr

test('một luồng OBS, đẩy hai nơi, đổi trận không ngắt OBS', { timeout: 60000 }, async () => {
  const relay = new Relay({ ffmpeg, port: 19350 })
  relay.start()
  await sleep(500)
  const obs = spawn(ffmpeg, ['-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-f', 'flv', `${relay.server}/obs`])
  let obsExit = null
  obs.on('close', (c) => { obsExit = c })
  try {
    const rounds = []
    for (const match of [1, 2]) {
      const yt = sink(19351 + match * 10, `yt${match}`)
      const fb = sink(19352 + match * 10, `fb${match}`)
      await sleep(500)
      await relay.startOutputs([{ name: 'youtube', url: yt.url }, { name: 'facebook', url: fb.url }])
      await sleep(6000)
      assert.deepStrictEqual(relay.status().outputs.map((o) => o.state), ['live', 'live'])
      await relay.stopOutputs()
      await Promise.all([yt.done, fb.done])
      rounds.push(yt, fb)
    }
    assert.strictEqual(obsExit, null, 'OBS phải còn kết nối sau hai trận')
    assert.ok(relay.status().input)
    for (const s of rounds) {
      const out = info(s.file)
      assert.match(out, /Video: h264/)
      assert.match(out, /Audio: aac/)
      assert.doesNotMatch(out, /non-existing PPS|Invalid data|corrupt/i)
      const m = out.match(/Duration: 00:00:(\d+\.\d+)/)
      assert.ok(m && +m[1] > 3 && +m[1] < 10, `thời lượng bất thường: ${m?.[0]}`)
    }
  } finally {
    obs.kill('SIGKILL')
    await relay.close()
  }
})

test('một nơi hỏng không kéo nơi còn lại, không lộ stream key', { timeout: 60000 }, async () => {
  const relay = new Relay({ ffmpeg, port: 19390, retryMs: 500, connectMs: 8000 })
  relay.start()
  await sleep(500)
  const ok = sink(19391, 'ok')
  const obs = spawn(ffmpeg, ['-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440', '-c:a', 'aac', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-pix_fmt', 'yuv420p', '-f', 'flv', `${relay.server}/obs`])
  try {
    await sleep(500)
    await relay.startOutputs([{ name: 'ok', url: ok.url }, { name: 'bad', url: 'rtmp://127.0.0.1:1/x/SECRETKEY123' }])
    // Chờ tới khi nơi tốt đã phát và nơi hỏng đã báo lỗi (FFmpeg trên mỗi hệ điều hành báo nhanh chậm khác nhau).
    let a, b
    for (let i = 0; i < 100; i++) {
      await sleep(250)
      ;[a, b] = relay.status().outputs
      if (a.state === 'live' && b.error) break
    }
    assert.strictEqual(a.state, 'live', JSON.stringify(relay.status()))
    assert.ok(b.error, JSON.stringify(relay.status()))
    assert.notStrictEqual(b.state, 'live')
    assert.doesNotMatch(b.error, /SECRETKEY123/)
  } finally {
    obs.kill('SIGKILL')
    await relay.close()
    await ok.done
  }
})
