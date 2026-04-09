import { Bean } from 'lucide-react'
import { useT } from '@/lib/i18n'

export default function Layout({ children, beanBalance = 1200 }) {
  const t = useT()

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0a0a0a]/90 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto flex items-center justify-between px-6 h-14">
          <span className="font-bold text-lg tracking-tight">MUKU</span>
          {beanBalance !== null && (
            <div className="flex items-center gap-1.5 bg-white/8 border border-white/12 rounded-full px-3 py-1.5">
              <Bean className="w-3.5 h-3.5 text-violet-400" />
              <span className="text-sm font-medium">{beanBalance.toLocaleString()}</span>
              <span className="text-xs text-white/40">{t.beanUnit}</span>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        {children}
      </main>
    </div>
  )
}
