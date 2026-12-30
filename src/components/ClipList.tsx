import { useShallow } from 'zustand/react/shallow'
import { useState } from 'react'
import { useData, useUi, matches, accessOf, toast, useAccess, useSquadPlayers, playerLabel } from '../store'
import { ExportModal } from './ExportModal'
import { PLAY_TYPES } from '../types'
import { yt } from '../youtube'
import { goToClip, playClip } from '../nav'
import { CaptionOptions } from './CaptionOptions'
import { fmt } from '../util'
import { Panel } from './Panel'
import { useSuggestions, setOurSide } from '../suggest'
import { TAG_LABEL, resultsFor, isKept, type Suggestion, type Tag } from '../lib/possessions'
import type { Clip } from '../types'
import { alertDialog, confirmDialog, promptDialog } from '../lib/dialog'

/** Giữ một gợi ý: thành tình huống đã đánh dấu, gắn sẵn cầu thủ, rồi chọn để ghi nhận xét. */
function keep(s: Suggestion) {
  if (!['full', 'edit'].includes(accessOf(s.gameId))) return
  const d = useData.getState()
  const id = d.addClip(s.gameId, s.videoId, s.start, s.end, s.side)
  if (s.playerIds.length) d.updateClip(id, { playerIds: s.playerIds })
  useUi.getState().set({ clipId: id })
  toast('Đã giữ thành tình huống. Ghi nhận xét ở khung Đánh dấu.')
}

/** Các tình huống đang hiện (đã đánh dấu, hoặc gợi ý từ stats) khớp bộ lọc, trong cả trận, xếp theo hiệp rồi theo thời gian. */
export function useFilteredClips(): Clip[] {
  const source = useUi((s) => s.clipSource)
  const tag = useUi((s) => s.sugTag)
  const { list: sugs } = useSuggestions()
  const gameId = useUi((s) => s.gameId)
  const filter = useUi((s) => s.filter)
  const clips = useData((s) => s.clips)
  const videos = useData((s) => s.videos)
  const pos = new Map(videos.map((v) => [v.id, v.position]))
  if (source === 'stats') return sugs.filter((s) => (!tag || s.tags.includes(tag)) && matches(s, { ...filter, playType: '' }))
  return clips
    .filter((c) => c.gameId === gameId && matches(c, filter))
    .sort((a, b) => (pos.get(a.videoId) ?? 0) - (pos.get(b.videoId) ?? 0) || a.start - b.start)
}

