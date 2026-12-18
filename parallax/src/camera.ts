import type { Capture, InferenceMessage } from './inference-protocol'
import { FrameClock, type DeliveredFrame } from './camera-timing'

const TARGET_FPS = 24
const SAMPLE_MS = 1000 / TARGET_FPS
const FRAME_TIMEOUT = 4000
const INITIALIZATION_TIMEOUT = 25000

function cameraError(error: unknown): Error {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return new Error('Camera access was denied. Allow the camera for localhost, then try again. On Mac, check System Settings › Privacy & Security › Camera.')
      case 'NotFoundError':
      case 'OverconstrainedError':
        return new Error('No camera was found. Connect a camera or play with the keyboard.')
      case 'NotReadableError':
      case 'AbortError':
        return new Error('The camera is busy or disconnected. Close other camera apps, then try again.')
    }
  }
  return error instanceof Error ? error : new Error('Camera unavailable. You can still play with the keyboard.')
}

/** No device or model access occurs before an explicit call to start(). */
export class LocalCamera {
  private session?: AbortController
  private clock?: FrameClock
  get underLoad() { return this.clock?.underLoad ?? false }
  get limitRendering() { return this.clock?.limitRendering ?? false }

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onFrame: (frame: DeliveredFrame) => void,
    private readonly onError: (message: string) => void,
    private readonly fullBody = false,
  ) {}

  stop() {
    this.session?.abort()
    this.session = undefined
    this.clock = undefined
  }

  async start(): Promise<void> {
    this.stop()
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.createImageBitmap || !globalThis.OffscreenCanvas) {
      throw new Error('Open this localhost link in Chrome or Safari on your Mac, then enable the camera again.')
    }
    const session = new AbortController()
    const { signal } = session
    this.session = session
    const { video } = this
    // Permission dialogs are not abortable. Settle start() on cancellation and
    // immediately close any stream that arrives after the player has opted out.
    const cancelled = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    const permission = navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 },
      },
    }).then(stream => {
      const release = () => stream.getTracks().forEach(track => track.stop())
      if (signal.aborted) release()
      else signal.addEventListener('abort', release, { once: true })
      return stream
    })
    try {
      const stream = await Promise.race([permission, cancelled])
      signal.throwIfAborted()
      const track = stream.getVideoTracks()[0]
      if (!track || track.readyState !== 'live') throw new Error('The camera disconnected. Try again.')
      video.muted = true
      video.playsInline = true
      video.srcObject = stream
      signal.addEventListener('abort', () => {
        video.pause()
        video.srcObject = null
      }, { once: true })
      const worker = new Worker(new URL('./inference.worker.ts', import.meta.url), { type: 'module' })
      signal.addEventListener('abort', () => worker.terminate(), { once: true })

      const clock = new FrameClock()
      const interval = this.fullBody ? 30 : SAMPLE_MS
      this.clock = clock
      let suspendedAt = -Infinity
      let running = false
      let busy = false
      let pendingAt = -Infinity
      let lastSent = -Infinity
      let lastVideoTime = -1
      let frameTimer = 0
      let ready!: () => void
      let rejectStartup!: (error: Error) => void
      const models = new Promise<void>((resolve, reject) => {
        ready = resolve
        rejectStartup = reject
      })
      const fail = (message: string) => {
        if (signal.aborted) return
        if (!running) {
          rejectStartup(new Error(message))
          return
        }
        this.stop()
        this.onError(message)
      }
      // A live track can freeze between callbacks, even before the first
      // exposure. Cover both the device and worker with one visible-page
      // deadline. Empty pose results count as healthy video deliveries.
      const watchFrames = () => {
        if (!running || signal.aborted) return
        window.clearTimeout(frameTimer)
        if (document.hidden) return
        frameTimer = window.setTimeout(() => {
          if (!document.hidden) fail(busy
            ? 'Tracking stopped responding. Restart camera control.'
            : 'The camera stopped sending video. Check your camera and try again.')
        }, FRAME_TIMEOUT)
      }
      track.addEventListener('ended', () => fail('Camera disconnected. Reconnect and calibrate again.'), { signal })
      window.addEventListener('pagehide', () => this.stop(), { signal })
      const suspend = () => {
        pendingAt = -Infinity
        suspendedAt = performance.now()
        if (running) this.onFrame({ time: suspendedAt, capturedAt: suspendedAt, poses: [], hands: [] })
      }
      track.addEventListener('mute', suspend, { signal })
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) suspend()
        // A suspended tab may return with a different, already stale frame.
        // Wait for the next exposure before passing input to the tracker.
        else lastVideoTime = video.currentTime
        watchFrames()
      }, { signal })
      worker.onerror = event => {
        console.error('Local tracking worker failed', event.message)
        fail('Local tracking could not start. Reload the game or play with the keyboard.')
      }
      worker.onmessageerror = () => fail('Camera data could not be read. Restart camera control.')
      worker.onmessage = ({ data }: MessageEvent<InferenceMessage>) => {
        if (signal.aborted) return
        if (data.type === 'ready') return ready()
        if (data.type === 'error') {
          console.error('Local inference failed', data.message)
          return fail('Local tracking failed. Restart camera control or play with the keyboard.')
        }
        busy = false
        if (!track.muted && !document.hidden && data.frame.time > suspendedAt) {
          watchFrames()
          this.onFrame(clock.deliver(data.frame, performance.now()))
          // A new exposure can arrive just before inference finishes. One
          // missed 10 Hz callback can push the next result past input expiry.
          if (pendingAt > suspendedAt && performance.now() - pendingAt <= SAMPLE_MS) capture(pendingAt)
        }
      }

      const timeout = new Promise<never>((_, reject) => {
        frameTimer = window.setTimeout(() => reject(new Error('Camera startup timed out. Retry or play with the keyboard.')), INITIALIZATION_TIMEOUT)
      })
      signal.addEventListener('abort', () => window.clearTimeout(frameTimer), { once: true })
      await Promise.race([Promise.all([video.play(), models]), timeout, cancelled])
      signal.throwIfAborted()
      running = true
      watchFrames()

      // Keep one bitmap in flight. Remember only the most recent callback
      // time while busy so a late read never extends the life of an input.
      let callback = 0
      const schedule = () => {
        callback = video.requestVideoFrameCallback
          ? video.requestVideoFrameCallback(sample)
          : requestAnimationFrame(sample)
      }
      const sample = () => {
        if (signal.aborted) return
        schedule()
        const time = performance.now()
        if (track.muted || document.hidden || video.readyState < 2 ||
            video.currentTime === lastVideoTime || time - lastSent < interval) return
        lastVideoTime = video.currentTime
        if (busy) pendingAt = time
        else capture(time)
      }
      const capture = (time: number) => {
        pendingAt = -Infinity
        if (signal.aborted || track.muted || document.hidden || video.readyState < 2) return
        lastSent = performance.now()
        busy = true
        createImageBitmap(video, clock.bitmapOptions(video.videoWidth, video.videoHeight)).then(image => {
          if (signal.aborted) return image.close()
          const message: Capture = { image, time, fullBody: this.fullBody }
          worker.postMessage(message, [image])
        }).catch(error => {
          if (signal.aborted) return
          console.error('Camera image capture failed', error)
          fail('Camera frames are unavailable. Restart camera control.')
        })
      }
      signal.addEventListener('abort', () => {
        if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(callback)
        else cancelAnimationFrame(callback)
      }, { once: true })
      schedule()
    } catch (error) {
      if (signal.aborted) throw signal.reason
      this.stop()
      throw cameraError(error)
    }
  }
}
