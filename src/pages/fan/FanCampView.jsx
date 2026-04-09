import { useState } from 'react'
import { Play, Pause, Heart, Volume2, Users, Clock } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/lib/i18n'

const R1_TRACKS = [
  { id: 1, maker: 'BeatLab_J', title: 'Neon Drift',       bpm: 128, key: 'Am',   duration: '3:12', likes: 8  },
  { id: 2, maker: 'lofi.wav',  title: 'Soft Haze',        bpm: 90,  key: 'Dm',   duration: '2:58', likes: 5  },
  { id: 3, maker: 'MadProducer', title: 'Gold Rush',      bpm: 105, key: 'Gmaj', duration: '3:34', likes: 12 },
  { id: 4, maker: 'KStudio',   title: 'Cherry Blossom',   bpm: 95,  key: 'Cmaj', duration: '3:05', likes: 3  },
  { id: 5, maker: 'WaveRider', title: 'Pulse',            bpm: 120, key: 'Fm',   duration: '2:45', likes: 6  },
  { id: 6, maker: 'dr.beats',  title: 'Midnight Oil',     bpm: 88,  key: 'Bm',   duration: '3:20', likes: 9  },
  { id: 7, maker: 'SummerTones', title: 'Heatwave',       bpm: 110, key: 'Em',   duration: '3:08', likes: 4  },
]

const R2_TOPLINES = [
  { id: 1, liner: 'aria.v',     duration: '2:48', likes: 14, style: 'Full vocal',  note: '코러스 강조, 영어 가사' },
  { id: 2, liner: 'hum_studio', duration: '2:55', likes: 9,  style: 'Humming',     note: '멜로디 허밍 위주' },
  { id: 3, liner: 'soyeon.k',  duration: '3:01', likes: 21, style: 'Full vocal',  note: '드라마틱한 보컬' },
  { id: 4, liner: 'vocloop',   duration: '2:40', likes: 6,  style: 'Mixed',       note: '벌스 허밍 + 코러스 보컬' },
  { id: 5, liner: 'dayeon_h',  duration: '2:52', likes: 11, style: 'Full vocal',  note: '부드럽고 감성적' },
]

