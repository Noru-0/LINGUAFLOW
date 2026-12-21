export interface AiVoicePreset {
  id: string
  label: string
  accent: string
  lang: string
  rate: number
  pitch: number
  geminiVoice: string
  styleInstruction: string
  preferredNames: string[]
}

export const AI_VOICE_PRESETS: AiVoicePreset[] = [
  {
    id: 'neural_zephyr',
    label: 'Zephyr — Natural Warm Tutor (HD Female)',
    accent: 'US',
    lang: 'en-US',
    rate: 1.0,
    pitch: 1.0,
    geminiVoice: 'Zephyr',
    styleInstruction:
      'Speak like a warm, encouraging native American English tutor. Use natural conversational intonation, clear word stress, smooth connected speech (word linking), and gentle pauses at punctuation.',
    preferredNames: ['Aria', 'Jenny', 'Samantha', 'Google US English'],
  },
  {
    id: 'neural_aoede',
    label: 'Aoede — Expressive Storytelling (HD Female)',
    accent: 'US',
    lang: 'en-US',
    rate: 1.0,
    pitch: 1.0,
    geminiVoice: 'Aoede',
    styleInstruction:
      'Speak with lively, expressive natural English prosody, rising and falling intonation, natural contractions and linking between words, and conversational rhythm.',
    preferredNames: ['Jenny', 'Aria', 'Samantha', 'Google US English'],
  },
  {
    id: 'neural_puck',
    label: 'Puck — Friendly Partner (HD Male)',
    accent: 'US',
    lang: 'en-US',
    rate: 1.0,
    pitch: 1.0,
    geminiVoice: 'Puck',
    styleInstruction:
      'Speak like a friendly, upbeat native English conversation partner. Use relaxed natural rhythm, connected speech, expressive emphasis on key ideas, and natural brief pauses.',
    preferredNames: ['Guy', 'Andrew', 'Christopher', 'David', 'Google US English'],
  },
  {
    id: 'neural_kore',
    label: 'Kore — Poised IELTS Examiner (HD Female)',
    accent: 'UK',
    lang: 'en-GB',
    rate: 0.98,
    pitch: 1.0,
    geminiVoice: 'Kore',
    styleInstruction:
      'Speak with clear, articulate British-leaning IELTS examiner delivery: composed, natural intonation, crisp stress on key words, smooth phrasing, and measured pauses between questions.',
    preferredNames: ['Sonia', 'Libby', 'Google UK English Female', 'Hazel'],
  },
  {
    id: 'neural_charon',
    label: 'Charon — Calm Patient Coach (HD Male)',
    accent: 'UK',
    lang: 'en-GB',
    rate: 0.95,
    pitch: 1.0,
    geminiVoice: 'Charon',
    styleInstruction:
      'Speak in a calm, reassuring, well-paced English tutor voice with warm intonation, natural word linking, clear articulation, and unhurried pauses so learners can follow effortlessly.',
    preferredNames: ['Ryan', 'George', 'Daniel', 'Google UK English Male'],
  },
  {
    id: 'neural_fenrir',
    label: 'Fenrir — Articulate Debate Host (HD Male)',
    accent: 'US',
    lang: 'en-US',
    rate: 1.0,
    pitch: 1.0,
    geminiVoice: 'Fenrir',
    styleInstruction:
      'Speak with confident, articulate podcast-host English: dynamic stress for contrast and emphasis, smooth connected speech, and thoughtful pauses before key questions.',
    preferredNames: ['Guy', 'Ryan', 'David', 'Google UK English Male'],
  },
  {
    id: 'neural_leda',
    label: 'Leda — Clear & Slow Coach (HD Female)',
    accent: 'US',
    lang: 'en-US',
    rate: 0.88,
    pitch: 1.0,
    geminiVoice: 'Leda',
    styleInstruction:
      'Speak clearly at a slightly slower, learner-friendly natural pace. Keep authentic English intonation and gentle linking without sounding robotic, with clear pauses between clauses.',
    preferredNames: ['Jenny', 'Aria', 'Samantha', 'Google US English'],
  },
]

const STORAGE_KEY = 'linguaflow_speaking_ai_voice'

let activeAudioEl: HTMLAudioElement | null = null
let activeAudioUrl: string | null = null
let activeAbortController: AbortController | null = null

export function stopAiVoice(): void {
  if (activeAbortController) {
    activeAbortController.abort()
    activeAbortController = null
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause()
      activeAudioEl.src = ''
    } catch {}
    activeAudioEl = null
  }
  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl)
    } catch {}
    activeAudioUrl = null
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel()
    } catch {}
  }
}

export function getSavedVoiceSelection(): string {
  if (typeof window === 'undefined') return AI_VOICE_PRESETS[0].id
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (!saved) return AI_VOICE_PRESETS[0].id
    if (saved.startsWith('sys::') || AI_VOICE_PRESETS.some((p) => p.id === saved)) {
      return saved
    }
    return AI_VOICE_PRESETS[0].id
  } catch {
    return AI_VOICE_PRESETS[0].id
  }
}

