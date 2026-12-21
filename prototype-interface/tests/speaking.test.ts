import { describe, it, expect, beforeEach } from 'vitest'
import { STARTER_SPEAKING_TOPICS } from '../lib/speaking/content/starter-topics'
import { ALL_TAXONOMY_TOPICS } from '../lib/db/initial_topics'
import {
  attachTopicUserStatus,
  filterSpeakingTopics,
  recommendDailyTopic,
  sortTurnsInOrder,
} from '../lib/speaking/domain/recommendations'
import {
  canTransitionSessionStatus,
  canTransitionVoiceState,
  transitionSessionStatus,
  transitionVoiceState,
} from '../lib/speaking/domain/state-machine'
import { validateEvaluationResult } from '../lib/speaking/domain/evidence-validator'
import { evaluateTargetSensesDeterministic } from '../lib/speaking/domain/vocabulary-evaluator'
import { buildTutorSystemInstruction } from '../lib/speaking/providers/prompt-templates'
import { checkSpeakingRateLimit, resetSpeakingRateLimits } from '../lib/speaking/rate-limit'
import type { SpeakingSession, SpeakingTurn } from '../lib/speaking/domain/types'

const validTaxonomyIds = new Set(ALL_TAXONOMY_TOPICS.map((t) => t.id))

describe('Speaking Module — Starter Content & Taxonomy Alignment', () => {
  it('provides curated starter topics aligned with existing LinguaFlow taxonomy', () => {
    expect(STARTER_SPEAKING_TOPICS.length).toBeGreaterThanOrEqual(25)
    const slugs = new Set<string>()
    for (const topic of STARTER_SPEAKING_TOPICS) {
      expect(validTaxonomyIds.has(topic.categoryId)).toBe(true)
      expect(topic.prompts.length).toBeGreaterThanOrEqual(4)
      expect(topic.contentVersion).toBeTruthy()
      expect(slugs.has(topic.slug)).toBe(false)
      slugs.add(topic.slug)
    }
  })

  it('filters topics by category, mode, level, duration, and search query', () => {
    const ieltsTech = filterSpeakingTopics(STARTER_SPEAKING_TOPICS, {
      categoryId: 'tech',
      mode: 'ielts',
    })
    expect(ieltsTech.length).toBeGreaterThan(0)
    expect(ieltsTech.every((t) => t.categoryId === 'tech' && t.mode === 'ielts')).toBe(true)

    const shortRoleplay = filterSpeakingTopics(STARTER_SPEAKING_TOPICS, {
      mode: 'roleplay',
      durationBucket: '3-5',
    })
    expect(shortRoleplay.length).toBeGreaterThan(0)
    expect(shortRoleplay.every((t) => t.estimatedMinutes <= 5)).toBe(true)

    const queryMatch = filterSpeakingTopics(STARTER_SPEAKING_TOPICS, { q: 'morning' })
    expect(queryMatch.some((t) => t.slug.includes('morning'))).toBe(true)
  })

  it('recommends a stable daily topic and prioritizes uncompleted level-matched topics', () => {
    const rec1 = recommendDailyTopic(STARTER_SPEAKING_TOPICS, [], 'B1', '2026-12-21')
    const rec2 = recommendDailyTopic(STARTER_SPEAKING_TOPICS, [], 'B1', '2026-12-21')
    expect(rec1).not.toBeNull()
    expect(rec1?.id).toBe(rec2?.id)

    const fakeCompletedSession: SpeakingSession = {
      id: 'sess_1',
      userId: 'user_1',
      topicId: rec1!.id,
      mode: rec1!.mode,
      status: 'completed',
      persona: 'friendly',
      voiceConfig: {
        lang: 'en-US',
        rate: 1.0,
        correctionPolicy: 'session_end',
        audioStorageConsent: false,
        maxSessionMinutes: 10,
      },
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      durationSeconds: 300,
      provider: 'browser_web_speech',
      contentVersion: '1.0.0',
      createdAt: new Date().toISOString(),
    }

    const enriched = attachTopicUserStatus(STARTER_SPEAKING_TOPICS, [fakeCompletedSession])
    const completedTopic = enriched.find((t) => t.id === rec1!.id)
    expect(completedTopic?.userStatus).toBe('completed')

    const nextRec = recommendDailyTopic(STARTER_SPEAKING_TOPICS, [fakeCompletedSession], 'B1', '2026-12-21')
    expect(nextRec?.id).not.toBe(rec1!.id)
  })
})