function TrackPlayer({ item, isTrack, playingId, setPlayingId, likes, onLike, mrOnLabel, mrOffLabel }) {
  const isPlaying = playingId === item.id
  const [mrOn, setMrOn] = useState(true)

  return (
    <div className="bg-white/4 border border-white/8 rounded-xl p-4 space-y-3 hover:border-white/14 transition-colors">
      <div className="flex items-center gap-3">
        <button
          onClick={() => setPlayingId(isPlaying ? null : item.id)}
          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition-colors"
        >
          {isPlaying
            ? <Pause className="w-4 h-4" />
            : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <div className="flex-1 min-w-0">
          {isTrack ? (
            <>
              <p className="text-sm font-medium truncate">{item.title}</p>
              <p className="text-xs text-white/40 mt-0.5">@{item.maker} · {item.bpm} BPM · {item.key}</p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium">@{item.liner}</p>
              <p className="text-xs text-white/40 mt-0.5">{item.style} · {item.note}</p>
            </>
          )}
        </div>

        <span className="text-xs text-white/30 shrink-0">{item.duration}</span>

        <button
          onClick={() => onLike(item.id)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-all ${
            likes[item.id]?.liked
              ? 'bg-pink-500/15 text-pink-400'
              : 'bg-white/5 text-white/40 hover:bg-white/10'
          }`}
        >
          <Heart
            className="w-3.5 h-3.5"
            fill={likes[item.id]?.liked ? 'currentColor' : 'none'}
          />
          <span className="text-xs">{likes[item.id]?.count ?? item.likes}</span>
        </button>
      </div>

      {isPlaying && (
        <div className="space-y-2">
          <div className="h-1 bg-white/10 rounded-full overflow-hidden">
            <div className="h-full bg-violet-400 rounded-full animate-pulse" style={{ width: '38%' }} />
          </div>
          {!isTrack && (
            <div className="flex items-center gap-2 text-xs text-white/40">
              <Volume2 className="w-3.5 h-3.5" />
              <span>MR</span>
              <button
                onClick={() => setMrOn(p => !p)}
                className={`h-5 w-9 rounded-full relative transition-colors ${mrOn ? 'bg-violet-600' : 'bg-white/15'}`}
              >
                <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${mrOn ? 'right-0.5' : 'left-0.5'}`} />
              </button>
              <span className={mrOn ? 'text-violet-400' : 'text-white/30'}>
                {mrOn ? mrOnLabel : mrOffLabel}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function FanCampView({ stage = 'r1' }) {
  const t = useT()
  const c = t.fan
  const [activeStage, setActiveStage] = useState(stage)
  const [playingId, setPlayingId] = useState(null)
  const [likes, setLikes] = useState({})

  function handleLike(id) {
    setLikes(prev => {
      const cur = prev[id] ?? { liked: false, count: (activeStage === 'r1' ? R1_TRACKS : R2_TOPLINES).find(item => item.id === id)?.likes ?? 0 }
      return { ...prev, [id]: { liked: !cur.liked, count: cur.liked ? cur.count - 1 : cur.count + 1 } }
    })
  }

  const items = activeStage === 'r1' ? R1_TRACKS : R2_TOPLINES
  const totalLikes = Object.values(likes).filter(l => l.liked).length

  const TABS = [
    { id: 'r1', label: c.r1Tab, sub: c.r1Sub },
    { id: 'r2', label: c.r2Tab, sub: c.r2Sub },
  ]

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Camp hero */}
      <div className="bg-white/5 border border-white/8 rounded-xl p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-white/40 uppercase tracking-widest mb-1">{c.campLabel}</p>
            <h1 className="text-xl font-bold leading-snug">{t.mock.campTitle}</h1>
            <p className="text-xs text-white/40 mt-1">by @min.j</p>
          </div>
          <Badge variant="violet">{activeStage === 'r1' ? 'R1' : 'R2'}</Badge>
        </div>
        <p className="text-sm text-white/60 leading-relaxed">{c.campConcept}</p>
        <div className="flex flex-wrap gap-1.5">
          {['Pop', 'Indie', 'Uplifting', 'Melancholic'].map(tag => <Badge key={tag}>{tag}</Badge>)}
        </div>
        <div className="flex items-center gap-4 pt-1 text-xs text-white/30 border-t border-white/8">
          <span className="flex items-center gap-1.5"><Users className="w-3 h-3" />{c.submissions(items.length)}</span>
          <span className="flex items-center gap-1.5"><Clock className="w-3 h-3" />{t.daysLeft(5)}</span>
          {totalLikes > 0 && (
            <span className="flex items-center gap-1.5 text-pink-400/70">
              <Heart className="w-3 h-3" fill="currentColor" />{c.myLikes(totalLikes)}
            </span>
          )}
        </div>
      </div>

      {/* Stage tab */}
      <div className="flex gap-1 bg-white/5 border border-white/8 rounded-xl p-1">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => { setActiveStage(tab.id); setPlayingId(null) }}
            className={`flex-1 py-2 rounded-lg text-sm transition-colors ${
              activeStage === tab.id
                ? 'bg-white/10 text-white font-medium'
                : 'text-white/40 hover:text-white/70'
            }`}
          >
            {tab.label}
            <span className="block text-[10px] text-white/30 font-normal">{tab.sub}</span>
          </button>
        ))}
      </div>

      {/* Notice */}
      <p className="text-xs text-white/30 flex items-center gap-1.5">
        <Heart className="w-3 h-3 text-pink-400/50" />
        {c.likesNote}
      </p>

      {/* Track / Topline list */}
      <div className="space-y-2">
        {items.map(item => (
          <TrackPlayer
            key={item.id}
            item={item}
            isTrack={activeStage === 'r1'}
            playingId={playingId}
            setPlayingId={setPlayingId}
            likes={likes}
            onLike={handleLike}
            mrOnLabel={c.mrOn}
            mrOffLabel={c.mrOff}
          />
        ))}
      </div>
    </div>
  )
}
