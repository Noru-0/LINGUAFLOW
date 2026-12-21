import axios from 'axios'
import type { ConversationProvider, ConversationTurnInput, ConversationTurnOutput } from './interfaces'
import { buildTutorSystemInstruction } from './prompt-templates'

export class GeminiConversationProvider implements ConversationProvider {
  readonly name = 'gemini'

  private getApiKey(): string | undefined {
    return process.env.EVALUATION_PROVIDER_API_KEY || process.env.GEMINI_API_KEY
  }

  private buildFallbackReply(input: ConversationTurnInput): ConversationTurnOutput {
    const prompts = input.topic?.prompts || []
    const aiTurnsCount = input.turns.filter((t) => t.speaker === 'ai').length
    const userTurns = input.turns.filter((t) => t.speaker === 'user')
    const lastUserTurn = userTurns[userTurns.length - 1]
    const lastAiTurn = [...input.turns].reverse().find((t) => t.speaker === 'ai')

    if (input.userAction === 'repeat' && lastAiTurn) {
      return {
        replyText: `Of course! Here is the question again: ${lastAiTurn.transcriptText}`,
        shouldWrapUp: false,
        provider: 'fallback',
        model: 'deterministic-tutor-v1',
      }
    }

    if (input.userAction === 'hint') {
      const currentPrompt = prompts[Math.min(Math.max(0, aiTurnsCount - 1), Math.max(0, prompts.length - 1))]
      const hints = currentPrompt?.hintOptions || [
        'Start with your main opinion: "From my perspective, ..."',
        'Add one concrete example from your own experience.',
        'Finish with a brief reason why it matters to you.',
      ]
      const targetWordHint =
        input.targetSenses.length > 0
          ? ` Try weaving in "${input.targetSenses[0].term}" naturally.`
          : ''
      return {
        replyText: `Here is a quick hint: ${hints.join(' • ')}${targetWordHint}`,
        hintText: hints.join(' | '),
        shouldWrapUp: false,
        provider: 'fallback',
        model: 'deterministic-tutor-v1',
      }
    }

    // Opening question
    if (input.userAction === 'start' || aiTurnsCount === 0) {
      const firstPrompt = prompts[0]
      const greeting =
        input.persona === 'examiner'
          ? `Let's begin our speaking practice on "${input.topic?.title || 'today’s topic'}".`
          : `Welcome! Today we are practicing "${input.topic?.title || 'free conversation'}".`
      const question =
        firstPrompt?.promptText ||
        'What is something interesting that happened to you recently, or a topic you would like to discuss today?'
      return {
        replyText: `${greeting} ${question}`,
        suggestedFollowUpPromptId: firstPrompt?.id || null,
        shouldWrapUp: false,
        provider: 'fallback',
        model: 'deterministic-tutor-v1',
      }
    }

    // Check if we've reached the end of planned prompts or time
    const nextPromptIndex = Math.min(aiTurnsCount, prompts.length)
    if (nextPromptIndex >= prompts.length || input.remainingSeconds <= 30) {
      return {
        replyText:
          'Thank you for sharing those thoughtful points! You have covered all the key questions for this session. Whenever you are ready, click "End & Get Feedback" to review your transcript and evidence-based report.',
        shouldWrapUp: true,
        provider: 'fallback',
        model: 'deterministic-tutor-v1',
      }
    }

    const nextPrompt = prompts[nextPromptIndex]
    const ack =
      lastUserTurn && lastUserTurn.transcriptText.trim().split(/\s+/).length >= 12
        ? 'That is a clear point—thanks for explaining your reasoning.'
        : 'Thanks for sharing that!'

    return {
      replyText: `${ack} ${nextPrompt.promptText}`,
      suggestedFollowUpPromptId: nextPrompt.id,
      shouldWrapUp: false,
      provider: 'fallback',
      model: 'deterministic-tutor-v1',
    }
  }

  async generateReply(input: ConversationTurnInput): Promise<ConversationTurnOutput> {
    if (input.userAction === 'repeat') {
      return this.buildFallbackReply(input)
    }

    const apiKey = this.getApiKey()
    if (!apiKey) {
      return this.buildFallbackReply(input)
    }

    const prompts = input.topic?.prompts || []
    const aiTurnsCount = input.turns.filter((t) => t.speaker === 'ai').length
    const nextPrompt = prompts[Math.min(aiTurnsCount, Math.max(0, prompts.length - 1))]
    const shouldWrapUpSoon =
      (prompts.length > 0 && aiTurnsCount >= prompts.length) || input.remainingSeconds <= 30

    const systemInstruction = buildTutorSystemInstruction({
      topicTitle: input.topic?.title || 'General English Conversation',
      objectives: input.topic?.objectives || [],
      learnerLevel: input.learnerLevel,
      mode: input.mode,
      persona: input.persona,
      correctionPolicy: input.correctionPolicy,
      targetWords: input.targetSenses.map((s) => ({
        term: s.term,
        definition: s.intendedDefinition,
      })),
      remainingSeconds: input.remainingSeconds,
    })

    const recentTurns = input.turns.slice(-10)
    const historyText = recentTurns
      .map((t) => `${t.speaker === 'user' ? 'Learner' : 'Tutor'}: ${t.transcriptText}`)
      .join('\n')

    let taskDirective = ''
    if (input.userAction === 'start' || aiTurnsCount === 0) {
      taskDirective = `Start the session warmly in your assigned persona and ask this opening question: "${
        prompts[0]?.promptText || 'What would you like to talk about today?'
      }"`
    } else if (input.userAction === 'hint') {
      taskDirective =
        'The learner requested a SHORT hint because they feel stuck. Give 1-2 brief idea starters or useful phrases (not a full answer) so they can answer the current question themselves.'
    } else if (shouldWrapUpSoon) {
      taskDirective =
        'Acknowledge the learner’s last response warmly and wrap up the speaking session politely, inviting them to end the session to view their feedback.'
    } else {
      taskDirective = `Respond naturally to what the learner just said, then transition smoothly to a relevant follow-up or the next planned prompt: "${
        nextPrompt?.promptText || 'Ask a relevant follow-up question.'
      }"`
    }

    const fullPrompt = `${systemInstruction}

Recent conversation:
${historyText || '(Session just started)'}

Task now:
${taskDirective}

Respond with ONLY the spoken tutor reply text (no markdown bullets, no speaker labels, no stage directions).`

    try {
      const model = 'gemini-2.5-flash'
      const response = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          contents: [{ parts: [{ text: fullPrompt }] }],
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 220,
          },
        },
        {
          headers: { 'Content-Type': 'application/json' },
          timeout: 18000,
        }
      )

      const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
      if (!text) {
        return this.buildFallbackReply(input)
      }

      return {
        replyText: text,
        hintText: input.userAction === 'hint' ? text : undefined,
        suggestedFollowUpPromptId: nextPrompt?.id || null,
        shouldWrapUp: shouldWrapUpSoon,
        provider: this.name,
        model,
      }
    } catch (err) {
      console.warn('[SpeakingConversationProvider] Gemini call failed, using deterministic fallback:', err)
      return this.buildFallbackReply(input)
    }
  }
}
