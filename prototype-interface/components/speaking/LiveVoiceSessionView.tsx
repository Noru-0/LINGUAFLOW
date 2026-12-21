'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lightbulb,
  Loader2,
  Mic,
  Pause,
  Play,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import type {
  SpeakingSession,
  SpeakingSessionTargetSense,
  SpeakingTurn,
  VoiceConnectionState,
} from '@/lib/speaking/domain/types'
import { getVoiceStateLabel } from '@/lib/speaking/domain/state-machine'
import { convertBlobToWav16k } from './audio-wav'
import { MicrophoneTestPanel } from './MicrophoneTestPanel'
import {
  AI_VOICE_PRESETS,
  getEnglishSystemVoices,
  getSavedVoiceSelection,
  playAiVoice,
  saveVoiceSelection,
  stopAiVoice,
} from './voice-presets'
import { formatDuration, MODE_LABELS, PERSONA_LABELS } from './types'

interface LiveVoiceSessionViewProps {
  session: SpeakingSession | null
  initialTurns: SpeakingTurn[]
  targetSenses: SpeakingSessionTargetSense[]
  showTranscriptDefault: boolean
  onSessionFinalized: (sessionId: string) => void
  onPickTopic: () => void
}

export function LiveVoiceSessionView({
  session,
  initialTurns,
  targetSenses,
  showTranscriptDefault,
  onSessionFinalized,
  onPickTopic,
}: LiveVoiceSessionViewProps) {
  const [turns, setTurns] = useState<SpeakingTurn[]>(initialTurns)
  const [voiceState, setVoiceState] = useState<VoiceConnectionState>('ready')
  const [micPermission, setMicPermission] = useState<'unchecked' | 'granted' | 'denied' | 'unsupported'>('unchecked')
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false)
  const [showTranscript, setShowTranscript] = useState(showTranscriptDefault)
  const [draftText, setDraftText] = useState('')
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const [isHoldingSpace, setIsHoldingSpace] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [liveMicLevel, setLiveMicLevel] = useState(0)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [ttsFailedTurnId, setTtsFailedTurnId] = useState<string | null>(null)
  const [finalizing, setFinalizing] = useState(false)
  const [shouldWrapUp, setShouldWrapUp] = useState(false)

  // Dedicated text-only Hint state (never spoken, never inserted into transcript)
  const [hintText, setHintText] = useState<string | null>(null)
  const [loadingHint, setLoadingHint] = useState(false)
  const [showMicTest, setShowMicTest] = useState(false)
  const [selectedMicDeviceId, setSelectedMicDeviceId] = useState<string>('')
  const [lastRecordingUrl, setLastRecordingUrl] = useState<string | null>(null)
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() => getSavedVoiceSelection())
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([])
  const [isLoadingAudio, setIsLoadingAudio] = useState(false)
  const draftTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const recordingAudioRef = useRef<HTMLAudioElement | null>(null)

  // Load browser speech synthesis English voices (handles async Chrome/Edge voiceschanged)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const syncVoices = () => setSystemVoices(getEnglishSystemVoices())
    syncVoices()
    window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices)
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices)
    }
  }, [])

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const micStreamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const meterRafRef = useRef<number | null>(null)
  const recordStartedAtRef = useRef<number>(0)
  const transcriptEndRef = useRef<HTMLDivElement | null>(null)

  const isHoldingRef = useRef(false)
  const isRecordingRef = useRef(false)
  const voiceStateRef = useRef<VoiceConnectionState>('ready')
  const isPausedRef = useRef(false)
  const finalizingRef = useRef(false)
  const isTranscribingRef = useRef(false)

  useEffect(() => {
    voiceStateRef.current = voiceState
  }, [voiceState])

  useEffect(() => {
    isPausedRef.current = isPaused
  }, [isPaused])

  useEffect(() => {
    finalizingRef.current = finalizing
  }, [finalizing])

  useEffect(() => {
    isTranscribingRef.current = isTranscribing
  }, [isTranscribing])

  // Auto-expand draft textarea to show full text without internal scrollbar
  useEffect(() => {
    const el = draftTextareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(120, el.scrollHeight)}px`
  }, [draftText])

  // Revoke object URL on change/unmount
  useEffect(() => {
    return () => {
      if (lastRecordingUrl) URL.revokeObjectURL(lastRecordingUrl)
    }
  }, [lastRecordingUrl])

  useEffect(() => {
    setTurns(initialTurns)
    setElapsedSeconds(0)
    setIsPaused(false)
    setErrorBanner(null)
    setShouldWrapUp(false)
    setHintText(null)
    setVoiceState('ready')
  }, [session?.id, initialTurns])

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [turns])

  useEffect(() => {
    if (!session || isPaused || voiceState === 'completed') return
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1)
    }, 1000)
    return () => clearInterval(timer)
  }, [session, isPaused, voiceState])

  const releaseMicHardware = useCallback(() => {
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current)
      meterRafRef.current = null
    }
    setLiveMicLevel(0)

    try {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close()
        audioCtxRef.current = null
      }
    } catch {}

    try {
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((track) => track.stop())
        micStreamRef.current = null
      }
    } catch {}
  }, [])

  const cleanupVoiceResources = useCallback(() => {
    isHoldingRef.current = false
    isRecordingRef.current = false
    setIsHoldingSpace(false)
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.ondataavailable = null
        mediaRecorderRef.current.onstop = null
        mediaRecorderRef.current.stop()
      }
      mediaRecorderRef.current = null
    } catch {}

    releaseMicHardware()
    stopAiVoice()
  }, [releaseMicHardware])

  useEffect(() => {
    return () => {
      cleanupVoiceResources()
    }
  }, [cleanupVoiceResources, session?.id])

  useEffect(() => {
    if (!session) return
    fetch(`/api/speaking/sessions/${session.id}/voice-token`, { method: 'POST' }).catch(() => {})
  }, [session?.id])

  const speakText = useCallback(
    (text: string, turnId?: string, overrideVoiceId?: string) => {
      if (isSpeakerMuted || typeof window === 'undefined') {
        return
      }
      // Pause user's own recording playback if it's playing
      if (recordingAudioRef.current) {
        try {
          recordingAudioRef.current.pause()
        } catch {}
      }
      void playAiVoice(
        text,
        overrideVoiceId || selectedVoiceId,
        session?.voiceConfig?.rate || 1.0,
        {
          onLoading: () => setIsLoadingAudio(true),
          onStart: () => {
            setIsLoadingAudio(false)
            setVoiceState('ai_speaking')
          },
          onEnd: () => {
            setIsLoadingAudio(false)
            setTtsFailedTurnId(null)
            setVoiceState((prev) => (prev === 'ai_speaking' ? 'ready' : prev))
          },
          onError: () => {
            setIsLoadingAudio(false)
            if (turnId) setTtsFailedTurnId(turnId)
            setVoiceState('ready')
          },
        }
      )
    },
    [isSpeakerMuted, selectedVoiceId, session?.voiceConfig?.rate]
  )

  const spokenOpeningRef = useRef<string | null>(null)
  useEffect(() => {
    if (!session || initialTurns.length === 0) return
    const firstAi = initialTurns.find((t) => t.speaker === 'ai')
    if (firstAi && spokenOpeningRef.current !== firstAi.id) {
      spokenOpeningRef.current = firstAi.id
      speakText(firstAi.transcriptText, firstAi.id)
    }
  }, [session, initialTurns, speakText])

  const transcribeRecordedBlob = useCallback(
    async (rawBlob: Blob) => {
      if (!session) return
      setIsTranscribing(true)
      setVoiceState('processing')
      setErrorBanner(null)

      try {
        let uploadBlob = rawBlob
        let fileName = 'recording.wav'

        // Convert to clean, loudness-boosted 16kHz mono PCM WAV + verify actual speech energy
        try {
          const { wavBlob, rms } = await convertBlobToWav16k(rawBlob)
          if (rms < 0.002) {
            setErrorBanner(
              'Âm lượng micro quá nhỏ hoặc bị im lặng. Hãy kiểm tra lại thiết bị trong "Test Mic" hoặc nói gần micro hơn.'
            )
            return
          }
          uploadBlob = wavBlob
          fileName = 'recording.wav'
        } catch {
          // Fallback to raw blob if browser cannot decodeAudioData
          fileName = rawBlob.type.includes('mp4') ? 'recording.m4a' : 'recording.webm'
        }

        // Save local preview URL so user can replay what the mic actually captured
        const previewUrl = URL.createObjectURL(uploadBlob)
        setLastRecordingUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev)
          return previewUrl
        })

        const formData = new FormData()
        formData.append('audio', uploadBlob, fileName)

        const res = await fetch(`/api/speaking/sessions/${session.id}/transcribe`, {
          method: 'POST',
          body: formData,
        })
        const data = await res.json()
        if (!res.ok) {
          throw new Error(data?.error?.message || 'Không thể chuyển giọng nói thành văn bản.')
        }

        const text = typeof data.transcriptText === 'string' ? data.transcriptText.trim() : ''
        if (!text) {
          setErrorBanner(
            'Không nghe rõ giọng nói trong đoạn thu vừa rồi. Bạn có thể bấm nghe lại bản thu bên dưới hoặc giữ Space nói lại.'
          )
        } else {
          setDraftText((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text))
        }
      } catch (err: any) {
        setErrorBanner(
          err?.message || 'Lỗi chuyển giọng nói thành văn bản. Bạn có thể thử nói lại hoặc gõ trực tiếp bên dưới.'
        )
      } finally {
        setIsTranscribing(false)
        setVoiceState('ready')
      }
    },
    [session]
  )

  const stopListening = useCallback(() => {
    isHoldingRef.current = false
    setIsHoldingSpace(false)

    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        isRecordingRef.current = false
        releaseMicHardware()
      }
    } else {
      isRecordingRef.current = false
      releaseMicHardware()
      setVoiceState((prev) =>
        prev === 'user_listening' || prev === 'user_speaking' ? 'ready' : prev
      )
    }
  }, [releaseMicHardware])

  const startListening = useCallback(async () => {
    if (
      !session ||
      isPausedRef.current ||
      finalizingRef.current ||
      isTranscribingRef.current ||
      voiceStateRef.current === 'processing' ||
      isRecordingRef.current
    ) {
      return
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported')
      setVoiceState('error')
      setErrorBanner('Trình duyệt không hỗ trợ ghi âm micro. Bạn có thể gõ câu trả lời bên dưới.')
      return
    }

    isHoldingRef.current = true
    setIsHoldingSpace(true)
    setErrorBanner(null)
    setShowMicTest(false)

    try {
      stopAiVoice()

      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
        ...(selectedMicDeviceId ? { deviceId: { exact: selectedMicDeviceId } } : {}),
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints })

      // User released Space while getUserMedia was resolving — abort cleanly
      if (!isHoldingRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }

      micStreamRef.current = stream
      setMicPermission('granted')
      isRecordingRef.current = true
      recordStartedAtRef.current = Date.now()
      setVoiceState('user_listening')

      // Live audio level meter so user immediately sees mic capturing voice
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
        const ctx = new AudioCtx()
        audioCtxRef.current = ctx
        const source = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        source.connect(analyser)
        const data = new Uint8Array(analyser.frequencyBinCount)

        const updateMeter = () => {
          if (!isRecordingRef.current) return
          analyser.getByteTimeDomainData(data)
          let sum = 0
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128
            sum += v * v
          }
          const level = Math.min(100, Math.round(Math.sqrt(sum / data.length) * 320))
          setLiveMicLevel(level)
          if (level >= 10) {
            setVoiceState('user_speaking')
          }
          meterRafRef.current = requestAnimationFrame(updateMeter)
        }
        updateMeter()
      } catch {}

      audioChunksRef.current = []
      const preferredMime =
        typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : ''

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream)

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data)
        }
      }

      recorder.onstop = () => {
        const elapsedMs = Date.now() - recordStartedAtRef.current
        const mimeType = recorder.mimeType || 'audio/webm'
        const blob = new Blob(audioChunksRef.current, { type: mimeType })
        audioChunksRef.current = []
        mediaRecorderRef.current = null
        isRecordingRef.current = false
        releaseMicHardware()

        if (elapsedMs < 300 || blob.size < 400) {
          setVoiceState('ready')
          setErrorBanner('Đoạn thu âm quá ngắn. Hãy giữ phím Space trong suốt lúc bạn nói câu trả lời.')
          return
        }

        void transcribeRecordedBlob(blob)
      }

      mediaRecorderRef.current = recorder
      // Record as one unfragmented container (no timeslice) for clean WAV conversion
      recorder.start()
    } catch (err: any) {
      isHoldingRef.current = false
      isRecordingRef.current = false
      setIsHoldingSpace(false)
      releaseMicHardware()
      if (err?.name === 'NotAllowedError') {
        setMicPermission('denied')
        setVoiceState('error')
        setErrorBanner(
          'Quyền micro bị từ chối. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép Microphone, hoặc gõ bên dưới.'
        )
      } else {
        setVoiceState('error')
        setErrorBanner(`Không thể mở micro (${err?.message || 'error'}). Hãy bấm "Test Mic" để kiểm tra thiết bị.`)
      }
    }
  }, [session, selectedMicDeviceId, releaseMicHardware, transcribeRecordedBlob])

  // Push-to-Talk: Hold Space to speak, release Space to stop & transcribe
  useEffect(() => {
    if (!session) return

    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false
      const tag = target.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      if (isEditableTarget(e.target)) return
      e.preventDefault()
      if (e.repeat) return
      void startListening()
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      if (isEditableTarget(e.target)) return
      e.preventDefault()
      stopListening()
    }

    const handleWindowBlur = () => {
      if (isHoldingRef.current || isRecordingRef.current) stopListening()
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleWindowBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [session, startListening, stopListening])

  const submitAnswer = async (inputMethod: 'voice' | 'text' = 'voice') => {
    if (!session || finalizing || isTranscribing) return
    stopListening()

    const text = draftText.trim()
    if (!text) {
      setErrorBanner('Hãy giữ phím Space để nói hoặc gõ câu trả lời trước khi gửi.')
      return
    }

    setErrorBanner(null)
    setVoiceState('processing')

    try {
      const res = await fetch(`/api/speaking/sessions/${session.id}/turns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'answer',
          transcriptText: text,
          durationSeconds: elapsedSeconds,
          inputMethod,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data?.error?.message || 'Could not reach AI tutor.')
      }

      const appended: SpeakingTurn[] = []
      if (data.userTurn) appended.push(data.userTurn)
      if (data.aiTurn) appended.push(data.aiTurn)
      setTurns((prev) => [...prev, ...appended])
      setDraftText('')
      setHintText(null)

      if (data.shouldWrapUp) {
        setShouldWrapUp(true)
      }

      setVoiceState('ready')
      if (data.aiTurn?.transcriptText) {
        speakText(data.aiTurn.transcriptText, data.aiTurn.id)
      }
    } catch (err: any) {
      setVoiceState('reconnecting')
      setErrorBanner(
        `${err?.message || 'Connection issue.'} Your draft response is preserved — please try sending again.`
      )
      setTimeout(() => setVoiceState('ready'), 1200)
    }
  }

  const handleRequestHint = async () => {
    if (!session || loadingHint || finalizing) return
    setLoadingHint(true)
    setErrorBanner(null)
    try {
      const res = await fetch(`/api/speaking/sessions/${session.id}/turns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'hint',
          durationSeconds: elapsedSeconds,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data?.error?.message || 'Could not load hint.')
      }
      setHintText(data.hintText || 'Start with your opinion, give one reason, and add a short example.')
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not generate hint right now.')
    } finally {
      setLoadingHint(false)
    }
  }

  const handleTogglePause = async () => {
    if (!session) return
    const nextPaused = !isPaused
    setIsPaused(nextPaused)
    if (nextPaused) {
      stopListening()
      stopAiVoice()
      setVoiceState('paused')
    } else {
      setVoiceState('ready')
    }
    fetch(`/api/speaking/sessions/${session.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: nextPaused ? 'paused' : 'active',
        durationSeconds: elapsedSeconds,
      }),
    }).catch(() => {})
  }

  const handleFinalizeSession = async () => {
    if (!session || finalizing) return
    stopListening()
    cleanupVoiceResources()
    setFinalizing(true)
    setVoiceState('processing')
    setErrorBanner(null)

    try {
      const res = await fetch(`/api/speaking/sessions/${session.id}/finalize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ durationSeconds: elapsedSeconds }),
      })
      if (!res.ok) {
        throw new Error('Could not finalize session.')
      }
      setVoiceState('completed')
      onSessionFinalized(session.id)
    } catch (err: any) {
      setFinalizing(false)
      setVoiceState('error')
      setErrorBanner(
        err?.message || 'Finalization failed. Your transcript turns are saved — click End & Get Feedback to retry.'
      )
    }
  }

  if (!session) {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-10 text-center shadow-xs">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
          <Mic className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-lg font-extrabold text-[var(--foreground)]">
          No Active Speaking Session
        </h3>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Choose a topic from the library or start today&apos;s recommended practice to begin a live voice conversation.
        </p>
        <button
          type="button"
          onClick={onPickTopic}
          className="mt-5 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90"
        >
          Browse Topics
        </button>
      </div>
    )
  }

  const stateMeta = getVoiceStateLabel(voiceState)
  const isListeningNow = voiceState === 'user_listening' || voiceState === 'user_speaking' || isHoldingSpace
  const lastAiTurn = [...turns].reverse().find((t) => t.speaker === 'ai')
  const userTurnCount = turns.filter((t) => t.speaker === 'user').length

  return (
    <div className="space-y-4">
      {/* Top Session Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-3.5 shadow-xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--primary)]">
            <span>{MODE_LABELS[session.mode]}</span>
            <span>•</span>
            <span>{PERSONA_LABELS[session.persona]?.name || session.persona}</span>
          </div>
          <h3 className="truncate text-base font-extrabold text-[var(--foreground)]">
            {session.topicTitle || 'Speaking Practice'}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-card-secondary)] px-3 py-1 text-xs font-bold text-[var(--foreground)]"
            aria-label="Elapsed session time"
          >
            <Clock className="h-3.5 w-3.5 text-[var(--primary)]" />
            {formatDuration(elapsedSeconds)}
          </span>

          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:opacity-85"
          >
            {showTranscript ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showTranscript ? 'Hide Transcript' : 'Transcript'}
          </button>

          <button
            type="button"
            onClick={handleTogglePause}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:opacity-85"
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {isPaused ? 'Resume' : 'Pause'}
          </button>

          <button
            type="button"
            onClick={handleFinalizeSession}
            disabled={finalizing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--foreground)] px-3.5 py-1.5 text-xs font-bold text-[var(--background)] hover:opacity-90 disabled:opacity-60"
          >
            {finalizing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" />}
            {finalizing ? 'Evaluating...' : 'End & Get Feedback'}
          </button>
        </div>
      </div>

      {/* Main 2-Column Studio Grid (4:6 ratio): Left = Practice Stage + Hint, Right = Conversation Transcript + Vocab */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-10">
        {/* Left Column (40%): Active Practice Stage */}
        <div className="space-y-4 lg:col-span-4">
          <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs">
            {/* Voice Status Strip + AI Voice Selector */}
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex h-2.5 w-2.5 shrink-0 rounded-full ${
                    isListeningNow
                      ? 'bg-rose-500'
                      : isTranscribing || voiceState === 'processing'
                        ? 'bg-amber-500'
                        : voiceState === 'ai_speaking'
                          ? 'bg-indigo-500'
                          : voiceState === 'error'
                            ? 'bg-rose-600'
                            : 'bg-emerald-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-xs font-extrabold uppercase tracking-wide text-[var(--foreground)]">
                  {isListeningNow ? 'Recording' : isTranscribing ? 'Transcribing' : stateMeta.label}
                </span>
                {micPermission === 'granted' && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mic ready
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* AI Voice Picker */}
                <select
                  aria-label="Choose AI tutor voice"
                  value={selectedVoiceId}
                  onChange={(e) => {
                    const nextId = e.target.value
                    setSelectedVoiceId(nextId)
                    saveVoiceSelection(nextId)
                    speakText('Hello! I will be your English speaking tutor today.', undefined, nextId)
                  }}
                  className="max-w-[195px] rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs font-semibold text-[var(--foreground)]"
                >
                  <optgroup label="Neural AI Voices (Expressive HD)">
                    {AI_VOICE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                  {systemVoices.length > 0 && (
                    <optgroup label={`System English Voices (${systemVoices.length})`}>
                      {systemVoices.map((v) => (
                        <option key={v.name} value={`sys::${v.name}`}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>

                <button
                  type="button"
                  onClick={() => {
                    stopListening()
                    setShowMicTest((v) => !v)
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-semibold text-[var(--primary)] hover:opacity-85"
                >
                  <Mic className="h-3.5 w-3.5" /> {showMicTest ? 'Đóng Test Mic' : 'Test Mic'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !isSpeakerMuted
                    setIsSpeakerMuted(next)
                    if (next) stopAiVoice()
                  }}
                  aria-label={isSpeakerMuted ? 'Unmute tutor voice' : 'Mute tutor voice'}
                  title={isSpeakerMuted ? 'Unmute tutor voice' : 'Mute tutor voice'}
                  className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  {isSpeakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Interactive Microphone Test Panel */}
            {showMicTest && (
              <MicrophoneTestPanel
                selectedDeviceId={selectedMicDeviceId}
                onSelectDevice={setSelectedMicDeviceId}
                onClose={() => setShowMicTest(false)}
                onMicVerified={() => {
                  setMicPermission('granted')
                  setErrorBanner(null)
                }}
              />
            )}

            {/* AI Tutor Question Card */}
            {lastAiTurn && (
              <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/[0.06] p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                    <Sparkles className="h-3.5 w-3.5" /> AI Tutor
                  </span>
                  <button
                    type="button"
                    onClick={() => speakText(lastAiTurn.transcriptText, lastAiTurn.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    {isLoadingAudio ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading voice...
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" /> Listen
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-2 text-[15px] font-medium leading-relaxed text-[var(--foreground)]">
                  {lastAiTurn.transcriptText}
                </p>
                {ttsFailedTurnId === lastAiTurn.id && (
                  <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                    Audio playback failed. Read the question above or click Listen again.
                  </p>
                )}
              </div>
            )}

            {shouldWrapUp && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
                <span className="font-semibold">
                  You&apos;ve completed the main prompts ({userTurnCount} turns). Ready for your evidence-based report?
                </span>
                <button
                  type="button"
                  onClick={handleFinalizeSession}
                  disabled={finalizing}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                >
                  View Feedback
                </button>
              </div>
            )}

            {errorBanner && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{errorBanner}</span>
              </div>
            )}

            {/* Push-to-Talk (Hold Space) Pad + Merged Quick Controls */}
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-card-secondary)] px-4 py-5 text-center">
              <button
                type="button"
                disabled={isPaused || isTranscribing || voiceState === 'processing' || finalizing}
                onPointerDown={(e) => {
                  e.preventDefault()
                  void startListening()
                }}
                onPointerUp={() => stopListening()}
                onPointerLeave={() => {
                  if (isHoldingRef.current) stopListening()
                }}
                onPointerCancel={() => stopListening()}
                aria-pressed={isListeningNow}
                aria-label="Hold Space or press and hold to speak"
                className={`group relative flex h-16 w-16 select-none items-center justify-center rounded-full text-white shadow-md transition-all focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--primary)] disabled:opacity-50 ${
                  isListeningNow
                    ? 'scale-105 bg-rose-600 ring-8 ring-rose-500/25'
                    : isTranscribing
                      ? 'bg-amber-500'
                      : 'bg-[var(--primary)] hover:opacity-95'
                }`}
              >
                {isTranscribing ? (
                  <Loader2 className="h-7 w-7 animate-spin" />
                ) : (
                  <Mic className="h-7 w-7" />
                )}
              </button>

              {/* Live volume meter while holding Space */}
              {isListeningNow && (
                <div className="mt-3 h-2 w-48 overflow-hidden rounded-full border border-[var(--border)] bg-[var(--card)]">
                  <div
                    className="h-full bg-rose-500 transition-all duration-75"
                    style={{ width: `${Math.max(8, liveMicLevel)}%` }}
                  />
                </div>
              )}

              <div className="mt-3 text-sm font-bold text-[var(--foreground)]">
                {isListeningNow ? (
                  <span className="text-rose-600 dark:text-rose-400">
                    Đang thu âm... Thả Space để chuyển thành văn bản
                  </span>
                ) : isTranscribing ? (
                  <span className="text-amber-600 dark:text-amber-400">
                    Đang nhận diện giọng nói...
                  </span>
                ) : (
                  <span>
                    Hold{' '}
                    <kbd className="mx-0.5 rounded-md border border-[var(--border)] bg-[var(--card)] px-2 py-0.5 font-mono text-xs font-extrabold text-[var(--foreground)] shadow-2xs">
                      Space
                    </kbd>{' '}
                    (or hold mic) to speak
                  </span>
                )}
              </div>

              {/* Merged Quick Controls Strip */}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--muted)]">
                <span>
                  <kbd className="rounded border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--foreground)]">
                    Space
                  </kbd>{' '}
                  giữ để nói
                </span>
                <span>•</span>
                <span>
                  <kbd className="rounded border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--foreground)]">
                    Ctrl+Enter
                  </kbd>{' '}
                  gửi câu trả lời
                </span>
                <span>•</span>
                <button
                  type="button"
                  onClick={handleRequestHint}
                  disabled={loadingHint || isPaused || finalizing}
                  className="inline-flex items-center gap-1 font-bold text-amber-600 hover:underline disabled:opacity-50 dark:text-amber-400"
                >
                  <Lightbulb className="h-3 w-3" />
                  {loadingHint ? 'Đang tạo gợi ý...' : 'Get Hint (Text)'}
                </button>
              </div>
            </div>

            {/* Dedicated Text-Only Answer Hint Box (appears cleanly right under mic when requested) */}
            {hintText && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                    <Lightbulb className="h-3.5 w-3.5" /> Answer Hint (Text Only)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRequestHint}
                      disabled={loadingHint}
                      className="text-xs font-semibold text-amber-700 hover:underline dark:text-amber-300"
                    >
                      Đổi gợi ý
                    </button>
                    <button
                      type="button"
                      onClick={() => setHintText(null)}
                      aria-label="Dismiss hint"
                      className="rounded-md p-0.5 text-[var(--muted)] hover:text-[var(--foreground)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--foreground)]">
                  {hintText}
                </p>
              </div>
            )}

            {/* Draft Response + Send (Full auto-expanding box, no inner scrollbar) */}
            <div className="space-y-2.5">
              <textarea
                ref={draftTextareaRef}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault()
                    void submitAnswer('text')
                  }
                }}
                rows={4}
                placeholder="Văn bản phiên âm sẽ hiện đầy đủ ở đây — hoặc gõ trực tiếp (Ctrl+Enter để gửi)."
                aria-label="Your spoken or typed response"
                className="min-h-[120px] w-full resize-none overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-4 py-3 text-[15px] leading-relaxed text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:bg-[var(--card)] focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                {lastRecordingUrl ? (
                  <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                    <span className="font-semibold">Bản thu gần nhất:</span>
                    <audio
                      ref={recordingAudioRef}
                      controls
                      src={lastRecordingUrl}
                      onPlay={() => stopAiVoice()}
                      className="h-8 max-w-[230px]"
                    />
                  </div>
                ) : (
                  <span className="text-xs text-[var(--muted)]">
                    {draftText.trim()
                      ? `${draftText.trim().split(/\s+/).filter(Boolean).length} từ`
                      : 'Giữ Space để thu âm câu trả lời'}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => void submitAnswer(micPermission === 'granted' ? 'voice' : 'text')}
                  disabled={!draftText.trim() || isTranscribing || voiceState === 'processing' || isPaused}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-6 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {voiceState === 'processing' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Send Turn
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (60%): Conversation Transcript (Full, easy to follow) & Target Vocabulary */}
        <div className="space-y-4 lg:col-span-6">
          {showTranscript && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">
                  Conversation Transcript ({turns.length} turns)
                </h4>
              </div>
              <div className="space-y-3">
                {turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`flex ${turn.speaker === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[70%] rounded-2xl px-4 py-2.5 text-sm ${
                        turn.speaker === 'user'
                          ? 'bg-[var(--primary)] text-white'
                          : 'border border-[var(--border)] bg-[var(--bg-card-secondary)] text-[var(--foreground)]'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-3 text-[10px] font-bold uppercase opacity-75">
                        <span>{turn.speaker === 'user' ? 'You' : 'AI Tutor'}</span>
                        <span>#{turn.sequenceNumber}</span>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{turn.transcriptText}</p>
                    </div>
                  </div>
                ))}
                <div ref={transcriptEndRef} />
              </div>
            </div>
          )}

          {/* Target Vocabulary Card */}
          {targetSenses.length > 0 && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs">
              <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--primary)]">
                <BookOpen className="h-4 w-4" /> Target Vocabulary
              </h4>
              <div className="mt-3 space-y-2">
                {targetSenses.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-3 py-2"
                  >
                    <div className="text-xs font-bold text-[var(--foreground)]">{s.targetWord}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--muted)]">{s.intendedDefinition}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
