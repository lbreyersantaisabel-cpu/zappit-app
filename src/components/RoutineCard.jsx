export default function RoutineCard({ routine, onApply, onEdit, onDelete, loading }) {
  return (
    <div className="card" style={{ '--card-color': routine.color }}>
      <div className="card-header">
        <span className="card-icon">{routine.icon}</span>
        <div className="card-actions">
          <button className="btn-icon" onClick={onEdit} title="Editar">✏️</button>
          <button className="btn-icon danger" onClick={onDelete} title="Excluir">🗑️</button>
        </div>
      </div>
      <h3 className="card-name">{routine.name}</h3>
      <p className="card-desc">{routine.description}</p>
      <div className="card-tags">
        {routine.keep.slice(0, 3).map(p => (
          <span key={p} className="tag">{p.replace('.exe', '')}</span>
        ))}
        {routine.keep.length > 3 && (
          <span className="tag muted">+{routine.keep.length - 3}</span>
        )}
      </div>
      <button
        className="btn-apply"
        onClick={onApply}
        disabled={loading}
      >
        {loading ? '⏳ Aplicando...' : '▶ Ativar Rotina'}
      </button>
    </div>
  )
}
