import { useState, useEffect, useRef, useCallback } from 'react'
import Sidebar from './components/Sidebar'
import RoutineCard from './components/RoutineCard'
import RoutineEditor from './components/RoutineEditor'
import TitleBar from './components/TitleBar'
import VoiceControl from './components/VoiceControl'
import SettingsModal from './components/SettingsModal'
import './App.css'

const DEFAULT_ROUTINES = [
  {
    id: '1',
    name: 'Jogos',
    icon: '🎮',
    color: '#7c3aed',
    keep: ['discord.exe', 'steam.exe', 'epicgameslauncher.exe', 'nvidia share.exe'],
    description: 'Fecha tudo exceto jogos e Discord',
  },
  {
    id: '2',
    name: 'Trabalho',
    icon: '💼',
    color: '#2563eb',
    keep: ['chrome.exe', 'firefox.exe', 'code.exe', 'slack.exe', 'teams.exe', 'outlook.exe'],
    description: 'Mantém só apps de produtividade',
  },
  {
    id: '3',
    name: 'Música',
    icon: '🎵',
    color: '#059669',
    keep: ['spotify.exe', 'chrome.exe', 'firefox.exe'],
    description: 'Fecha tudo e deixa só o Spotify',
  },
]

export default function App() {
  const [routines, setRoutines] = useState(() => {
    try {
      const saved = localStorage.getItem('approtina-routines')
      return saved ? JSON.parse(saved) : DEFAULT_ROUTINES
    } catch { return DEFAULT_ROUTINES }
  })
  const [protectedApps, setProtectedApps] = useState(() => {
    try {
      const saved = localStorage.getItem('approtina-protected')
      return saved ? JSON.parse(saved) : []
    } catch { return [] }
  })

  const [editing, setEditing] = useState(null)
  const [showSettings, setShowSettings] = useState(false)
  const [log, setLog] = useState(null)
  const [loading, setLoading] = useState(false)
  const [hydrated, setHydrated] = useState(false) // só salva depois de carregar do arquivo

  const routinesRef = useRef(routines)
  const protectedRef = useRef(protectedApps)
  const suppressRef = useRef(false) // ignora a voz enquanto o app está falando
  useEffect(() => { routinesRef.current = routines }, [routines])
  useEffect(() => { protectedRef.current = protectedApps }, [protectedApps])

  // Carrega do arquivo (fonte da verdade) ao abrir; migra do localStorage se necessário
  useEffect(() => {
    let cancelled = false
    async function hydrate() {
      try {
        const data = await window.electronAPI?.loadData?.()
        if (!cancelled && data) {
          if (Array.isArray(data.routines)) setRoutines(data.routines)
          if (Array.isArray(data.protectedApps)) setProtectedApps(data.protectedApps)
        }
      } catch {}
      if (!cancelled) setHydrated(true)
    }
    if (window.electronAPI?.loadData) hydrate()
    else setHydrated(true)
    return () => { cancelled = true }
  }, [])

  // Fala um texto e silencia o reconhecimento enquanto fala (evita auto-disparo)
  const speak = useCallback((text) => {
    try {
      window.speechSynthesis.cancel()
      suppressRef.current = true
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'pt-BR'
      u.rate = 1.05
      const voices = window.speechSynthesis.getVoices()
      const pt = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('pt'))
      if (pt) u.voice = pt
      const release = () => setTimeout(() => { suppressRef.current = false }, 700)
      u.onend = release
      u.onerror = release
      window.speechSynthesis.speak(u)
    } catch { suppressRef.current = false }
  }, [])

  // Persistência: salva no arquivo (durável) + localStorage (backup), após hidratar
  useEffect(() => {
    if (!hydrated) return
    try { localStorage.setItem('approtina-routines', JSON.stringify(routines)) } catch {}
    try { localStorage.setItem('approtina-protected', JSON.stringify(protectedApps)) } catch {}
    window.electronAPI?.saveData?.({ routines, protectedApps })
  }, [routines, protectedApps, hydrated])

  // Sincroniza rotinas com a bandeja do sistema (só as ativas aparecem lá)
  useEffect(() => {
    window.electronAPI?.updateRoutines?.(
      routines.map(r => ({ id: r.id, name: r.name, icon: r.icon, enabled: r.enabled !== false }))
    )
  }, [routines])

  // Executa a rotina de fato
  const doApply = useCallback(async (routine) => {
    setLoading(routine.id)
    setLog(null)
    try {
      const result = await window.electronAPI.applyRoutine(routine, protectedRef.current)
      const parts = []
      if (result.killed.length) parts.push(`Fechados: ${result.killed.length}`)
      if (result.opened.length) parts.push(`Abertos: ${result.opened.join(', ')}`)
      const msg = parts.length ? parts.join(' | ') : 'Nada a fazer.'
      setLog({ type: 'success', msg: `✅ "${routine.name}" aplicada! ${msg}` })
    } catch {
      setLog({ type: 'error', msg: '❌ Erro ao aplicar rotina.' })
    }
    setLoading(false)
  }, [])

  // Ativação por clique, voz ou bandeja — executa imediatamente
  const handleActivate = useCallback((routine) => {
    if (!routine || routine.enabled === false) return // rotina pausada
    speak(`Rotina ${routine.name} ativada.`)
    doApply(routine)
  }, [doApply, speak])

  // Versão para a voz: ignorada enquanto o app está falando
  const handleVoiceActivate = useCallback((routine) => {
    if (suppressRef.current) return
    handleActivate(routine)
  }, [handleActivate])

  // Ativação vinda da bandeja (por id)
  useEffect(() => {
    const off = window.electronAPI?.onActivateRoutine?.((id) => {
      const r = routinesRef.current.find(x => x.id === id)
      if (r) handleActivate(r)
    })
    return off
  }, [handleActivate])

  function handleSave(routine) {
    if (routine.id) {
      setRoutines(prev => prev.map(r => r.id === routine.id ? routine : r))
    } else {
      setRoutines(prev => [...prev, { ...routine, id: Date.now().toString() }])
    }
    setEditing(null)
  }

  function handleDelete(id) {
    setRoutines(prev => prev.filter(r => r.id !== id))
  }

  function toggleEnabled(id) {
    setRoutines(prev => prev.map(r =>
      r.id === id ? { ...r, enabled: r.enabled === false ? true : false } : r
    ))
  }

  return (
    <div className="app">
      <TitleBar />
      <div className="app-body">
        <Sidebar routines={routines} onNew={() => setEditing({})} />
        <main className="main">
          {log && (
            <div className={`log-bar ${log.type}`}>
              {log.msg}
              <button onClick={() => setLog(null)}>×</button>
            </div>
          )}
          <div className="section-header">
            <div>
              <h2>Suas Rotinas</h2>
              <p>Clique em ativar ou diga um apelido de voz configurado na rotina</p>
            </div>
            <div className="header-actions">
              <button className="settings-btn" onClick={() => setShowSettings(true)} title="Configurações">⚙️</button>
              <VoiceControl routines={routines} onActivate={handleVoiceActivate} paused={editing !== null || showSettings} />
            </div>
          </div>
          <div className="cards-grid">
            {routines.map(r => (
              <RoutineCard
                key={r.id}
                routine={r}
                onApply={() => handleActivate(r)}
                onEdit={() => setEditing(r)}
                onDelete={() => handleDelete(r.id)}
                onToggleEnabled={() => toggleEnabled(r.id)}
                loading={loading === r.id}
              />
            ))}
            <button className="card-new" onClick={() => setEditing({})}>
              <span className="card-new-icon">+</span>
              <span>Nova Rotina</span>
            </button>
          </div>
        </main>
      </div>
      {editing !== null && (
        <RoutineEditor
          routine={editing}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
      {showSettings && (
        <SettingsModal
          protectedApps={protectedApps}
          onChange={setProtectedApps}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  )
}
