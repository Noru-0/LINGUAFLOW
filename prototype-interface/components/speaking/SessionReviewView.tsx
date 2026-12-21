'use client'

import React, { useEffect, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  Volume2,
} from 'lucide-react'
import type { SpeakingSession } from '@/lib/speaking/domain/types'
import {
  formatDuration,
  MODE_LABELS,
  type SpeakingSessionDetailData,
} from './types'
import { configureUtteranceWithVoice, getSavedVoiceSelection } from './voice-presets'

interface SessionReviewViewProps {
  selectedSessionId: string | null
  onSelectSession: (id: string | null) => void
  onRetrySessionCreated: (payload: {
    session: SpeakingSession
    openingTurn: any
  }) => void
}

const CRITERION_LABELS: Record<string, string> = {
  fluency_coherence: 'Fluency & Coherence',
  lexical_resource: 'Lexical Resource',
  grammatical_range_accuracy: 'Grammatical Range & Accuracy',
  pronunciation: 'Pronunciation',
}

export function SessionReviewView({
  selectedSessionId,
  onSelectSession,
  onRetrySessionCreated,
}: SessionReviewViewProps) {
  const [sessions, setSessions] = useState<SpeakingSession[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [detail, setDetail] = useState<SpeakingSessionDetailData | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [retryingEval, setRetryingEval] = useState(false)
  const [creatingRetry, setCreatingRetry] = useState<string | null>(null)

  const loadList = () => {
    setLoadingList(true)
    fetch('/api/speaking/sessions')
      .then((r) => r.json())
      .then((data) => {
        setSessions(Array.isArray(data.sessions) ? data.sessions : [])
        setLoadingList(false)
      })
      .catch(() => setLoadingList(false))
  }

  useEffect(() => {
    loadList()
  }, [])

  const loadDetail = (id: string) => {
    setLoadingDetail(true)
    fetch(`/api/speaking/sessions/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.session) {
          setDetail({
            session: data.session,
            topic: data.topic || null,
            turns: Array.isArray(data.turns) ? data.turns : [],
            feedback: data.feedback || null,
            targetSenses: Array.isArray(data.targetSenses) ? data.targetSenses : [],
          })
        }
        setLoadingDetail(false)
      })
      .catch(() => setLoadingDetail(false))
  }

  useEffect(() => {
    if (selectedSessionId) {
      loadDetail(selectedSessionId)
    } else {
      setDetail(null)
    }
  }, [selectedSessionId])

  const speakTurn = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    configureUtteranceWithVoice(u, getSavedVoiceSelection(), 1.0)
    window.speechSynthesis.speak(u)
  }

  const handleRetryEvaluation = async () => {
    if (!selectedSessionId || retryingEval) return
    setRetryingEval(true)
    try {
      const res = await fetch(`/api/speaking/sessions/${selectedSessionId}/feedback`, {
        method: 'POST',
      })
      if (res.ok) {
        loadDetail(selectedSessionId)
      }
    } finally {
      setRetryingEval(false)
    }
  }

  const handleRetryPrompt = async (turnId?: string) => {
    if (!selectedSessionId || creatingRetry) return
    setCreatingRetry(turnId || 'session')
    try {
      const res = await fetch(`/api/speaking/sessions/${selectedSessionId}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turnId }),
      })
      const data = await res.json()
      if (res.ok && data.session) {
        onRetrySessionCreated({
          session: data.session,
          openingTurn: data.openingTurn,
        })
      }
    } finally {
      setCreatingRetry(null)
    }
  }

  if (selectedSessionId) {
    if (loadingDetail || !detail) {
      return (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--muted)]">
          Loading session report & transcript...
        </div>
      )
    }

    const { session, turns, feedback, targetSenses } = detail

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectSession(null)}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--muted)] hover:text-[var(--primary)]"
          >
            <ArrowLeft className="h-4 w-4" /> Back to My Sessions
          </button>

          <button
            type="button"
            onClick={() => handleRetryPrompt()}
            disabled={creatingRetry !== null}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Retry This Topic
          </button>
        </div>

        {/* Session Summary Header */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--primary)]">
                <span>{MODE_LABELS[session.mode]}</span>
                <span>•</span>
                <span>{session.startedAt.slice(0, 10)}</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {formatDuration(session.durationSeconds)}
                </span>
              </div>
              <h3 className="mt-1 text-xl font-extrabold text-[var(--foreground)]">
                {session.topicTitle || 'Free Conversation'}
              </h3>
            </div>

            {feedback && feedback.overallEstimate !== null && (
              <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-right">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--primary)]">
                  {feedback.estimateLabel} (Not official IELTS)
                </div>
                <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
                  <Award className="h-4 w-4 text-[var(--primary)]" />
                  <span className="text-2xl font-black text-[var(--foreground)]">
                    {feedback.overallEstimate.toFixed(1)}
                  </span>
                  <span className="text-xs font-semibold text-[var(--primary)]">
                    ({feedback.confidence} conf.)
                  </span>
                </div>
              </div>
            )}
          </div>

          {feedback?.limitations && feedback.limitations.length > 0 && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--muted)]" />
              <div>{feedback.limitations.join(' ')}</div>
            </div>
          )}
        </div>

        {/* Feedback Report Section */}
        {!feedback || feedback.evaluationStatus === 'failed' ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-5 w-5 text-amber-600 dark:text-amber-400" />
                <div>
                  <h4 className="text-sm font-bold text-[var(--foreground)]">
                    {feedback?.evaluationStatus === 'failed'
                      ? 'Evaluation could not be completed'
                      : 'Feedback not generated yet'}
                  </h4>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    Your transcript is safely preserved below. You can run evaluation without repeating the conversation.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRetryEvaluation}
                disabled={retryingEval}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {retryingEval ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Run Evaluation
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Summary + Criteria Grid */}
            <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xs">
              <div>
                <h4 className="text-sm font-extrabold text-[var(--foreground)]">Session Summary</h4>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">{feedback.summary}</p>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {feedback.criteriaSummaries.map((c) => (
                  <div
                    key={c.name}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[var(--foreground)]">
                        {CRITERION_LABELS[c.name] || c.name}
                      </span>
                      {c.estimate !== null && (
                        <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-xs font-extrabold text-[var(--primary)]">
                          ~{c.estimate.toFixed(1)}
                        </span>
                      )}
                    </div>
                    {c.strengths.length > 0 && (
                      <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">
                        <strong>+</strong> {c.strengths[0]}
                      </p>
                    )}
                    {c.improvements.length > 0 && (
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        <strong>→</strong> {c.improvements[0]}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* Explicit Pronunciation Rule Notice */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-4 py-3 text-xs text-[var(--muted)]">
                <strong className="text-[var(--foreground)]">Pronunciation:</strong>{' '}
                {feedback.pronunciation.available
                  ? `Estimated ${feedback.pronunciation.estimate ?? '—'} — ${feedback.pronunciation.reason}`
                  : feedback.pronunciation.reason}
              </div>
            </div>

            {/* Evidence-Linked Correction Cards */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xs">
              <h4 className="mb-3 text-sm font-extrabold text-[var(--foreground)]">
                Evidence-Based Corrections ({feedback.items.length})
              </h4>
              {feedback.items.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">
                  No specific transcript-grounded corrections were flagged in this session.
                </p>
              ) : (
                <div className="space-y-3">
                  {feedback.items.map((item) => (
                    <div
                      key={item.id}
                      className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-bold text-[var(--primary)]">
                            {CRITERION_LABELS[item.criterion] || item.criterion}
                          </span>
                          <span className="text-xs font-bold text-[var(--foreground)]">
                            {item.observation}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRetryPrompt(item.evidenceTurnId)}
                          disabled={creatingRetry !== null}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/30 bg-[var(--card)] px-2.5 py-1 text-xs font-semibold text-[var(--primary)] hover:opacity-85"
                        >
                          <RotateCcw className="h-3 w-3" /> Retry Prompt
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2">
                          <span className="block text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400">
                            You said
                          </span>
                          <span className="font-medium text-[var(--foreground)]">&ldquo;{item.quote}&rdquo;</span>
                        </div>
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
                          <span className="block text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                            Suggested improvement
                          </span>
                          <span className="font-semibold text-[var(--foreground)]">
                            &ldquo;{item.suggestedCorrection}&rdquo;
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-[var(--muted)]">{item.explanation}</p>
                      <p className="text-xs font-medium text-[var(--primary)]">
                        Tip: {item.practiceTip}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Target Vocabulary Senses Evidence */}
        {targetSenses.length > 0 && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xs">
            <h4 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[var(--foreground)]">
              <BookOpen className="h-4 w-4 text-[var(--primary)]" /> Target Vocabulary Sense Outcomes
            </h4>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {targetSenses.map((s) => (
                <div
                  key={s.id}
                  className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[var(--foreground)]">{s.targetWord}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        s.outcome === 'used_correctly'
                          ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : s.outcome === 'used_with_error'
                            ? 'border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            : 'bg-[var(--card)] text-[var(--muted)]'
                      }`}
                    >
                      {s.outcome.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-[var(--muted)]">Sense: {s.intendedDefinition}</p>
                  {s.evidenceText && (
                    <p className="rounded bg-[var(--card)] px-2 py-1 italic text-[var(--foreground)]">
                      &ldquo;{s.evidenceText}&rdquo;
                    </p>
                  )}
                  {s.explanation && <p className="text-[var(--muted)]">{s.explanation}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Full Turn-by-Turn Transcript with Replay */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xs">
          <h4 className="mb-3 text-sm font-extrabold text-[var(--foreground)]">
            Full Transcript ({turns.length} turns)
          </h4>
          <div className="space-y-2.5">
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`rounded-xl border px-4 py-3 text-sm ${
                  turn.speaker === 'user'
                    ? 'border-indigo-500/30 bg-indigo-500/[0.06]'
                    : 'border-[var(--border)] bg-[var(--bg-card-secondary)]'
                }`}
              >
                <div className="mb-1 flex items-center justify-between text-xs font-bold text-[var(--muted)]">
                  <span>
                    #{turn.sequenceNumber} · {turn.speaker === 'user' ? 'You' : 'AI Tutor'}
                  </span>
                  <button
                    type="button"
                    onClick={() => speakTurn(turn.transcriptText)}
                    className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Replay
                  </button>
                </div>
                <p className="leading-relaxed text-[var(--foreground)]">{turn.transcriptText}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-extrabold text-[var(--foreground)]">Your Speaking Sessions</h3>
        <button
          type="button"
          onClick={loadList}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--bg-card-secondary)]"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {loadingList ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--muted)]">
          Loading session history...
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--muted)]">
          You have not completed any speaking sessions yet. Start one from Home or Topics!
        </div>
      ) : (
        <div className="space-y-2.5">
          {sessions.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectSession(s.id)}
              className="flex w-full items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-4 text-left shadow-xs transition hover:border-[var(--primary)]"
            >
              <div className="min-w-0 pr-4">
                <div className="truncate text-sm font-extrabold text-[var(--foreground)]">
                  {s.topicTitle || 'Free Conversation'}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                  <span className="rounded-full bg-[var(--bg-card-secondary)] px-2 py-0.5 font-semibold text-[var(--foreground)]">
                    {MODE_LABELS[s.mode]}
                  </span>
                  <span>{formatDuration(s.durationSeconds)}</span>
                  <span>•</span>
                  <span>{s.startedAt.slice(0, 10)}</span>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> {s.status}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
