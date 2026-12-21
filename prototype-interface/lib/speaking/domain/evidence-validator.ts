import type {
  ConfidenceLevel,
  CriterionSummary,
  FeedbackCriterion,
  FeedbackPriority,
  PronunciationAssessmentStatus,
  SpeakingTurn,
} from './types'

export const SPEAKING_RUBRIC_VERSION = 'speaking-rubric-v1.0.0'

export interface RawFeedbackEvidenceItem {
  criterion?: string
  priority?: string
  observation?: string
  evidenceTurnId?: string
  quote?: string
  suggestedCorrection?: string
  explanation?: string
  practiceTip?: string
  confidence?: string
}

export interface RawEvaluationPayload {
  overallEstimate?: {
    value?: number | null
    label?: string
    confidence?: string
    limitations?: string[]
  }
  summary?: string
  strengths?: string[]
  improvements?: string[]
  criteria?: Array<{
    name?: string
    estimate?: number | null
    strengths?: string[]
    improvements?: string[]
  }>
  items?: RawFeedbackEvidenceItem[]
  pronunciation?: {
    available?: boolean
    reason?: string
    estimate?: number | null
  }
}

export interface ValidatedFeedbackItem {
  criterion: FeedbackCriterion
  priority: FeedbackPriority
  observation: string
  evidenceTurnId: string
  quote: string
  evidenceStartOffset: number
  evidenceEndOffset: number
  suggestedCorrection: string
  explanation: string
  practiceTip: string
  confidence: ConfidenceLevel
}

export interface ValidatedEvaluationResult {
  rubricVersion: string
  overallEstimate: number | null
  estimateLabel: string
  limitations: string[]
  confidence: ConfidenceLevel
  summary: string
  strengths: string[]
  improvements: string[]
  criteriaSummaries: CriterionSummary[]
  pronunciation: PronunciationAssessmentStatus
  items: ValidatedFeedbackItem[]
  droppedUnverifiedCount: number
}

const VALID_CRITERIA = new Set<FeedbackCriterion>([
  'fluency_coherence',
  'lexical_resource',
  'grammatical_range_accuracy',
  'pronunciation',
])

const VALID_PRIORITIES = new Set<FeedbackPriority>(['high', 'medium', 'low'])
const VALID_CONFIDENCE = new Set<ConfidenceLevel>(['high', 'medium', 'low'])

function normalizeEstimate(val: unknown): number | null {
  if (typeof val !== 'number' || Number.isNaN(val)) return null
  const clamped = Math.min(9.0, Math.max(1.0, val))
  return Math.round(clamped * 2) / 2
}

function normalizeConfidence(val: unknown): ConfidenceLevel {
  if (typeof val === 'string' && VALID_CONFIDENCE.has(val as ConfidenceLevel)) {
    return val as ConfidenceLevel
  }
  return 'medium'
}

function normalizePriority(val: unknown): FeedbackPriority {
  if (typeof val === 'string' && VALID_PRIORITIES.has(val as FeedbackPriority)) {
    return val as FeedbackPriority
  }
  return 'medium'
}

function findEvidenceOffsets(transcript: string, quote: string): { start: number; end: number } | null {
  const trimmedQuote = quote.trim()
  if (!trimmedQuote) return null

  // Exact match first
  const exactIndex = transcript.indexOf(trimmedQuote)
  if (exactIndex !== -1) {
    return { start: exactIndex, end: exactIndex + trimmedQuote.length }
  }

  // Case-insensitive match
  const lowerTranscript = transcript.toLowerCase()
  const lowerQuote = trimmedQuote.toLowerCase()
  const ciIndex = lowerTranscript.indexOf(lowerQuote)
  if (ciIndex !== -1) {
    return { start: ciIndex, end: ciIndex + trimmedQuote.length }
  }

  return null
}

/**
 * Validates and grounds an AI or heuristic evaluation payload against actual learner turns.
 * Rules enforced from LINGUAFLOW Speaking Specification Section 9:
 * 1. Every finding MUST reference an actual user turn ID and an exact substring quote in that turn.
 *    If evidence is missing or fabricated, the finding is dropped (never fabricated).
 * 2. Pronunciation scores are NEVER accepted unless `hasValidatedAudioAssessment === true`.
 * 3. Overall score is explicitly labeled "Practice estimate" with non-official limitations.
 */
