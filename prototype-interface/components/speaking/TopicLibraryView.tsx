'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  Mic,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import type { SpeakingMode, SpeakingTopic, SpeakingTutorPersona } from '@/lib/speaking/domain/types'
import { filterSpeakingTopics } from '@/lib/speaking/domain/recommendations'
import {
  CATEGORY_LABELS,
  MODE_LABELS,
  PERSONA_LABELS,
  type AvailableVocabSense,
  type StartSessionOptions,
} from './types'

interface TopicLibraryViewProps {
  initialSelectedTopic: SpeakingTopic | null
  availableVocabSenses: AvailableVocabSense[]
  defaultPersona: SpeakingTutorPersona
  defaultConsent: boolean
  onClearInitialTopic: () => void
  onStartSession: (opts: StartSessionOptions) => void
}

export function TopicLibraryView({
  initialSelectedTopic,
  availableVocabSenses,
  defaultPersona,
  defaultConsent,
  onClearInitialTopic,
  onStartSession,
}: TopicLibraryViewProps) {
  const [allTopics, setAllTopics] = useState<SpeakingTopic[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedTopic, setSelectedTopic] = useState<SpeakingTopic | null>(initialSelectedTopic)

  // Filters
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('all')
  const [level, setLevel] = useState('all')
  const [mode, setMode] = useState('all')
  const [duration, setDuration] = useState('all')
  const [status, setStatus] = useState('all')

  // Session setup on topic detail
  const [persona, setPersona] = useState<SpeakingTutorPersona>(defaultPersona)
  const [selectedSenseIds, setSelectedSenseIds] = useState<string[]>([])
  const [audioConsent, setAudioConsent] = useState<boolean>(defaultConsent)

  useEffect(() => {
    if (initialSelectedTopic) {
      setSelectedTopic(initialSelectedTopic)
    }
  }, [initialSelectedTopic])

  // Fetch topic catalog once on mount; filter instantaneously client-side without hammering DB
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    fetch('/api/speaking/topics', { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        setAllTopics(Array.isArray(data.topics) ? data.topics : [])
        setLoading(false)
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.error('Error loading topics:', err)
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [])

  const topics = useMemo(
    () =>
      filterSpeakingTopics(allTopics, {
        categoryId: category,
        level,
        mode,
        durationBucket: duration,
        status,
        q,
      }),
    [allTopics, category, level, mode, duration, status, q]
  )

  const toggleSense = (senseId: string) => {
    setSelectedSenseIds((prev) => {
      if (prev.includes(senseId)) return prev.filter((id) => id !== senseId)
      if (prev.length >= 6) return prev
      return [...prev, senseId]
    })
  }

  if (selectedTopic) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => {
            setSelectedTopic(null)
            onClearInitialTopic()
          }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--muted)] hover:text-[var(--primary)]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Topic Library
        </button>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xs">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-[var(--primary)]">
              {MODE_LABELS[selectedTopic.mode]}
            </span>
            <span className="rounded-full bg-[var(--bg-card-secondary)] px-3 py-1 text-[var(--foreground)]">
              {CATEGORY_LABELS[selectedTopic.categoryId] || selectedTopic.categoryId}
            </span>
            <span className="rounded-full bg-[var(--bg-card-secondary)] px-3 py-1 text-[var(--foreground)]">
              CEFR {selectedTopic.levelMin}–{selectedTopic.levelMax}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-card-secondary)] px-3 py-1 text-[var(--foreground)]">
              <Clock className="h-3.5 w-3.5" /> ~{selectedTopic.estimatedMinutes} min
            </span>
          </div>

          <h3 className="mt-3 text-2xl font-extrabold text-[var(--foreground)]">{selectedTopic.title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{selectedTopic.description}</p>

          {/* Learning Objectives */}
          <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] p-4">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
              Learning Objectives
            </h4>
            <ul className="mt-2 space-y-1.5 text-sm text-[var(--foreground)]">
              {selectedTopic.objectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                  <span>{obj}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Conversation Prompts Preview */}
          <div className="mt-5">
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
              Planned Questions ({selectedTopic.prompts.length})
            </h4>
            <div className="space-y-2">
              {selectedTopic.prompts.map((p, idx) => (
                <div
                  key={p.id}
                  className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-4 py-2.5 text-sm text-[var(--foreground)]"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-xs font-bold text-[var(--primary)]">
                    {idx + 1}
                  </span>
                  <div>
                    <span className="mr-2 text-[11px] font-bold uppercase text-[var(--muted)]">
                      {p.promptType.replace('_', ' ')}
                    </span>
                    <span>{p.promptText}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tutor Persona Selection */}
          <div className="mt-6">
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
              AI Tutor Persona
            </h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(Object.keys(PERSONA_LABELS) as SpeakingTutorPersona[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPersona(key)}
                  className={`rounded-xl border p-3 text-left transition ${
                    persona === key
                      ? 'border-[var(--primary)] bg-indigo-500/10'
                      : 'border-[var(--border)] bg-[var(--bg-card-secondary)] hover:border-[var(--primary)]/50'
                  }`}
                >
                  <div className="text-sm font-bold text-[var(--foreground)]">{PERSONA_LABELS[key].name}</div>
                  <div className="mt-0.5 text-xs text-[var(--muted)]">{PERSONA_LABELS[key].desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Optional Target Vocabulary Senses from User's Decks */}
          {availableVocabSenses.length > 0 && (
            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" /> Target Vocabulary Senses (Optional, up to 6)
                </h4>
                <span className="text-xs font-semibold text-[var(--primary)]">
                  {selectedSenseIds.length} selected
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {availableVocabSenses.map((s) => {
                  const active = selectedSenseIds.includes(s.senseId)
                  return (
                    <button
                      key={s.senseId}
                      type="button"
                      onClick={() => toggleSense(s.senseId)}
                      title={s.intendedDefinition}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                          : 'border-[var(--border)] bg-[var(--bg-card-secondary)] text-[var(--foreground)] hover:border-[var(--primary)]'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      <span>{s.term}</span>
                    </button>
                  )
                })}
              </div>
              <p className="mt-1.5 text-xs text-[var(--muted)]">
                Speaking evaluates exact sense usage in context without altering your SRS schedule.
              </p>
            </div>
          )}

          {/* Privacy & Audio Consent Notice */}
          <div className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] p-4">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={audioConsent}
                onChange={(e) => setAudioConsent(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-[var(--border)] text-[var(--primary)]"
              />
              <div className="text-xs leading-relaxed text-[var(--muted)]">
                <span className="inline-flex items-center gap-1 font-bold text-[var(--foreground)]">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Audio Privacy Notice:
                </span>{' '}
                Your voice is transcribed locally/in-browser and text transcripts are sent to the configured AI tutor for conversation and feedback. Raw audio is NOT stored unless you explicitly opt in here. You can delete audio anytime.
              </div>
            </label>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() =>
                onStartSession({
                  topicId: selectedTopic.id,
                  mode: selectedTopic.mode,
                  persona,
                  targetSenseIds: selectedSenseIds,
                  audioStorageConsent: audioConsent,
                })
              }
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-6 py-3 text-sm font-bold text-white shadow-sm hover:opacity-90"
            >
              <Mic className="h-4 w-4" /> Start Speaking Session
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Search & Filter Controls */}
      <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search topics, objectives, or scenarios..."
            aria-label="Search speaking topics"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] py-2 pl-9 pr-3 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:bg-[var(--card)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-2.5 py-2 text-xs font-semibold text-[var(--foreground)]"
          >
            <option value="all">All Categories</option>
            {Object.entries(CATEGORY_LABELS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by CEFR level"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-2.5 py-2 text-xs font-semibold text-[var(--foreground)]"
          >
            <option value="all">All Levels</option>
            {['A2', 'B1', 'B2', 'C1'].map((lvl) => (
              <option key={lvl} value={lvl}>
                CEFR {lvl}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by mode"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-2.5 py-2 text-xs font-semibold text-[var(--foreground)]"
          >
            <option value="all">All Modes</option>
            {(Object.keys(MODE_LABELS) as SpeakingMode[]).map((m) => (
              <option key={m} value={m}>
                {MODE_LABELS[m]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by duration"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-2.5 py-2 text-xs font-semibold text-[var(--foreground)]"
          >
            <option value="all">Any Duration</option>
            <option value="3-5">3–5 min</option>
            <option value="5-10">5–10 min</option>
            <option value="10-15">10–15 min</option>
          </select>

          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-2.5 py-2 text-xs font-semibold text-[var(--foreground)]"
          >
            <option value="all">Any Status</option>
            <option value="new">New</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="revisit">Revisit</option>
          </select>
        </div>
      </div>

      {/* Topic Grid */}
      {loading ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--muted)]">
          Loading topics...
        </div>
      ) : topics.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--muted)]">
          No topics match your current filters. Try resetting one of the filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {topics.map((topic) => (
            <div
              key={topic.id}
              className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs transition hover:border-[var(--primary)]"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-[var(--primary)]">
                      {MODE_LABELS[topic.mode]}
                    </span>
                    <span className="rounded-full bg-[var(--bg-card-secondary)] px-2.5 py-0.5 text-[var(--muted)]">
                      {CATEGORY_LABELS[topic.categoryId] || topic.categoryId}
                    </span>
                  </div>
                  <span className="text-[var(--muted)]">
                    {topic.levelMin}–{topic.levelMax} · {topic.estimatedMinutes}m
                  </span>
                </div>

                <h4 className="mt-2.5 text-base font-extrabold text-[var(--foreground)]">{topic.title}</h4>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">
                  {topic.description}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
                <span className="text-xs font-semibold capitalize text-[var(--muted)]">
                  {topic.userStatus === 'completed'
                    ? `Completed (${topic.completedCount || 1}×)`
                    : topic.userStatus || 'New'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTopic(topic)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg-card-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:opacity-85"
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartSession({ topicId: topic.id, mode: topic.mode })}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90"
                  >
                    <Mic className="h-3.5 w-3.5" /> Practice
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
