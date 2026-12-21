export interface AiVoicePreset {
  id: string
  label: string
  accent: string
  lang: string
  rate: number
  pitch: number
  preferredNames: string[]
}

export const AI_VOICE_PRESETS: AiVoicePreset[] = [
  {
    id: 'preset_us_aria',
    label: 'Aria — US Natural (Female)',
    accent: 'US',
    lang: 'en-US',
    rate: 1.0,
    pitch: 1.03,
    preferredNames: ['Aria', 'Jenny', 'Samantha', 'Google US English', 'Zira'],
  },
  {
    id: 'preset_us_guy',
    label: 'Guy — US Conversational (Male)',
    accent: 'US',
    lang: 'en-US',
    rate: 0.98,
    pitch: 0.94,
    preferredNames: ['Guy', 'Andrew', 'Christopher', 'David', 'Alex', 'Google US English'],
  },
  {
    id: 'preset_uk_sonia',
    label: 'Sonia — British Warm (Female)',
    accent: 'UK',
    lang: 'en-GB',
    rate: 0.98,
    pitch: 1.04,
    preferredNames: ['Sonia', 'Libby', 'Google UK English Female', 'Martha', 'Hazel'],
  },
  {
    id: 'preset_uk_ryan',
    label: 'Ryan — British Examiner (Male)',
    accent: 'UK',
    lang: 'en-GB',
    rate: 0.95,
    pitch: 0.94,
    preferredNames: ['Ryan', 'George', 'Daniel', 'Google UK English Male'],
  },
  {
    id: 'preset_au_natasha',
    label: 'Natasha — Australian Friendly',
    accent: 'AU',
    lang: 'en-AU',
    rate: 1.0,
    pitch: 1.02,
    preferredNames: ['Natasha', 'Karen', 'Catherine', 'William'],
  },
  {
    id: 'preset_us_slow',
    label: 'Clear Coach — Slow & Gentle (US)',
    accent: 'US',
    lang: 'en-US',
    rate: 0.85,
    pitch: 1.0,
    preferredNames: ['Jenny', 'Aria', 'Samantha', 'Google US English'],
  },
]

const STORAGE_KEY = 'linguaflow_speaking_ai_voice'

export function getSavedVoiceSelection(): string {
  if (typeof window === 'undefined') return AI_VOICE_PRESETS[0].id
  try {
    return window.localStorage.getItem(STORAGE_KEY) || AI_VOICE_PRESETS[0].id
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
      // Prioritize Natural / Online / Google voices first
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

  // Direct system voice selected (`sys::VoiceName`)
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

  // Preset voice selected
  const preset = AI_VOICE_PRESETS.find((p) => p.id === selectionId) || AI_VOICE_PRESETS[0]
  utterance.lang = preset.lang
  utterance.rate = Math.min(1.5, Math.max(0.7, baseRate * preset.rate))
  utterance.pitch = preset.pitch

  // Try matching preferred voice names first, then accent lang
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
