import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { Capture, InferenceMessage } from './inference-protocol'
import { HandCadence } from './camera-timing'

// The browser worker is the only place where inference runs. Permit reads of
// packaged assets, blocking even the SDK's optional diagnostics transport.
const fetchAsset = globalThis.fetch.bind(globalThis)
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init)
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/vision/')) {
    throw new Error('Only local, read-only vision assets are permitted')
  }
  return fetchAsset(request, { redirect: 'error' })
}

function send(message: InferenceMessage) {
  self.postMessage(message)
}

function report(error: unknown) {
  send({ type: 'error', message: error instanceof Error ? error.message : String(error) })
}

async function initialize() {
  const runtime = await FilesetResolver.forVisionTasks('/vision/wasm', true)
  const pose = await PoseLandmarker.createFromOptions(runtime, {
    baseOptions: { modelAssetPath: '/vision/pose_landmarker_lite.task', delegate: 'CPU' },
    runningMode: 'VIDEO',
    numPoses: 2,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputSegmentationMasks: false,
  })
  // Initializing a task consumes the loader's global ModuleFactory. A distinct
  // module URL runs its initializer again while reusing the same WASM binary.
  const hands = await HandLandmarker.createFromOptions({
    ...runtime, wasmLoaderPath: runtime.wasmLoaderPath + '?hands',
  }, {
    baseOptions: { modelAssetPath: '/vision/hand_landmarker.task', delegate: 'CPU' },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.45,
    minHandPresenceConfidence: 0.45,
    minTrackingConfidence: 0.5,
  })

  const cadence = new HandCadence()
  self.onmessage = ({ data }: MessageEvent<Capture>) => {
    const { image, time } = data
    try {
      // Browser negotiation and adaptive resizing can change the input size.
      // Read the actual bitmap before either model consumes it.
      const { width: sourceWidth, height: sourceHeight } = image
      const body = pose.detectForVideo(image, time)
      try {
        const fingers = (data.fullBody ? body.landmarks.length === 1 : cadence.shouldRun(body.landmarks, time))
          ? hands.detectForVideo(image, time).landmarks : []
        send({ type: 'frame', frame: { time, sourceWidth, sourceHeight, poses: body.landmarks, hands: fingers,
          ...(data.fullBody ? { worlds: body.worldLandmarks } : {}) } })
      } finally {
        body.close()
      }
    } catch (error) {
      report(error)
    } finally {
      image.close()
    }
  }
  send({ type: 'ready' })
}

initialize().catch(report)
