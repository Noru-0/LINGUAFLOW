'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Mic, MicOff, Play, RefreshCw, Square, Volume2, X } from 'lucide-react'

interface MicrophoneTestPanelProps {
  selectedDeviceId?: string
  onSelectDevice?: (deviceId: string) => void
  onClose: () => void
  onMicVerified?: () => void
}

interface AudioDeviceOption {
  deviceId: string
  label: string
}

export function MicrophoneTestPanel({
  selectedDeviceId: externalDeviceId,
  onSelectDevice,
  onClose,
  onMicVerified,
}: MicrophoneTestPanelProps) {
  const [devices, setDevices] = useState<AudioDeviceOption[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(externalDeviceId || '')
  const [isTesting, setIsTesting] = useState(false)
  const [volumeLevel, setVolumeLevel] = useState(0) // 0..100
  const [peakDetected, setPeakDetected] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [testAudioUrl, setTestAudioUrl] = useState<string | null>(null)
  const [isRecordingClip, setIsRecordingClip] = useState(false)
  const [sttTestText, setSttTestText] = useState('')
  const [sttStatus, setSttStatus] = useState<string | null>(null)

  const streamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const rafRef = useRef<number | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const sttRef = useRef<any>(null)

  const stopTest = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      }
      recorderRef.current = null
    } catch {}
    setIsRecordingClip(false)

    try {
      if (sttRef.current) {
        sttRef.current.stop()
        sttRef.current = null
      }
    } catch {}

    try {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close()
        audioCtxRef.current = null
      }
    } catch {}

    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
    } catch {}

    setIsTesting(false)
    setVolumeLevel(0)
  }, [])

  useEffect(() => {
    return () => {
      stopTest()
      if (testAudioUrl) URL.revokeObjectURL(testAudioUrl)
    }
  }, [stopTest, testAudioUrl])

  const loadAudioDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return
    try {
      const list = await navigator.mediaDevices.enumerateDevices()
      const inputs = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }))
      setDevices(inputs)
      if (!selectedDeviceId && inputs.length > 0) {
        setSelectedDeviceId(inputs[0].deviceId)
        onSelectDevice?.(inputs[0].deviceId)
      }
    } catch {}
  }, [selectedDeviceId, onSelectDevice])

  useEffect(() => {
    void loadAudioDevices()
  }, [loadAudioDevices])

  const startTest = async () => {
    stopTest()
    setErrorMsg(null)
    setPeakDetected(false)
    setSttTestText('')
    setSttStatus(null)
    if (testAudioUrl) {
      URL.revokeObjectURL(testAudioUrl)
      setTestAudioUrl(null)
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Trình duyệt không hỗ trợ truy cập Microphone (getUserMedia).')
      return
    }

    try {
      const constraints: MediaStreamConstraints = {
        audio: selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : true,
      }
      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      streamRef.current = stream
      setIsTesting(true)
      onMicVerified?.()

      // Refresh labels now that permission is granted
      void loadAudioDevices()

      // Live volume meter via Web Audio API
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      const ctx = new AudioCtx()
      audioCtxRef.current = ctx
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      source.connect(analyser)

      const data = new Uint8Array(analyser.frequencyBinCount)
      const tick = () => {
        if (!streamRef.current) return
        analyser.getByteTimeDomainData(data)
        let sumSquares = 0
        for (let i = 0; i < data.length; i++) {
          const normalized = (data[i] - 128) / 128
          sumSquares += normalized * normalized
        }
        const rms = Math.sqrt(sumSquares / data.length)
        const level = Math.min(100, Math.round(rms * 320))
        setVolumeLevel(level)
        if (level >= 12) {
          setPeakDetected(true)
        }
        rafRef.current = requestAnimationFrame(tick)
      }
      tick()
    } catch (err: any) {
      setErrorMsg(
        err?.name === 'NotAllowedError'
          ? 'Quyền micro bị từ chối. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ trình duyệt để cho phép Microphone.'
          : `Không thể mở micro: ${err?.message || 'kiểm tra thiết bị ghi âm trong Windows Sound Settings.'}`
      )
      stopTest()
    }
  }

  const handleRecordSample = () => {
    if (!streamRef.current || isRecordingClip) return
    setErrorMsg(null)
    if (testAudioUrl) {
      URL.revokeObjectURL(testAudioUrl)
      setTestAudioUrl(null)
    }

    try {
      chunksRef.current = []
      const recorder = new MediaRecorder(streamRef.current)
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        const url = URL.createObjectURL(blob)
        setTestAudioUrl(url)
        setIsRecordingClip(false)
      }
      recorderRef.current = recorder
      recorder.start()
      setIsRecordingClip(true)

      // Auto-stop after 4 seconds
      setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state === 'recording') {
          recorderRef.current.stop()
        }
      }, 4000)
    } catch {
      setErrorMsg('Trình duyệt không hỗ trợ ghi mẫu âm thanh (MediaRecorder).')
    }
  }

  const handleTestSpeechRecognition = () => {
    // Stop Web Audio stream first so SpeechRecognition has exclusive mic access
    stopTest()
    setErrorMsg(null)
    setSttTestText('')

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      setSttStatus('Trình duyệt không hỗ trợ Web Speech API (nên dùng Chrome hoặc Edge).')
      return
    }

    try {
      const recognition = new SpeechRecognition()
      recognition.lang = 'en-US'
      recognition.interimResults = true
      recognition.continuous = false

      setSttStatus('Đang lắng nghe 1 câu tiếng Anh (ví dụ: "Hello, how are you?")...')
      recognition.onresult = (event: any) => {
        let text = ''
        for (let i = 0; i < event.results.length; i++) {
          text += event.results[i][0].transcript
        }
        setSttTestText(text.trim())
        setSttStatus('Nhận diện giọng nói hoạt động tốt!')
      }
      recognition.onerror = (event: any) => {
        setSttStatus(`Lỗi Web Speech API: ${event?.error || 'unknown'}`)
      }
      recognition.onend = () => {
        sttRef.current = null
      }

      sttRef.current = recognition
      recognition.start()
    } catch (err: any) {
      setSttStatus(`Không khởi động được SpeechRecognition: ${err?.message || 'error'}`)
    }
  }

  return (
    <div className="rounded-2xl border border-indigo-500/30 bg-[var(--card)] p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--foreground)]">
            <Mic className="h-4 w-4 text-[var(--primary)]" /> Kiểm tra Microphone & Nhận diện giọng nói
          </h4>
          <p className="text-xs text-[var(--muted)]">
            Kiểm tra xem micro có thu được tiếng và trình duyệt có nhận diện được giọng nói tiếng Anh không.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopTest()
            onClose()
          }}
          aria-label="Close mic test"
          className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--muted)] hover:text-[var(--foreground)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Device selector */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Select microphone device"
          value={selectedDeviceId}
          onChange={(e) => {
            setSelectedDeviceId(e.target.value)
            onSelectDevice?.(e.target.value)
          }}
          className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] px-3 py-2 text-xs font-semibold text-[var(--foreground)]"
        >
          {devices.length === 0 ? (
            <option value="">Default System Microphone</option>
          ) : (
            devices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))
          )}
        </select>

        <button
          type="button"
          onClick={() => void loadAudioDevices()}
          title="Refresh devices"
          className="rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] p-2 text-[var(--muted)] hover:text-[var(--foreground)]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Controls & Live Volume Bar */}
      <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-card-secondary)] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {!isTesting ? (
            <button
              type="button"
              onClick={() => void startTest()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white hover:opacity-90"
            >
              <Mic className="h-3.5 w-3.5" /> 1. Test mức âm lượng Mic
            </button>
          ) : (
            <button
              type="button"
              onClick={stopTest}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
            >
              <MicOff className="h-3.5 w-3.5" /> Dừng Test Mic
            </button>
          )}

          {isTesting && (
            <button
              type="button"
              onClick={handleRecordSample}
              disabled={isRecordingClip}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-bold text-[var(--foreground)] hover:opacity-85 disabled:opacity-60"
            >
              {isRecordingClip ? (
                <>
                  <Square className="h-3.5 w-3.5 text-rose-500" /> Đang ghi mẫu 4s...
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-[var(--primary)]" /> Ghi thử 4s & nghe lại
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleTestSpeechRecognition}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-3.5 py-2 text-xs font-bold text-[var(--primary)] hover:bg-indigo-500/15"
          >
            <Volume2 className="h-3.5 w-3.5" /> 2. Test nhận diện chữ (STT)
          </button>
        </div>

        {/* Live Meter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--muted)]">
              Mức âm thanh đầu vào: {volumeLevel}%
            </span>
            {peakDetected && (
              <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Mic đang thu được tiếng!
              </span>
            )}
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--card)] border border-[var(--border)]">
            <div
              className={`h-full transition-all duration-75 ${
                volumeLevel > 65
                  ? 'bg-emerald-500'
                  : volumeLevel > 15
                    ? 'bg-indigo-500'
                    : 'bg-slate-400'
              }`}
              style={{ width: `${volumeLevel}%` }}
            />
          </div>
        </div>

        {testAudioUrl && (
          <div className="pt-1">
            <div className="mb-1 text-xs font-semibold text-[var(--muted)]">Nghe lại đoạn ghi mẫu:</div>
            <audio controls src={testAudioUrl} className="h-9 w-full" />
          </div>
        )}

        {sttStatus && (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs">
            <div className="font-semibold text-[var(--foreground)]">{sttStatus}</div>
            {sttTestText && (
              <div className="mt-1 font-bold text-emerald-600 dark:text-emerald-400">
                Nhận diện được: &ldquo;{sttTestText}&rdquo;
              </div>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <p className="text-[11px] text-[var(--muted)]">
        Lưu ý: Nếu thanh âm lượng nhấp nháy tốt nhưng &ldquo;Test nhận diện chữ (STT)&rdquo; báo lỗi <code>network</code>, hãy dùng trình duyệt Chrome/Edge hoặc tắt lá chắn chặn dịch vụ giọng nói (Brave Shields).
      </p>
    </div>
  )
}
