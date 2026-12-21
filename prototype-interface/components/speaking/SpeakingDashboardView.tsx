'use client'

import React from 'react'
import {
  ArrowRight,
  Clock,
  Flame,
  History,
  MessageSquare,
  Mic,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react'
import type { SpeakingTopic } from '@/lib/speaking/domain/types'
import {
  CATEGORY_LABELS,
  MODE_LABELS,
  formatDuration,
  type SpeakingDashboardData,
  type StartSessionOptions,
} from './types'

interface SpeakingDashboardViewProps {
  data: SpeakingDashboardData | null
  loading: boolean
  onStartSession: (opts: StartSessionOptions) => void
  onInspectTopic: (topic: SpeakingTopic) => void
  onBrowseTopics: () => void
  onOpenSession: (sessionId: string) => void
}

export function SpeakingDashboardView({
  data,
  loading,
  onStartSession,
  onInspectTopic,
  onBrowseTopics,
  onOpenSession,
}: SpeakingDashboardViewProps) {
  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading your daily speaking plan...
      </div>
    )
  }

  const stats = data?.stats || {
    dailyGoalMinutes: 10,
    minutesToday: 0,
    totalMinutes: 0,
    completedSessions: 0,
    currentStreak: 0,
  }
  const dailyTopic = data?.dailyTopic || null
  const goalPct = Math.min(100, Math.round((stats.minutesToday / Math.max(1, stats.dailyGoalMinutes)) * 100))

  return (
    <div className="space-y-6">
      {/* Top Stats Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Daily Goal</span>
            <Target className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {stats.minutesToday}
            <span className="text-sm font-semibold text-slate-400"> / {stats.dailyGoalMinutes} min</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Speaking Streak</span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {stats.currentStreak}
            <span className="ml-1 text-sm font-semibold text-slate-400">days</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Complete a session daily to keep momentum.</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Completed Sessions</span>
            <Mic className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">{stats.completedSessions}</div>
          <p className="mt-1 text-xs text-slate-500">{stats.totalMinutes} total minutes practiced</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Free Conversation</span>
            <MessageSquare className="h-4 w-4 text-violet-600" />
          </div>
          <p className="mt-2 text-xs text-slate-600">Speak freely on any topic with your AI tutor.</p>
          <button
            type="button"
            onClick={() => onStartSession({ topicId: null, mode: 'general' })}
            className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700"
          >
            Start open chat <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Today's Recommended Topic */}
      {dailyTopic && (
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-white to-violet-50/60 p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white">
              <Sparkles className="h-3.5 w-3.5" /> Today&apos;s Recommended Topic
            </span>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
              <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200">
                {CATEGORY_LABELS[dailyTopic.categoryId] || dailyTopic.categoryId}
              </span>
              <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200">
                {dailyTopic.levelMin}–{dailyTopic.levelMax}
              </span>
              <span className="rounded-full bg-white px-2.5 py-1 border border-slate-200">
                {MODE_LABELS[dailyTopic.mode]}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 border border-slate-200">
                <Clock className="h-3.5 w-3.5" /> ~{dailyTopic.estimatedMinutes} min
              </span>
            </div>
          </div>

          <h3 className="mt-4 text-xl font-extrabold text-slate-900">{dailyTopic.title}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{dailyTopic.description}</p>

          {dailyTopic.objectives.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {dailyTopic.objectives.map((obj, idx) => (
                <span
                  key={idx}
                  className="rounded-lg bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-700 border border-indigo-100"
                >
                  • {obj}
                </span>
              ))}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStartSession({ topicId: dailyTopic.id, mode: dailyTopic.mode })}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              <Mic className="h-4 w-4" /> Start Daily Session
            </button>
            <button
              type="button"
              onClick={() => onInspectTopic(dailyTopic)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Customize & Target Vocab
            </button>
            <button
              type="button"
              onClick={onBrowseTopics}
              className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 px-2 py-1"
            >
              Browse all topics →
            </button>
          </div>
        </div>
      )}

      {/* Recent Sessions & Focus Areas */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="h-4 w-4 text-indigo-600" /> Recent Speaking Sessions
            </h4>
          </div>
          {data?.recentSessions && data.recentSessions.length > 0 ? (
            <div className="space-y-2.5">
              {data.recentSessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onOpenSession(s.id)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left hover:border-indigo-300 hover:bg-indigo-50/40 transition"
                >
                  <div className="min-w-0 pr-3">
                    <div className="truncate text-sm font-bold text-slate-900">
                      {s.topicTitle || 'Free Conversation'}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                      <span>{MODE_LABELS[s.mode]}</span>
                      <span>•</span>
                      <span>{formatDuration(s.durationSeconds)}</span>
                      <span>•</span>
                      <span>{s.startedAt.slice(0, 10)}</span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      s.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {s.status}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              No sessions yet. Start today&apos;s recommended topic to get your first evidence-based feedback report.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-3">
            <TrendingUp className="h-4 w-4 text-indigo-600" /> Focus Areas From Your Transcripts
          </h4>
          {data?.recurringWeaknesses && data.recurringWeaknesses.length > 0 ? (
            <div className="space-y-2.5">
              {data.recurringWeaknesses.map((w, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                >
                  <div className="flex items-center justify-between text-xs font-bold text-indigo-700">
                    <span>{w.criterion.replace(/_/g, ' ')}</span>
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-indigo-800">
                      {w.count}× observed
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-700">{w.observation}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
              Recurring grammar, lexical, and fluency patterns will appear here once you complete a few sessions.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
