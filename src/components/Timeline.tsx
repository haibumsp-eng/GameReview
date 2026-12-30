import { useRef } from 'react'
import { useData, useUi, useAccess, matches } from '../store'
import { yt } from '../youtube'
import { goToClip } from '../nav'
import { fmt } from '../util'
import { Panel } from './Panel'
import { useSuggestions } from '../suggest'
import { isKept, type Suggestion } from '../lib/possessions'
import type { Clip } from '../types'

export function Timeline() {
  const { gameId, videoId, clipId, filter, time, duration, inPoint, set } = useUi()
  const source = useUi((s) => s.clipSource)
  const tag = useUi((s) => s.sugTag)
  const { list: sugs, perVideo, events, total } = useSuggestions()
  const { canEdit } = useAccess()
  const video = useData((s) => s.videos).find((v) => v.id === videoId && v.gameId === gameId)
  const marks = useData((s) => s.clips)
  // Đang xem gợi ý từ stats thì timeline hiện các đợt bóng đó.
  const clips: Clip[] = source === 'stats'
    ? sugs.filter((c) => c.videoId === videoId && (!tag || c.tags.includes(tag)))
    : marks.filter((c) => c.gameId === gameId && c.videoId === videoId)
  // Ở danh sách đã đánh dấu vẫn hiện các pha stats chưa giữ (ô viền), để bấm stats xong là thấy ngay.
  const ghosts = source === 'stats' ? [] : sugs.filter((s) => s.videoId === videoId && !isKept(s, marks.filter((c) => c.gameId === gameId)))
  const openStats = (s: Suggestion) => {
    set({ clipSource: 'stats', sugTag: null, playlist: false, playlistId: '', filter: { side: null, playerIds: [], playType: '' } })
    goToClip(s)
  }
  const waiting = video && video.markT0 == null ? perVideo.get(video.id) ?? 0 : 0
  const startHere = () => {
    if (!video || !yt.ready()) return
    void useData.getState().setVideoStart(video.id, { markT0: yt.time() })
  }
  const bar = useRef<HTMLDivElement>(null)
  const filtering = !!(filter.side || filter.playType || filter.playerIds.length)

  const seekFromEvent = (e: React.MouseEvent) => {
    if (!bar.current || !duration) return
    const r = bar.current.getBoundingClientRect()
    yt.seek(((e.clientX - r.left) / r.width) * duration)
  }
  const pct = (t: number) => (duration ? `${(t / duration) * 100}%` : '0%')

  return (
    <Panel title="Timeline">
      <div className="tl">
        <div className="tl-labels"><span className="atk">TC</span><span className="def">PT</span></div>
        <div className="tl-bar" ref={bar} onClick={seekFromEvent}>
          {(['ATK', 'DEF'] as const).map((side) => (
            <div key={side} className="tl-lane">
              {clips.filter((c) => c.side === side).map((c) => (
                <div
                  key={c.id}
                  className={[
                    'seg', side,
                    c.id === clipId ? 'sel' : '',
                    filtering && !matches(c, source === 'stats' ? { ...filter, playType: '' } : filter) ? 'dim' : '',
                  ].join(' ')}
                  style={{ left: pct(c.start), width: `max(4px, calc(${pct(c.end - c.start)}))` }}
                  title={`${fmt(c.start)} – ${fmt(c.end)}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    set({ playlist: false })
                    goToClip(c)
                  }}
                />
              ))}
              {ghosts.filter((s) => s.side === side).map((s) => (
                <div
                  key={s.id}
                  className={`seg sug ${side}`}
                  style={{ left: pct(s.start), width: `max(4px, calc(${pct(s.end - s.start)}))` }}
                  title={`Theo Live Stats: ${s.result} · ${fmt(s.start)} – ${fmt(s.end)}`}
                  onClick={(e) => { e.stopPropagation(); openStats(s) }}
                />
              ))}
            </div>
          ))}
          {inPoint != null && duration > 0 && (
            <div className="pending-range" style={{ left: pct(inPoint), width: pct(Math.max(0, time - inPoint)) }} title="Đang chờ điểm Ra (O)" />
          )}
          <div className="playhead" style={{ left: pct(time) }} />
          <div className="tl-ruler">
            {duration > 0 && ticks(duration).map((t) => <span key={t} style={{ left: pct(t) }}>{fmt(t)}</span>)}
          </div>
        </div>
      </div>
      {waiting > 0 ? (
        <div className="tl-hint">
          <span><b>{waiting} pha stats</b> đang chờ: dừng video đúng lúc hiệp bắt đầu rồi bấm.</span>
          {canEdit && <button className="btn sm primary" onClick={startHere}>▶ Hiệp bắt đầu ở đây</button>}
        </div>
      ) : total > 0 && events === 0 ? (
        <div className="tl-hint"><span>Trận này có {total} pha stats nhưng không pha nào có mốc video (bấm khi chưa mở video), nên không hiện được trên timeline.</span></div>
      ) : null}
    </Panel>
  )
}

/** Các mốc thời gian dưới timeline: khoảng 6–10 vạch, chẵn theo phút. */
function ticks(d: number): number[] {
  const steps = [30, 60, 120, 300, 600, 900, 1800]
  const step = steps.find((x) => d / x <= 10) ?? 3600
  const out: number[] = []
  for (let t = 0; t <= d - step * 0.4; t += step) out.push(t)
  return out
}
