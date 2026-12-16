import { useState } from 'react'
import { Play, Pause, Heart, ChevronRight, ChevronLeft, Mic } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

const TOPLINES = [
  { id: 1, liner: 'aria.v',    duration: '2:48', likes: 14, style: 'Full vocal',  note: '코러스 강조, 영어 가사' },
  { id: 2, liner: 'hum_studio', duration: '2:55', likes: 9, style: 'Humming',    note: '멜로디 허밍 위주, 한국어 가사 일부' },
  { id: 3, liner: 'soyeon.k',  duration: '3:01', likes: 21, style: 'Full vocal', note: '드라마틱한 보컬, 브릿지 강함' },
  { id: 4, liner: 'vocloop',   duration: '2:40', likes: 6,  style: 'Mixed',      note: '벌스 허밍 + 코러스 보컬' },
  { id: 5, liner: 'dayeon_h',  duration: '2:52', likes: 11, style: 'Full vocal', note: '부드럽고 감성적, 한국어 가사' },
]

function ToplineCard({ liner, selected, playing, onSelect, onPlay, mrLabel }) {
  return (
    <div
      onClick={() => onSelect(liner.id)}
      className={`p-4 rounded-xl border cursor-pointer transition-all ${
        selected
          ? 'bg-violet-600/15 border-violet-500/40'
          : 'bg-white/4 border-white/8 hover:border-white/20'
      }`}
    >
      <div className="flex items-center gap-3">
        <button
          onClick={e => { e.stopPropagation(); onPlay(liner.id) }}
          className="shrink-0 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium">@{liner.liner}</p>
            <Badge>{liner.style}</Badge>
          </div>
          <p className="text-xs text-white/40 mt-0.5">{liner.duration} · {liner.note}</p>
        </div>
        <div className="flex items-center gap-1 text-xs text-white/40 shrink-0">
          <Heart className="w-3 h-3" />
          <span>{liner.likes}</span>
        </div>
      </div>

      {playing && (
        <div className="mt-3 flex items-center gap-2">
          <span className="text-xs text-white/40">{mrLabel}</span>
          <button className="h-5 w-9 rounded-full bg-violet-600 relative transition-colors">
            <span className="absolute right-0.5 top-0.5 w-4 h-4 rounded-full bg-white" />
          </button>
          <span className="text-xs text-violet-400">MR + 보컬</span>
        </div>
      )}
    </div>
  )
}

export default function R2Select({ camp, selectedTrack, onNext, onBack }) {
  const t = useT()
  const c = t.r2
  const [selectedIds, setSelectedIds] = useState([])
  const [playingId, setPlayingId] = useState(null)

  function toggle(id) {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const selectedLiners = TOPLINES.filter(t => selectedIds.includes(t.id))

  return (
    <div className="space-y-6">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-xs text-white/40 hover:text-white/70 transition-colors mb-3">
          <ChevronLeft className="w-3.5 h-3.5" />
          {t.backBtn}
        </button>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{camp.title}</h1>
        <p className="text-sm text-white/50 mt-1">{c.subtitle}</p>
      </div>

      <div className="flex items-center gap-3 bg-white/5 border border-white/10 rounded-xl p-3">
        <div className="w-8 h-8 rounded-lg bg-violet-600/20 flex items-center justify-center shrink-0">
          <Mic className="w-4 h-4 text-violet-400" />
        </div>
        <div>
          <p className="text-xs text-white/40">{c.selectedTrackLabel}</p>
          <p className="text-sm font-medium">"{selectedTrack.title}" by @{selectedTrack.maker}</p>
        </div>
      </div>

      <div className="space-y-2">
        {TOPLINES.map(liner => (
          <ToplineCard
            key={liner.id}
            liner={liner}
            selected={selectedIds.includes(liner.id)}
            playing={playingId === liner.id}
            onSelect={toggle}
            onPlay={id => setPlayingId(prev => prev === id ? null : id)}
            mrLabel={t.editor.mrLabel}
          />
        ))}
      </div>

      {selectedIds.length > 0 && (
        <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-2">
          <p className="text-xs text-white/50">{c.selectedSummary(selectedIds.length)}</p>
          <div className="flex flex-wrap gap-1.5">
            {selectedLiners.map(l => (
              <Badge key={l.id} variant="violet">@{l.liner}</Badge>
            ))}
          </div>
        </div>
      )}

      <Button
        onClick={() => selectedIds.length > 0 && onNext(selectedLiners)}
        disabled={selectedIds.length === 0}
        variant="primary"
        size="lg"
        className="w-full"
      >
        {c.cta}
        <ChevronRight className="w-4 h-4 ml-1" />
      </Button>
    </div>
  )
}
