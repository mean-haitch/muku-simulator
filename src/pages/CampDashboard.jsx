import { Clock, CheckCircle2, Circle, ChevronRight, ChevronLeft, Bean } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

function StageItem({ stage, status, inProgressLabel }) {
  return (
    <div className="flex items-center gap-3">
      <div className="shrink-0">
        {status === 'done'    && <CheckCircle2 className="w-5 h-5 text-green-400" />}
        {status === 'active'  && <Clock className="w-5 h-5 text-violet-400 animate-pulse" />}
        {status === 'pending' && <Circle className="w-5 h-5 text-white/20" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium ${status === 'active' ? 'text-white' : status === 'done' ? 'text-white/50' : 'text-white/30'}`}>
          {stage.label}
        </p>
        <p className={`text-xs ${status === 'active' ? 'text-white/50' : 'text-white/20'}`}>{stage.sub}</p>
      </div>
      {status === 'active' && (
        <Badge variant="violet">{inProgressLabel}</Badge>
      )}
    </div>
  )
}

export default function CampDashboard({ camp, onGoToR1Select, onBack }) {
  const t = useT()
  const c = t.dashboard
  const submissions = 7
  const daysLeft = 5

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-xs text-white/40 hover:text-white/70 transition-colors mb-3">
          <ChevronLeft className="w-3.5 h-3.5" />
          {t.backBtn}
        </button>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold truncate">{camp.title}</h1>
        <div className="flex items-center gap-3 mt-2">
          <Badge variant="violet">{c.stageBadge}</Badge>
          <span className="text-xs text-white/40">{t.daysLeft(daysLeft)}</span>
          <div className="flex items-center gap-1 text-xs text-white/40">
            <Bean className="w-3 h-3 text-violet-400" />
            <span>{camp.deposit.toLocaleString()} {t.beanUnit} {c.depositedLabel}</span>
          </div>
        </div>
      </div>

      {/* Live stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white/5 border border-white/8 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold">{submissions}</p>
          <p className="text-xs text-white/40 mt-1">{c.submissions(submissions)}</p>
        </div>
        <div className="bg-white/5 border border-white/8 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold">{daysLeft}</p>
          <p className="text-xs text-white/40 mt-1">{c.daysLeftLabel}</p>
        </div>
        <div className="bg-white/5 border border-white/8 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold">12</p>
          <p className="text-xs text-white/40 mt-1">{c.fanLikes}</p>
        </div>
      </div>

      {/* Progress stages */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-4">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.stagesTitle}</p>
        {c.stages.map((stage, i) => {
          const status = i === 0 ? 'active' : 'pending'
          return <StageItem key={stage.label} stage={stage} status={status} inProgressLabel={t.inProgress} />
        })}
      </div>

      {/* Concept recap */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-3">
        <p className="text-xs text-white/50 uppercase tracking-wider">{c.briefTitle}</p>
        <p className="text-sm text-white/70 leading-relaxed">{camp.concept}</p>
        {camp.genres.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {camp.genres.map(g => <Badge key={g}>{g}</Badge>)}
            {camp.moods.map(m => <Badge key={m}>{m}</Badge>)}
          </div>
        )}
      </div>

      {/* CTA */}
      <Button onClick={onGoToR1Select} variant="primary" size="lg" className="w-full">
        {c.cta(submissions)}
        <ChevronRight className="w-4 h-4 ml-1" />
      </Button>
    </div>
  )
}