export function validateEvaluationResult(
  raw: RawEvaluationPayload,
  turns: SpeakingTurn[],
  options: { hasValidatedAudioAssessment?: boolean } = {}
): ValidatedEvaluationResult {
  const hasAudioAssessment = Boolean(options.hasValidatedAudioAssessment)
  const userTurns = turns.filter(
    (t) => t.speaker === 'user' && t.transcriptText.trim().length > 0
  )
  const userTurnMap = new Map<string, SpeakingTurn>(userTurns.map((t) => [t.id, t]))

  const validatedItems: ValidatedFeedbackItem[] = []
  let droppedUnverifiedCount = 0

  const rawItems = Array.isArray(raw.items) ? raw.items : []
  for (const item of rawItems) {
    const criterion = item.criterion as FeedbackCriterion
    if (!VALID_CRITERIA.has(criterion)) {
      droppedUnverifiedCount++
      continue
    }

    // Never allow transcript-only pronunciation findings
    if (criterion === 'pronunciation' && !hasAudioAssessment) {
      droppedUnverifiedCount++
      continue
    }

    const turnId = typeof item.evidenceTurnId === 'string' ? item.evidenceTurnId.trim() : ''
    const quote = typeof item.quote === 'string' ? item.quote.trim() : ''
    const observation = typeof item.observation === 'string' ? item.observation.trim() : ''
    const suggestedCorrection =
      typeof item.suggestedCorrection === 'string' ? item.suggestedCorrection.trim() : ''
    const explanation = typeof item.explanation === 'string' ? item.explanation.trim() : ''
    const practiceTip = typeof item.practiceTip === 'string' ? item.practiceTip.trim() : ''

    if (!turnId || !quote || !observation) {
      droppedUnverifiedCount++
      continue
    }

    const turn = userTurnMap.get(turnId)
    if (!turn) {
      droppedUnverifiedCount++
      continue
    }

    const offsets = findEvidenceOffsets(turn.transcriptText, quote)
    if (!offsets) {
      droppedUnverifiedCount++
      continue
    }

    validatedItems.push({
      criterion,
      priority: normalizePriority(item.priority),
      observation,
      evidenceTurnId: turn.id,
      quote: turn.transcriptText.slice(offsets.start, offsets.end),
      evidenceStartOffset: offsets.start,
      evidenceEndOffset: offsets.end,
      suggestedCorrection: suggestedCorrection || quote,
      explanation: explanation || observation,
      practiceTip: practiceTip || 'Practice repeating the corrected phrase aloud naturally.',
      confidence: normalizeConfidence(item.confidence),
    })
  }

  const rawCriteria = Array.isArray(raw.criteria) ? raw.criteria : []
  const criteriaSummaries: CriterionSummary[] = (
    ['fluency_coherence', 'lexical_resource', 'grammatical_range_accuracy'] as FeedbackCriterion[]
  ).map((name) => {
    const found = rawCriteria.find((c) => c.name === name)
    return {
      name,
      estimate: userTurns.length > 0 ? normalizeEstimate(found?.estimate) : null,
      strengths: Array.isArray(found?.strengths)
        ? found.strengths.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : [],
      improvements: Array.isArray(found?.improvements)
        ? found.improvements.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : [],
    }
  })

  const pronunciation: PronunciationAssessmentStatus = hasAudioAssessment
    ? {
        available: true,
        reason: raw.pronunciation?.reason || 'Evaluated using validated audio speech assessment.',
        estimate: normalizeEstimate(raw.pronunciation?.estimate),
      }
    : {
        available: false,
        reason:
          'No validated audio assessment was run. Transcript-only analysis cannot establish pronunciation quality.',
        estimate: null,
      }

  const limitations = new Set<string>([
    'Practice estimate only; not an official IELTS score.',
  ])
  if (!hasAudioAssessment) {
    limitations.add('Pronunciation was not assessed because no validated audio assessment ran.')
  }
  if (userTurns.length < 3) {
    limitations.add('Short session with limited spoken turns; estimate confidence is lower.')
  }
  if (Array.isArray(raw.overallEstimate?.limitations)) {
    for (const lim of raw.overallEstimate.limitations) {
      if (typeof lim === 'string' && lim.trim()) {
        limitations.add(lim.trim())
      }
    }
  }

  const totalUserWords = userTurns.reduce(
    (sum, t) => sum + t.transcriptText.trim().split(/\s+/).filter(Boolean).length,
    0
  )

  const overallEstimate =
    userTurns.length === 0 || totalUserWords < 5
      ? null
      : normalizeEstimate(raw.overallEstimate?.value)

  const confidence: ConfidenceLevel =
    userTurns.length < 2 || totalUserWords < 25
      ? 'low'
      : normalizeConfidence(raw.overallEstimate?.confidence)

  return {
    rubricVersion: SPEAKING_RUBRIC_VERSION,
    overallEstimate,
    estimateLabel: 'Practice estimate',
    limitations: Array.from(limitations),
    confidence,
    summary:
      typeof raw.summary === 'string' && raw.summary.trim()
        ? raw.summary.trim()
        : userTurns.length === 0
          ? 'No learner spoken turns were recorded in this session.'
          : `Completed ${userTurns.length} spoken turn(s) (${totalUserWords} words). Review the transcript-grounded notes below.`,
    strengths: Array.isArray(raw.strengths)
      ? raw.strengths.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [],
    improvements: Array.isArray(raw.improvements)
      ? raw.improvements.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [],
    criteriaSummaries,
    pronunciation,
    items: validatedItems,
    droppedUnverifiedCount,
  }
}
