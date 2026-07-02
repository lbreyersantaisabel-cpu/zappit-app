import { createModel } from 'vosk-browser'

// Remove acentos e pontuação, normaliza para comparação
export function normalize(str) {
  return String(str || '').toLowerCase().normalize('NFD')
    .replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ').trim()
}

// Normaliza apelidos (string antiga ou objeto { phrase, samples })
export function parseAliases(routine) {
  return (routine?.aliases || []).map(a =>
    typeof a === 'string'
      ? { phrase: a, samples: [] }
      : { phrase: a?.phrase || '', samples: Array.isArray(a?.samples) ? a.samples : [] }
  ).filter(a => a.phrase || a.samples.length)
}

// Frases que devem disparar por voz: o texto digitado E as pronúncias treinadas
export function aliasTargets(alias) {
  const out = []
  const p = normalize(alias.phrase)
  if (p) out.push(p)
  for (const s of (alias.samples || [])) { const n = normalize(s); if (n) out.push(n) }
  return [...new Set(out)]
}

// Carrega o modelo Vosk uma única vez (compartilhado)
let modelPromise = null
export function getModel() {
  if (!modelPromise) {
    const url = new URL('model.tar.gz', document.baseURI).href
    modelPromise = createModel(url)
  }
  return modelPromise
}

// Grava a voz do usuário e devolve o que o Vosk entendeu (treino de apelidos)
export async function capturePhrase({ onPartial, seconds = 3.2 } = {}) {
  const model = await getModel()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    video: false,
  })
  const audioCtx = new AudioContext()
  if (audioCtx.state === 'suspended') { try { await audioCtx.resume() } catch {} }

  const rec = new model.KaldiRecognizer(audioCtx.sampleRate)
  rec.setWords(true)
  let finalText = ''
  let lastPartial = ''
  rec.on('result', (m) => { const t = m.result?.text; if (t) finalText = (finalText + ' ' + t).trim() })
  rec.on('partialresult', (m) => {
    const p = m.result?.partial
    if (p) { lastPartial = p; onPartial?.(p) }
  })

  const source = audioCtx.createMediaStreamSource(stream)
  const proc = audioCtx.createScriptProcessor(4096, 1, 1)
  proc.onaudioprocess = (e) => { try { rec.acceptWaveform(e.inputBuffer) } catch {} }
  source.connect(proc)
  proc.connect(audioCtx.destination)

  await new Promise(r => setTimeout(r, seconds * 1000))

  try { proc.disconnect() } catch {}
  try { source.disconnect() } catch {}
  try { stream.getTracks().forEach(t => t.stop()) } catch {}
  try { rec.remove && rec.remove() } catch {}
  try { audioCtx.close() } catch {}

  return normalize(finalText || lastPartial)
}
