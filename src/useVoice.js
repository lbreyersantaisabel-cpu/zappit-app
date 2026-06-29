import { useRef, useState, useEffect, useCallback, useMemo } from 'react'
import { createModel } from 'vosk-browser'

// Remove acentos e normaliza para comparação
function normalize(str) {
  return str.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()
}

// Distância de edição (Levenshtein) para tolerar variações de pronúncia/sotaque
function levenshtein(a, b) {
  const m = a.length, n = b.length
  if (!m) return n
  if (!n) return m
  const dp = new Array(n + 1)
  for (let j = 0; j <= n; j++) dp[j] = j
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(
        dp[j] + 1,
        dp[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
      prev = tmp
    }
  }
  return dp[n]
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Verifica se o texto reconhecido casa com um apelido (exato, contém ou aproximado)
function phraseMatches(norm, term) {
  if (!term) return false
  // contém o apelido como sequência de palavras
  if (new RegExp(`(^|\\s)${escapeRe(term)}(\\s|$)`).test(norm)) return true
  // aproximado: compara o apelido com janelas de palavras do texto
  const termWords = term.split(' ')
  const words = norm.split(' ')
  const tol = Math.max(1, Math.round(term.length * 0.3))
  for (let i = 0; i + termWords.length <= words.length; i++) {
    const window = words.slice(i, i + termWords.length).join(' ')
    if (levenshtein(window, term) <= tol) return true
  }
  // também tenta o texto inteiro contra o apelido
  return levenshtein(norm, term) <= tol
}

export function useVoice({ routines, onActivate }) {
  const [status, setStatus] = useState('idle') // idle | loading | listening | error
  const [heard, setHeard] = useState('')
  const [error, setError] = useState(null)

  const modelRef = useRef(null)
  const recognizerRef = useRef(null)
  const audioCtxRef = useRef(null)
  const streamRef = useRef(null)
  const processorRef = useRef(null)
  const sourceRef = useRef(null)
  const routinesRef = useRef(routines)
  const lastFireRef = useRef(0)

  useEffect(() => { routinesRef.current = routines }, [routines])

  // Chave que muda sempre que os apelidos mudam (para reconstruir a gramática)
  const aliasesKey = useMemo(() =>
    routines.flatMap(r => (r.aliases || []).map(normalize)).filter(Boolean).sort().join('|')
  , [routines])

  // Tenta casar o texto reconhecido com uma rotina (somente apelidos)
  const tryMatch = useCallback((text) => {
    const norm = normalize(text)
    if (!norm || norm === '[unk]') return

    for (const r of routinesRef.current) {
      const terms = (r.aliases || []).map(normalize).filter(Boolean)
      if (terms.some(t => phraseMatches(norm, t))) {
        const now = Date.now()
        if (now - lastFireRef.current < 3000) return // evita disparo duplo
        lastFireRef.current = now
        onActivate(r)
        return
      }
    }
  }, [onActivate])

  // Cria o reconhecedor com gramática restrita aos apelidos (melhora muito a precisão)
  const buildRecognizer = useCallback(() => {
    const model = modelRef.current
    const audioCtx = audioCtxRef.current
    if (!model || !audioCtx) return

    const phrases = [...new Set(
      routinesRef.current.flatMap(r => (r.aliases || []).map(normalize)).filter(Boolean)
    )]

    let rec
    try {
      rec = phrases.length
        ? new model.KaldiRecognizer(audioCtx.sampleRate, JSON.stringify([...phrases, '[unk]']))
        : new model.KaldiRecognizer(audioCtx.sampleRate)
    } catch {
      // Algum apelido fora do vocabulário do modelo — usa reconhecedor livre
      rec = new model.KaldiRecognizer(audioCtx.sampleRate)
    }
    rec.setWords(true)
    rec.on('result', (msg) => {
      const text = msg.result?.text || ''
      if (text) { setHeard(text); tryMatch(text) }
    })
    rec.on('partialresult', (msg) => {
      const partial = msg.result?.partial || ''
      if (partial) setHeard(partial)
    })

    const old = recognizerRef.current
    recognizerRef.current = rec
    try { old && old.remove && old.remove() } catch {}
  }, [tryMatch])

  const stop = useCallback(() => {
    try { processorRef.current && processorRef.current.disconnect() } catch {}
    try { sourceRef.current && sourceRef.current.disconnect() } catch {}
    try { streamRef.current && streamRef.current.getTracks().forEach(t => t.stop()) } catch {}
    try { audioCtxRef.current && audioCtxRef.current.close() } catch {}
    try { recognizerRef.current && recognizerRef.current.remove && recognizerRef.current.remove() } catch {}
    processorRef.current = null
    sourceRef.current = null
    streamRef.current = null
    audioCtxRef.current = null
    recognizerRef.current = null
    setStatus('idle')
    setHeard('')
  }, [])

  const start = useCallback(async () => {
    try {
      setError(null)
      setStatus('loading')

      if (!modelRef.current) {
        const url = new URL('model.tar.gz', document.baseURI).href
        modelRef.current = await createModel(url)
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      })
      streamRef.current = stream

      const audioCtx = new AudioContext()
      audioCtxRef.current = audioCtx
      if (audioCtx.state === 'suspended') {
        try { await audioCtx.resume() } catch {}
      }

      buildRecognizer()

      const source = audioCtx.createMediaStreamSource(stream)
      sourceRef.current = source
      const processor = audioCtx.createScriptProcessor(4096, 1, 1)
      processorRef.current = processor
      processor.onaudioprocess = (event) => {
        try { recognizerRef.current && recognizerRef.current.acceptWaveform(event.inputBuffer) } catch {}
      }
      source.connect(processor)
      processor.connect(audioCtx.destination)

      setStatus('listening')
    } catch (e) {
      setError(e.message || 'Erro ao iniciar o microfone')
      setStatus('error')
      stop()
    }
  }, [buildRecognizer, stop])

  const toggle = useCallback(() => {
    if (status === 'listening' || status === 'loading') stop()
    else start()
  }, [status, start, stop])

  // Reconstrói a gramática quando os apelidos mudam (se já estiver ouvindo)
  useEffect(() => {
    if (recognizerRef.current) buildRecognizer()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aliasesKey])

  // Inicia a escuta automaticamente ao abrir o app; encerra ao fechar
  useEffect(() => {
    start()
    return () => stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { status, heard, error, toggle }
}
