import { useState } from 'react'
import { Clock, Heart, Users, CheckCircle2, XCircle, Music, ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

export default function BeatMakerWaiting({ track, onReset, onBack }) {
  const t = useT()
  const c = t.bmWait
  const [status, setStatus] = useState('waiting')
  const [liked, setLiked] = useState(4)

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-xs text-white/40 hover:text-white/70 transition-colors mb-3">
          <ChevronLeft className="w-3.5 h-3.5" />
          {t.backBtn}
        </button>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{t.mock.campTitle}</h1>
        <p className="text-sm text-white/50 mt-1">{c.subtitle}</p>
      </div>

      {status === 'waiting' && (
        <div className="bg-white/5 border border-white/8 rounded-xl p-6 flex flex-col items-center gap-3 text-center">
          <div className="relative">
            <div className="w-14 h-14 rounded-full bg-violet-600/20 flex items-center justify-center">
              <Clock className="w-7 h-7 text-violet-400" />
            </div>
            <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-violet-500 animate-ping" />
            <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-violet-500" />
          </div>
          <div>
            <p className="font-semibold text-lg">{c.waitingTitle}</p>
            <p className="text-sm text-white/50 mt-1">{c.waitingDesc}</p>
          </div>
          <div className="flex items-center gap-4 text-sm text-white/40 pt-1">
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              {c.totalSubmissions}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {c.selectionDeadline}
            </span>
          </div>
        </div>
      )}

      {status === 'selected' && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-6 flex flex-col items-center gap-3 text-center">
          <div className="w-14 h-14 rounded-full bg-green-500/20 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-green-400" />
          </div>
          <div>
            <p className="font-semibold text-lg text-green-300">{c.selectedTitle}</p>
            <p className="text-sm text-white/50 mt-1">{c.selectedDesc}</p>
          </div>
          <Badge variant="success">{c.selectedBadge}</Badge>
        </div>
      )}

      {status === 'not_selected' && (
        <div className="bg-white/5 border border-white/10 rounded-xl p-6 flex flex-col items-center gap-3 text-center">
          <div className="w-14 h-14 rounded-full bg-white/8 flex items-center justify-center">
            <XCircle className="w-7 h-7 text-white/30" />
          </div>
          <div>
            <p className="font-semibold text-lg text-white/60">{c.notSelectedTitle}</p>
            <p className="text-sm text-white/40 mt-1">{c.notSelectedDesc}</p>
          </div>
        </div>
      )}

      {/* My submitted track */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-3">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.myTrack}</p>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-violet-600/20 flex items-center justify-center shrink-0">
            <Music className="w-5 h-5 text-violet-400" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-medium">my_summer_beat.wav</p>
            <p className="text-xs text-white/40 mt-0.5">{track?.bpm} BPM · {track?.key} · 3:24</p>
          </div>
          <button
            onClick={() => setLiked(l => l + 1)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition-colors"
          >
            <Heart className="w-3.5 h-3.5 text-pink-400" fill="#f472b6" />
            <span className="text-xs text-white/60">{liked}</span>
          </button>
        </div>
        {track?.note && (
          <p className="text-xs text-white/40 italic">"{track.note}"</p>
        )}
      </div>

      {/* Stage tracker */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-3">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.stagesTitle}</p>
        {[
          { label: t.campStages[0], done: true },
          { label: t.campStages[1], done: status === 'selected' || status === 'not_selected', active: status === 'waiting' },
          { label: t.campStages[2], done: false },
          { label: t.campStages[3], done: false },
        ].map((s, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className={`w-2 h-2 rounded-full shrink-0 ${s.done ? 'bg-green-400' : s.active ? 'bg-violet-400 animate-pulse' : 'bg-white/15'}`} />
            <p className={`text-sm ${s.done ? 'text-white/40 line-through' : s.active ? 'text-white' : 'text-white/30'}`}>{s.label}</p>
            {s.active && <Badge variant="violet" className="ml-auto">{t.inProgress}</Badge>}
          </div>
        ))}
      </div>

      {/* Demo status toggle */}
      <div className="border border-white/8 rounded-xl p-4 space-y-2">
        <p className="text-xs text-white/30">{t.demoPreview}</p>
        <div className="flex gap-2">
          {[
            { v: 'waiting',      label: c.demoWaiting },
            { v: 'selected',     label: c.demoSelected },
            { v: 'not_selected', label: c.demoNotSelected },
          ].map(o => (
            <Button
              key={o.v}
              onClick={() => setStatus(o.v)}
              variant={status === o.v ? 'primary' : 'ghost'}
              size="sm"
            >
              {o.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        <Button onClick={onReset} variant="ghost" size="md" className="flex-1 text-white/40">
          {c.otherCamps}
        </Button>
      </div>
    </div>
  )
}
