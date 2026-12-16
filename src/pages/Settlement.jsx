import { useState } from 'react'
import { CheckCircle2, Download, Bean, ChevronLeft, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

// assignments (clips): { [linerId]: { liner, from, to, position } }
function calcShares(clips, topliners, totalDeposit) {
  const trackShare = Math.floor(totalDeposit * 0.5)
  const toplinerTotal = totalDeposit - trackShare
  const placed = Object.values(clips).filter(c => c.position !== null)
  const totalSecs = placed.reduce((sum, c) => sum + (c.to - c.from), 0)

  const toplinerShares = placed.map(clip => {
    const secs = clip.to - clip.from
    const pct = totalSecs > 0 ? secs / totalSecs : 0
    return {
      liner: clip.liner,
      secs,
      pct: Math.round(pct * 100),
      bean: Math.round(toplinerTotal * pct),
    }
  })

  return { trackShare, toplinerShares }
}

export default function Settlement({ camp, selectedTrack, topliners, assignments, onConfirm, onBack }) {
  const t = useT()
  const c = t.settlement
  const [confirmed, setConfirmed] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const { trackShare, toplinerShares } = calcShares(assignments, topliners, camp.deposit)

  function handleConfirm() {
    setConfirmed(true)
    setTimeout(() => {
      setDownloading(true)
      setTimeout(() => onConfirm(), 1500)
    }, 800)
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        {!confirmed && (
          <button onClick={onBack} className="flex items-center gap-1 text-xs text-white/40 hover:text-white/70 transition-colors mb-3">
            <ChevronLeft className="w-3.5 h-3.5" />
            {t.backBtn}
          </button>
        )}
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{camp.title}</h1>
        <p className="text-sm text-white/50 mt-1">{c.subtitle}</p>
      </div>

      {/* Export preview */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-3">
        <div className="flex gap-1.5">
          <Badge variant="success">{c.aiBadge}</Badge>
          <Badge variant="violet">{c.editBadge(Object.values(assignments).filter(a => a.position !== null).length)} · {Object.values(assignments).filter(a => a.position !== null).reduce((s, a) => s + (a.to - a.from), 0)}s</Badge>
        </div>
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-violet-600/20 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-violet-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{c.exportTitle(camp.title)}</p>
            <p className="text-xs text-white/40 mt-0.5">{c.arDesc} · WAV · ~3:20</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-pink-600/20 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-pink-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{c.exportTitle(camp.title)} — Acapella</p>
            <p className="text-xs text-white/40 mt-0.5">{c.acapellaDesc} · WAV · ~3:20</p>
          </div>
        </div>
        <p className="text-xs text-white/30">"{selectedTrack.title}" by @{selectedTrack.maker}</p>
      </div>

      {/* Bean distribution */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-xs text-white/50 uppercase tracking-wider">{c.distTitle}</p>
          <div className="flex items-center gap-1.5 text-xs">
            <Bean className="w-3.5 h-3.5 text-violet-400" />
            <span className="text-white font-medium">{c.total(camp.deposit)}</span>
          </div>
        </div>

        <div className="flex items-center justify-between py-2.5 border-b border-white/8">
          <div>
            <p className="text-sm font-medium">@{selectedTrack.maker}</p>
            <p className="text-xs text-white/40 mt-0.5">{c.trackMakerLabel}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Bean className="w-3.5 h-3.5 text-violet-400" />
            <span className="font-bold">{trackShare.toLocaleString()}</span>
          </div>
        </div>

        {toplinerShares.map(({ liner, pct, bean }) => (
          <div key={liner.id} className="flex items-center justify-between py-2 border-b border-white/5 last:border-0">
            <div>
              <p className="text-sm font-medium">@{liner.liner}</p>
              <p className="text-xs text-white/40 mt-0.5">{c.toplinerLabel(pct)}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <Bean className="w-3.5 h-3.5 text-violet-400" />
              <span className="font-bold">{bean.toLocaleString()}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-yellow-500/8 border border-yellow-500/20 rounded-xl p-4 text-sm text-yellow-300/80">
        {c.warning}
      </div>

      {!confirmed ? (
        <Button onClick={handleConfirm} variant="primary" size="lg" className="w-full">
          <CheckCircle2 className="w-4 h-4 mr-2" />
          {c.cta}
        </Button>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-center gap-2 py-4">
            <CheckCircle2 className="w-5 h-5 text-green-400" />
            <span className="text-green-400 font-medium">{c.confirmed}</span>
          </div>
          {downloading && (
            <div className="space-y-2">
              <Button variant="outline" size="lg" className="w-full">
                <Download className="w-4 h-4 mr-2" />
                {c.downloadAR}
              </Button>
              <Button variant="ghost" size="lg" className="w-full text-white/50">
                <Download className="w-4 h-4 mr-2" />
                {c.downloadAcapella}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
