import { useState, useRef, useEffect } from 'react'
import { Play, Pause, Download, ChevronRight, ChevronLeft, Sparkles, Volume2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n'

const TOTAL_DURATION = 200 // ~3:20

const SEGMENT_MARKERS = [
  { label: 'Intro',      start: 0,   end: 15  },
  { label: 'Verse 1',    start: 15,  end: 45  },
  { label: 'Pre',        start: 45,  end: 65  },
  { label: 'Chorus',     start: 65,  end: 100 },
  { label: 'Verse 2',    start: 100, end: 130 },
  { label: 'Bridge',     start: 130, end: 150 },
  { label: 'Outro',      start: 150, end: 165 },
]

const COLORS = [
  { bg: 'bg-violet-500/50', border: 'border-violet-400/70', card: 'bg-violet-500/20 border-violet-500/40', input: 'border-violet-500/50 focus:border-violet-400' },
  { bg: 'bg-pink-500/50',   border: 'border-pink-400/70',   card: 'bg-pink-500/20 border-pink-500/40',     input: 'border-pink-500/50 focus:border-pink-400' },
  { bg: 'bg-blue-500/50',   border: 'border-blue-400/70',   card: 'bg-blue-500/20 border-blue-500/40',     input: 'border-blue-500/50 focus:border-blue-400' },
  { bg: 'bg-emerald-500/50',border: 'border-emerald-400/70',card: 'bg-emerald-500/20 border-emerald-500/40',input: 'border-emerald-500/50 focus:border-emerald-400' },
  { bg: 'bg-amber-500/50',  border: 'border-amber-400/70',  card: 'bg-amber-500/20 border-amber-500/40',   input: 'border-amber-500/50 focus:border-amber-400' },
]

function parseDuration(str) {
  if (!str) return 168
  const [m, s] = str.split(':').map(Number)
  return m * 60 + (s || 0)
}

function formatSec(sec) {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function Editor({ camp, selectedTrack, topliners, onNext, onBack }) {
  const t = useT()
  const c = t.editor

  // clips: { [linerId]: { liner, from, to, position } }
  // position = null → not placed on timeline yet
  const [clips, setClips] = useState(() =>
    Object.fromEntries(topliners.map(l => [l.id, {
      liner: l,
      from: 0,
      to: Math.min(30, parseDuration(l.duration)),
      position: null,
    }]))
  )

  const [dragging, setDragging] = useState(null) // { linerId, grabOffsetSec }
  const [isPlaying, setIsPlaying] = useState(false)
  const [mrOn, setMrOn] = useState(true)
  const [aiApplied, setAiApplied] = useState(false)
  const timelineRef = useRef(null)

  function getTimelineSec(clientX) {
    if (!timelineRef.current) return 0
    const rect = timelineRef.current.getBoundingClientRect()
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width))
    return (x / rect.width) * TOTAL_DURATION
  }

  function updateClip(linerId, patch) {
    setClips(prev => ({ ...prev, [linerId]: { ...prev[linerId], ...patch } }))
  }

  function setTrim(linerId, field, rawVal) {
    const clip = clips[linerId]
    const maxSec = parseDuration(clip.liner.duration)
    let v = Math.max(0, Math.min(Number(rawVal), maxSec))
    if (field === 'from') v = Math.min(v, clip.to - 1)
    if (field === 'to')   v = Math.max(v, clip.from + 1)
    updateClip(linerId, { [field]: v })
  }

  function handleLaneClick(e, linerId) {
    if (dragging) return
    const sec = getTimelineSec(e.clientX)
    const clip = clips[linerId]
    const dur = clip.to - clip.from
    const position = Math.max(0, Math.min(sec - dur / 2, TOTAL_DURATION - dur))
    updateClip(linerId, { position })
  }

  function handleClipMouseDown(e, linerId) {
    e.stopPropagation()
    const sec = getTimelineSec(e.clientX)
    const clip = clips[linerId]
    const grabOffset = sec - (clip.position ?? 0)
    setDragging({ linerId, grabOffset })
  }

  useEffect(() => {
    if (!dragging) return
    function onMove(e) {
      const sec = getTimelineSec(e.clientX)
      const clip = clips[dragging.linerId]
      const dur = clip.to - clip.from
      const position = Math.max(0, Math.min(sec - dragging.grabOffset, TOTAL_DURATION - dur))
      updateClip(dragging.linerId, { position })
    }
    function onUp() { setDragging(null) }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    return () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp) }
  }, [dragging, clips])

  const placedClips = Object.values(clips).filter(cl => cl.position !== null)
  const canExport = placedClips.length >= 1

  const totalUsed = placedClips.reduce((sum, cl) => sum + (cl.to - cl.from), 0)

  function pct(sec) { return `${(sec / TOTAL_DURATION) * 100}%` }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-xs text-white/40 hover:text-white/70 transition-colors mb-3">
          <ChevronLeft className="w-3.5 h-3.5" />
          {c.backLabel}
        </button>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{camp.title}</h1>
        <p className="text-sm text-white/50 mt-1">{c.subtitle}</p>
      </div>

      <div className="flex gap-4 items-start">
        {/* ── Left: Topliner trim cards ── */}
        <div className="w-48 shrink-0 space-y-2">
          <p className="text-xs text-white/50 uppercase tracking-wider mb-1">{c.toplinerPanel}</p>
          {topliners.map((liner, i) => {
            const color = COLORS[i % COLORS.length]
            const clip = clips[liner.id]
            const maxSec = parseDuration(liner.duration)
            const dur = clip.to - clip.from

            return (
              <div key={liner.id} className={`${color.card} border rounded-xl p-3 space-y-2.5`}>
                <div>
                  <p className="text-xs font-semibold">@{liner.liner}</p>
                  <p className="text-[10px] text-white/40 mt-0.5">{liner.style} · {liner.duration}</p>
                </div>

                {/* Trim bar (visual) */}
                <div className="relative h-1.5 bg-black/30 rounded-full overflow-hidden">
                  <div
                    className={`absolute h-full ${color.bg} rounded-full`}
                    style={{
                      left: `${(clip.from / maxSec) * 100}%`,
                      width: `${((clip.to - clip.from) / maxSec) * 100}%`,
                    }}
                  />
                </div>

                {/* Trim inputs */}
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="space-y-0.5">
                    <p className="text-[9px] text-white/30 uppercase tracking-wider">{c.fromLabel}</p>
                    <div className="flex items-center gap-0.5">
                      <input
                        type="number"
                        value={clip.from}
                        min={0}
                        max={clip.to - 1}
                        onChange={e => setTrim(liner.id, 'from', e.target.value)}
                        className={`w-full bg-black/20 border ${color.input} rounded px-1.5 py-1 text-[11px] text-white text-center focus:outline-none`}
                      />
                      <span className="text-[9px] text-white/30">{c.secUnit}</span>
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-[9px] text-white/30 uppercase tracking-wider">{c.toLabel}</p>
                    <div className="flex items-center gap-0.5">
                      <input
                        type="number"
                        value={clip.to}
                        min={clip.from + 1}
                        max={maxSec}
                        onChange={e => setTrim(liner.id, 'to', e.target.value)}
                        className={`w-full bg-black/20 border ${color.input} rounded px-1.5 py-1 text-[11px] text-white text-center focus:outline-none`}
                      />
                      <span className="text-[9px] text-white/30">{c.secUnit}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-white/40">{c.clipLength(dur)}</span>
                  {clip.position !== null
                    ? <span className="text-white/50">{c.placedAt(Math.round(clip.position))}</span>
                    : <span className="text-white/20">{c.clickToPlace}</span>}
                </div>

                {clip.position !== null && (
                  <button
                    onClick={() => updateClip(liner.id, { position: null })}
                    className="w-full flex items-center justify-center gap-1 text-[10px] text-white/30 hover:text-white/60 transition-colors"
                  >
                    <X className="w-2.5 h-2.5" /> 제거
                  </button>
                )}
              </div>
            )
          })}

          {/* Share summary */}
          {placedClips.length > 0 && (
            <div className="pt-2 border-t border-white/8 space-y-1.5">
              <p className="text-[10px] text-white/30 uppercase tracking-wider">지분 (사용 비율)</p>
              {placedClips.map(cl => {
                const i = topliners.findIndex(l => l.id === cl.liner.id)
                const color = COLORS[i % COLORS.length]
                const share = Math.round(((cl.to - cl.from) / totalUsed) * 100)
                return (
                  <div key={cl.liner.id} className="flex items-center justify-between text-[11px]">
                    <span className="text-white/50">@{cl.liner.liner}</span>
                    <span className={`font-medium ${color.border.replace('border-', 'text-').replace('/70', '')}`}>{share}%</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* ── Right: Timeline ── */}
        <div className="flex-1 space-y-3 min-w-0">
          {/* Playback bar */}
          <div className="bg-white/5 border border-white/8 rounded-xl p-3 flex items-center gap-3">
            <button
              onClick={() => setIsPlaying(p => !p)}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
            </button>
            <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-violet-500 rounded-full" style={{ width: isPlaying ? '35%' : '0%', transition: 'width 0.3s' }} />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Volume2 className="w-3.5 h-3.5 text-white/40" />
              <span className="text-xs text-white/40">{c.mrLabel}</span>
              <button
                onClick={() => setMrOn(p => !p)}
                className={`h-5 w-9 rounded-full relative transition-colors ${mrOn ? 'bg-violet-600' : 'bg-white/15'}`}
              >
                <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${mrOn ? 'right-0.5' : 'left-0.5'}`} />
              </button>
            </div>
          </div>

          {/* Timeline area */}
          <div ref={timelineRef} className="space-y-1.5 select-none">
            {/* Time ruler */}
            <div className="relative h-4 mx-0">
              {[0, 50, 100, 150, 200].map(sec => (
                <span
                  key={sec}
                  className="absolute text-[9px] text-white/20 -translate-x-1/2"
                  style={{ left: pct(sec) }}
                >
                  {formatSec(sec)}
                </span>
              ))}
            </div>

            {/* MR segment track */}
            <div className="relative h-7 rounded-lg overflow-hidden bg-white/3 border border-white/8">
              {SEGMENT_MARKERS.map((seg, i) => (
                <div
                  key={seg.label}
                  style={{ left: pct(seg.start), width: pct(seg.end - seg.start) }}
                  className={`absolute h-full flex items-center justify-center border-r border-white/10 text-[9px] text-white/50 ${i % 2 === 0 ? 'bg-white/4' : 'bg-white/8'}`}
                >
                  {seg.label}
                </div>
              ))}
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-white/20">MR</span>
            </div>

            {/* Topliner lanes */}
            {topliners.map((liner, i) => {
              const color = COLORS[i % COLORS.length]
              const clip = clips[liner.id]
              const dur = clip.to - clip.from

              return (
                <div
                  key={liner.id}
                  className="relative h-10 bg-white/3 border border-white/8 rounded-lg overflow-hidden cursor-crosshair hover:border-white/14 transition-colors"
                  onClick={e => handleLaneClick(e, liner.id)}
                >
                  {/* Lane label */}
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[9px] text-white/15 pointer-events-none z-0">
                    @{liner.liner}
                  </span>

                  {/* Placed clip */}
                  {clip.position !== null && (
                    <div
                      style={{ left: pct(clip.position), width: pct(dur) }}
                      className={`absolute top-1 bottom-1 ${color.bg} ${color.border} border rounded flex items-center justify-center cursor-grab active:cursor-grabbing z-10`}
                      onMouseDown={e => handleClipMouseDown(e, liner.id)}
                    >
                      <span className="text-[9px] text-white/80 font-medium pointer-events-none px-1 truncate">
                        {dur}s
                      </span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* AI Mixing */}
          {placedClips.length >= 2 && (
            <button
              onClick={() => setAiApplied(true)}
              className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm transition-all ${
                aiApplied
                  ? 'border-green-500/30 bg-green-500/10 text-green-400'
                  : 'border-violet-500/30 bg-violet-600/10 text-violet-400 hover:bg-violet-600/20'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              {aiApplied ? c.aiApplied : c.aiApply}
            </button>
          )}
        </div>
      </div>

      <Button
        onClick={() => canExport && onNext(clips)}
        disabled={!canExport}
        variant="primary"
        size="lg"
        className="w-full"
      >
        <Download className="w-4 h-4 mr-2" />
        {c.cta}
        <ChevronRight className="w-4 h-4 ml-1" />
      </Button>

      {!canExport && (
        <p className="text-center text-xs text-white/30">클립을 최소 1개 이상 타임라인에 배치해야 Export할 수 있습니다</p>
      )}
    </div>
  )
}
