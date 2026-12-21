import type { ConfidenceLevel, SpeakingTurn, TargetSenseOutcome } from './types'

export const VOCAB_EVALUATION_VERSION = 'speaking-sense-eval-v1.0.0'

export interface TargetSenseInput {
  senseId: string
  term: string
  intendedDefinition: string
  partOfSpeech?: string | null
}

export interface EvaluatedTargetSense {
  senseId: string
  targetWord: string
  intendedDefinition: string
  outcome: TargetSenseOutcome
  evidenceTurnId: string | null
  evidenceText: string | null
  explanation: string
  confidence: ConfidenceLevel
  evaluationVersion: string
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function buildMorphologicalPattern(term: string): RegExp {
  const clean = term.trim().toLowerCase()
  const escaped = escapeRegExp(clean)
  // Support basic inflectional endings (s/es/ed/ing/d) for single words, exact phrase for multi-word
  if (!clean.includes(' ') && clean.length >= 3) {
    const stem = clean.endsWith('e') ? escapeRegExp(clean.slice(0, -1)) : escaped
    return new RegExp(`\\b(?:${escaped}(?:s|es|ed|d|ing)?|${stem}(?:ing|ed|es))\\b`, 'i')
  }
  return new RegExp(`\\b${escaped}\\b`, 'i')
}

function extractContextSnippet(text: string, matchIndex: number, matchLength: number): string {
  const start = Math.max(0, matchIndex - 45)
  const end = Math.min(text.length, matchIndex + matchLength + 45)
  const prefix = start > 0 ? '...' : ''
  const suffix = end < text.length ? '...' : ''
  return `${prefix}${text.slice(start, end).trim()}${suffix}`
}

/**
 * Evaluates target vocabulary senses against actual learner turns.
 * Safeguards per Specification Section 10:
 * - Always keyed by exact `senseId`.
 * - Never mutates SRS scheduling or downgrades card learning status.
 * - Surface-word match alone gives at most `medium` confidence unless confirmed by contextual LLM evaluation.
 */
export function evaluateTargetSensesDeterministic(
  targetSenses: TargetSenseInput[],
  turns: SpeakingTurn[]
): EvaluatedTargetSense[] {
  const userTurns = turns.filter((t) => t.speaker === 'user' && t.transcriptText.trim().length > 0)

  return targetSenses.map((sense) => {
    const pattern = buildMorphologicalPattern(sense.term)

    for (const turn of userTurns) {
      const match = pattern.exec(turn.transcriptText)
      if (match) {
        const snippet = extractContextSnippet(turn.transcriptText, match.index, match[0].length)
        const wordCount = turn.transcriptText.trim().split(/\s+/).filter(Boolean).length

        // If the learner only uttered the isolated word without context, mark as used_with_error / low confidence
        if (wordCount < 4) {
          return {
            senseId: sense.senseId,
            targetWord: sense.term,
            intendedDefinition: sense.intendedDefinition,
            outcome: 'used_with_error',
            evidenceTurnId: turn.id,
            evidenceText: snippet,
            explanation: `The word "${match[0]}" appeared, but the sentence was too short to confirm the intended sense ("${sense.intendedDefinition}"). Try using it in a full sentence.`,
            confidence: 'low',
            evaluationVersion: VOCAB_EVALUATION_VERSION,
          }
        }

        return {
          senseId: sense.senseId,
          targetWord: sense.term,
          intendedDefinition: sense.intendedDefinition,
          outcome: 'used_correctly',
          evidenceTurnId: turn.id,
          evidenceText: snippet,
          explanation: `Detected "${match[0]}" in spoken context. Verify that your usage matches the intended meaning: ${sense.intendedDefinition}.`,
          confidence: 'medium',
          evaluationVersion: VOCAB_EVALUATION_VERSION,
        }
      }
    }

    return {
      senseId: sense.senseId,
      targetWord: sense.term,
      intendedDefinition: sense.intendedDefinition,
      outcome: 'not_used',
      evidenceTurnId: null,
      evidenceText: null,
      explanation: `Target sense "${sense.term}" (${sense.intendedDefinition}) was not used in this session.`,
      confidence: 'high',
      evaluationVersion: VOCAB_EVALUATION_VERSION,
    }
  })
}