describe('Speaking Module — Voice & Session State Machines', () => {
  it('enforces valid voice state transitions and blocks invalid ones', () => {
    expect(canTransitionVoiceState('connecting', 'ready')).toBe(true)
    expect(transitionVoiceState('ready', 'user_listening')).toBe('user_listening')
    expect(transitionVoiceState('user_listening', 'user_speaking')).toBe('user_speaking')
    expect(transitionVoiceState('user_speaking', 'processing')).toBe('processing')
    expect(transitionVoiceState('processing', 'ai_speaking')).toBe('ai_speaking')
    expect(canTransitionVoiceState('completed', 'user_listening')).toBe(false)
    expect(() => transitionVoiceState('completed', 'ready')).toThrow()
  })

  it('enforces valid session lifecycle transitions', () => {
    expect(canTransitionSessionStatus('created', 'active')).toBe(true)
    expect(transitionSessionStatus('active', 'paused')).toBe('paused')
    expect(transitionSessionStatus('paused', 'completed')).toBe('completed')
    expect(canTransitionSessionStatus('completed', 'active')).toBe(false)
    expect(() => transitionSessionStatus('completed', 'paused')).toThrow()
  })

  it('orders transcript turns deterministically by sequenceNumber', () => {
    const unordered = [
      { sequenceNumber: 3, startedAt: '2026-12-21T10:02:00Z', id: 't3' },
      { sequenceNumber: 1, startedAt: '2026-12-21T10:00:00Z', id: 't1' },
      { sequenceNumber: 2, startedAt: '2026-12-21T10:01:00Z', id: 't2' },
    ]
    const ordered = sortTurnsInOrder(unordered)
    expect(ordered.map((t) => t.id)).toEqual(['t1', 't2', 't3'])
  })
})

describe('Speaking Module — Evidence-Based Feedback Validator', () => {
  const sampleTurns: SpeakingTurn[] = [
    {
      id: 'turn_ai_1',
      sessionId: 'sess_1',
      sequenceNumber: 1,
      speaker: 'ai',
      transcriptText: 'What helps you relax after a busy week?',
      transcriptStatus: 'final',
      startedAt: '2026-12-21T10:00:00Z',
      endedAt: '2026-12-21T10:00:05Z',
    },
    {
      id: 'turn_user_1',
      sessionId: 'sess_1',
      sequenceNumber: 2,
      speaker: 'user',
      transcriptText: 'Usually I go to a quiet park because it help me relax and clear my mind.',
      transcriptStatus: 'final',
      startedAt: '2026-12-21T10:00:10Z',
      endedAt: '2026-12-21T10:00:20Z',
    },
  ]

  it('keeps verified transcript-grounded findings and drops fabricated quotes or invalid turn IDs', () => {
    const validated = validateEvaluationResult(
      {
        overallEstimate: { value: 6.2, confidence: 'medium' },
        summary: 'Good response with one agreement error.',
        items: [
          {
            criterion: 'grammatical_range_accuracy',
            priority: 'high',
            observation: 'Subject-verb agreement',
            evidenceTurnId: 'turn_user_1',
            quote: 'it help me relax',
            suggestedCorrection: 'it helps me relax',
            explanation: 'Third-person singular requires -s.',
            practiceTip: 'Check verbs after he/she/it.',
            confidence: 'high',
          },
          {
            criterion: 'lexical_resource',
            priority: 'medium',
            observation: 'Fabricated quote',
            evidenceTurnId: 'turn_user_1',
            quote: 'this phrase was never spoken',
            suggestedCorrection: 'something else',
            explanation: 'Should be dropped.',
          },
          {
            criterion: 'grammatical_range_accuracy',
            priority: 'medium',
            observation: 'Wrong speaker turn',
            evidenceTurnId: 'turn_ai_1',
            quote: 'What helps you relax',
            suggestedCorrection: 'N/A',
            explanation: 'AI turn cannot be attributed to learner.',
          },
          {
            criterion: 'pronunciation',
            priority: 'high',
            observation: 'Hallucinated pronunciation claim from text',
            evidenceTurnId: 'turn_user_1',
            quote: 'quiet park',
            suggestedCorrection: 'quiet park',
            explanation: 'Should be rejected when no audio assessment ran.',
          },
        ],
        pronunciation: {
          available: true,
          estimate: 7.0,
          reason: 'LLM guessed from transcript',
        },
      },
      sampleTurns,
      { hasValidatedAudioAssessment: false }
    )

    // Only the 1 grounded grammar item survives
    expect(validated.items).toHaveLength(1)
    expect(validated.droppedUnverifiedCount).toBe(3)
    expect(validated.items[0].quote).toBe('it help me relax')
    expect(validated.items[0].evidenceStartOffset).toBeGreaterThan(0)
    expect(validated.items[0].evidenceEndOffset).toBe(
      validated.items[0].evidenceStartOffset + 'it help me relax'.length
    )

    // Pronunciation must be marked unavailable when no audio assessment ran
    expect(validated.pronunciation.available).toBe(false)
    expect(validated.pronunciation.estimate).toBeNull()

    // Estimate is rounded to 0.5 and explicitly labeled as Practice estimate
    expect(validated.overallEstimate).toBe(6.0)
    expect(validated.estimateLabel).toBe('Practice estimate')
    expect(validated.limitations.some((l) => l.toLowerCase().includes('not an official ielts'))).toBe(true)
  })
})

