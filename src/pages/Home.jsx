import { Bean, Lock, ChevronRight, Mic2, Music4, Heart, Clock, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useT } from '@/lib/i18n'

// ── Mock data ─────────────────────────────────────────────────────────────────

export const ACTIVE_CAMP = {
  id: 'camp-001',
  title: 'Summer Bop',
  concept: '밝고 경쾌한 여름 감성의 팝 트랙을 제작합니다. 후킹한 멜로디와 함께 여름 특유의 설레는 분위기를 담아주세요.',
  genres: ['Pop', 'R&B'],
  moods: ['Uplifting', 'Chill'],
  round: 'r1',   // 'r1' | 'r2' | 'editing' | 'done'
  daysLeft: 5,
  submissions: 7,
  toplinerCount: 0,
  likes: 12,
  deposit: 500,
}

const COMING_SOON = [
  { id: 'c2', title: 'Midnight Groove', genres: ['Electronic', 'Hip-Hop'], startsIn: 3 },
  { id: 'c3', title: 'City Rain', genres: ['Indie', 'Jazz'], startsIn: 8 },
]

// ── Round helpers ─────────────────────────────────────────────────────────────

const ROUND_META = {
  r1:      { label: 'R1 · 트랙 수집 중',   variant: 'violet', dot: true },
  r2:      { label: 'R2 · 탑라인 수집 중', variant: 'violet', dot: true },
  editing: { label: '편집 중',             variant: 'warning', dot: false },
  done:    { label: '완료',               variant: 'success', dot: false },
}

function RoundBadge({ round }) {
  const m = ROUND_META[round] ?? ROUND_META.r1
  return (
    <Badge variant={m.variant} className="flex items-center gap-1.5">
      {m.dot && <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />}
      {m.label}
    </Badge>
  )
}

// ── Role CTA ──────────────────────────────────────────────────────────────────

function getCTA(role, round) {
  if (role === 'producer')  return { label: '대시보드 보기', enabled: true }
  if (role === 'beatmaker') return round === 'r1'
    ? { label: '트랙 제출하기', enabled: true }
    : { label: 'R1 마감됨', enabled: false }
  if (role === 'topliner')  return round === 'r2'
    ? { label: '탑라인 제출하기', enabled: true }
    : { label: 'R2 대기 중', enabled: false }
  if (role === 'fan')       return { label: '캠프 둘러보기', enabled: true }
  return { label: '보기', enabled: true }
}

// ── Stat pill ─────────────────────────────────────────────────────────────────

function Stat({ icon: Icon, value, label }) {
  return (
    <div className="flex items-center gap-1.5 text-white/50">
      <Icon className="w-3.5 h-3.5" />
      <span className="text-sm font-medium text-white/80">{value}</span>
      <span className="text-xs">{label}</span>
    </div>
  )
}

// ── Hero camp card ────────────────────────────────────────────────────────────

function HeroCampCard({ camp, role, onEnter }) {
  const cta = getCTA(role, camp.round)

  return (
    <div className="relative rounded-2xl border border-white/10 bg-white/5 overflow-hidden">
      {/* purple glow top edge */}
      <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-violet-500/60 to-transparent" />

      <div className="p-6 space-y-5">
        {/* top row */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <RoundBadge round={camp.round} />
            {camp.genres.map(g => <Badge key={g}>{g}</Badge>)}
          </div>
          <div className="flex items-center gap-1 shrink-0 text-xs text-white/40">
            <Clock className="w-3.5 h-3.5" />
            D-{camp.daysLeft}
          </div>
        </div>

        {/* title + concept */}
        <div>
          <h2 className="text-2xl font-bold tracking-tight mb-2">{camp.title}</h2>
          <p className="text-sm text-white/50 leading-relaxed line-clamp-2">{camp.concept}</p>
        </div>

        {/* stats */}
        <div className="flex items-center gap-5 pt-1">
          <Stat icon={Music4}  value={camp.submissions}  label="트랙 제출됨" />
          <Stat icon={Mic2}    value={camp.toplinerCount} label="탑라이너" />
          <Stat icon={Heart}   value={camp.likes}        label="팬 좋아요" />
          <Stat icon={Users}   value={23}                label="참여자" />
        </div>

        {/* deposit info + CTA */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-1.5 text-xs text-white/40">
            <Bean className="w-3.5 h-3.5 text-violet-400" />
            <span>{camp.deposit.toLocaleString()} Bean 예치됨</span>
          </div>
          <Button
            variant={cta.enabled ? 'primary' : 'outline'}
            size="md"
            disabled={!cta.enabled}
            onClick={() => cta.enabled && onEnter()}
            className="flex items-center gap-1"
          >
            {cta.label}
            {cta.enabled && <ChevronRight className="w-4 h-4" />}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ── Coming soon card ──────────────────────────────────────────────────────────

function ComingSoonCard({ camp }) {
  return (
    <div className="relative rounded-xl border border-white/6 bg-white/3 overflow-hidden">
      {/* blur overlay */}
      <div className="absolute inset-0 bg-[#0a0a0a]/40 backdrop-blur-[1px] z-10" />

      <div className="p-4 space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {camp.genres.map(g => <Badge key={g}>{g}</Badge>)}
        </div>
        <p className="text-base font-semibold text-white/60">{camp.title}</p>
        <div className="flex items-center gap-1.5 text-xs text-white/30">
          <Clock className="w-3 h-3" />
          D-{camp.startsIn} 오픈 예정
        </div>
      </div>

      {/* lock badge */}
      <div className="absolute inset-0 z-20 flex items-center justify-center">
        <div className="flex items-center gap-2 bg-black/60 border border-white/10 rounded-full px-4 py-2">
          <Lock className="w-3.5 h-3.5 text-white/50" />
          <span className="text-xs text-white/50 font-medium">D-{camp.startsIn} 오픈 예정</span>
        </div>
      </div>
    </div>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function Home({ role, onEnterCamp }) {
  const t = useT()
  const roleLabel = t.roles?.[role] ?? role

  return (
    <div className="space-y-8">
      {/* page header */}
      <div>
        <p className="text-xs text-white/30 uppercase tracking-widest mb-1">{roleLabel}</p>
        <h1 className="text-2xl font-bold">Song Camp</h1>
        <p className="text-sm text-white/40 mt-1">참여 가능한 캠프를 확인하고 합류하세요</p>
      </div>

      {/* active camp */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />
          <p className="text-xs font-medium text-white/50 uppercase tracking-wider">진행 중</p>
        </div>
        <HeroCampCard camp={ACTIVE_CAMP} role={role} onEnter={onEnterCamp} />
      </section>

      {/* coming soon */}
      <section className="space-y-3">
        <p className="text-xs font-medium text-white/30 uppercase tracking-wider">오픈 예정</p>
        <div className="grid grid-cols-2 gap-3">
          {COMING_SOON.map(c => <ComingSoonCard key={c.id} camp={c} />)}
        </div>
      </section>
    </div>
  )
}
