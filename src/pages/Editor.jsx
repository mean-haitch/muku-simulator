import { useState } from 'react'
import { Play, Pause, Download, ChevronRight, ChevronLeft, Sparkles, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n'

const SEGMENTS = ['Intro', 'Verse 1', 'Pre-Chorus', 'Chorus', 'Verse 2', 'Bridge', 'Outro']

const COLORS = [
  'bg-violet-500/30 border-violet-500/50 text-violet-300',
  'bg-pink-500/30 border-pink-500/50 text-pink-300',
  'bg-blue-500/30 border-blue-500/50 text-blue-300',
  'bg-emerald-500/30 border-emerald-500/50 text-emerald-300',
  'bg-amber-500/30 border-amber-500/50 text-amber-300',
]

export default function Editor({ camp, selectedTrack, topliners, onNext, onBack }) {
  const t = useT()
  const c = t.editor
  const [assignments, setAssignments] = useState({})
  const [dragOver, setDragOver] = useState(null)
  const [dragging, setDragging] = useState(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [mrOn, setMrOn] = useState(true)
  const [aiApplied, setAiApplied] = useState(false)

  function assign(segment, liner) {
    setAssignments(prev => ({ ...prev, [segment]: liner }))
  }

  function handleDrop(segment) {
    if (dragging) {
      assign(segment, dragging)
      setDragging(null)
      setDragOver(null)
    }
  }

  const assignedCount = Object.keys(assignments).length
  const canExport = assignedCount >= 3

  const segDurations = { Intro: 15, 'Verse 1': 30, 'Pre-Chorus': 20, Chorus: 35, 'Verse 2': 30, Bridge: 20, Outro: 15 }
  const totalAssigned = Object.entries(assignments).reduce((sum, [seg]) => sum + (segDurations[seg] || 25), 0)
  const shareMap = {}
  topliners.forEach(l => {
    const secs = Object.entries(assignments)
      .filter(([, v]) => v.id === l.id)
      .reduce((sum, [seg]) => sum + (segDurations[seg] || 25), 0)
    if (secs > 0) shareMap[l.id] = Math.round((secs / totalAssigned) * 100)
  })

  return (
    <div className="space-y-6">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-xs text-white/40 hover:text-white/70 transition-colors mb-3">
          <ChevronLeft className="w-3.5 h-3.5" />
          {c.backLabel}
        </button>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{camp.title}</h1>
        <p className="text-sm text-white/50 mt-1">{c.subtitle}</p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Timeline — left 2/3 */}
        <div className="col-span-2 space-y-4">
          {/* Playback bar */}
          <div className="bg-white/5 border border-white/8 rounded-xl p-4 flex items-center gap-4">
            <button
              onClick={() => setIsPlaying(p => !p)}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-violet-500 rounded-full" style={{ width: isPlaying ? '35%' : '0%', transition: 'width 0.3s' }} />
            </div>
            <div className="flex items-center gap-2">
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

          {/* Segment timeline */}
          <div className="space-y-2">
            {SEGMENTS.map(seg => {
              const assignedLiner = assignments[seg]
              const colorIdx = assignedLiner ? topliners.findIndex(l => l.id === assignedLiner.id) % COLORS.length : -1

              return (
                <div
                  key={seg}
                  onDragOver={e => { e.preventDefault(); setDragOver(seg) }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={() => handleDrop(seg)}
                  className={`flex items-center gap-3 p-3 rounded-lg border transition-all ${
                    dragOver === seg
                      ? 'border-violet-500/60 bg-violet-500/10'
                      : assignedLiner
                        ? `${COLORS[colorIdx >= 0 ? colorIdx : 0]} border`
                        : 'bg-white/3 border-white/8 border-dashed'
                  }`}
                >
                  <span className="text-xs text-white/40 w-20 shrink-0">{seg}</span>
                  <div className="flex-1">
                    {assignedLiner ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium">@{assignedLiner.liner}</span>
                        <button
                          onClick={() => setAssignments(p => { const n = {...p}; delete n[seg]; return n })}
                          className="text-[10px] text-white/30 hover:text-white/60"
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-white/20">{c.dropHint}</span>
                    )}
                  </div>
                  <span className="text-[10px] text-white/30 shrink-0">{segDurations[seg]}s</span>
                </div>
              )
            })}
          </div>

          {/* AI Mixing */}
          {assignedCount >= 2 && (
            <button
              onClick={() => setAiApplied(true)}
              className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl border text-sm transition-all ${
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

        {/* Topliner panel — right 1/3 */}
        <div className="space-y-3">
          <p className="text-xs text-white/50 uppercase tracking-wider">{c.toplinerPanel}</p>
          {topliners.map((liner, i) => (
            <div
              key={liner.id}
              draggable
              onDragStart={() => setDragging(liner)}
              className={`${COLORS[i % COLORS.length]} border rounded-lg p-3 cursor-grab active:cursor-grabbing select-none`}
            >
              <p className="text-xs font-medium">@{liner.liner}</p>
              <p className="text-[10px] text-white/50 mt-0.5">{liner.style} · {liner.duration}</p>
              {shareMap[liner.id] && (
                <p className="text-[10px] mt-1 text-white/70">{c.shareLabel(shareMap[liner.id])}</p>
              )}
            </div>
          ))}

          <div className="pt-2 border-t border-white/8 space-y-1.5">
            <p className="text-xs text-white/30">배치 현황</p>
            <p className="text-sm font-bold">{assignedCount} / {SEGMENTS.length}</p>
            <p className="text-xs text-white/40">{c.assignedLabel}</p>
          </div>
        </div>
      </div>

      <Button
        onClick={() => canExport && onNext(assignments)}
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
        <p className="text-center text-xs text-white/30">{c.minHint(assignedCount)}</p>
      )}
    </div>
  )
}
