import { useState } from 'react'
import './index.css'
import { LangProvider, useT } from './lib/i18n'
import Layout from './components/Layout'
import DevPanel from './components/DevPanel'

// Producer pages
import CampCreate from './pages/CampCreate'
import CampDashboard from './pages/CampDashboard'
import R1Select from './pages/R1Select'
import R2Select from './pages/R2Select'
import Editor from './pages/Editor'
import Settlement from './pages/Settlement'

// Beat Maker pages
import BeatMakerCampBrief from './pages/beatmaker/BeatMakerCampBrief'
import BeatMakerWaiting from './pages/beatmaker/BeatMakerWaiting'

// Topliner pages
import ToplinerCampBrief from './pages/topliner/ToplinerCampBrief'
import ToplinerWaiting from './pages/topliner/ToplinerWaiting'

// Fan pages
import FanCampView from './pages/fan/FanCampView'

function AppInner() {
  const t = useT()
  const [role, setRole] = useState('producer')

  // ── Producer state ──
  const [producerPage, setProducerPage] = useState('create')
  const [beanBalance, setBeanBalance] = useState(1200)
  const [camp, setCamp] = useState(null)
  const [selectedTrack, setSelectedTrack] = useState(null)
  const [selectedTopliners, setSelectedTopliners] = useState([])
  const [assignments, setAssignments] = useState({})

  // ── Beat Maker state ──
  const [bmPage, setBmPage] = useState('brief')  // brief | waiting
  const [bmTrack, setBmTrack] = useState(null)

  // ── Topliner state ──
  const [tlPage, setTlPage] = useState('brief')  // brief | waiting
  const [tlSubmission, setTlSubmission] = useState(null)
  const [tlWaitStatus, setTlWaitStatus] = useState('waiting_edit')

  // ── Producer handlers ──
  function handleCampCreate(data) {
    setCamp(data)
    setBeanBalance(b => b - data.deposit)
    setProducerPage('dashboard')
  }

  // ── Role switch: reset sub-page ──
  function handleRoleChange(newRole) {
    setRole(newRole)
  }

  const beanForLayout = role === 'producer' ? beanBalance : role === 'beatmaker' ? 0 : role === 'topliner' ? 83 : null

  return (
    <>
      <Layout beanBalance={beanForLayout}>

        {/* ══════ PRODUCER ══════ */}
        {role === 'producer' && (
          <>
            {producerPage === 'create' && (
              <CampCreate onNext={handleCampCreate} beanBalance={beanBalance} />
            )}
            {producerPage === 'dashboard' && camp && (
              <CampDashboard camp={camp} onGoToR1Select={() => setProducerPage('r1select')} />
            )}
            {producerPage === 'r1select' && camp && (
              <R1Select camp={camp} onNext={track => { setSelectedTrack(track); setProducerPage('r2select') }} />
            )}
            {producerPage === 'r2select' && camp && selectedTrack && (
              <R2Select
                camp={camp}
                selectedTrack={selectedTrack}
                onNext={liners => { setSelectedTopliners(liners); setProducerPage('editor') }}
              />
            )}
            {producerPage === 'editor' && camp && selectedTrack && (
              <Editor
                camp={camp}
                selectedTrack={selectedTrack}
                topliners={selectedTopliners}
                onNext={map => { setAssignments(map); setProducerPage('settlement') }}
                onBack={() => setProducerPage('r2select')}
              />
            )}
            {producerPage === 'settlement' && camp && selectedTrack && (
              <Settlement
                camp={camp}
                selectedTrack={selectedTrack}
                topliners={selectedTopliners}
                assignments={assignments}
                onConfirm={() => setProducerPage('done')}
              />
            )}
            {producerPage === 'done' && (
              <div className="flex flex-col items-center gap-6 py-20 text-center">
                <div className="w-16 h-16 rounded-full bg-green-500/20 flex items-center justify-center">
                  <svg className="w-8 h-8 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-2xl font-bold">{t.doneTitle}</h2>
                  <p className="text-white/50 mt-2">{t.doneSubtitle}</p>
                </div>
                <button
                  onClick={() => { setProducerPage('create'); setCamp(null); setBeanBalance(1200) }}
                  className="text-violet-400 text-sm hover:underline"
                >
                  {t.newCamp}
                </button>
              </div>
            )}
          </>
        )}

        {/* ══════ BEAT MAKER ══════ */}
        {role === 'beatmaker' && (
          <>
            {bmPage === 'brief' && (
              <BeatMakerCampBrief
                onSubmit={track => { setBmTrack(track); setBmPage('waiting') }}
              />
            )}
            {bmPage === 'waiting' && (
              <BeatMakerWaiting
                track={bmTrack}
                onReset={() => setBmPage('brief')}
              />
            )}
          </>
        )}

        {/* ══════ TOPLINER ══════ */}
        {role === 'topliner' && (
          <>
            {tlPage === 'brief' && (
              <ToplinerCampBrief
                onSubmit={sub => { setTlSubmission(sub); setTlPage('waiting') }}
              />
            )}
            {tlPage === 'waiting' && (
              <ToplinerWaiting
                submission={tlSubmission}
                status={tlWaitStatus}
                onReset={s => s ? setTlWaitStatus(s) : setTlPage('brief')}
              />
            )}
          </>
        )}

        {/* ══════ FAN ══════ */}
        {role === 'fan' && <FanCampView />}

      </Layout>

      <DevPanel role={role} onRoleChange={handleRoleChange} />
    </>
  )
}

export default function App() {
  return (
    <LangProvider>
      <AppInner />
    </LangProvider>
  )
}
