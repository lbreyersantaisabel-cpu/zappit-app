import { useRef, useState, useEffect, useCallback, useMemo } from 'react'
import { getModel, normalize, parseAliases, aliasTargets } from './voiceModel'

// Distância de edição para tolerar pequenas variações
function levenshtein(a, b) {
  const m = a.length, n = b.length
  if (!m) return n
  if (!n) return m
  const dp = new Array(n + 1)
  for (let j = 0; j <= n; j++) dp[j] = j
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]; dp[0] = i
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return dp[n]
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Casamento: exato por palavras, com tolerância proporcional (mas contida)
function phraseMatches(norm, target) {
  if (!target) return false
  if (new RegExp(`(^|\\s)${escapeRe(target)}(\\s|$)`).test(norm)) return true
  const tol = target.length <= 3 ? 0 : target.length <= 6 ? 1 : 2
  if (tol === 0) return false
  const tw = target.split(' '), ws = norm.split(' ')
  for (let i = 0; i + tw.length <= ws.length; i++) {
    if (levenshtein(ws.slice(i, i + tw.length).join(' '), target) <= tol) return true
  }
  return levenshtein(norm, target) <= tol
}

export function useVoice({ routines, onActivate, paused }) {
  const [status, setStatus] = useState('idle') // idle | loading | listening | error
  const [heard, setHeard] = useState('')
  const [error, setError] = useState(null)

  const recognizerRef = useRef(null)
  const audioCtxRef = useRef(null)
  const streamRef = useRef(null)
  const processorRef = useRef(null)
  const sourceRef = useRef(null)
  const routinesRef = useRef(routines)
  const pausedRef = useRef(paused)
  const lastFireRef = useRef(0)

  useEffect(() => { routinesRef.current = routines }, [routines])
  useEffect(() => { pausedRef.current = paused }, [paused])

  const grammarKey = useMemo(() =>
    routines.filter(r => r.enabled !== false)
      .flatMap(r => parseAliases(r).flatMap(aliasTargets)).sort().join('|')
  , [routines])

  const tryMatch = useCallback((text) => {
    if (pausedRef.current) return
    const norm = normalize(text)
    if (!norm || norm === '[unk]') return
    for (const r of routinesRef.current) {
      if (r.enabled === false) continue
      const targets = parseAliases(r).flatMap(aliasTargets)
      if (targets.some(t => phraseMatches(norm, t))) {
        const now = Date.now()
        if (now - lastFireRef.current < 3000) return
        lastFireRef.current = now
        onActivate(r)
        return
      }
    }
  }, [onActivate])

  // Cria o reconhecedor com gramática restrita aos apelidos/treinos (melhora a precisão).
  // Se algum termo estiver fora do vocabulário (ex: inglês digitado), cai p/ gramática segura.
  const buildRecognizer = useCallback(async () => {
    const model = await getModel()
    const audioCtx = audioCtxRef.current
    if (!audioCtx) return

    const active = routinesRef.current.filter(r => r.enabled !== false)
    const aliases = active.flatMap(parseAliases)
    const sampleTargets = [...new Set(aliases.flatMap(a => (a.samples || []).map(normalize)).filter(Boolean))]
    const typedTargets = [...new Set(aliases.map(a => normalize(a.phrase)).filter(Boolean))]
    const allTargets = [...new Set([...sampleTargets, ...typedTargets])]

    const make = (phrases) =>
      phrases.length
        ? new model.KaldiRecognizer(audioCtx.sampleRate, JSON.stringify([...phrases, '[unk]']))
        : new model.KaldiRecognizer(audioCtx.sampleRate)

    let rec
    try { rec = make(allTargets) }
    catch {
      try { rec = make(sampleTargets) }
      catch { rec = new model.KaldiRecognizer(audioCtx.sampleRate) }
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
    try { recognizerRef.current && recognizerRef.current.remove && recognizerRef.current.remove() } catch {}
    try { audioCtxRef.current && audioCtxRef.current.close() } catch {}
    processorRef.current = null
    sourceRef.current = null
    streamRef.current = null
    recognizerRef.current = null
    audioCtxRef.current = null
    setStatus('idle')
    setHeard('')
  }, [])

  const start = useCallback(async () => {
    try {
      setError(null)
      setStatus('loading')
      await getModel()

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        video: false,
      })
      streamRef.current = stream

      const audioCtx = new AudioContext()
      audioCtxRef.current = audioCtx
      if (audioCtx.state === 'suspended') { try { await audioCtx.resume() } catch {} }

      await buildRecognizer()

      const source = audioCtx.createMediaStreamSource(stream)
      sourceRef.current = source
      const processor = audioCtx.createScriptProcessor(4096, 1, 1)
      processorRef.current = processor
      processor.onaudioprocess = (event) => {
        if (pausedRef.current) return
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

  // Reconstrói a gramática quando apelidos/treinos/pausas mudam
  useEffect(() => {
    if (recognizerRef.current) buildRecognizer()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grammarKey])

  // Inicia automaticamente ao abrir; encerra ao fechar
  useEffect(() => {
    start()
    return () => stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { status, heard, error, toggle }
}
