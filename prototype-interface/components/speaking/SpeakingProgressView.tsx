'use client'

import React, { useEffect, useState } from 'react'
import {
  BookOpen,
  Check,
  Flame,
  Mic,
  Save,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react'
import type {
  SpeakingCorrectionPolicy,
  SpeakingTutorPersona,
  SpeakingUserPreferences,
} from '@/lib/speaking/domain/types'
import { PERSONA_LABELS } from './types'

interface ProgressPayload {
  totalSessions: number
  completedSessions: number
  totalMinutes: number
  minutesToday: number
  currentStreak: number
  scoreTrend: Array<{
    sessionId: string
    date: string
    topicTitle: string
    overallEstimate: number | null
    confidence: string
  }>
  recurringWeaknesses: Array<{
    criterion: string
    observation: string
    count: number
  }>
  vocabularyEvidence: {
    targetSensesAttempted: number
    targetSensesUsedCorrectly: number
  }
}

interface SpeakingProgressViewProps {
  preferences: SpeakingUserPreferences | null
  onPreferencesSaved: (prefs: SpeakingUserPreferences) => void
}

export function SpeakingProgressView({
  preferences,
  onPreferencesSaved,
}: SpeakingProgressViewProps) {
  const [progress, setProgress] = useState<ProgressPayload | null>(null)
  const [loading, setLoading] = useState(true)

  const [persona, setPersona] = useState<SpeakingTutorPersona>(preferences?.defaultPersona || 'friendly')
  const [speed, setSpeed] = useState<number>(preferences?.speakingSpeed || 1.0)
  const [correctionPolicy, setCorrectionPolicy] = useState<SpeakingCorrectionPolicy>(
    preferences?.correctionPolicy || 'session_end'
  )
  const [dailyGoal, setDailyGoal] = useState<number>(preferences?.dailyGoalMinutes || 10)
  const [preferredLevel, setPreferredLevel] = useState<string>(preferences?.preferredLevel || 'B1')
  const [audioConsent, setAudioConsent] = useState<boolean>(preferences?.audioStorageConsent || false)
  const [retentionDays, setRetentionDays] = useState<number>(preferences?.audioRetentionDays || 30)
  const [saving, setSaving] = useState(false)
  const [savedToast, setSavedToast] = useState(false)

  useEffect(() => {
    if (preferences) {
      setPersona(preferences.defaultPersona)
      setSpeed(preferences.speakingSpeed)
      setCorrectionPolicy(preferences.correctionPolicy)
      setDailyGoal(preferences.dailyGoalMinutes)
      setPreferredLevel(preferences.preferredLevel)
      setAudioConsent(preferences.audioStorageConsent)
      setRetentionDays(preferences.audioRetentionDays)
    }
  }, [preferences])

  useEffect(() => {
    setLoading(true)
    fetch('/api/speaking/progress')
      .then((r) => r.json())
      .then((data) => {
        setProgress(data.progress || null)
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setSavedToast(false)
    try {
      const res = await fetch('/api/speaking/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultPersona: persona,
          speakingSpeed: speed,
          correctionPolicy,
          dailyGoalMinutes: dailyGoal,
          preferredLevel,
          audioStorageConsent: audioConsent,
          audioRetentionDays: retentionDays,
        }),
      })
      const data = await res.json()
      if (res.ok && data.preferences) {
        onPreferencesSaved(data.preferences)
        setSavedToast(true)
        setTimeout(() => setSavedToast(false), 2500)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Progress Summary */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Minutes</span>
            <Mic className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? '—' : progress?.totalMinutes ?? 0}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Completed</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? '—' : progress?.completedSessions ?? 0}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Current Streak</span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? '—' : progress?.currentStreak ?? 0}d
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Vocab Senses Used</span>
            <BookOpen className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading
              ? '—'
              : `${progress?.vocabularyEvidence.targetSensesUsedCorrectly ?? 0} / ${
                  progress?.vocabularyEvidence.targetSensesAttempted ?? 0
                }`}
          </div>
        </div>
      </div>

      {/* Practice Estimate Trend */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h4 className="text-sm font-extrabold text-slate-900">
            Practice Estimate Trend (Not Official IELTS)
          </h4>
          <span className="text-xs text-slate-500">Recent evaluated sessions</span>
        </div>

        {progress?.scoreTrend && progress.scoreTrend.length > 0 ? (
          <div className="space-y-2.5">
            {progress.scoreTrend.map((point) => {
              const pct = point.overallEstimate
                ? Math.min(100, Math.round((point.overallEstimate / 9) * 100))
                : 0
              return (
                <div key={point.sessionId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 truncate pr-3">
                      {point.date} · {point.topicTitle}
                    </span>
                    <span className="font-extrabold text-indigo-700 shrink-0">
                      {point.overallEstimate !== null ? `~${point.overallEstimate.toFixed(1)}` : 'N/A'}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-600"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            Complete sessions to track rubric trends across Fluency, Vocabulary, and Grammar.
          </p>
        )}
      </div>

      {/* Speaking Preferences & Privacy */}
      <form
        onSubmit={handleSavePreferences}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
      >
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-extrabold text-slate-900">
            Tutor Preferences & Audio Privacy
          </h4>
          {savedToast && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
              <Check className="h-3.5 w-3.5" /> Saved
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Default Tutor Persona
            </label>
            <select
              value={persona}
              onChange={(e) => setPersona(e.target.value as SpeakingTutorPersona)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            >
              {(Object.keys(PERSONA_LABELS) as SpeakingTutorPersona[]).map((k) => (
                <option key={k} value={k}>
                  {PERSONA_LABELS[k].name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Preferred CEFR Level
            </label>
            <select
              value={preferredLevel}
              onChange={(e) => setPreferredLevel(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            >
              {['A2', 'B1', 'B2', 'C1'].map((lvl) => (
                <option key={lvl} value={lvl}>
                  CEFR {lvl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Correction Policy
            </label>
            <select
              value={correctionPolicy}
              onChange={(e) => setCorrectionPolicy(e.target.value as SpeakingCorrectionPolicy)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="session_end">At session end (recommended for fluency)</option>
              <option value="after_each_answer">Brief tip after each answer</option>
              <option value="on_request">Only when requested</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Daily Goal (minutes): {dailyGoal}m
            </label>
            <input
              type="range"
              min={5}
              max={60}
              step={5}
              value={dailyGoal}
              onChange={(e) => setDailyGoal(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Tutor Speaking Speed: {speed.toFixed(1)}×
            </label>
            <input
              type="range"
              min={0.7}
              max={1.3}
              step={0.1}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Audio Retention Window (days)
            </label>
            <input
              type="number"
              min={1}
              max={90}
              value={retentionDays}
              onChange={(e) => setRetentionDays(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={audioConsent}
              onChange={(e) => setAudioConsent(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span className="text-xs text-slate-600 leading-relaxed">
              <strong className="text-slate-800 inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Optional Audio Storage Consent:
              </strong>{' '}
              Allow storing audio recordings for replay (expired automatically after {retentionDays} days, never used for model training). Unchecked by default — transcripts only.
            </span>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>
    </div>
  )
}
