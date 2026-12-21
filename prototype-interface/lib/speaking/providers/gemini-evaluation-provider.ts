import axios from 'axios'
import type { SpeakingEvaluationInput, SpeakingEvaluationOutput, SpeakingEvaluationProvider } from './interfaces'
import {
  type RawEvaluationPayload,
  type RawFeedbackEvidenceItem,
  validateEvaluationResult,
} from '../domain/evidence-validator'
import {
  type EvaluatedTargetSense,
  VOCAB_EVALUATION_VERSION,
  evaluateTargetSensesDeterministic,
} from '../domain/vocabulary-evaluator'
import { buildEvaluationPrompt } from './prompt-templates'
import type { ConfidenceLevel, SpeakingTurn, TargetSenseOutcome } from '../domain/types'

function buildDeterministicRawEvaluation(turns: SpeakingTurn[]): RawEvaluationPayload {
  const userTurns = turns.filter((t) => t.speaker === 'user' && t.transcriptText.trim().length > 0)
  const totalWords = userTurns.reduce(
    (sum, t) => sum + t.transcriptText.trim().split(/\s+/).filter(Boolean).length,
    0
  )
  const avgWordsPerTurn = userTurns.length > 0 ? totalWords / userTurns.length : 0

  const items: RawFeedbackEvidenceItem[] = []

  // Pattern-based checks strictly grounded in real substrings of learner turns
  const grammarPatterns: Array<{
    regex: RegExp
    observation: string
    fix: (match: string) => string
    explanation: string
    tip: string
  }> = [
    {
      regex: /\b(he|she|it)\s+(go|have|do|make|help|need|want|like|work|feel)\b/i,
      observation: 'Third-person singular verb agreement',
      fix: (m) => {
        const [subj, verb] = m.split(/\s+/)
        const v = verb.toLowerCase()
        const fixedVerb = v === 'have' ? 'has' : v === 'go' ? 'goes' : v === 'do' ? 'does' : `${verb}s`
        return `${subj} ${fixedVerb}`
      },
      explanation: 'In the present simple, third-person singular subjects (he/she/it) require -s/-es on the verb.',
      tip: 'Pause briefly after "he/she/it" to check the verb ending.',
    },
    {
      regex: /\bi\s+am\s+agree\b/i,
      observation: 'Auxiliary verb with "agree"',
      fix: () => 'I agree',
      explanation: '"Agree" is a main verb, so it does not take "am/is/are".',
      tip: 'Say "I agree" or "I completely agree" instead of "I am agree".',
    },
    {
      regex: /\bvery\s+(good|bad|big|nice|important)\b/i,
      observation: 'Opportunity for more precise vocabulary',
      fix: (m) => {
        const lower = m.toLowerCase()
        if (lower.includes('good')) return 'valuable / rewarding'
        if (lower.includes('bad')) return 'challenging / detrimental'
        if (lower.includes('big')) return 'significant / substantial'
        if (lower.includes('important')) return 'essential / indispensable'
        return 'pleasant / enjoyable'
      },
      explanation: 'Replacing "very + basic adjective" with a more precise adjective improves lexical resource.',
      tip: 'Practice swapping "very + adjective" with one stronger adjective.',
    },
  ]

  for (const turn of userTurns) {
    for (const rule of grammarPatterns) {
      const match = rule.regex.exec(turn.transcriptText)
      if (match) {
        items.push({
          criterion: rule.observation.includes('vocabulary')
            ? 'lexical_resource'
            : 'grammatical_range_accuracy',
          priority: rule.observation.includes('vocabulary') ? 'medium' : 'high',
          observation: rule.observation,
          evidenceTurnId: turn.id,
          quote: match[0],
          suggestedCorrection: rule.fix(match[0]),
          explanation: rule.explanation,
          practiceTip: rule.tip,
          confidence: 'medium',
        })
      }
    }

    // Check short answers for fluency development
    const turnWords = turn.transcriptText.trim().split(/\s+/).filter(Boolean).length
    if (turnWords > 0 && turnWords < 8 && items.length < 4) {
      items.push({
        criterion: 'fluency_coherence',
        priority: 'medium',
        observation: 'Brief response that could be expanded',
        evidenceTurnId: turn.id,
        quote: turn.transcriptText.trim(),
        suggestedCorrection: `${turn.transcriptText.trim()}, because ... For example, ...`,
        explanation: 'Expanding short answers with a reason and a brief example strengthens fluency and coherence.',
        practiceTip: 'Aim for 2–3 connected sentences per turn: Answer → Reason → Example.',
        confidence: 'medium',
      })
    }
  }

  const baseBand =
    totalWords < 15
      ? 4.5
      : Math.min(7.5, Math.max(5.0, Math.round((5.0 + Math.min(avgWordsPerTurn, 45) / 22) * 2) / 2))

  const strengths: string[] = []
  if (userTurns.length >= 2) strengths.push(`Sustained a ${userTurns.length}-turn conversation on topic.`)
  if (avgWordsPerTurn >= 18) strengths.push('Developed answers with multiple sentences per turn.')
  if (strengths.length === 0 && userTurns.length > 0) strengths.push('Engaged directly with the tutor prompt.')

  const improvements: string[] = []
  if (avgWordsPerTurn < 15) improvements.push('Expand each answer with a reason and a concrete example.')
  if (items.some((i) => i.criterion === 'grammatical_range_accuracy')) {
    improvements.push('Review verb agreement and sentence structure highlighted in the evidence cards.')
  }
  if (improvements.length === 0) {
    improvements.push('Incorporate more linking expressions (e.g., "Furthermore", "On the other hand") for smoother transitions.')
  }

  return {
    overallEstimate: {
      value: baseBand,
      label: 'Practice estimate',
      confidence: userTurns.length >= 3 && totalWords >= 40 ? 'medium' : 'low',
      limitations: [
        'Practice estimate only; not an official IELTS score.',
        'Generated by deterministic transcript analyzer (no external LLM configured).',
      ],
    },
    summary: `You completed ${userTurns.length} spoken turn(s) totaling ${totalWords} words. ${
      avgWordsPerTurn >= 18
        ? 'Your responses showed solid development; focus on refining precision and linking phrases.'
        : 'Try extending your answers with reasons and personal examples to build stronger fluency.'
    }`,
    strengths,
    improvements,
    criteria: [
      {
        name: 'fluency_coherence',
        estimate: baseBand,
        strengths: avgWordsPerTurn >= 15 ? ['Consistent turn development across prompts.'] : ['Clear, direct answers.'],
        improvements: avgWordsPerTurn < 15 ? ['Add reasons and examples to sustain longer turns.'] : ['Use more varied discourse markers.'],
      },
      {
        name: 'lexical_resource',
        estimate: baseBand,
        strengths: ['Topic-relevant vocabulary used in context.'],
        improvements: ['Swap repetitive basic adjectives for more precise collocations.'],
      },
      {
        name: 'grammatical_range_accuracy',
        estimate: baseBand,
        strengths: ['Communicated core ideas intelligibly.'],
        improvements: ['Double-check verb agreement and mix simple with complex clauses.'],
      },
    ],
    items: items.slice(0, 6),
    pronunciation: {
      available: false,
      reason: 'No validated audio assessment was run.',
    },
  }
}

