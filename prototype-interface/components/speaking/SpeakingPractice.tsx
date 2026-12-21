'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  BarChart3,
  BookMarked,
  History,
  Home,
  Loader2,
  Mic,
} from 'lucide-react'
import type {
  SpeakingSession,
  SpeakingSessionTargetSense,
  SpeakingTopic,
  SpeakingTurn,
  SpeakingUserPreferences,
} from '@/lib/speaking/domain/types'
import { SpeakingDashboardView } from './SpeakingDashboardView'
import { TopicLibraryView } from './TopicLibraryView'
import { LiveVoiceSessionView } from './LiveVoiceSessionView'
import { SessionReviewView } from './SessionReviewView'
import { SpeakingProgressView } from './SpeakingProgressView'
import type {
  SpeakingDashboardData,
  SpeakingTab,
  StartSessionOptions,
} from './types'

export function SpeakingPractice() {
  const [activeTab, setActiveTab] = useState<SpeakingTab>('home')
  const [dashboard, setDashboard] = useState<SpeakingDashboardData | null>(null)
  const [loadingDashboard, setLoadingDashboard] = useState(true)
  const [startingSession, setStartingSession] = useState(false)
  const [globalError, setGlobalError] = useState<string | null>(null)

  // Cross-tab navigation state
  const [inspectedTopic, setInspectedTopic] = useState<SpeakingTopic | null>(null)
  const [activeSession, setActiveSession] = useState<SpeakingSession | null>(null)
  const [activeTurns, setActiveTurns] = useState<SpeakingTurn[]>([])
  const [activeTargetSenses, setActiveTargetSenses] = useState<SpeakingSessionTargetSense[]>([])
  const [selectedReviewSessionId, setSelectedReviewSessionId] = useState<string | null>(null)

  const loadDashboard = useCallback(() => {
    setLoadingDashboard(true)
    fetch('/api/speaking/dashboard')
      .then((res) => {
        if (!res.ok) throw new Error('Please sign in to access Speaking Practice.')
        return res.json()
      })
      .then((data) => {
        setDashboard(data)
        setGlobalError(null)
        setLoadingDashboard(false)
      })
      .catch((err) => {
        setGlobalError(err?.message || 'Could not load speaking dashboard.')
        setLoadingDashboard(false)
      })
  }, [])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  const handleStartSession = async (opts: StartSessionOptions) => {
    if (startingSession) return
    setStartingSession(true)
    setGlobalError(null)
    try {
      const res = await fetch('/api/speaking/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      })
      const data = await res.json()
      if (!res.ok || !data.session) {
        throw new Error(data?.error?.message || 'Could not start speaking session.')
      }

      setActiveSession(data.session)
      setActiveTurns(data.openingTurn ? [data.openingTurn] : [])
      setActiveTargetSenses(
        Array.isArray(data.targetSenses)
          ? data.targetSenses.map((s: any, idx: number) => ({
              id: `ts_${idx}`,
              sessionId: data.session.id,
              senseId: s.senseId,
              targetWord: s.term,
              intendedDefinition: s.intendedDefinition,
              outcome: 'not_used',
              evidenceTurnId: null,
              evidenceText: null,
              explanation: null,
              confidence: 'low',
              evaluationVersion: 'pending',
            }))
          : []
      )
      setActiveTab('practice')
    } catch (err: any) {
      setGlobalError(err?.message || 'Failed to create speaking session.')
    } finally {
      setStartingSession(false)
    }
  }

  const handleSessionFinalized = (sessionId: string) => {
    setActiveSession(null)
    setActiveTurns([])
    setActiveTargetSenses([])
    setSelectedReviewSessionId(sessionId)
    setActiveTab('sessions')
    loadDashboard()
  }

  const handlePreferencesSaved = (prefs: SpeakingUserPreferences) => {
    setDashboard((prev) => (prev ? { ...prev, preferences: prefs } : prev))
  }

  const tabs: Array<{ id: SpeakingTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'topics', label: 'Topics', icon: BookMarked },
    { id: 'practice', label: activeSession ? 'Practice (Live)' : 'Practice', icon: Mic },
    { id: 'sessions', label: 'My Sessions', icon: History },
    { id: 'progress', label: 'Progress', icon: BarChart3 },
  ]

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 px-4 pt-4 pb-16 sm:px-6 sm:pt-6 lg:px-8">
      {/* Compact Header + Single-Row Horizontal Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-[var(--primary)]">
              <Mic className="h-3.5 w-3.5" /> Speaking
            </span>
            <span className="text-[var(--muted)]">·</span>
            <h2 className="truncate text-lg font-extrabold text-[var(--foreground)]">
              Daily English Speaking Practice
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {startingSession && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-bold text-[var(--primary)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Starting...
            </span>
          )}

          <div
            role="tablist"
            aria-label="Speaking module navigation"
            style={{ display: 'inline-flex', flexDirection: 'row', flexWrap: 'nowrap' }}
            className="max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-2xs"
          >
            {tabs.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'bg-[var(--primary)] text-white shadow-2xs'
                      : 'text-[var(--muted)] hover:bg-[var(--bg-card-secondary)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {globalError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300"
        >
          {globalError}
        </div>
      )}

      {/* Tab Content */}
      {activeTab === 'home' && (
        <SpeakingDashboardView
          data={dashboard}
          loading={loadingDashboard}
          onStartSession={handleStartSession}
          onInspectTopic={(topic) => {
            setInspectedTopic(topic)
            setActiveTab('topics')
          }}
          onBrowseTopics={() => {
            setInspectedTopic(null)
            setActiveTab('topics')
          }}
          onOpenSession={(sessionId) => {
            setSelectedReviewSessionId(sessionId)
            setActiveTab('sessions')
          }}
        />
      )}

      {activeTab === 'topics' && (
        <TopicLibraryView
          initialSelectedTopic={inspectedTopic}
          availableVocabSenses={dashboard?.suggestedVocabularySenses || []}
          defaultPersona={dashboard?.preferences?.defaultPersona || 'friendly'}
          defaultConsent={dashboard?.preferences?.audioStorageConsent || false}
          onClearInitialTopic={() => setInspectedTopic(null)}
          onStartSession={handleStartSession}
        />
      )}

      {activeTab === 'practice' && (
        <LiveVoiceSessionView
          session={activeSession}
          initialTurns={activeTurns}
          targetSenses={activeTargetSenses}
          showTranscriptDefault={dashboard?.preferences?.showTranscriptDefault ?? true}
          onSessionFinalized={handleSessionFinalized}
          onPickTopic={() => setActiveTab('topics')}
        />
      )}

      {activeTab === 'sessions' && (
        <SessionReviewView
          selectedSessionId={selectedReviewSessionId}
          onSelectSession={setSelectedReviewSessionId}
          onRetrySessionCreated={({ session, openingTurn }) => {
            setActiveSession(session)
            setActiveTurns(openingTurn ? [openingTurn] : [])
            setActiveTargetSenses([])
            setActiveTab('practice')
          }}
        />
      )}

      {activeTab === 'progress' && (
        <SpeakingProgressView
          preferences={dashboard?.preferences || null}
          onPreferencesSaved={handlePreferencesSaved}
        />
      )}
    </div>
  )
}
