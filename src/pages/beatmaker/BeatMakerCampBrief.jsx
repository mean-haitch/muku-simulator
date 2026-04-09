import { useState } from 'react'
import { Upload, Music, Play, Pause, Clock, Users, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

const MOCK_CAMP = {
  producer: 'min.j',
  genres: ['Pop', 'Indie'],
  moods: ['Uplifting', 'Melancholic'],
  deposit: 500,
  daysLeft: 5,
  submissions: 7,
}

export default function BeatMakerCampBrief({ onSubmit }) {
  const t = useT()
  const c = t.bm
  const [uploaded, setUploaded] = useState(false)
  const [bpm, setBpm] = useState('')
  const [key, setKey] = useState('')
  const [note, setNote] = useState('')
  const [playing, setPlaying] = useState(false)

  const canSubmit = uploaded && bpm && key

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{t.mock.campTitle}</h1>
        <div className="flex items-center gap-3 mt-2 flex-wrap">
          <span className="text-xs text-white/40">by @{MOCK_CAMP.producer}</span>
          <Badge variant="violet">{c.submitting}</Badge>
          <span className="flex items-center gap-1 text-xs text-white/40">
            <Clock className="w-3 h-3" />
            {t.daysLeft(MOCK_CAMP.daysLeft)}
          </span>
          <span className="flex items-center gap-1 text-xs text-white/40">
            <Users className="w-3 h-3" />
            {MOCK_CAMP.submissions}
          </span>
        </div>
      </div>

      {/* Camp brief */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-3">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.producerBrief}</p>
        <p className="text-sm text-white/80 leading-relaxed">{t.mock.campConcept}</p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {[...MOCK_CAMP.genres, ...MOCK_CAMP.moods].map(tag => <Badge key={tag}>{tag}</Badge>)}
        </div>
        <div className="pt-2 border-t border-white/8 flex items-center gap-2">
          <span className="text-xs font-medium text-violet-400">{c.rewardInfo(MOCK_CAMP.deposit)}</span>
          <span className="text-xs text-white/30">· {c.rewardSub}</span>
        </div>
      </div>

      {/* Reference track */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-4 space-y-3">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.referenceLabel}</p>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setPlaying(p => !p)}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <div className="flex-1">
            <p className="text-sm">{t.mock.refFile}</p>
            <div className="mt-1.5 h-1 bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-white/30 rounded-full" style={{ width: playing ? '42%' : '0%', transition: 'width 0.5s' }} />
            </div>
          </div>
          <span className="text-xs text-white/30 shrink-0">2:34</span>
        </div>
      </div>

      {/* Upload section */}
      <div className="space-y-4">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.myTrack}</p>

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
              <Music className="w-6 h-6 text-green-400" />
              <span className="text-sm text-green-400">{c.uploadedTrack}</span>
              <span className="text-xs text-white/30">3:24 · 48kHz · Stereo</span>
            </>
          ) : (
            <>
              <Upload className="w-6 h-6 text-white/30" />
              <span className="text-sm text-white/50">{c.uploadTrackHint}</span>
              <span className="text-xs text-white/30">{c.uploadTrackSub}</span>
            </>
          )}
        </button>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs text-white/40">{c.bpmLabel}</label>
            <input
              value={bpm}
              onChange={e => setBpm(e.target.value)}
              placeholder={c.bpmPlaceholder}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-violet-500/50"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-white/40">{c.keyLabel}</label>
            <input
              value={key}
              onChange={e => setKey(e.target.value)}
              placeholder={c.keyPlaceholder}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-violet-500/50"
            />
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
      </div>

      <Button
        onClick={() => canSubmit && onSubmit({ bpm, key, note })}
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