const VALID_OUTCOMES = new Set<TargetSenseOutcome>([
  'used_correctly',
  'used_with_error',
  'not_used',
  'used_with_alternative',
])

export class GeminiEvaluationProvider implements SpeakingEvaluationProvider {
  readonly name = 'gemini'

  private getApiKey(): string | undefined {
    return process.env.EVALUATION_PROVIDER_API_KEY || process.env.GEMINI_API_KEY
  }

  async evaluate(input: SpeakingEvaluationInput): Promise<SpeakingEvaluationOutput> {
    const userTurns = input.turns.filter(
      (t) => t.speaker === 'user' && t.transcriptText.trim().length > 0
    )

    if (userTurns.length === 0) {
      const emptyValidated = validateEvaluationResult({}, input.turns, {
        hasValidatedAudioAssessment: input.hasValidatedAudioAssessment,
      })
      return {
        evaluation: emptyValidated,
        targetSenseOutcomes: evaluateTargetSensesDeterministic(input.targetSenses, input.turns),
        provider: 'deterministic',
        model: 'empty-session-guard',
      }
    }

    const apiKey = this.getApiKey()
    if (!apiKey) {
      const raw = buildDeterministicRawEvaluation(input.turns)
      return {
        evaluation: validateEvaluationResult(raw, input.turns, {
          hasValidatedAudioAssessment: input.hasValidatedAudioAssessment,
        }),
        targetSenseOutcomes: evaluateTargetSensesDeterministic(input.targetSenses, input.turns),
        provider: 'deterministic',
        model: 'transcript-rule-analyzer-v1',
      }
    }

    const transcriptLines = input.turns.map((t) =>
      t.speaker === 'user'
        ? `[turnId=${t.id}] Learner: ${t.transcriptText}`
        : `[AI] Tutor: ${t.transcriptText}`
    )

    const prompt = buildEvaluationPrompt({
      topicTitle: input.topicTitle,
      mode: input.mode,
      learnerLevel: input.learnerLevel,
      transcriptLines,
      targetSenses: input.targetSenses.map((s) => ({
        senseId: s.senseId,
        term: s.term,
        intendedDefinition: s.intendedDefinition,
      })),
    })

    try {
      const model = 'gemini-2.5-flash'
      const response = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        },
        {
          headers: { 'Content-Type': 'application/json' },
          timeout: 28000,
        }
      )

