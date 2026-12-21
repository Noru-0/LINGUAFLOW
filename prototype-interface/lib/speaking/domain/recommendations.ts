import type { SpeakingMode, SpeakingSession, SpeakingTopic, TopicProgressStatus } from './types'

export interface TopicFilterOptions {
  categoryId?: string | null
  level?: string | null
  mode?: SpeakingMode | string | null
  durationBucket?: '3-5' | '5-10' | '10-15' | '15+' | string | null
  status?: TopicProgressStatus | string | null
  q?: string | null
}

const CEFR_ORDER: Record<string, number> = {
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
}

export function attachTopicUserStatus(
  topics: SpeakingTopic[],
  userSessions: SpeakingSession[]
): SpeakingTopic[] {
  const byTopic = new Map<string, SpeakingSession[]>()
  for (const s of userSessions) {
    if (!s.topicId) continue
    const list = byTopic.get(s.topicId) || []
    list.push(s)
    byTopic.set(s.topicId, list)
  }

  const now = Date.now()
  const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000

  return topics.map((topic) => {
    const sessions = byTopic.get(topic.id) || []
    const completed = sessions.filter((s) => s.status === 'completed')
    const inProgress = sessions.some((s) => s.status === 'active' || s.status === 'paused' || s.status === 'created')

    let userStatus: TopicProgressStatus = 'new'
    if (inProgress) {
      userStatus = 'in_progress'
    } else if (completed.length > 0) {
      const latestCompleted = completed
        .map((s) => new Date(s.endedAt || s.startedAt).getTime())
        .sort((a, b) => b - a)[0]
      userStatus = now - latestCompleted > FOURTEEN_DAYS_MS ? 'revisit' : 'completed'
    }

    return {
      ...topic,
      userStatus,
      completedCount: completed.length,
    }
  })
}

export function filterSpeakingTopics(
  topics: SpeakingTopic[],
  filters: TopicFilterOptions
): SpeakingTopic[] {
  return topics.filter((topic) => {
    if (!topic.isPublished) return false

    if (filters.categoryId && filters.categoryId !== 'all' && topic.categoryId !== filters.categoryId) {
      return false
    }

    if (filters.mode && filters.mode !== 'all' && topic.mode !== filters.mode) {
      return false
    }

    if (filters.level && filters.level !== 'all') {
      const targetOrder = CEFR_ORDER[filters.level.toUpperCase()]
      const minOrder = CEFR_ORDER[topic.levelMin.toUpperCase()] ?? 1
      const maxOrder = CEFR_ORDER[topic.levelMax.toUpperCase()] ?? 6
      if (targetOrder && (targetOrder < minOrder || targetOrder > maxOrder)) {
        return false
      }
    }

    if (filters.durationBucket && filters.durationBucket !== 'all') {
      const m = topic.estimatedMinutes
      if (filters.durationBucket === '3-5' && (m < 3 || m > 5)) return false
      if (filters.durationBucket === '5-10' && (m < 5 || m > 10)) return false
      if (filters.durationBucket === '10-15' && (m < 10 || m > 15)) return false
      if (filters.durationBucket === '15+' && m < 15) return false
    }

    if (filters.status && filters.status !== 'all') {
      if ((topic.userStatus || 'new') !== filters.status) return false
    }

    if (filters.q && filters.q.trim()) {
      const q = filters.q.trim().toLowerCase()
      const hay = `${topic.title} ${topic.description} ${topic.objectives.join(' ')} ${topic.categoryId}`.toLowerCase()
      if (!hay.includes(q)) return false
    }

    return true
  })
}

/**
 * Deterministic daily topic recommendation using user's preferred level and session history.
 * Prioritizes:
 * 1. Topics matching preferred level that haven't been completed yet
 * 2. Topics marked for revisit (>14 days since last completion)
 * 3. Rotates deterministically by calendar date so the recommendation is stable throughout the day.
 */
export function recommendDailyTopic(
  topics: SpeakingTopic[],
  userSessions: SpeakingSession[],
  preferredLevel: string = 'B1',
  dateIso: string = new Date().toISOString().slice(0, 10)
): SpeakingTopic | null {
  const enriched = attachTopicUserStatus(
    topics.filter((t) => t.isPublished),
    userSessions
  )
  if (enriched.length === 0) return null

  const prefOrder = CEFR_ORDER[preferredLevel.toUpperCase()] ?? 3
  const levelMatches = enriched.filter((t) => {
    const min = CEFR_ORDER[t.levelMin.toUpperCase()] ?? 1
    const max = CEFR_ORDER[t.levelMax.toUpperCase()] ?? 6
    return prefOrder >= min && prefOrder <= max
  })

  const pool = levelMatches.length > 0 ? levelMatches : enriched
  const uncompleted = pool.filter((t) => t.userStatus === 'new' || t.userStatus === 'revisit')
  const candidates = uncompleted.length > 0 ? uncompleted : pool

  // Stable daily hash
  let hash = 0
  for (let i = 0; i < dateIso.length; i++) {
    hash = (hash * 31 + dateIso.charCodeAt(i)) >>> 0
  }
  return candidates[hash % candidates.length]
}

export function sortTurnsInOrder<T extends { sequenceNumber: number; startedAt?: string }>(turns: T[]): T[] {
  return [...turns].sort((a, b) => {
    if (a.sequenceNumber !== b.sequenceNumber) {
      return a.sequenceNumber - b.sequenceNumber
    }
    return (a.startedAt || '').localeCompare(b.startedAt || '')
  })
}