describe('Speaking Module — Target Vocabulary Sense Evaluation & Rate Limiting', () => {
  beforeEach(() => {
    resetSpeakingRateLimits()
  })

  it('evaluates exact sense IDs with transcript evidence without mutating external SRS state', () => {
    const turns: SpeakingTurn[] = [
      {
        id: 't_u1',
        sessionId: 's1',
        sequenceNumber: 2,
        speaker: 'user',
        transcriptText: 'My laptop has become an indispensable tool for organizing my daily study routine.',
        transcriptStatus: 'final',
        startedAt: '2026-12-21T10:00:10Z',
        endedAt: '2026-12-21T10:00:20Z',
      },
    ]

    const outcomes = evaluateTargetSensesDeterministic(
      [
        {
          senseId: 'card_001',
          term: 'indispensable',
          intendedDefinition: 'absolutely necessary',
        },
        {
          senseId: 'card_002',
          term: 'mitigate',
          intendedDefinition: 'make less severe or painful',
        },
      ],
      turns
    )

    expect(outcomes).toHaveLength(2)
    expect(outcomes[0].senseId).toBe('card_001')
    expect(outcomes[0].outcome).toBe('used_correctly')
    expect(outcomes[0].evidenceTurnId).toBe('t_u1')
    expect(outcomes[0].evidenceText).toContain('indispensable')

    expect(outcomes[1].senseId).toBe('card_002')
    expect(outcomes[1].outcome).toBe('not_used')
    expect(outcomes[1].evidenceTurnId).toBeNull()
  })

  it('builds server-side tutor instructions from validated enums', () => {
    const prompt = buildTutorSystemInstruction({
      topicTitle: 'AI & the Future of Work',
      objectives: ['Speculate about future trends'],
      learnerLevel: 'B2',
      mode: 'debate',
      persona: 'examiner',
      correctionPolicy: 'session_end',
      targetWords: [{ term: 'mitigate', definition: 'make less severe' }],
      remainingSeconds: 420,
    })
    expect(prompt).toContain('AI & the Future of Work')
    expect(prompt).toContain('mitigate')
    expect(prompt).toContain('Do NOT interrupt')
  })

  it('enforces sliding-window rate limits per user key', () => {
    expect(checkSpeakingRateLimit('user_a', 2, 60_000).allowed).toBe(true)
    expect(checkSpeakingRateLimit('user_a', 2, 60_000).allowed).toBe(true)
    const blocked = checkSpeakingRateLimit('user_a', 2, 60_000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1)
    expect(checkSpeakingRateLimit('user_b', 2, 60_000).allowed).toBe(true)
  })
})
