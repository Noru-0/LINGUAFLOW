/**
 * Converts a browser-recorded audio Blob (e.g. WebM/Opus or MP4) into a clean,
 * uncompressed 16kHz mono 16-bit PCM WAV Blob.
 *
 * Why: Fragmented WebM/Opus chunks from MediaRecorder can trigger decoding issues
 * or hallucinations in multimodal STT models. Standard 16kHz mono PCM WAV is
 * universally and losslessly decoded, and lets us measure true RMS speech energy
 * before uploading.
 */
export async function convertBlobToWav16k(blob: Blob): Promise<{
  wavBlob: Blob
  rms: number
  durationSeconds: number
}> {
  const arrayBuffer = await blob.arrayBuffer()
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
  const decodeCtx = new AudioCtx()

  try {
    const decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0))
    const targetSampleRate = 16000
    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetSampleRate))

    const offlineCtx = new OfflineAudioContext(1, frameCount, targetSampleRate)
    const source = offlineCtx.createBufferSource()
    source.buffer = decoded
    source.connect(offlineCtx.destination)
    source.start(0)

    const rendered = await offlineCtx.startRendering()
    const samples = rendered.getChannelData(0)

    // Compute RMS & peak for silence check + gentle normalization if very quiet
    let sumSq = 0
    let peak = 0
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i]
      sumSq += s * s
      const abs = Math.abs(s)
      if (abs > peak) peak = abs
    }
    const rms = Math.sqrt(sumSq / Math.max(1, samples.length))

    // Gentle normalization only if speech is audible but quiet (avoid boosting pure noise floor)
    const gain = peak > 0.02 && peak < 0.5 ? Math.min(3.0, 0.85 / peak) : 1.0

    const wavBuffer = encodePcm16Wav(samples, targetSampleRate, gain)
    return {
      wavBlob: new Blob([wavBuffer], { type: 'audio/wav' }),
      rms,
      durationSeconds: decoded.duration,
    }
  } finally {
    try {
      await decodeCtx.close()
    } catch {}
  }
}

function encodePcm16Wav(samples: Float32Array, sampleRate: number, gain: number): ArrayBuffer {
  const dataBytes = samples.length * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataBytes, true)

  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    const scaled = Math.max(-1, Math.min(1, samples[i] * gain))
    view.setInt16(offset, scaled < 0 ? scaled * 0x8000 : scaled * 0x7fff, true)
    offset += 2
  }

  return buffer
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i))
  }
}
