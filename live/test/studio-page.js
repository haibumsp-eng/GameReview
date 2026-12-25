const errors = []
const studio = window.createStudio({ canvas: document.getElementById('c'), send: (f) => window.live.frame(f), onInfo: (i) => errors.push(i.error) })
window.live.onOverlay((p) => studio.setOverlay(p))
window.errors = errors
window.go = async () => {
  const cam = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'videoinput')
  await studio.useCamera(cam.deviceId)
  await studio.start({ width: 1280, height: 720, kbps: 3000, mic: '' })
}
window.fps = () => studio.state().fps
