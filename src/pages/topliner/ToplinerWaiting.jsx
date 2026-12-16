import { useState } from 'react'
import { Clock, Heart, Sparkles, Bean, CheckCircle2, Mic, ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

export default function ToplinerWaiting({ submission, status = 'waiting_edit', onReset, onBack }) {
  const t = useT()
  const c = t.tlWait
  const [liked, setLiked] = useState(11)
  const beanEarned = 83

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-xs text-white/40 hover:text-white/70 transition-colors mb-3">
          <ChevronLeft className="w-3.5 h-3.5" />
          {t.backBtn}
        </button>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{t.mock.campTitle}</h1>
        <p className="text-sm text-white/50 mt-1">
          {status === 'waiting_edit' ? c.subtitleWaiting : c.subtitleDone}
        </p>
      </div>

      {status === 'waiting_edit' && (
        <div className="bg-white/5 border border-white/8 rounded-xl p-6 flex flex-col items-center gap-3 text-center">
          <div className="relative">
            <div className="w-14 h-14 rounded-full bg-violet-600/20 flex items-center justify-center">
              <Sparkles className="w-7 h-7 text-violet-400" />
            </div>
            <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-violet-500 animate-ping" />
            <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-violet-500" />
          </div>
          <div>
            <p className="font-semibold text-lg">{c.waitingTitle}</p>
            <p className="text-sm text-white/50 mt-1">{c.waitingDesc}</p>
          </div>
          <div className="flex items-center gap-4 text-sm text-white/40">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {c.confirmDeadline}
            </span>
          </div>
          <p className="text-xs text-white/30 mt-1">{c.autoSettle}</p>
        </div>
      )}

      {status === 'settled' && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-6 flex flex-col items-center gap-3 text-center">
          <div className="w-14 h-14 rounded-full bg-green-500/20 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-green-400" />
          </div>
          <div>
            <p className="font-semibold text-lg text-green-300">{c.settledTitle}</p>
            <p className="text-sm text-white/50 mt-1">{c.settledDesc}</p>
          </div>
          <div className="flex items-center gap-2 bg-green-500/10 rounded-lg px-4 py-2">
            <Bean className="w-4 h-4 text-green-400" />
            <span className="text-lg font-bold text-green-300">{beanEarned} {t.beanUnit}</span>
            <span className="text-xs text-white/40">수령됨</span>
          </div>
          <p className="text-xs text-white/30">{c.shareDesc}</p>
        </div>
      )}

      {/* My submission */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-3">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.mySubmission}</p>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-pink-600/20 flex items-center justify-center shrink-0">
            <Mic className="w-5 h-5 text-pink-400" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-medium">my_topline_demo.wav</p>
            <p className="text-xs text-white/40 mt-0.5">
              {submission?.style || 'Full vocal'} · 2:48
            </p>
          </div>
          <button
            onClick={() => setLiked(l => l + 1)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition-colors"
          >
            <Heart className="w-3.5 h-3.5 text-pink-400" fill="#f472b6" />
            <span className="text-xs text-white/60">{liked}</span>
          </button>
        </div>
        {submission?.note && (
          <p className="text-xs text-white/40 italic">"{submission.note}"</p>
        )}
      </div>

      {/* Stage tracker */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-3">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.stagesTitle}</p>
        {c.stages.map((label, i) => {
          const done = i < 2 || (i === 2 && status === 'settled') || (i === 3 && status === 'settled')
          const active = (i === 2 && status === 'waiting_edit')
          return (
            <div key={i} className="flex items-center gap-3">
              <div className={`w-2 h-2 rounded-full shrink-0 ${done ? 'bg-green-400' : active ? 'bg-violet-400 animate-pulse' : 'bg-white/15'}`} />
              <p className={`text-sm ${done ? 'text-white/40 line-through' : active ? 'text-white' : 'text-white/30'}`}>{label}</p>
              {active && <Badge variant="violet" className="ml-auto">{t.inProgress}</Badge>}
              {done && <Badge variant="success" className="ml-auto">{t.done}</Badge>}
            </div>
          )
        })}
      </div>

      {/* Status switcher for demo */}
      <div className="border border-white/8 rounded-xl p-4 space-y-2">
        <p className="text-xs text-white/30">{t.demoPreview}</p>
        <div className="flex gap-2">
          <Button
            onClick={() => onReset('waiting_edit')}
            variant={status === 'waiting_edit' ? 'primary' : 'ghost'}
            size="sm"
          >
            {c.demoEditing}
          </Button>
          <Button
            onClick={() => onReset('settled')}
            variant={status === 'settled' ? 'primary' : 'ghost'}
            size="sm"
          >
            {c.demoSettled}
          </Button>
        </div>
      </div>
    </div>
  )
}
