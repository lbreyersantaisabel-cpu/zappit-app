import { useState, useEffect } from 'react'
import { parseAliases, capturePhrase, normalize } from '../voiceModel'

const ICONS = ['🎮', '💼', '🎵', '📚', '🎨', '🏋️', '😴', '🌙', '🔥', '⚡']
const COLORS = ['#7c3aed', '#2563eb', '#059669', '#dc2626', '#d97706', '#db2777', '#0891b2', '#65a30d']

const SYSTEM_PROCS = ['svchost', 'system', 'registry', 'smss', 'csrss', 'wininit',
  'winlogon', 'services', 'lsass', 'spoolsv', 'dwm', 'tasklist', 'conhost',
  'electron', 'node', 'cmd', 'powershell', 'taskhostw', 'runtimebroker',
  'securityhealthsystray', 'searchindexer', 'fontdrvhost', 'audiodg', 'sihost',
  'ctfmon', 'textinputhost', 'shellexperiencehost', 'ntoskrnl', 'idle',
  'dllhost', 'msdtc', 'wmiprvse', 'unsecapp', 'msedgewebview2']

export default function RoutineEditor({ routine, onSave, onClose }) {
  const [name, setName] = useState(routine.name || '')
  const [icon, setIcon] = useState(routine.icon || '⚡')
  const [color, setColor] = useState(routine.color || '#7c3aed')
  const [description, setDescription] = useState(routine.description || '')
  const [closeExplorer, setCloseExplorer] = useState(routine.closeExplorer || false)
  const [aliases, setAliases] = useState(() => parseAliases(routine))
  const [aliasInput, setAliasInput] = useState('')
  const [training, setTraining] = useState(null) // { index, status }
  const [keep, setKeep] = useState(routine.keep || [])
  const [keepPaths, setKeepPaths] = useState(routine.keepPaths || {})
  // autoOpen: { 'discord.exe': true } — true = abre se fechado, false = só mantém aberto
  const [autoOpen, setAutoOpen] = useState(routine.autoOpen || {})
  const [runningProcs, setRunningProcs] = useState([])
  const [search, setSearch] = useState('')
  const [loadingProcs, setLoadingProcs] = useState(true)
  const [tab, setTab] = useState('apps')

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

  function toggle(proc) {
    const n = proc.name
    if (keep.includes(n)) {
      setKeep(prev => prev.filter(p => p !== n))
      setKeepPaths(prev => { const x = { ...prev }; delete x[n]; return x })
      setAutoOpen(prev => { const x = { ...prev }; delete x[n]; return x })
    } else {
      setKeep(prev => [...prev, n])
      if (proc.path) {
        setKeepPaths(prev => ({ ...prev, [n]: proc.path }))
        setAutoOpen(prev => ({ ...prev, [n]: true })) // padrão: abrir se fechado
      } else {
        setAutoOpen(prev => ({ ...prev, [n]: false })) // sem path: só manter
      }
    }
  }

  function removeKeep(n) {
    setKeep(prev => prev.filter(p => p !== n))
    setKeepPaths(prev => { const x = { ...prev }; delete x[n]; return x })
    setAutoOpen(prev => { const x = { ...prev }; delete x[n]; return x })
  }

  function toggleAutoOpen(n) {
    setAutoOpen(prev => ({ ...prev, [n]: !prev[n] }))
  }

  function addAlias() {
    const v = aliasInput.trim().toLowerCase()
    if (v && !aliases.some(a => a.phrase === v)) {
      setAliases(prev => [...prev, { phrase: v, samples: [] }])
    }
    setAliasInput('')
  }

  function removeAlias(index) {
    setAliases(prev => prev.filter((_, i) => i !== index))
  }

  function removeSample(index, sample) {
    setAliases(prev => prev.map((a, i) =>
      i === index ? { ...a, samples: a.samples.filter(s => s !== sample) } : a
    ))
  }

  // Grava a pronúncia do usuário e guarda o que o Vosk entendeu (treino)
  async function trainAlias(index) {
    if (training) return
    try {
      setTraining({ index, status: '🔴 Fale agora...' })
      const heard = await capturePhrase({
        onPartial: (p) => setTraining({ index, status: '🔴 Ouvindo: ' + (p || '...') }),
      })
      const norm = normalize(heard)
      if (!norm) {
        setTraining({ index, status: 'Não entendi, tente de novo.' })
        setTimeout(() => setTraining(null), 1800)
        return
      }
      setAliases(prev => prev.map((a, i) => {
        if (i !== index) return a
        if (a.samples.includes(norm)) return a
        return { ...a, samples: [...a.samples, norm] }
      }))
      setTraining({ index, status: `Captado: "${norm}"` })
      setTimeout(() => setTraining(null), 1600)
    } catch {
      setTraining({ index, status: 'Erro ao acessar o microfone.' })
      setTimeout(() => setTraining(null), 1800)
    }
  }

  function handleSave() {
    if (!name.trim()) return
    onSave({ ...routine, name, icon, color, description, closeExplorer, aliases, keep, keepPaths, autoOpen })
  }

  const filtered = runningProcs.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-wide" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{routine.id ? 'Editar Rotina' : 'Nova Rotina'}</h2>
          <button className="btn-icon" onClick={onClose}>✕</button>
        </div>

        <div className="modal-tabs">
          <button className={tab === 'apps' ? 'active' : ''} onClick={() => setTab('apps')}>
            📋 Apps da Rotina
          </button>
          <button className={tab === 'config' ? 'active' : ''} onClick={() => setTab('config')}>
            ⚙️ Configurações
          </button>
        </div>

        {tab === 'apps' && (
          <div className="modal-body">
            <p className="modal-hint">Selecione os apps que devem ficar abertos. Configure se cada um deve apenas ser mantido aberto ou também abrir automaticamente.</p>
            <div className="proc-panel">
              <div className="proc-panel-left">
                <div className="proc-panel-title">
                  Processos rodando agora
                  <span className="proc-count">{runningProcs.length}</span>
                </div>
                <div className="proc-search-row">
                  <input
                    className="proc-search"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Buscar..."
                    autoFocus
                  />
                  <button className="btn-browse" onClick={async () => {
                    if (!window.electronAPI) return
                    const proc = await window.electronAPI.browseExe()
                    if (proc) toggle(proc)
                  }} title="Selecionar app que não está rodando">
                    📂
                  </button>
                </div>
                <div className="proc-list-full">
                  {loadingProcs && <span className="muted-text">Carregando...</span>}
                  {!loadingProcs && filtered.length === 0 && <span className="muted-text">Nenhum processo encontrado</span>}
                  {filtered.map(p => {
                    const selected = keep.includes(p.name)
                    return (
                      <button key={p.name} className={`proc-item-full ${selected ? 'selected' : ''}`} onClick={() => toggle(p)}>
                        <span className={`proc-dot ${selected ? 'green' : ''}`} />
                        <span className="proc-name">{p.name.replace('.exe', '')}</span>
                        <span className="proc-ext">.exe</span>
                        {selected && <span className="proc-check">✓</span>}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="proc-panel-right">
                <div className="proc-panel-title">
                  Apps selecionados
                  <span className="proc-count">{keep.length}</span>
                </div>
                <div className="keep-list">
                  {keep.length === 0 && (
                    <div className="keep-empty">
                      <span>👈</span>
                      <span>Selecione apps ao lado</span>
                    </div>
                  )}
                  {keep.map(n => {
                    const hasPath = !!keepPaths[n]
                    const willOpen = autoOpen[n]
                    return (
                      <div key={n} className="keep-item-v2">
                        <div className="keep-item-top">
                          <span className="proc-dot green" />
                          <span className="keep-name">{n.replace('.exe', '')}</span>
                          <button className="keep-remove" onClick={() => removeKeep(n)}>×</button>
                        </div>
                        <div className="keep-item-bottom">
                          {hasPath ? (
                            <div className="keep-mode-toggle">
                              <button
                                className={`mode-btn ${!willOpen ? 'active' : ''}`}
                                onClick={() => setAutoOpen(prev => ({ ...prev, [n]: false }))}
                                title="Só impede que o app seja fechado"
                              >
                                🔒 Só manter
                              </button>
                              <button
                                className={`mode-btn ${willOpen ? 'active' : ''}`}
                                onClick={() => setAutoOpen(prev => ({ ...prev, [n]: true }))}
                                title="Abre o app se estiver fechado"
                              >
                                🚀 Abrir se fechado
                              </button>
                            </div>
                          ) : (
                            <span className="keep-no-path">⚠️ Só manter (caminho não encontrado)</span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'config' && (
          <div className="modal-body">
            <div className="field">
              <label>Nome da Rotina</label>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Ex: Rotina de Jogos" />
            </div>
            <div className="field">
              <label>Descrição</label>
              <input value={description} onChange={e => setDescription(e.target.value)} placeholder="Ex: Fecha tudo exceto jogos" />
            </div>
            <div className="field">
              <label>Apelidos de voz</label>
              <p className="modal-hint">
                A ativação por voz responde <strong>somente a estes apelidos</strong>. Funciona melhor com palavras comuns em português.
                Clique em <strong>🎤 Treinar</strong> e fale o apelido para o sistema aprender a <strong>sua pronúncia</strong> (aparece uma tag verde) — fica mais exato e evita ativar por palavras parecidas.
              </p>
              <div className="process-input">
                <input
                  value={aliasInput}
                  onChange={e => setAliasInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addAlias()}
                  placeholder="Ex: modo game / game mode"
                />
                <button onClick={addAlias}>Adicionar</button>
              </div>
              <div className="alias-list">
                {aliases.length === 0 && <span className="muted-text">Nenhum apelido</span>}
                {aliases.map((a, i) => (
                  <div key={i} className="alias-item">
                    <div className="alias-top">
                      <span className="alias-phrase">🗣️ {a.phrase || <em>(só por treino)</em>}</span>
                      <button
                        className={`alias-train ${training?.index === i ? 'active' : ''}`}
                        onClick={() => trainAlias(i)}
                        disabled={!!training}
                      >
                        {training?.index === i ? '● ' + training.status : '🎤 Treinar'}
                      </button>
                      <button className="alias-remove" onClick={() => removeAlias(i)}>×</button>
                    </div>
                    {a.samples.length > 0 && (
                      <div className="alias-samples">
                        {a.samples.map(s => (
                          <span key={s} className="sample-tag">
                            {s}
                            <button onClick={() => removeSample(i, s)}>×</button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Ícone</label>
              <div className="icon-picker">
                {ICONS.map(ic => (
                  <button key={ic} className={`icon-btn ${icon === ic ? 'active' : ''}`} onClick={() => setIcon(ic)}>{ic}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Cor</label>
              <div className="color-picker">
                {COLORS.map(c => (
                  <button key={c} className={`color-btn ${color === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setColor(c)} />
                ))}
              </div>
            </div>
            <div className="field">
              <label>Opções extras</label>
              <label className="toggle-row" onClick={() => setCloseExplorer(v => !v)}>
                <div className={`toggle ${closeExplorer ? 'on' : ''}`}>
                  <div className="toggle-thumb" />
                </div>
                <div>
                  <div className="toggle-label">Fechar janelas do Explorador de Arquivos</div>
                  <div className="toggle-desc">Fecha as pastas abertas mas mantém a área de trabalho e barra de tarefas</div>
                </div>
              </label>
            </div>
          </div>
        )}

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" onClick={handleSave} style={{ background: color }}>
            Salvar Rotina
          </button>
        </div>
      </div>
    </div>
  )
}
