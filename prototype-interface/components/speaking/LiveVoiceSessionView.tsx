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
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [ttsFailedTurnId, setTtsFailedTurnId] = useState<string | null>(null)
  const [finalizing, setFinalizing] = useState(false)
  const [shouldWrapUp, setShouldWrapUp] = useState(false)

  // Dedicated text-only Hint state (never spoken, never inserted into transcript)
  const [hintText, setHintText] = useState<string | null>(null)
  const [loadingHint, setLoadingHint] = useState(false)

  const recognitionRef = useRef<any>(null)
  const micStreamRef = useRef<MediaStream | null>(null)
  const transcriptEndRef = useRef<HTMLDivElement | null>(null)
  const isListeningRef = useRef(false)
  const isHoldingRef = useRef(false)
  const stopTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const baseDraftBeforeHoldRef = useRef('')
  const draftTextRef = useRef('')
  const voiceStateRef = useRef<VoiceConnectionState>('ready')
  const isPausedRef = useRef(false)
  const finalizingRef = useRef(false)

  useEffect(() => {
    draftTextRef.current = draftText
  }, [draftText])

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

  const cleanupVoiceResources = useCallback(() => {
    isListeningRef.current = false
    isHoldingRef.current = false
    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current)
      stopTimeoutRef.current = null
    }
    setIsHoldingSpace(false)
    try {
      if (recognitionRef.current) {
        recognitionRef.current.onresult = null
        recognitionRef.current.onerror = null
        recognitionRef.current.onend = null
        recognitionRef.current.stop()
        recognitionRef.current = null
      }
    } catch {}

    try {
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((track) => track.stop())
        micStreamRef.current = null
      }
    } catch {}

    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    } catch {}
  }, [])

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
    (text: string, turnId?: string) => {
      if (isSpeakerMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return
      }
      try {
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.lang = session?.voiceConfig?.lang || 'en-US'
        utterance.rate = session?.voiceConfig?.rate || 1.0
        utterance.onstart = () => setVoiceState('ai_speaking')
        utterance.onend = () => {
          setTtsFailedTurnId(null)
          setVoiceState((prev) => (prev === 'ai_speaking' ? 'ready' : prev))
        }
        utterance.onerror = () => {
          if (turnId) setTtsFailedTurnId(turnId)
          setVoiceState('ready')
        }
        window.speechSynthesis.speak(utterance)
      } catch {
        if (turnId) setTtsFailedTurnId(turnId)
        setVoiceState('ready')
      }
    },
    [isSpeakerMuted, session?.voiceConfig?.lang, session?.voiceConfig?.rate]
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

  const requestMicAccess = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      setMicPermission('unsupported')
      setErrorBanner(
        'Your browser does not support Web Speech Recognition. You can type your response below.'
      )
      return false
    }

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        stream.getTracks().forEach((t) => t.stop())
      }
      setMicPermission('granted')
      setErrorBanner(null)
      return true
    } catch {
      setMicPermission('denied')
      setErrorBanner(
        'Microphone permission was denied or no microphone was found. Enable mic access in browser settings or type below.'
      )
      return false
    }
  }, [])

  const stopListening = useCallback(() => {
    isHoldingRef.current = false
    setIsHoldingSpace(false)
    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current)
    }
    // Brief grace delay (250ms) so Chrome/Edge flushes final recognized words on release
    stopTimeoutRef.current = setTimeout(() => {
      stopTimeoutRef.current = null
      if (isHoldingRef.current) return
      isListeningRef.current = false
      try {
        if (recognitionRef.current) {
          recognitionRef.current.stop()
        }
      } catch {}
      setVoiceState((prev) =>
        prev === 'user_listening' || prev === 'user_speaking' ? 'ready' : prev
      )
    }, 250)
  }, [])

  const startListening = useCallback(() => {
    if (
      !session ||
      isPausedRef.current ||
      finalizingRef.current ||
      voiceStateRef.current === 'processing'
    ) {
      return
    }

    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current)
      stopTimeoutRef.current = null
    }

    isHoldingRef.current = true
    setIsHoldingSpace(true)
    setErrorBanner(null)

    if (isListeningRef.current) {
      return
    }

    if (typeof window === 'undefined') return
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      isHoldingRef.current = false
      setIsHoldingSpace(false)
      setMicPermission('unsupported')
      setVoiceState('error')
      setErrorBanner(
        'Trình duyệt hiện tại không hỗ trợ Web Speech API (hãy dùng Chrome hoặc Edge), hoặc bạn có thể nhập trực tiếp vào ô văn bản bên dưới.'
      )
      return
    }

    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }

      const recognition = new SpeechRecognition()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = session.voiceConfig?.lang || 'en-US'

      baseDraftBeforeHoldRef.current = draftTextRef.current.trim()
      isListeningRef.current = true
      let receivedAnySpeech = false

      recognition.onstart = () => {
        setMicPermission('granted')
        setVoiceState('user_listening')
      }
      recognition.onresult = (event: any) => {
        receivedAnySpeech = true
        setVoiceState('user_speaking')
        let spokenChunk = ''
        for (let i = 0; i < event.results.length; i++) {
          spokenChunk += event.results[i][0].transcript
        }
        const prefix = baseDraftBeforeHoldRef.current
        const combined = prefix ? `${prefix} ${spokenChunk.trim()}` : spokenChunk.trim()
        setDraftText(combined)
      }
      recognition.onerror = (event: any) => {
        isListeningRef.current = false
        isHoldingRef.current = false
        setIsHoldingSpace(false)
        recognitionRef.current = null

        const code = event?.error
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setMicPermission('denied')
          setVoiceState('error')
          setErrorBanner(
            'Trình duyệt đã chặn quyền micro. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép Microphone, hoặc gõ câu trả lời bên dưới.'
          )
        } else if (code === 'audio-capture') {
          setVoiceState('error')
          setErrorBanner(
            'Không tìm thấy micro đang hoạt động. Kiểm tra lại thiết bị ghi âm hoặc gõ câu trả lời bên dưới.'
          )
        } else if (code === 'network') {
          setVoiceState('error')
          setErrorBanner(
            'Dịch vụ nhận diện giọng nói của trình duyệt gặp lỗi mạng (Brave/mạng chặn Google Speech). Hãy thử Chrome/Edge hoặc gõ trực tiếp bên dưới.'
          )
        } else if (code === 'no-speech') {
          setVoiceState('ready')
          setErrorBanner(
            'Không nghe thấy giọng nói. Hãy giữ phím Space lâu hơn một chút trong lúc nói rõ vào micro.'
          )
        } else if (code !== 'aborted') {
          setVoiceState('ready')
          setErrorBanner(`Lỗi nhận diện giọng nói (${code || 'unknown'}). Bạn có thể thử lại hoặc gõ bên dưới.`)
        } else {
          setVoiceState('ready')
        }
      }
      recognition.onend = () => {
        isListeningRef.current = false
        recognitionRef.current = null
        if (!isHoldingRef.current) {
          setIsHoldingSpace(false)
          setVoiceState((prev) =>
            prev === 'user_listening' || prev === 'user_speaking' ? 'ready' : prev
          )
          if (!receivedAnySpeech && !draftTextRef.current.trim()) {
            setErrorBanner(
              'Chưa nhận diện được chữ nào. Hãy giữ Space và nói tiếng Anh rõ hơn (hoặc bấm "Check Mic" để kiểm tra micro).'
            )
          }
        }
      }

      recognitionRef.current = recognition
      // Start synchronously inside user gesture so browser never blocks or races with getUserMedia
      recognition.start()
    } catch (err: any) {
      isListeningRef.current = false
      isHoldingRef.current = false
      setIsHoldingSpace(false)
      setVoiceState('error')
      setErrorBanner(
        `Không thể khởi động micro (${err?.message || 'error'}). Bạn có thể gõ câu trả lời trực tiếp bên dưới.`
      )
    }
  }, [session])

  // Push-to-Talk: Hold Space to speak, release Space to stop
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
      if (isListeningRef.current) stopListening()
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
    if (!session || finalizing) return
    stopListening()

    const text = draftText.trim()
    if (!text) {
      setErrorBanner('Hold Space to speak or type your response before sending.')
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
      setHintText(null) // Clear previous question's hint on new turn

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
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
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

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Conversation Stage */}
        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs space-y-4">
            {/* Voice Status Strip */}
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-4 py-2.5"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex h-2.5 w-2.5 rounded-full ${
                    isListeningNow
                      ? 'bg-rose-500'
                      : voiceState === 'ai_speaking'
                        ? 'bg-indigo-500'
                        : voiceState === 'processing'
                          ? 'bg-amber-500'
                          : voiceState === 'error'
                            ? 'bg-rose-600'
                            : 'bg-emerald-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-xs font-extrabold uppercase tracking-wide text-[var(--foreground)]">
                  {isListeningNow ? 'Listening' : stateMeta.label}
                </span>
                <span className="text-xs text-[var(--muted)]">
                  — {isListeningNow ? 'Release Space when finished speaking.' : 'Hold Space to speak, or type below.'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {micPermission === 'unchecked' && (
                  <button
                    type="button"
                    onClick={() => void requestMicAccess()}
                    className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-semibold text-[var(--primary)] hover:opacity-85"
                  >
                    Check Mic
                  </button>
                )}
                {micPermission === 'granted' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mic ready
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = !isSpeakerMuted
                    setIsSpeakerMuted(next)
                    if (next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                      window.speechSynthesis.cancel()
                    }
                  }}
                  aria-label={isSpeakerMuted ? 'Unmute tutor voice' : 'Mute tutor voice'}
                  title={isSpeakerMuted ? 'Unmute tutor voice' : 'Mute tutor voice'}
                  className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  {isSpeakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              </div>
            </div>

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
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Listen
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

            {/* Push-to-Talk (Hold Space) Interactive Pad */}
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-card-secondary)] px-4 py-5 text-center">
              <button
                type="button"
                disabled={isPaused || voiceState === 'processing' || finalizing}
                onPointerDown={(e) => {
                  e.preventDefault()
                  void startListening()
                }}
                onPointerUp={() => stopListening()}
                onPointerLeave={() => {
                  if (isListeningRef.current) stopListening()
                }}
                onPointerCancel={() => stopListening()}
                aria-pressed={isListeningNow}
                aria-label="Hold Space or press and hold to speak"
                className={`group relative flex h-16 w-16 select-none items-center justify-center rounded-full text-white shadow-md transition-all focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--primary)] disabled:opacity-50 ${
                  isListeningNow
                    ? 'scale-105 bg-rose-600 ring-8 ring-rose-500/25'
                    : 'bg-[var(--primary)] hover:opacity-95'
                }`}
              >
                <Mic className="h-7 w-7" />
              </button>
              <div className="mt-3 text-sm font-bold text-[var(--foreground)]">
                {isListeningNow ? (
                  <span className="text-rose-600 dark:text-rose-400">
                    Recording... Release Space to stop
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
              <p className="mt-1 text-xs text-[var(--muted)]">
                Your speech transcribes live below. Review or edit, then send your turn.
              </p>
            </div>

            {/* Draft Response + Send */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <textarea
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault()
                    void submitAnswer('text')
                  }
                }}
                rows={2}
                placeholder="Spoken transcript appears here — or type directly as fallback (Ctrl+Enter to send)."
                aria-label="Your spoken or typed response"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-3.5 py-2.5 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:bg-[var(--card)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void submitAnswer(micPermission === 'granted' ? 'voice' : 'text')}
                disabled={!draftText.trim() || voiceState === 'processing' || isPaused}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                {voiceState === 'processing' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Send
              </button>
            </div>
          </div>

          {/* Conversation Transcript */}
          {showTranscript && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs">
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                Conversation Transcript ({turns.length} turns)
              </h4>
              <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`flex ${turn.speaker === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                        turn.speaker === 'user'
                          ? 'bg-[var(--primary)] text-white'
                          : 'border border-[var(--border)] bg-[var(--bg-card-secondary)] text-[var(--foreground)]'
                      }`}
                    >
                      <div className="mb-0.5 flex items-center justify-between gap-3 text-[10px] font-bold uppercase opacity-75">
                        <span>{turn.speaker === 'user' ? 'You' : 'AI Tutor'}</span>
                        <span>#{turn.sequenceNumber}</span>
                      </div>
                      <p className="leading-relaxed">{turn.transcriptText}</p>
                    </div>
                  </div>
                ))}
                <div ref={transcriptEndRef} />
              </div>
            </div>
          )}
        </div>

        {/* Right: Dedicated Text-Only Hint Box & Vocabulary Panel */}
        <div className="space-y-4 lg:col-span-4">
          {/* Dedicated Text-Only Answer Hint Card */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                <Lightbulb className="h-4 w-4" /> Answer Hint (Text Only)
              </h4>
              {hintText && (
                <button
                  type="button"
                  onClick={() => setHintText(null)}
                  aria-label="Dismiss hint"
                  className="rounded-md p-1 text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {hintText ? (
              <div className="mt-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-3.5 text-sm leading-relaxed text-[var(--foreground)]">
                {hintText}
              </div>
            ) : (
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--muted)]">
                Need an idea starter or phrase structure? Request a text-only hint without interrupting the conversation.
              </p>
            )}

            <button
              type="button"
              onClick={handleRequestHint}
              disabled={loadingHint || isPaused || finalizing}
              className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 disabled:opacity-50"
            >
              {loadingHint ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Lightbulb className="h-3.5 w-3.5" />
              )}
              {loadingHint ? 'Generating hint...' : hintText ? 'Get Another Hint' : 'Get Hint'}
            </button>
          </div>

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

          {/* Quick Shortcuts Guide */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs text-xs text-[var(--muted)] space-y-1.5">
            <div className="font-bold text-[var(--foreground)]">Quick Controls</div>
            <div>
              • Hold <kbd className="rounded border border-[var(--border)] bg-[var(--bg-card-secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">Space</kbd> to record voice
            </div>
            <div>
              • Press <kbd className="rounded border border-[var(--border)] bg-[var(--bg-card-secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">Ctrl+Enter</kbd> to send answer
            </div>
            <div>• Click <strong className="text-[var(--foreground)]">Get Hint</strong> anytime for text ideas</div>
          </div>
        </div>
      </div>
    </div>
  )
}
