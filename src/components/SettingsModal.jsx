import { useState, useEffect } from 'react'

const SYSTEM_PROCS = ['svchost', 'system', 'registry', 'smss', 'csrss', 'wininit',
  'winlogon', 'services', 'lsass', 'spoolsv', 'dwm', 'tasklist', 'conhost',
  'electron', 'node', 'cmd', 'powershell', 'taskhostw', 'runtimebroker',
  'securityhealthsystray', 'searchindexer', 'fontdrvhost', 'audiodg', 'sihost',
  'ctfmon', 'textinputhost', 'shellexperiencehost', 'ntoskrnl', 'idle',
  'dllhost', 'msdtc', 'wmiprvse', 'unsecapp', 'msedgewebview2']

export default function SettingsModal({ protectedApps, onChange, onClose }) {
  const [runningProcs, setRunningProcs] = useState([])
  const [search, setSearch] = useState('')
  const [loadingProcs, setLoadingProcs] = useState(true)
  const [input, setInput] = useState('')

  useEffect(() => {
    if (window.electronAPI) {
      window.electronAPI.listProcesses().then(procs => {
        const filtered = procs.filter(p => {
          const n = p.name.replace('.exe', '').toLowerCase()
          return !SYSTEM_PROCS.includes(n)
        })
        setRunningProcs(filtered)
        setLoadingProcs(false)
      })
    } else {
      setLoadingProcs(false)
    }
  }, [])

  function toggle(name) {
    if (protectedApps.includes(name)) onChange(protectedApps.filter(a => a !== name))
    else onChange([...protectedApps, name])
  }

  function addManual() {
    let v = input.trim().toLowerCase()
    if (!v) return
    if (!v.endsWith('.exe')) v += '.exe'
    if (!protectedApps.includes(v)) onChange([...protectedApps, v])
    setInput('')
  }

  const filtered = runningProcs.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-wide" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>⚙️ Apps sempre protegidos</h2>
          <button className="btn-icon" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          <p className="modal-hint">
            Estes apps <strong>nunca serão fechados</strong> por nenhuma rotina. Apps essenciais do sistema já são protegidos automaticamente.
          </p>
          <div className="proc-panel">
            <div className="proc-panel-left">
              <div className="proc-panel-title">
                Processos rodando agora
                <span className="proc-count">{runningProcs.length}</span>
              </div>
              <div className="process-input">
                <input
                  className="proc-search"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Buscar..."
                  autoFocus
                />
              </div>
              <div className="proc-list-full">
                {loadingProcs && <span className="muted-text">Carregando...</span>}
                {!loadingProcs && filtered.length === 0 && <span className="muted-text">Nenhum processo encontrado</span>}
                {filtered.map(p => {
                  const selected = protectedApps.includes(p.name)
                  return (
                    <button key={p.name} className={`proc-item-full ${selected ? 'selected' : ''}`} onClick={() => toggle(p.name)}>
                      <span className={`proc-dot ${selected ? 'green' : ''}`} />
                      <span className="proc-name">{p.name.replace('.exe', '')}</span>
                      <span className="proc-ext">.exe</span>
                      {selected && <span className="proc-check">✓</span>}
                    </button>
                  )
                })}
              </div>
              <div className="process-input" style={{ marginTop: '8px' }}>
                <input
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addManual()}
                  placeholder="Ou digite um nome (ex: notion)"
                />
                <button onClick={addManual}>Adicionar</button>
              </div>
            </div>

            <div className="proc-panel-right">
              <div className="proc-panel-title">
                Protegidos
                <span className="proc-count">{protectedApps.length}</span>
              </div>
              <div className="keep-list">
                {protectedApps.length === 0 && (
                  <div className="keep-empty">
                    <span>🛡️</span>
                    <span>Selecione apps ao lado</span>
                  </div>
                )}
                {protectedApps.map(app => (
                  <div key={app} className="keep-item">
                    <span className="proc-dot green" />
                    <span className="keep-name">{app.replace('.exe', '')}</span>
                    <button onClick={() => toggle(app)}>×</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn-primary" onClick={onClose} style={{ background: 'var(--accent)' }}>
            Concluído
          </button>
        </div>
      </div>
    </div>
  )
}
