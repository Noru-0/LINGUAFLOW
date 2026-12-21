/**
 * Converts a browser-recorded audio Blob (e.g. WebM/Opus or MP4) into a clean,
 * loudness-boosted 16kHz mono 16-bit PCM WAV Blob for both playback and STT.
 *
 * Processing pipeline:
 * 1. High-pass filter (85 Hz) to strip low-frequency desk/fan hum before amplification.
 * 2. Resample to 16kHz mono.
 * 3. Compute RMS speech loudness (ignoring brief key-click edges) and boost quiet
 *    microphone recordings toward target -15 dBFS (up to 12x / +21.5 dB gain).
 * 4. Smooth soft-limiter so transients/key-clicks never harshly clip.
 */
export async function convertBlobToWav16k(blob: Blob): Promise<{
  wavBlob: Blob
  rms: number
  appliedGain: number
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

    // Remove low-frequency rumble/hum before boosting gain
    const highpass = offlineCtx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 85

    source.connect(highpass)
    highpass.connect(offlineCtx.destination)
    source.start(0)

    const rendered = await offlineCtx.startRendering()
    const samples = rendered.getChannelData(0)

    // Measure RMS on the core portion (skip 60ms start / 80ms end to avoid Space-key click bias)
    const trimStart = Math.min(samples.length, Math.floor(targetSampleRate * 0.06))
    const trimEnd = Math.max(trimStart + 1, samples.length - Math.floor(targetSampleRate * 0.08))

    let sumSq = 0
    for (let i = trimStart; i < trimEnd; i++) {
      const s = samples[i]
      sumSq += s * s
    }
    const coreLength = Math.max(1, trimEnd - trimStart)
    const rms = Math.sqrt(sumSq / coreLength)

    // Target crisp speech RMS (~0.18 ≈ -15 dBFS), up to 12x boost for quiet mics
    const TARGET_RMS = 0.18
    const MAX_GAIN = 12.0
    const MIN_AUDIBLE_RMS = 0.002

    let appliedGain = 1.0
    if (rms >= MIN_AUDIBLE_RMS && rms < TARGET_RMS) {
      appliedGain = Math.min(MAX_GAIN, TARGET_RMS / rms)
    }

    const wavBuffer = encodePcm16WavWithSoftLimiter(samples, targetSampleRate, appliedGain)
    return {
      wavBlob: new Blob([wavBuffer], { type: 'audio/wav' }),
      rms,
      appliedGain,
      durationSeconds: decoded.duration,
    }
  } finally {
    try {
      await decodeCtx.close()
    } catch {}
  }
}

function softLimit(sample: number): number {
  const abs = Math.abs(sample)
  if (abs <= 0.85) return sample
  // Smooth hyperbolic compression above 0.85 to prevent harsh digital clipping
  const sign = sample < 0 ? -1 : 1
  const excess = (abs - 0.85) / 0.15
  return sign * (0.85 + 0.14 * Math.tanh(excess))
}

function encodePcm16WavWithSoftLimiter(
  samples: Float32Array,
  sampleRate: number,
  gain: number
): ArrayBuffer {
  const dataBytes = samples.length * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataBytes, true)

  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    const boosted = softLimit(samples[i] * gain)
    const clamped = Math.max(-1, Math.min(1, boosted))
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
    offset += 2
  }

  return buffer
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i))
  }
}
