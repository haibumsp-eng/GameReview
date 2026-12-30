import { useEffect, useRef } from 'react'
import { useData, useUi, useAccess, videosOf, toast } from '../store'
import { shareGame, SHARE_ROLES } from './Share'
import { yt, Q_LABEL } from '../youtube'
import { toggleFullscreen, toggleTheater } from '../nav'
import { defaultLabel, fmt, parseVideoId, VIDEO_LINK_HINT } from '../util'
import { Panel } from './Panel'
import { editGame } from './GameEdit'
import { CaptionOverlay } from './CaptionOverlay'
import { SpotlightLayer } from './Spotlight'
import { confirmDialog, promptDialog, formDialog } from '../lib/dialog'

export function PlayerPanel({ statsStart }: { statsStart?: boolean } = {}) {
  const { gameId, videoId, time, duration, playing, pre, post, playlist, autoNext, theater, set } = useUi()
  const game = useData((s) => s.games.find((g) => g.id === gameId))
  const allVideos = useData((s) => s.videos)
  const { addVideo, removeVideo, renameVideo } = useData()
  const { access, canEdit } = useAccess()
  // Đang quay màn hình: chặn chuột vào trình phát YouTube (xem .video-wrap.clean).
  const clean = useUi((s) => !!s.rec && s.rec.phase !== 'done' && s.rec.phase !== 'error')
  const videos = allVideos.filter((v) => v.gameId === gameId).sort((a, b) => a.position - b.position)
  const video = videos.find((v) => v.id === videoId)
  const host = useRef<HTMLDivElement>(null)
  const advancedFrom = useRef<string | null>(null)

  // Nếu video đang chọn không còn thuộc trận này thì về video đầu tiên.
  useEffect(() => {
    if (gameId && !video && videos.length) set({ videoId: videos[0].id })
  }, [gameId, video, videos.length, set]) // eslint-disable-line react-hooks/exhaustive-deps

  // Nạp player khi đổi video. Sau khi sẵn sàng thì tua tới mốc đang chờ (khi nhảy giữa các hiệp).
  useEffect(() => {
    if (!video || !host.current) { yt.destroy(); return }
    const el = host.current
    el.innerHTML = ''
    advancedFrom.current = null
    yt.mount(el, video.youtubeId, () => {
      const p = useUi.getState().pending
      if (p) {
        yt.seek(p.t)
        if (p.play) yt.play()
        useUi.getState().set({ pending: null })
      }
      set({ duration: yt.duration() })
    })
    return () => yt.destroy()
  }, [video?.id, video?.youtubeId, set]) // eslint-disable-line react-hooks/exhaustive-deps

  // Đồng bộ vị trí phát; hết hiệp thì tự sang hiệp sau nếu bật "xem nối tiếp".
  useEffect(() => {
    const iv = setInterval(() => {
      if (!yt.ready()) return
      set({ time: yt.time(), duration: yt.duration(), playing: yt.playing() })
      const ui = useUi.getState()
      if (ui.autoNext && !ui.playlist && yt.ended() && ui.videoId && advancedFrom.current !== ui.videoId) {
        const list = videosOf(ui.gameId)
        const i = list.findIndex((v) => v.id === ui.videoId)
        const next = list[i + 1]
        if (next) {
          advancedFrom.current = ui.videoId
          set({ videoId: next.id, clipId: null, pending: { t: 0, play: true }, time: 0 })
        }
      }
    }, 150)
    return () => clearInterval(iv)
  }, [set])

  const pick = (id: string) => {
    if (id === videoId) return
    set({ videoId: id, clipId: null, playlist: false, inPoint: null, pending: null, time: 0 })
  }

  const add = async () => {
    if (!gameId) return
    const r = await formDialog({
      title: 'Thêm video (hiệp / OT)', okText: 'Thêm',
      fields: [
        { key: 'link', label: 'Link YouTube hoặc Facebook', placeholder: 'https://youtu.be/…', inputMode: 'url' },
        { key: 'label', label: 'Tên video', value: defaultLabel(videos.length + 1) },
      ],
      validate: (v) => (parseVideoId(v.link ?? '') ? null : 'Link không hợp lệ. ' + VIDEO_LINK_HINT),
    })
    if (!r) return
    pick(addVideo(gameId, r.label.trim() || defaultLabel(videos.length + 1), parseVideoId(r.link)!))
  }

  return (
    <Panel
      title={game ? game.title : 'Player'}
      className="player-panel"
      actions={
        <div className="row tight">
          <span className="muted">Trước</span>
          <input className="mini" type="number" min={0} value={pre} onChange={(e) => set({ pre: +e.target.value })} />
          <span className="muted">Sau</span>
          <input className="mini" type="number" min={0} value={post} onChange={(e) => set({ post: +e.target.value })} />
          <span className="muted">giây</span>
        </div>
      }
    >
      {!game ? (
        <div className="placeholder">Chọn một trận ở panel “Thư viện” hoặc bấm “Tất cả trận”.</div>
      ) : (
        <>
          <div className="vtabs">
            {videos.map((v) => (
              <button
                key={v.id}
                className={v.id === videoId ? 'vtab on' : 'vtab'}
                onClick={() => pick(v.id)}
                onDoubleClick={async () => { if (!canEdit) return; const n = await promptDialog({ title: 'Đổi tên video', value: v.label, validate: (x) => (x.trim() ? null : 'Nhập tên video') }); if (n) renameVideo(v.id, n) }}
                title="Bấm đúp để đổi tên. Đổi link: bấm ✎ Sửa trận"
              >{v.label}</button>
            ))}
            {canEdit && <button className="vtab add" onClick={add} title="Thêm hiệp / OT bằng link YouTube hoặc Facebook">+ Hiệp / OT</button>}
            {access === 'full' && gameId && <button className="vtab add" onClick={() => shareGame(gameId)} title="Gửi trận này cho người khác xem, bình luận hoặc cùng sửa">⤴ Chia sẻ</button>}
            {access !== 'full' && <span className="tag">Được chia sẻ: {SHARE_ROLES[access]}</span>}
            {canEdit && gameId && <button className="vtab add" onClick={() => editGame(gameId)} title="Sửa tên trận, ngày, link video, thứ tự hiệp">✎ Sửa trận</button>}
            <span className="spacer" />
            {videos.length > 1 && (
              <>
                <label className="row tight muted" title="Hết hiệp này tự chuyển sang hiệp tiếp theo">
                  <input type="checkbox" style={{ width: 'auto' }} checked={autoNext} onChange={(e) => set({ autoNext: e.target.checked })} />
                  Xem nối tiếp
                </label>
                {video && canEdit && (
                  <button
                    className="icon-btn"
                    title={`Xoá ${video.label} (và các mark trong đó)`}
                    onClick={async () => { if (await confirmDialog({ title: `Xoá “${video.label}”?`, message: 'Video và các mark trong hiệp này sẽ bị xoá.', okText: 'Xoá', danger: true })) removeVideo(video.id) }}
                  >×</button>
                )}
              </>
            )}
          </div>
          <div className={clean ? 'video-wrap clean' : 'video-wrap'}><div ref={host} className="video-host" /><SpotlightLayer /><CaptionOverlay /></div>
          <div className="transport">
            <button className="btn" onClick={() => yt.seek(time - 5)} title="J">⟲ 5s</button>
            <button className="btn primary" onClick={() => yt.toggle()} title="Space">{playing ? '❚❚ Dừng' : '▶ Phát'}</button>
            <button className="btn" onClick={() => yt.seek(time + 5)} title="L">5s ⟳</button>
            {statsStart && canEdit && video && (
              <button className="btn" title="Bấm khi video đang ở đúng lúc hiệp bắt đầu, để HLV mổ băng khớp được các pha stats"
                onClick={() => { if (yt.ready()) { void useData.getState().setVideoStart(video.id, { statsT0: yt.time() }); toast(`Đã đặt đầu hiệp ${video.label} ở ${fmt(yt.time())}`) } }}>
                ⏱ {video.statsT0 != null ? `Đầu hiệp ${fmt(video.statsT0)}` : 'Hiệp bắt đầu ở đây'}
              </button>
            )}
            <span className="timecode">{fmt(time)} / {fmt(duration)}</span>
            {playing && Q_LABEL[yt.quality()] && <span className="pill" title="Chất lượng YouTube đang phát">{Q_LABEL[yt.quality()]}</span>}
            <span className="spacer" />
            <button className={`btn sm ${theater ? 'primary' : ''}`} title="Xem rộng: ẩn Timeline và danh sách tình huống để video to hơn (phím T)" onClick={toggleTheater}>▭ Xem rộng</button>
            <button className="btn sm" title="Toàn màn hình, nét hơn (phím F, Esc để thoát)" onClick={toggleFullscreen}>⛶ Toàn màn hình</button>
            {playlist && <span className="pill live">PLAYLIST ĐANG PHÁT</span>}
          </div>
        </>
      )}
    </Panel>
  )
}
