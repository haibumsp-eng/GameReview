import { useEffect, useState } from 'react'
import { useUi } from '../store'
import { desktopOutdated, installerUrl, isMac, watchUpdate } from '../lib/appUpdate'

const DONE = 'gr-updated'
const LATER = 60 * 60_000

/** Thẻ báo bản mới ở góc phải dưới. Không tự tải lại trang, để không cắt ngang lúc đang ghi trận. Ẩn khi đang quay video (sẽ lọt vào hình). */
export function UpdateNotice() {
  const recording = useUi((s) => !!s.rec)
  const [fresh, setFresh] = useState(false)
  const [later, setLater] = useState(false)
  const [shell, setShell] = useState(desktopOutdated)
  const [url, setUrl] = useState('')
  const [got, setGot] = useState(false)
  const [done, setDone] = useState(() => { try { return sessionStorage.getItem(DONE) === '1' } catch { return false } })

  useEffect(() => watchUpdate(() => setFresh(true)), [])
  useEffect(() => { if (shell) void installerUrl().then(setUrl) }, [shell])
  useEffect(() => {
    if (!done) return
    try { sessionStorage.removeItem(DONE) } catch { /* bỏ qua */ }
    const t = setTimeout(() => setDone(false), 5000)
    return () => clearTimeout(t)
  }, [done])
  useEffect(() => {
    if (!later) return
    const t = setTimeout(() => setLater(false), LATER)
    return () => clearTimeout(t)
  }, [later])

  const reload = () => { try { sessionStorage.setItem(DONE, '1') } catch { /* bỏ qua */ } location.reload() }

  if (recording) return null
  if (fresh && !later) return (
    <div className="upd card" role="status">
      <b>GameReview có bản mới</b>
      <p>Bấm cập nhật để dùng ngay, mất vài giây. Nếu đang ghi trận, bạn cập nhật lúc nghỉ hiệp cũng được.</p>
      <div className="row"><button className="btn sm primary" onClick={reload}>Cập nhật ngay</button><button className="btn sm ghost" onClick={() => setLater(true)}>Để sau</button></div>
    </div>
  )
  if (shell && url) return (
    <div className="upd card" role="status">
      <b>Cần tải bản app mới</b>
      <p>{got
        ? isMac ? 'Tải xong, thoát app này (Cmd + Q), mở file vừa tải, kéo GameReview vào Applications rồi chọn Replace.' : 'Tải xong, đóng app này rồi mở file vừa tải để cài đè.'
        : 'Bản app trên máy này đã cũ, chưa quay được video từ YouTube. Dữ liệu của bạn vẫn giữ nguyên khi cài đè.'}</p>
      <div className="row"><a className="btn sm primary" href={url} target="_blank" rel="noreferrer" onClick={() => setGot(true)}>{got ? 'Tải lại file' : 'Tải bản mới'}</a><button className="btn sm ghost" onClick={() => setShell(false)}>{got ? 'Đóng' : 'Để sau'}</button></div>
    </div>
  )
  if (done) return <div className="upd card" role="status"><b>Đã cập nhật lên bản mới nhất</b></div>
  return null
}
