export default function TitleBar() {
  const isElectron = !!window.electronAPI

  return (
    <div className="titlebar">
      <div className="titlebar-drag">
        <span className="titlebar-icon">⚡</span>
        <span className="titlebar-title">Zappit</span>
      </div>
      {isElectron && (
        <div className="titlebar-controls">
          <button onClick={() => window.electronAPI.minimize()} title="Minimizar">─</button>
          <button onClick={() => window.electronAPI.maximize()} title="Maximizar">□</button>
          <button onClick={() => window.electronAPI.close()} className="close" title="Fechar">✕</button>
        </div>
      )}
    </div>
  )
}
