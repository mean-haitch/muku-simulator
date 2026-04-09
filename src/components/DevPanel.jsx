import { useLang, useT } from '@/lib/i18n'

const ROLE_EMOJIS = { producer: '🎬', beatmaker: '🎹', topliner: '🎤', fan: '👥' }

export default function DevPanel({ role, onRoleChange }) {
  const { lang, setLang } = useLang()
  const t = useT()
  const roles = Object.entries(t.roles)

  return (
    <div className="fixed bottom-4 left-4 z-50">
      <div className="bg-[#1a1a1a] border border-white/15 rounded-xl p-3 shadow-xl min-w-[180px] space-y-3">
        {/* Label */}
        <p className="text-[10px] text-amber-400/80 font-mono uppercase tracking-widest flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
          {t.devLabel}
        </p>

        {/* Role switcher */}
        <div className="space-y-1">
          {roles.map(([id, label]) => (
            <button
              key={id}
              onClick={() => onRoleChange(id)}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors text-left ${
                role === id
                  ? 'bg-white/12 text-white font-medium'
                  : 'text-white/40 hover:text-white/70 hover:bg-white/6'
              }`}
            >
              <span>{ROLE_EMOJIS[id]}</span>
              <span>{label}</span>
              {role === id && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-violet-400" />}
            </button>
          ))}
        </div>

        {/* Divider */}
        <div className="border-t border-white/8" />

        {/* Language toggle */}
        <div className="flex gap-1">
          {Object.entries(t.langToggle).map(([code, label]) => (
            <button
              key={code}
              onClick={() => setLang(code)}
              className={`flex-1 py-1 rounded-md text-[11px] transition-colors ${
                lang === code
                  ? 'bg-white/12 text-white font-medium'
                  : 'text-white/35 hover:text-white/60 hover:bg-white/6'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