export function ClipList() {
  const { gameId, clipId, filter, squadId, playlist, playlistId, set } = useUi(useShallow((s) => ({ gameId: s.gameId, clipId: s.clipId, filter: s.filter, squadId: s.squadId, playlist: s.playlist, playlistId: s.playlistId, set: s.set })))
  const { playlists, addPlaylist, removePlaylist, renamePlaylist } = useData()
  const players = useSquadPlayers(squadId)
  const { canEdit } = useAccess()
  const source = useUi((s) => s.clipSource)
  const tag = useUi((s) => s.sugTag)
  const { list: sugs, ours, events: statEvents, total: statTotal, perVideo, shift } = useSuggestions()
  const videoId = useUi((s) => s.videoId)
  const video = useData((s) => s.videos).find((v) => v.id === videoId && v.gameId === gameId)
  const selected = sugs.find((s) => s.id === clipId && s.videoId === videoId)
  const fromStats = source === 'stats'
  const game = useData((s) => s.games.find((g) => g.id === gameId))
  const total = useData((s) => s.clips).filter((c) => c.gameId === gameId).length
  const list = useFilteredClips()
  const videos = useData((s) => s.videos).filter((v) => v.gameId === gameId)
  const gameClips = useData((s) => s.clips).filter((c) => c.gameId === gameId)
  const typeOptions = [...new Set([...gameClips.map((c) => c.playType).filter(Boolean), ...PLAY_TYPES])]
  const [exporting, setExporting] = useState(false)
  const plName = playlists.find((x) => x.id === playlistId)?.name

  const setFilter = (p: Partial<typeof filter>) => set({ filter: { ...filter, ...p }, playlist: false, playlistId: '' })
  const togglePlayer = (id: string) =>
    setFilter({ playerIds: filter.playerIds.includes(id) ? filter.playerIds.filter((x) => x !== id) : [...filter.playerIds, id] })
  const active = !!(filter.side || (!fromStats && filter.playType) || filter.playerIds.length || (fromStats && tag))
  const showSource = (v: 'marks' | 'stats') => set({ clipSource: v, playlist: false, playlistId: '', clipId: null, filter: { side: null, playerIds: [], playType: '' }, sugTag: null })
  const startHere = () => { if (video && yt.ready()) void useData.getState().setVideoStart(video.id, { markT0: yt.time() }) }
  /** Pha đang chọn thật ra xảy ra ở giây đang xem: dời mọi pha của video này theo. */
  const fixHere = () => {
    if (!video || video.markT0 == null || !selected || !yt.ready()) return
    const raw = selected.t - (shift.get(video.id) ?? 0)
    void useData.getState().setVideoStart(video.id, { statsT0: video.markT0 - (yt.time() - raw) })
    toast('Đã chỉnh. Các pha của video này dời theo.')
  }

  const startPlaylist = () => {
    if (!list.length) return
    set({ playlist: true })
    playClip(list[0])
  }
  const label = (ids: string[]) =>
    ids.map((id) => playerLabel(id)).filter(Boolean).join(', ')

  return (
    <Panel
      title={`Tình huống (${list.length}${active ? ` / ${fromStats ? sugs.length : total}` : ''})`}

      actions={
        <>
        <button className="btn sm" disabled={!list.length} onClick={() => setExporting(true)} title="Cắt video từ file gốc ngay trên máy bạn">⬇ Tải video</button>
        {playlist
          ? <button className="btn sm" onClick={() => { set({ playlist: false }); yt.pause() }}>■ Dừng playlist</button>
          : <button className="btn sm primary" disabled={!list.length} onClick={startPlaylist}>▶ Phát {active ? 'danh sách lọc' : 'tất cả'}</button>}
        </>
      }
    >
      {exporting && <ExportModal clips={list} videos={videos} title={plName ?? (fromStats ? (tag ? TAG_LABEL[tag] : 'Theo Live Stats') : active ? 'Tình huống đã lọc' : 'Tất cả tình huống')} onClose={() => setExporting(false)} />}
      <div className="filters">
        {gameId && (
          <div className="seg-toggle src-toggle">
            <button className={!fromStats ? 'on' : ''} onClick={() => showSource('marks')}>Đã đánh dấu ({total})</button>
            <button className={fromStats ? 'on' : ''} onClick={() => { showSource('stats'); if (gameId) void useData.getState().loadVideoStarts(gameId) }}>📊 Từ Live Stats ({sugs.length})</button>
          </div>
        )}
        {fromStats && statEvents === 0 && (
          <div className="card stack start-box">
            {statTotal === 0
              ? 'Trận này chưa có pha stats nào. Vào Live Stats, chọn đúng trận này, mở video rồi bấm stats.'
              : `Trận này có ${statTotal} pha stats nhưng không pha nào có mốc video (bấm khi chưa có khung video trong Live Stats). Các pha bấm từ giờ, khi video đang hiện, sẽ xuất hiện ở đây.`}
          </div>
        )}
        {fromStats && statEvents > 0 && video && (video.markT0 == null ? (
          <div className="card stack start-box">
            <div>Chọn mốc đầu hiệp cho <b>{video.label}</b>{perVideo.get(video.id) ? ` (${perVideo.get(video.id)} pha stats đang chờ)` : ' (video này chưa có pha stats)'}: dừng video đúng lúc hiệp bắt đầu rồi bấm.</div>
            {canEdit ? <button className="btn sm primary" onClick={startHere}>▶ Hiệp bắt đầu ở đây</button> : <span className="muted small-note">Người có quyền chỉnh sửa cần chọn mốc này.</span>}
          </div>
        ) : (
          <div className="row wrap tight start-row">
            <span className="muted small-note">{video.label} bắt đầu ở {fmt(video.markT0)}</span>
            {canEdit && <button className="btn sm ghost" onClick={startHere} title="Đặt lại mốc đầu hiệp tại giây đang xem">Đặt lại</button>}
            {video.statsT0 == null && <span className="muted small-note">· người bấm stats chưa đặt đầu hiệp, đang coi như cùng một video. Lệch thì chọn một pha, tua tới đúng lúc rồi bấm nút chỉnh.</span>}
            {canEdit && selected && <button className="btn sm" onClick={fixHere} title="Pha đang chọn bị lệch: tua tới đúng lúc bóng vào / mất bóng rồi bấm">Pha đang chọn ở đây</button>}
          </div>
        ))}
        {fromStats && gameId && statEvents > 0 && (
          <>
            <div className="chips one-line">
              <select className="our-side" title="Đội mình" value={ours} onChange={(e) => setOurSide(gameId, e.target.value as 'home' | 'away')}>
                <option value="home">Đội mình: {game?.homeName || 'Đội nhà'}</option>
                <option value="away">Đội mình: {game?.awayName || 'Đội khách'}</option>
              </select>
              {(Object.keys(TAG_LABEL) as Tag[]).map((t) => (
                <button key={t} className={tag === t ? 'chip on' : 'chip'} onClick={() => set({ sugTag: tag === t ? null : t, playlist: false })}>{TAG_LABEL[t]} <b>{sugs.filter((x) => x.tags.includes(t)).length}</b></button>
              ))}
            </div>
          </>
        )}
        {!fromStats && <details className="cap-details">
          <summary>⚙ Nhận xét trên video khi phát</summary>
          <CaptionOptions showToggle />
        </details>}
        {!fromStats && playlists.length > 0 && (
          <div className="row">
            <select
              value={playlistId}
              onChange={(e) => {
                const pl = playlists.find((x) => x.id === e.target.value)
                if (pl) set({ filter: { side: pl.side, playerIds: pl.playerIds, playType: pl.playType }, playlistId: pl.id, playlist: false })
                else set({ playlistId: '' })
              }}
            >
              <option value="">Playlist đã lưu ({playlists.length})</option>
              {playlists.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            {canEdit && <button
              className="btn sm"
              title="Đổi tên playlist"
              disabled={!playlistId}
              onClick={async () => {
                const n = await promptDialog({ title: 'Đổi tên playlist', label: 'Tên playlist', value: plName, validate: (x) => (x.trim() ? null : 'Nhập tên playlist') })
                if (!n || n === plName) return
                const e = await renamePlaylist(playlistId, n)
                if (e) await alertDialog({ title: 'Chưa đổi được tên', message: e })
              }}
            >✎</button>}
            <button
              className="btn sm"
              title="Copy link chia sẻ"
              disabled={!playlistId}
              onClick={() => {
                const url = `${location.origin}${location.pathname}#g=${gameId}&p=${playlistId}`
                navigator.clipboard?.writeText(url).then(() => toast('Đã copy link. HLV cùng tuyến đăng nhập là mở được.'))
              }}
            >🔗</button>
            {canEdit && <button
              className="btn sm"
              title="Xoá playlist"
              disabled={!playlistId}
              onClick={async () => { if (await confirmDialog({ title: 'Xoá playlist?', message: 'Chỉ xoá bộ lọc đã lưu, các tình huống vẫn giữ nguyên.', okText: 'Xoá', danger: true })) { removePlaylist(playlistId); set({ playlistId: '' }) } }}
            >×</button>}
          </div>
        )}
        {!fromStats && <div className="filter-row">
        <div className="seg-toggle">
          <button className={!filter.side ? 'on' : ''} onClick={() => setFilter({ side: null })}>Tất cả</button>
          <button className={filter.side === 'ATK' ? 'on atk' : ''} onClick={() => setFilter({ side: 'ATK' })}>Tấn công</button>
          <button className={filter.side === 'DEF' ? 'on def' : ''} onClick={() => setFilter({ side: 'DEF' })}>Phòng thủ</button>
        </div>
        {!fromStats && <select value={filter.playType} onChange={(e) => setFilter({ playType: e.target.value })}>
          <option value="">Mọi loại</option>
          {typeOptions.map((t) => <option key={t}>{t}</option>)}
        </select>}
        </div>}
        {!fromStats ? (<div className="chips">
          {players.map((p) => (
            <button key={p.id} className={filter.playerIds.includes(p.id) ? 'chip on' : 'chip'} onClick={() => togglePlayer(p.id)} title={p.name}><b>{p.number}</b> {p.name}</button>
          ))}
        </div>) : (
          <details className="cap-details">
            <summary>Lọc theo cầu thủ{filter.playerIds.length ? ` (${filter.playerIds.length})` : ''}</summary>
            <div className="chips">
          {players.map((p) => (
            <button key={p.id} className={filter.playerIds.includes(p.id) ? 'chip on' : 'chip'} onClick={() => togglePlayer(p.id)} title={p.name}><b>{p.number}</b> {p.name}</button>
          ))}
        </div>
          </details>
        )}
        {active && !fromStats && (
          <div className="row">
            <button className="btn sm" onClick={() => set({ filter: { side: null, playerIds: [], playType: '' }, sugTag: null, playlist: false, playlistId: '' })}>Xoá lọc</button>
            {canEdit && !fromStats && <button
              className="btn sm primary"
              disabled={!gameId}
              onClick={async () => {
                const name = await promptDialog({ title: 'Lưu playlist', label: 'Tên playlist', placeholder: 'vd: Phòng thủ pick & roll', validate: (x) => (x.trim() ? null : 'Nhập tên playlist') })
                if (name && gameId) set({ playlistId: addPlaylist(gameId, name, filter) })
              }}
            >💾 Lưu playlist</button>}
          </div>
        )}
      </div>

      <ul className="list clips">
        {list.length === 0 && <li className="empty">{!gameId ? 'Chưa chọn trận.' : fromStats ? video && video.markT0 == null ? 'Chọn mốc đầu hiệp ở trên để hiện các pha.' : 'Không có pha stats nào khớp. Pha chỉ hiện ở đây khi được bấm trong lúc xem video.' : 'Không có tình huống nào khớp.'}</li>}
        {list.map((c) => (
          <li
            key={c.id}
            className={`item ${c.side}${c.id === clipId ? ' active' : ''}`}
            onClick={() => { set({ playlist: false }); goToClip(c) }}
          >
            <div className="clip-main">
              <div className="clip-line">
                <span className={`badge ${c.side}`}>{c.side === 'ATK' ? 'Tấn công' : 'Phòng thủ'}</span>
                <span className="clip-time">{fmt(c.start)}–{fmt(c.end)}</span>
                {videos.length > 1 && <span className="tag">{videos.find((v) => v.id === c.videoId)?.label ?? '?'}</span>}
                <span className="clip-who">{c.teamWide ? 'Cả đội' : label(c.playerIds) || (!fromStats && <span className="muted">Chưa gắn cầu thủ</span>)}</span>
                {c.playType && <span className="tag accent">{c.playType}</span>}
                {fromStats
                  ? <span className="tag result">{(c as Suggestion).result}</span>
                  : resultsFor(c, sugs).map((r) => <span key={r.id} className="tag result" title="Theo Live Stats">{r.result}</span>)}
                {fromStats && (isKept(c as Suggestion, gameClips)
                  ? <span className="kept">✓ đã giữ</span>
                  : canEdit && <button className="btn sm keep" title="Lưu thành tình huống đã đánh dấu để ghi nhận xét" onClick={(e) => { e.stopPropagation(); keep(c as Suggestion) }}>Giữ</button>)}
              </div>
              {c.note && <div className="clip-note-line">{c.note}</div>}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