      const candidateText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text
      if (!candidateText) {
        throw new Error('Empty evaluation response from Gemini')
      }

      const parsed = JSON.parse(candidateText) as RawEvaluationPayload & {
        targetSenseOutcomes?: Array<{
          senseId?: string
          outcome?: string
          evidenceTurnId?: string | null
          evidenceText?: string | null
          explanation?: string
          confidence?: string
        }>
      }

      const validated = validateEvaluationResult(parsed, input.turns, {
        hasValidatedAudioAssessment: input.hasValidatedAudioAssessment,
      })

      // Ground target sense outcomes against real user turn IDs
      const userTurnMap = new Map(userTurns.map((t) => [t.id, t]))
      const fallbackSenses = evaluateTargetSensesDeterministic(input.targetSenses, input.turns)

      const targetSenseOutcomes: EvaluatedTargetSense[] = input.targetSenses.map((sense) => {
        const llmMatch = Array.isArray(parsed.targetSenseOutcomes)
          ? parsed.targetSenseOutcomes.find((o) => o.senseId === sense.senseId)
          : undefined
        const deterministic = fallbackSenses.find((f) => f.senseId === sense.senseId)!

        if (!llmMatch || !VALID_OUTCOMES.has(llmMatch.outcome as TargetSenseOutcome)) {
          return deterministic
        }

        const turnId = llmMatch.evidenceTurnId || null
        const turn = turnId ? userTurnMap.get(turnId) : undefined
        const quote = llmMatch.evidenceText?.trim() || null
        const hasValidEvidence =
          turn && quote && turn.transcriptText.toLowerCase().includes(quote.toLowerCase())

        if (llmMatch.outcome !== 'not_used' && !hasValidEvidence) {
          // Do not trust ungrounded sense claims
          return deterministic
        }

        const conf: ConfidenceLevel =
          llmMatch.confidence === 'high' || llmMatch.confidence === 'medium' || llmMatch.confidence === 'low'
            ? llmMatch.confidence
            : 'medium'

        return {
          senseId: sense.senseId,
          targetWord: sense.term,
          intendedDefinition: sense.intendedDefinition,
          outcome: llmMatch.outcome as TargetSenseOutcome,
          evidenceTurnId: hasValidEvidence ? turn!.id : null,
          evidenceText: hasValidEvidence ? quote : null,
          explanation: llmMatch.explanation?.trim() || deterministic.explanation,
          confidence: conf,
          evaluationVersion: VOCAB_EVALUATION_VERSION,
        }
      })

      return {
        evaluation: validated,
        targetSenseOutcomes,
        provider: this.name,
        model,
      }
    } catch (err) {
      console.warn('[SpeakingEvaluationProvider] Gemini evaluation failed, falling back to deterministic:', err)
      const raw = buildDeterministicRawEvaluation(input.turns)
      return {
        evaluation: validateEvaluationResult(raw, input.turns, {
          hasValidatedAudioAssessment: input.hasValidatedAudioAssessment,
        }),
        targetSenseOutcomes: evaluateTargetSensesDeterministic(input.targetSenses, input.turns),
        provider: 'deterministic',
        model: 'transcript-rule-analyzer-v1',
      }
    }
  }
}
