import { useState } from 'react'
import { Upload, ChevronRight, Bean, Music, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

const BEAN_PACKAGES = [
  { amount: 500,  price: '$5',  popular: false },
  { amount: 1000, price: '$10', popular: true  },
  { amount: 3000, price: '$25', popular: false },
]

export default function CampCreate({ onNext, beanBalance }) {
  const t = useT()
  const c = t.create

  const [title,     setTitle]     = useState('')
  const [concept,   setConcept]   = useState('')
  const [genres,    setGenres]    = useState([])
  const [moods,     setMoods]     = useState([])
  const [deposit,   setDeposit]   = useState(500)
  const [refUploaded, setRefUploaded] = useState(false)

  const needMoreBeans = deposit > beanBalance
  const canProceed = title.trim() && concept.trim() && deposit > 0 && !needMoreBeans

  function toggle(list, setList, val) {
    setList(prev => prev.includes(val) ? prev.filter(v => v !== val) : [...prev, val])
  }

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div>
        <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.roleLabel}</p>
        <h1 className="text-2xl font-bold">{c.title}</h1>
        <p className="text-sm text-white/50 mt-1">{c.subtitle}</p>
      </div>

      <div className="flex items-center gap-2 text-xs text-white/40">
        {c.steps.map((s, i) => (
          <>
            <span key={s} className={i === 0 ? 'text-white font-medium' : ''}>{s}</span>
            {i < c.steps.length - 1 && <ChevronRight key={`a${i}`} className="w-3 h-3" />}
          </>
        ))}
      </div>

      <div className="space-y-5">
        <div className="space-y-1.5">
          <label className="text-xs text-white/50 uppercase tracking-wider">{c.campTitle}</label>
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder={c.campTitlePlaceholder}
            className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-violet-500/50" />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-white/50 uppercase tracking-wider">{c.concept}</label>
          <textarea value={concept} onChange={e => setConcept(e.target.value)} rows={4} placeholder={c.conceptPlaceholder}
            className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-violet-500/50 resize-none" />
        </div>

        <div className="space-y-2">
          <label className="text-xs text-white/50 uppercase tracking-wider">{c.genre}</label>
          <div className="flex flex-wrap gap-2">
            {c.genres.map(g => (
              <button key={g} onClick={() => toggle(genres, setGenres, g)}
                className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${genres.includes(g) ? 'bg-violet-600 border-violet-500 text-white' : 'bg-white/5 border-white/10 text-white/60 hover:border-white/25'}`}>
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs text-white/50 uppercase tracking-wider">{c.mood}</label>
          <div className="flex flex-wrap gap-2">
            {c.moods.map(m => (
              <button key={m} onClick={() => toggle(moods, setMoods, m)}
                className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${moods.includes(m) ? 'bg-violet-600 border-violet-500 text-white' : 'bg-white/5 border-white/10 text-white/60 hover:border-white/25'}`}>
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-white/50 uppercase tracking-wider">{c.reference}</label>
          <button onClick={() => setRefUploaded(true)}
            className={`w-full border border-dashed rounded-lg px-4 py-6 flex flex-col items-center gap-2 transition-colors ${refUploaded ? 'border-green-500/40 bg-green-500/5' : 'border-white/15 hover:border-white/30'}`}>
            {refUploaded
              ? <><Music className="w-5 h-5 text-green-400" /><span className="text-sm text-green-400">{c.uploadedFile}</span></>
              : <><Upload className="w-5 h-5 text-white/30" /><span className="text-sm text-white/40">{c.uploadFile}</span></>}
          </button>
        </div>
      </div>

      <div className="border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bean className="w-4 h-4 text-violet-400" />
            <span className="text-sm font-medium">{c.deposit}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-white/40">
            <span>{c.balance}</span>
            <span className="text-white font-medium">{beanBalance.toLocaleString()} {t.beanUnit}</span>
          </div>
        </div>

        <div className="space-y-2">
          <input type="number" value={deposit} onChange={e => setDeposit(Number(e.target.value))} min={100}
            className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-xl font-bold text-white focus:outline-none focus:border-violet-500/50" />
          <div className="flex gap-2">
            {[100, 300, 500].map(v => (
              <button key={v} onClick={() => setDeposit(v)}
                className="flex-1 py-1.5 text-xs border border-white/10 rounded-md hover:border-white/25 text-white/50 hover:text-white transition-colors">
                {v}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-2 text-xs text-white/40 bg-white/3 rounded-lg p-3">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{c.escrowInfo}</span>
        </div>

        {needMoreBeans && (
          <div className="space-y-3">
            <p className="text-xs text-red-400">{c.notEnough}</p>
            <div className="grid grid-cols-3 gap-2">
              {BEAN_PACKAGES.map(pkg => (
                <button key={pkg.amount}
                  className={`relative flex flex-col items-center py-3 px-2 rounded-lg border transition-colors ${pkg.popular ? 'border-violet-500/50 bg-violet-600/10' : 'border-white/10 hover:border-white/25'}`}>
                  {pkg.popular && <span className="absolute -top-2 text-[10px] bg-violet-600 text-white px-2 py-0.5 rounded-full">{c.popular}</span>}
                  <Bean className="w-4 h-4 text-violet-400 mb-1" />
                  <span className="text-sm font-bold">{pkg.amount.toLocaleString()} {t.beanUnit}</span>
                  <span className="text-xs text-white/40">{pkg.price}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <Button onClick={() => canProceed && onNext({ title, concept, genres, moods, deposit })}
        disabled={!canProceed} variant="primary" size="lg" className="w-full">
        {needMoreBeans ? c.ctaCharge : c.ctaCreate(deposit)}
      </Button>
    </div>
  )
}
