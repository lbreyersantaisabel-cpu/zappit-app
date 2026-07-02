import { useVoice } from '../useVoice'

export default function VoiceControl({ routines, onActivate, paused }) {
  const { status, heard, error, toggle } = useVoice({ routines, onActivate, paused })

  const listening = status === 'listening'
  const loading = status === 'loading'

  return (
    <div className="voice">
      <button
        className={`voice-btn ${listening ? 'on' : ''} ${loading ? 'loading' : ''}`}
        onClick={toggle}
        title={listening ? 'Parar de ouvir' : 'Ativar rotinas por voz'}
      >
        <span className="voice-icon">{loading ? '⏳' : listening ? '🎙️' : '🎤'}</span>
        <span className="voice-label">
          {loading ? 'Carregando...' : listening ? 'Ouvindo' : 'Voz'}
        </span>
        {listening && <span className="voice-pulse" />}
      </button>

      {listening && (
        <div className="voice-status">
          <span className="voice-heard">{heard || 'Diga um apelido de rotina...'}</span>
        </div>
      )}
      {error && <div className="voice-error">⚠️ {error}</div>}
    </div>
  )
}
