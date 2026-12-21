import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import { getUserPreferences, upsertUserPreferences } from '@/lib/speaking/repository'
import type { SpeakingCorrectionPolicy, SpeakingTutorPersona } from '@/lib/speaking/domain/types'

export const dynamic = 'force-dynamic'

const VALID_PERSONAS = new Set<SpeakingTutorPersona>([
  'friendly',
  'patient',
  'examiner',
  'conversation_partner',
])

const VALID_CORRECTION_POLICIES = new Set<SpeakingCorrectionPolicy>([
  'after_each_answer',
  'session_end',
  'on_request',
])

const VALID_LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])

export async function GET() {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const preferences = await getUserPreferences(user.userId)
    return NextResponse.json({ preferences })
  } catch (err) {
    console.error('[GET /api/speaking/preferences] Error:', err)
    return apiError('PREFERENCES_LOAD_FAILED', 'Could not load speaking preferences.', 500)
  }
}

export async function PATCH(req: Request) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const body = await req.json()
    const patch: Record<string, any> = {}

    if (body.defaultPersona !== undefined) {
      if (!VALID_PERSONAS.has(body.defaultPersona)) {
        return apiError('VALIDATION_ERROR', 'Invalid tutor persona.', 400)
      }
      patch.defaultPersona = body.defaultPersona
    }

    if (body.correctionPolicy !== undefined) {
      if (!VALID_CORRECTION_POLICIES.has(body.correctionPolicy)) {
        return apiError('VALIDATION_ERROR', 'Invalid correction policy.', 400)
      }
      patch.correctionPolicy = body.correctionPolicy
    }

    if (body.preferredLevel !== undefined) {
      const lvl = String(body.preferredLevel).toUpperCase()
      if (!VALID_LEVELS.has(lvl)) {
        return apiError('VALIDATION_ERROR', 'Invalid CEFR level.', 400)
      }
      patch.preferredLevel = lvl
    }

    if (body.speakingSpeed !== undefined) {
      patch.speakingSpeed = Number(body.speakingSpeed)
    }

    if (body.dailyGoalMinutes !== undefined) {
      patch.dailyGoalMinutes = Number(body.dailyGoalMinutes)
    }

    if (body.audioStorageConsent !== undefined) {
      patch.audioStorageConsent = Boolean(body.audioStorageConsent)
    }

    if (body.audioRetentionDays !== undefined) {
      patch.audioRetentionDays = Number(body.audioRetentionDays)
    }

    if (body.showTranscriptDefault !== undefined) {
      patch.showTranscriptDefault = Boolean(body.showTranscriptDefault)
    }

    const preferences = await upsertUserPreferences(user.userId, patch)
    return NextResponse.json({ preferences })
  } catch (err) {
    console.error('[PATCH /api/speaking/preferences] Error:', err)
    return apiError('PREFERENCES_UPDATE_FAILED', 'Could not update speaking preferences.', 500)
  }
}
