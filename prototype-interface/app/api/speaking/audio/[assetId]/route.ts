import { NextResponse } from 'next/server'
import { requireSpeakingUser, apiError } from '@/lib/speaking/api-auth'
import { deleteOwnedAudioAsset } from '@/lib/speaking/repository'

export const dynamic = 'force-dynamic'

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ assetId: string }> }
) {
  const { user, errorResponse } = await requireSpeakingUser()
  if (errorResponse) return errorResponse

  try {
    const { assetId } = await context.params
    const deleted = await deleteOwnedAudioAsset(user.userId, assetId)
    if (!deleted) {
      return apiError('AUDIO_ASSET_NOT_FOUND', 'Audio asset not found.', 404)
    }

    return NextResponse.json({ deleted: true, assetId })
  } catch (err) {
    console.error('[DELETE /api/speaking/audio/:assetId] Error:', err)
    return apiError('AUDIO_DELETE_FAILED', 'Could not delete audio asset.', 500)
  }
}
