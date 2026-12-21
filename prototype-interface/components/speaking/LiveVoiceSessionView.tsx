'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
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
  const [isMuted, setIsMuted] = useState(false)
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false)
  const [showTranscript, setShowTranscript] = useState(showTranscriptDefault)
  const [draftText, setDraftText] = useState('')
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [ttsFailedTurnId, setTtsFailedTurnId] = useState<string | null>(null)
  const [finalizing, setFinalizing] = useState(false)
  const [shouldWrapUp, setShouldWrapUp] = useState(false)

  const recognitionRef = useRef<any>(null)
  const micStreamRef = useRef<MediaStream | null>(null)
  const transcriptEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setTurns(initialTurns)
    setElapsedSeconds(0)
    setIsPaused(false)
    setErrorBanner(null)
    setShouldWrapUp(false)
    setVoiceState('ready')
  }, [session?.id, initialTurns])

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [turns])

  // Session duration timer
  useEffect(() => {
    if (!session || isPaused || voiceState === 'completed') return
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1)
    }, 1000)
    return () => clearInterval(timer)
  }, [session, isPaused, voiceState])

  // Cleanup all mic tracks, speech recognition, and TTS on unmount or session change
  const cleanupVoiceResources = useCallback(() => {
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

  // Request short-lived scoped voice token on session mount
  useEffect(() => {
    if (!session) return
    fetch(`/api/speaking/sessions/${session.id}/voice-token`, { method: 'POST' }).catch(() => {
      // Non-fatal: browser chained mode still works with text fallback
    })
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

  // Speak opening AI turn once when session starts
  const spokenOpeningRef = useRef<string | null>(null)
  useEffect(() => {
    if (!session || initialTurns.length === 0) return
    const firstAi = initialTurns.find((t) => t.speaker === 'ai')
    if (firstAi && spokenOpeningRef.current !== firstAi.id) {
      spokenOpeningRef.current = firstAi.id
      speakText(firstAi.transcriptText, firstAi.id)
    }
  }, [session, initialTurns, speakText])

  // Request microphone permission ONLY when user clicks Test Mic or Start Speaking
  const requestMicAccess = async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      setMicPermission('unsupported')
      setErrorBanner(
        'Your browser does not support Web Speech Recognition. You can still complete the full speaking session using the text fallback below.'
      )
      return false
    }

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        // Immediately stop test tracks so we don't leak hardware locks
        stream.getTracks().forEach((t) => t.stop())
      }
      setMicPermission('granted')
      setErrorBanner(null)
      return true
    } catch {
      setMicPermission('denied')
      setErrorBanner(
        'Microphone permission was denied or no microphone was found. Enable microphone access in your browser site settings, or type your response below.'
      )
      return false
    }
  }

  const startListening = async () => {
    if (!session || isPaused || isMuted) return
    setErrorBanner(null)

    const ok = micPermission === 'granted' ? true : await requestMicAccess()
    if (!ok) {
      setVoiceState('error')
      return
    }

    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }

      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      const recognition = new SpeechRecognition()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = session.voiceConfig?.lang || 'en-US'

      let latestTranscript = ''
      recognition.onstart = () => {
        setVoiceState('user_listening')
      }
      recognition.onresult = (event: any) => {
        setVoiceState('user_speaking')
        let combined = ''
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript
        }
        latestTranscript = combined.trim()
        setDraftText(latestTranscript)
      }
      recognition.onerror = (event: any) => {
        if (event?.error === 'not-allowed') {
          setMicPermission('denied')
          setErrorBanner('Microphone access was blocked. Use the text input below or allow mic access.')
        } else if (event?.error !== 'aborted') {
          setErrorBanner(`Voice recognition interrupted (${event?.error || 'unknown'}). Your text is preserved.`)
        }
        setVoiceState('ready')
      }
      recognition.onend = () => {
        setVoiceState((prev) =>
          prev === 'user_listening' || prev === 'user_speaking' ? 'ready' : prev
        )
      }

      recognitionRef.current = recognition
      recognition.start()
    } catch {
      setVoiceState('error')
      setErrorBanner('Could not start microphone capture. You can type your response below.')
    }
  }

  const stopListening = () => {
    try {
      if (recognitionRef.current) {
        recognitionRef.current.stop()
        recognitionRef.current = null
      }
    } catch {}
    setVoiceState((prev) =>
      prev === 'user_listening' || prev === 'user_speaking' ? 'ready' : prev
    )
  }

  const submitTurn = async (
    action: 'answer' | 'hint' | 'repeat',
    inputMethod: 'voice' | 'text' = 'voice'
  ) => {
    if (!session || finalizing) return
    stopListening()

    const text = draftText.trim()
    if (action === 'answer' && !text) {
      setErrorBanner('No speech detected yet. Speak into your microphone or type your response first.')
      return
    }

    setErrorBanner(null)
    setVoiceState('processing')

    try {
      const res = await fetch(`/api/speaking/sessions/${session.id}/turns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          transcriptText: action === 'answer' ? text : undefined,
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

      if (action === 'answer') {
        setDraftText('')
      }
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
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-xs">
        <Mic className="mx-auto h-10 w-10 text-indigo-500" />
        <h3 className="mt-3 text-lg font-extrabold text-slate-900">No Active Speaking Session</h3>
        <p className="mt-1 text-sm text-slate-500">
          Choose a topic from the library or start today&apos;s recommended practice to begin a live voice conversation.
        </p>
        <button
          type="button"
          onClick={onPickTopic}
          className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
        >
          Browse Topics
        </button>
      </div>
    )
  }

  const stateMeta = getVoiceStateLabel(voiceState)
  const isListeningNow = voiceState === 'user_listening' || voiceState === 'user_speaking'
  const lastAiTurn = [...turns].reverse().find((t) => t.speaker === 'ai')
  const userTurnCount = turns.filter((t) => t.speaker === 'user').length

  return (
    <div className="space-y-4">
      {/* Top Session Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-600">
            <span>{MODE_LABELS[session.mode]}</span>
            <span>•</span>
            <span>{PERSONA_LABELS[session.persona]?.name || session.persona}</span>
          </div>
          <h3 className="text-base font-extrabold text-slate-900">
            {session.topicTitle || 'Speaking Practice'}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-bold text-slate-700"
            aria-label="Elapsed session time"
          >
            <Clock className="h-3.5 w-3.5 text-indigo-600" />
            {formatDuration(elapsedSeconds)}
          </span>

          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {showTranscript ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showTranscript ? 'Hide Transcript' : 'Show Transcript'}
          </button>

          <button
            type="button"
            onClick={handleTogglePause}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {isPaused ? 'Resume' : 'Pause'}
          </button>

          <button
            type="button"
            onClick={handleFinalizeSession}
            disabled={finalizing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {finalizing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" />}
            {finalizing ? 'Evaluating...' : 'End & Get Feedback'}
          </button>
        </div>
      </div>

      {/* Target Vocabulary Reminder */}
      {targetSenses.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-2.5 text-xs">
          <span className="font-bold text-indigo-800">Target Vocabulary:</span>
          {targetSenses.map((s) => (
            <span
              key={s.id}
              title={s.intendedDefinition}
              className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-indigo-700 border border-indigo-200"
            >
              {s.targetWord}
            </span>
          ))}
        </div>
      )}

      {/* Voice Activity & Current Tutor Question */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5"
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-2.5 w-2.5 rounded-full ${
                isListeningNow
                  ? 'bg-red-500'
                  : voiceState === 'ai_speaking'
                    ? 'bg-indigo-600'
                    : voiceState === 'processing'
                      ? 'bg-amber-500'
                      : voiceState === 'error'
                        ? 'bg-rose-600'
                        : 'bg-emerald-500'
              }`}
              aria-hidden="true"
            />
            <span className="text-xs font-extrabold uppercase tracking-wide text-slate-800">
              {stateMeta.label}
            </span>
            <span className="text-xs text-slate-500">— {stateMeta.description}</span>
          </div>

          <div className="flex items-center gap-2">
            {micPermission === 'unchecked' && (
              <button
                type="button"
                onClick={requestMicAccess}
                className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                Check Mic
              </button>
            )}
            {micPermission === 'granted' && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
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
              aria-label={isSpeakerMuted ? 'Unmute tutor audio' : 'Mute tutor audio'}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
            >
              {isSpeakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Latest Tutor Prompt Spotlight */}
        {lastAiTurn && (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                AI Tutor
              </span>
              <button
                type="button"
                onClick={() => speakText(lastAiTurn.transcriptText, lastAiTurn.id)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
              >
                <Volume2 className="h-3.5 w-3.5" /> Replay audio
              </button>
            </div>
            <p className="mt-1.5 text-sm font-medium leading-relaxed text-slate-900">
              {lastAiTurn.transcriptText}
            </p>
            {ttsFailedTurnId === lastAiTurn.id && (
              <p className="mt-1.5 text-xs text-amber-700">
                Browser audio playback failed. You can read the question above or click Replay audio.
              </p>
            )}
          </div>
        )}

        {shouldWrapUp && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <span className="font-semibold">
              You have completed the main prompts for this session ({userTurnCount} spoken turns). Ready for your evidence-based feedback?
            </span>
            <button
              type="button"
              onClick={handleFinalizeSession}
              disabled={finalizing}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
            >
              View Feedback Report
            </button>
          </div>
        )}

        {errorBanner && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{errorBanner}</span>
          </div>
        )}

        {/* Voice Controls & Text Fallback */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {!isListeningNow ? (
              <button
                type="button"
                onClick={startListening}
                disabled={isPaused || isMuted || voiceState === 'processing'}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-red-700 disabled:opacity-50"
              >
                <Mic className="h-4 w-4" /> Speak Answer
              </button>
            ) : (
              <button
                type="button"
                onClick={stopListening}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-emerald-700"
              >
                <MicOff className="h-4 w-4" /> Stop Mic
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const next = !isMuted
                setIsMuted(next)
                if (next) stopListening()
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {isMuted ? <MicOff className="h-3.5 w-3.5 text-rose-600" /> : <Mic className="h-3.5 w-3.5" />}
              {isMuted ? 'Unmute Mic' : 'Mute Mic'}
            </button>

            <button
              type="button"
              onClick={() => submitTurn('repeat')}
              disabled={voiceState === 'processing' || isPaused}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Repeat Question
            </button>

            <button
              type="button"
              onClick={() => submitTurn('hint')}
              disabled={voiceState === 'processing' || isPaused}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <HelpCircle className="h-3.5 w-3.5" /> Get Hint
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault()
                  submitTurn('answer', isListeningNow ? 'voice' : 'text')
                }
              }}
              rows={2}
              placeholder="Your spoken answer appears here (or type directly as text fallback). Press Ctrl+Enter to send."
              aria-label="Your spoken or typed response"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => submitTurn('answer', isListeningNow ? 'voice' : 'text')}
              disabled={!draftText.trim() || voiceState === 'processing' || isPaused}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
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

      {/* Turn-by-Turn Live Transcript */}
      {showTranscript && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">
            Conversation Transcript ({turns.length} turns)
          </h4>
          <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex ${turn.speaker === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                    turn.speaker === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-800'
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
  )
}
