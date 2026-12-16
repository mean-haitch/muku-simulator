import { useState } from 'react'
import { Play, Heart, Check, ChevronRight, ChevronLeft, Pause } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

const TRACKS = [
  { id: 1, maker: 'BeatLab_J', title: 'Neon Drift', bpm: 128, key: 'Am', duration: '3:12', likes: 8, tags: ['Synth', 'Groovy'] },
  { id: 2, maker: 'lofi.wav',  title: 'Soft Haze',  bpm: 90,  key: 'Dm', duration: '2:58', likes: 5, tags: ['Lo-fi', 'Chill'] },
  { id: 3, maker: 'MadProducer', title: 'Gold Rush', bpm: 105, key: 'Gmaj', duration: '3:34', likes: 12, tags: ['Trap', 'Hard'] },
  { id: 4, maker: 'KStudio',   title: 'Cherry Blossom', bpm: 95, key: 'Cmaj', duration: '3:05', likes: 3, tags: ['R&B', 'Smooth'] },
  { id: 5, maker: 'WaveRider', title: 'Pulse',       bpm: 120, key: 'Fm', duration: '2:45', likes: 6, tags: ['Dance', 'Electronic'] },
  { id: 6, maker: 'dr.beats',  title: 'Midnight Oil', bpm: 88, key: 'Bm', duration: '3:20', likes: 9, tags: ['Dark', 'Moody'] },
  { id: 7, maker: 'SummerTones', title: 'Heatwave', bpm: 110, key: 'Em', duration: '3:08', likes: 4, tags: ['Summer', 'Pop'] },
]

function TrackRow({ track, selected, playing, onSelect, onPlay }) {
  return (
    <div
      className={`flex items-center gap-4 p-4 rounded-xl border cursor-pointer transition-all ${
        selected
          ? 'bg-violet-600/15 border-violet-500/40'
          : 'bg-white/4 border-white/8 hover:border-white/20'
      }`}
      onClick={() => onSelect(track.id)}
    >
      <button
        onClick={e => { e.stopPropagation(); onPlay(track.id) }}
        className="shrink-0 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium truncate">{track.title}</p>
          {track.tags.map(t => <Badge key={t}>{t}</Badge>)}
        </div>
        <p className="text-xs text-white/40 mt-0.5">
          @{track.maker} · {track.bpm} BPM · {track.key} · {track.duration}
        </p>
      </div>

      <div className="flex items-center gap-1 text-xs text-white/40 shrink-0">
        <Heart className="w-3 h-3" />
        <span>{track.likes}</span>
      </div>

      <div className={`shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
        selected ? 'border-violet-500 bg-violet-500' : 'border-white/20'
      }`}>
        {selected && <Check className="w-3 h-3 text-white" />}
      </div>
    </div>
  )
}

export default function R1Select({ camp, onNext, onBack }) {
  const t = useT()
  const c = t.r1
  const [selectedId, setSelectedId] = useState(null)
  const [playingId, setPlayingId] = useState(null)

  function handlePlay(id) {
    setPlayingId(prev => prev === id ? null : id)
  }

  const selected = TRACKS.find(t => t.id === selectedId)

  return (
    <div className="space-y-6">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-xs text-white/40 hover:text-white/70 transition-colors mb-3">
          <ChevronLeft className="w-3.5 h-3.5" />
          {t.backBtn}
        </button>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{camp.title}</h1>
        <p className="text-sm text-white/50 mt-1">{c.subtitle(TRACKS.length)}</p>
      </div>

      <div className="space-y-2">
        {TRACKS.map(track => (
          <TrackRow
            key={track.id}
            track={track}
            selected={selectedId === track.id}
            playing={playingId === track.id}
            onSelect={setSelectedId}
            onPlay={handlePlay}
          />
        ))}
      </div>

      {selected && (
        <div className="bg-violet-600/10 border border-violet-500/30 rounded-xl p-4 flex items-center gap-3">
          <Check className="w-5 h-5 text-violet-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">{c.selectedSummary(selected.title, selected.maker)}</p>
            <p className="text-xs text-white/50">@{selected.maker} · {selected.bpm} BPM · {selected.key}</p>
          </div>
        </div>
      )}

      <Button
        onClick={() => selectedId && onNext(selected)}
        disabled={!selectedId}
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
