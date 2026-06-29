import { useState, useEffect } from 'react'

export default function Sidebar({ routines, onNew }) {
  const [autoLaunch, setAutoLaunch] = useState(false)

  useEffect(() => {
    if (window.electronAPI?.getAutoLaunch) {
      window.electronAPI.getAutoLaunch().then(setAutoLaunch)
    }
  }, [])

  async function toggleAutoLaunch() {
    if (!window.electronAPI?.setAutoLaunch) return
    const result = await window.electronAPI.setAutoLaunch(!autoLaunch)
    setAutoLaunch(result)
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-section">
        <span className="sidebar-label">ROTINAS</span>
        {routines.map(r => (
          <div key={r.id} className="sidebar-item">
            <span className="sidebar-item-icon">{r.icon}</span>
            <span>{r.name}</span>
          </div>
        ))}
        <button className="sidebar-new" onClick={onNew}>+ Nova</button>
      </div>

      <div className="sidebar-bottom">
        <label className="startup-row" onClick={toggleAutoLaunch}>
          <div className={`toggle ${autoLaunch ? 'on' : ''}`}>
            <div className="toggle-thumb" />
          </div>
          <span className="startup-label">Iniciar com o Windows</span>
        </label>
        <div className="sidebar-footer">
          <span>v1.0.0</span>
        </div>
      </div>
    </aside>
  )
}