export function saveVoiceSelection(voiceId: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, voiceId)
  } catch {}
}

export function getEnglishSystemVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return []
  const voices = window.speechSynthesis.getVoices() || []
  return voices
    .filter((v) => v.lang.toLowerCase().startsWith('en'))
    .sort((a, b) => {
      const score = (v: SpeechSynthesisVoice) =>
        (v.name.includes('Natural') || v.name.includes('Online') ? 3 : 0) +
        (v.name.includes('Google') ? 2 : 0)
      const diff = score(b) - score(a)
      return diff !== 0 ? diff : a.name.localeCompare(b.name)
    })
}

export function configureUtteranceWithVoice(
  utterance: SpeechSynthesisUtterance,
  selectionId: string,
  baseRate: number = 1.0
): void {
  const voices = getEnglishSystemVoices()

  if (selectionId.startsWith('sys::')) {
    const exactName = selectionId.slice(5)
    const match = voices.find((v) => v.name === exactName)
    if (match) {
      utterance.voice = match
      utterance.lang = match.lang
      utterance.rate = baseRate
      utterance.pitch = 1.0
      return
    }
  }

  const preset = AI_VOICE_PRESETS.find((p) => p.id === selectionId) || AI_VOICE_PRESETS[0]
  utterance.lang = preset.lang
  utterance.rate = Math.min(1.5, Math.max(0.7, baseRate * preset.rate))
  utterance.pitch = preset.pitch

  for (const nameHint of preset.preferredNames) {
    const found = voices.find((v) =>
      v.name.toLowerCase().includes(nameHint.toLowerCase())
    )
    if (found) {
      utterance.voice = found
      return
    }
  }

  const langMatch = voices.find((v) =>
    v.lang.toLowerCase().startsWith(preset.lang.toLowerCase())
  )
  if (langMatch) {
    utterance.voice = langMatch
  } else if (voices[0]) {
    utterance.voice = voices[0]
  }
}

function speakWithBrowserFallback(
  text: string,
  selectionId: string,
  baseRate: number,
  callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: () => void }
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    callbacks?.onError?.()
    return
  }
  try {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    configureUtteranceWithVoice(utterance, selectionId, baseRate)
    utterance.onstart = () => callbacks?.onStart?.()
    utterance.onend = () => callbacks?.onEnd?.()
    utterance.onerror = () => callbacks?.onError?.()
    window.speechSynthesis.speak(utterance)
  } catch {
    callbacks?.onError?.()
  }
}

/**
 * Plays natural, expressive AI speech:
 * - For HD Neural presets: synthesizes via server-side Gemini 2.5 Flash TTS
 *   (authentic intonation, word stress, connected speech, and natural pauses).
 * - Automatically falls back to browser speechSynthesis if offline/unavailable
 *   or if the user explicitly chose a local system voice (`sys::`).
 */
export async function playAiVoice(
  text: string,
  selectionId: string,
  baseRate: number = 1.0,
  callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: () => void }
): Promise<void> {
  stopAiVoice()

  const trimmed = text.trim()
  if (!trimmed) return

  // Explicit browser system voice selected
  if (selectionId.startsWith('sys::')) {
    speakWithBrowserFallback(trimmed, selectionId, baseRate, callbacks)
    return
  }

  const preset = AI_VOICE_PRESETS.find((p) => p.id === selectionId) || AI_VOICE_PRESETS[0]
  const controller = new AbortController()
  activeAbortController = controller

  try {
    const res = await fetch('/api/speaking/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: trimmed,
        voiceName: preset.geminiVoice,
        styleInstruction: preset.styleInstruction,
      }),
      signal: controller.signal,
    })

    if (!res.ok) {
      throw new Error(`Neural TTS HTTP ${res.status}`)
    }

    const blob = await res.blob()
    if (controller.signal.aborted) return

    const url = URL.createObjectURL(blob)
    activeAudioUrl = url
    const audio = new Audio(url)
    audio.playbackRate = Math.min(1.4, Math.max(0.75, baseRate * preset.rate))
    activeAudioEl = audio

    audio.onplay = () => callbacks?.onStart?.()
    audio.onended = () => {
      if (activeAudioUrl === url) {
        URL.revokeObjectURL(url)
        activeAudioUrl = null
        activeAudioEl = null
      }
      callbacks?.onEnd?.()
    }
    audio.onerror = () => {
      if (activeAudioUrl === url) {
        URL.revokeObjectURL(url)
        activeAudioUrl = null
        activeAudioEl = null
      }
      speakWithBrowserFallback(trimmed, selectionId, baseRate, callbacks)
    }

    await audio.play()
  } catch (err: any) {
    if (err?.name === 'AbortError') return
    // Seamless fallback to browser speech synthesis so learner never loses audio
    speakWithBrowserFallback(trimmed, selectionId, baseRate, callbacks)
  }
}
