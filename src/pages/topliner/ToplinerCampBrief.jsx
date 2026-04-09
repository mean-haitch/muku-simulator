import { useState } from 'react'
import { Upload, Mic, Play, Pause, Volume2, ChevronRight, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

const MOCK_CAMP = {
  producer: 'min.j',
  genres: ['Pop', 'Indie'],
  moods: ['Uplifting', 'Melancholic'],
  deposit: 500,
  daysLeft: 6,
  track: { title: 'Neon Drift', maker: 'BeatLab_J', bpm: 128, key: 'Am', duration: '3:12' },
}

export default function ToplinerCampBrief({ onSubmit }) {
  const t = useT()
  const c = t.tl
  const [uploaded, setUploaded] = useState(false)
  const [style, setStyle] = useState('')
  const [note, setNote] = useState('')
  const [playingMR, setPlayingMR] = useState(false)
  const [mrOn, setMrOn] = useState(true)

  const canSubmit = uploaded && style

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{t.mock.campTitle}</h1>
        <div className="flex items-center gap-3 mt-2 flex-wrap">
          <span className="text-xs text-white/40">by @{MOCK_CAMP.producer}</span>
          <Badge variant="violet">R2</Badge>
          <span className="text-xs text-white/40">{t.daysLeft(MOCK_CAMP.daysLeft)}</span>
        </div>
      </div>

      {/* Camp brief */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-3">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.producerBrief}</p>
        <p className="text-sm text-white/80 leading-relaxed">{t.mock.campConceptShort}</p>
        <div className="flex flex-wrap gap-1.5">
          {[...MOCK_CAMP.genres, ...MOCK_CAMP.moods].map(tag => <Badge key={tag}>{tag}</Badge>)}
        </div>
        <div className="pt-2 border-t border-white/8 flex items-center gap-2">
          <span className="text-xs text-white/40">{c.rewardLabel}</span>
          <span className="text-xs font-medium text-violet-400">{Math.floor(MOCK_CAMP.deposit * 0.5).toLocaleString()} {t.beanUnit}</span>
          <span className="text-xs text-white/30">· {c.rewardSub}</span>
        </div>
      </div>

      {/* Selected MR track */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-4">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.selectedTrack}</p>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="font-medium">"{MOCK_CAMP.track.title}"</p>
            <p className="text-xs text-white/40 mt-0.5">
              @{MOCK_CAMP.track.maker} · {MOCK_CAMP.track.bpm} BPM · {MOCK_CAMP.track.key} · {MOCK_CAMP.track.duration}
            </p>
          </div>
          <Badge variant="success">{c.selectedBadge}</Badge>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setPlayingMR(p => !p)}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
          >
            {playingMR ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-violet-400 rounded-full transition-all duration-500"
              style={{ width: playingMR ? '38%' : '0%' }}
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Volume2 className="w-3.5 h-3.5 text-white/30" />
            <span className="text-xs text-white/40">MR</span>
            <button
              onClick={() => setMrOn(p => !p)}
              className={`h-5 w-9 rounded-full relative transition-colors ${mrOn ? 'bg-violet-600' : 'bg-white/15'}`}
            >
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${mrOn ? 'right-0.5' : 'left-0.5'}`} />
            </button>
          </div>
        </div>

        <p className="text-xs text-white/30 flex items-center gap-1.5">
          <Info className="w-3 h-3" />
          {c.mrToggleHint}
        </p>
      </div>

      {/* Upload section */}
      <div className="space-y-4">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.uploadLabel}</p>

        <button
          onClick={() => setUploaded(true)}
          className={`w-full border border-dashed rounded-xl px-4 py-8 flex flex-col items-center gap-2 transition-colors ${
            uploaded
              ? 'border-green-500/40 bg-green-500/5'
              : 'border-white/15 hover:border-white/30'
          }`}
        >
          {uploaded ? (
            <>
              <Mic className="w-6 h-6 text-green-400" />
              <span className="text-sm text-green-400">{c.uploadedFile}</span>
              <span className="text-xs text-white/30">2:48 · 44.1kHz · Mono</span>
            </>
          ) : (
            <>
              <Upload className="w-6 h-6 text-white/30" />
              <span className="text-sm text-white/50">{c.uploadHint}</span>
              <span className="text-xs text-white/30">{c.uploadSub}</span>
            </>
          )}
        </button>

        <div className="space-y-2">
          <label className="text-xs text-white/40">{c.styleLabel}</label>
          <div className="flex flex-wrap gap-2">
            {c.styles.map(s => (
              <button
                key={s}
                onClick={() => setStyle(s)}
                className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                  style === s
                    ? 'bg-violet-600 border-violet-500 text-white'
                    : 'bg-white/5 border-white/10 text-white/60 hover:border-white/25'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-white/40">{t.memo}</label>
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            rows={2}
            placeholder={c.memoPlaceholder}
            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-violet-500/50 resize-none"
          />
        </div>

        <div className="bg-amber-500/8 border border-amber-500/20 rounded-xl p-3 text-xs text-amber-300/70">
          {c.warning}
        </div>
      </div>

      <Button
        onClick={() => canSubmit && onSubmit({ style, note })}
        disabled={!canSubmit}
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
