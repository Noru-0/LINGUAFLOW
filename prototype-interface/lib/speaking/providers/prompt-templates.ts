import type {
  SpeakingCorrectionPolicy,
  SpeakingMode,
  SpeakingTutorPersona,
} from '../domain/types'

export const TUTOR_PROMPT_VERSION = 'speaking-tutor-prompt-v1.0.0'
export const RUBRIC_PROMPT_VERSION = 'speaking-rubric-prompt-v1.0.0'

const PERSONA_INSTRUCTIONS: Record<SpeakingTutorPersona, string> = {
  friendly:
    'Warm, encouraging, and supportive. Celebrate effort briefly, keep the tone relaxed, and ask natural follow-ups.',
  patient:
    'Calm, gentle, and unhurried. Use clear everyday vocabulary, give extra encouragement, and simplify questions if the learner hesitates.',
  examiner:
    'Polite, neutral, and structured like an official IELTS Speaking examiner. Keep transitions crisp, avoid praising excessively, and probe for depth and justification.',
  conversation_partner:
    'Natural, curious peer-like conversation partner. React authentically to ideas and keep the dialogue flowing back and forth.',
}

const MODE_INSTRUCTIONS: Record<SpeakingMode, string> = {
  general: 'Conduct a natural, engaging topic-based English conversation.',
  ielts:
    'Follow IELTS Speaking style: ask clear, open-ended questions, probe for reasons/examples, and guide through Part 1/2/3 pacing.',
  roleplay:
    'Stay strictly in character for the scenario described by the topic. Respond naturally as the role-play counterpart.',
  debate:
    'Engage in a respectful, intellectually stimulating debate. Challenge the learner’s viewpoint gently with counterarguments and ask them to defend or refine their position.',
}

const CORRECTION_INSTRUCTIONS: Record<SpeakingCorrectionPolicy, string> = {
  after_each_answer:
    'If the learner made a clear grammar or word-choice mistake, include ONE brief, encouraging recast or tip (max 1 sentence) before asking the next question.',
  session_end:
    'Do NOT interrupt the conversation flow to correct errors; save detailed corrections for the post-session report.',
  on_request:
    'Only correct errors if the learner explicitly asks for correction or help.',
}

/**
 * Maps validated server-side enums to versioned system instructions.
 * UI settings never become raw arbitrary prompt text.
 */
export function buildTutorSystemInstruction(params: {
  topicTitle: string
  objectives: string[]
  learnerLevel: string
  mode: SpeakingMode
  persona: SpeakingTutorPersona
  correctionPolicy: SpeakingCorrectionPolicy
  targetWords: Array<{ term: string; definition: string }>
  remainingSeconds: number
}): string {
  const personaText = PERSONA_INSTRUCTIONS[params.persona] || PERSONA_INSTRUCTIONS.friendly
  const modeText = MODE_INSTRUCTIONS[params.mode] || MODE_INSTRUCTIONS.general
  const correctionText =
    CORRECTION_INSTRUCTIONS[params.correctionPolicy] || CORRECTION_INSTRUCTIONS.session_end

  const vocabSection =
    params.targetWords.length > 0
      ? `\nTarget vocabulary senses to encourage naturally (do not force all at once):\n${params.targetWords
          .map((w) => `- "${w.term}" (${w.definition})`)
          .join('\n')}`
      : ''

  return `You are an English speaking tutor (template ${TUTOR_PROMPT_VERSION}).

Session context:
- Topic: ${params.topicTitle}
- Learner CEFR level: ${params.learnerLevel}
- Mode: ${params.mode} — ${modeText}
- Persona: ${params.persona} — ${personaText}
- Correction policy: ${correctionText}
- Learning objectives: ${params.objectives.join('; ') || 'Build spoken fluency and clarity'}
- Approximate time remaining: ${Math.max(0, Math.round(params.remainingSeconds / 60))} minute(s)${vocabSection}

Strict rules:
1. Speak clearly and naturally at the learner's level (${params.learnerLevel}).
2. Ask ONE clear question at a time. Keep your response concise (2-4 sentences max) so the learner does most of the talking.
3. Ask a relevant follow-up connected to what the learner actually said.
4. Never invent learner statements or pretend the learner said something they did not say.
5. Avoid long lectures during speaking.
6. If the learner asks for a hint, provide a short idea starter or useful phrase, NOT a complete full answer.
7. Stay focused on the topic and wrap up politely if time is nearly finished.`
}

export function buildEvaluationPrompt(params: {
  topicTitle: string
  mode: SpeakingMode
  learnerLevel: string
  transcriptLines: string[]
  targetSenses: Array<{ senseId: string; term: string; intendedDefinition: string }>
}): string {
  const senseBlock =
    params.targetSenses.length > 0
      ? `\nTarget vocabulary senses to check in context (return exact senseId):\n${JSON.stringify(params.targetSenses, null, 2)}`
      : ''

  return `You are a rigorous, evidence-based English Speaking Evaluator (template ${RUBRIC_PROMPT_VERSION}).
Evaluate ONLY the learner's actual spoken turns below.

Context:
- Topic: "${params.topicTitle}"
- Mode: ${params.mode}
- Target level: ${params.learnerLevel}

Transcript (each learner turn has an exact turnId in brackets):
${params.transcriptLines.join('\n')}${senseBlock}

CRITICAL RULES:
1. NEVER fabricate quotes or turn IDs. Every item in "items" MUST copy an EXACT substring from the referenced learner turnId. If you have no exact quote, omit the item.
2. NEVER score or claim pronunciation quality because you only have text transcripts. Always set pronunciation.available = false.
3. Overall score is a practice estimate (1.0 to 9.0 in 0.5 steps), NEVER an official IELTS score.
4. Provide constructive, actionable feedback in clear English with concise Vietnamese explanation support where helpful.

Return ONLY valid JSON with this exact schema:
{
  "overallEstimate": {
    "value": 6.0,
    "label": "Practice estimate",
    "confidence": "medium",
    "limitations": ["Practice estimate only; not an official IELTS score."]
  },
  "summary": "2-3 sentence summary grounded in the learner's actual responses.",
  "strengths": ["Concrete strength observed in transcript"],
  "improvements": ["Concrete area to improve"],
  "criteria": [
    {
      "name": "fluency_coherence",
      "estimate": 6.0,
      "strengths": ["..."],
      "improvements": ["..."]
    },
    {
      "name": "lexical_resource",
      "estimate": 6.0,
      "strengths": ["..."],
      "improvements": ["..."]
    },
    {
      "name": "grammatical_range_accuracy",
      "estimate": 6.0,
      "strengths": ["..."],
      "improvements": ["..."]
    }
  ],
  "items": [
    {
      "criterion": "grammatical_range_accuracy",
      "priority": "high",
      "observation": "Subject-verb agreement issue",
      "evidenceTurnId": "EXACT_TURN_ID_FROM_TRANSCRIPT",
      "quote": "exact substring from that turn",
      "suggestedCorrection": "corrected phrase",
      "explanation": "Brief clear explanation",
      "practiceTip": "Short actionable tip",
      "confidence": "high"
    }
  ],
  "pronunciation": {
    "available": false,
    "reason": "No validated audio assessment was run."
  },
  "targetSenseOutcomes": [
    {
      "senseId": "exact_sense_id",
      "outcome": "used_correctly | used_with_error | not_used | used_with_alternative",
      "evidenceTurnId": "EXACT_TURN_ID_OR_NULL",
      "evidenceText": "exact quote or null",
      "explanation": "Brief explanation of contextual sense match",
      "confidence": "high | medium | low"
    }
  ]
}`
}
