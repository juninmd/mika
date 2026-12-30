import { t } from '@mika/sdk/i18n'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { toDisplayError } from '@mika/sdk-ui'
import { Application, extensions, UPDATE_PRIORITY, type WebGLRenderer } from 'pixi.js'
import { offerAvatarSnapshot } from '../lib/avatar-snapshot'
import { AvatarProbe } from '../lib/avatar-solid'
import {
  EFFECT_QUALITY_MAX_FPS,
  prefersReducedMotion,
  resolveEffectQuality,
  subscribeWindowDragging,
} from '../lib/effect-quality'
import { getPowerSnapshot } from '../lib/power-profile'
import { currentRenderPixelRatio, watchRenderPixelRatio } from '../lib/render-pixel-ratio'
import { rendererLog } from '../lib/renderer-logger'
import { isStageResizing, stageMargin, stageSize, toStageFraction } from '../lib/stage'
import { createRecheckTimer } from '../lib/ticker-recheck'
import { handleWindowDragPointerDown } from '../lib/window-drag'
import { isHeadHitArea } from './avatar/avatar-hit-area'
import { attachHeadPatHover } from './avatar/head-pat-hover'
import { installLive2DDebugBridge, loadLive2DModel, loadLive2DRuntime, PIXI_FULL_DESTROY } from './live2d'
import { applyResponsiveModelLayout, type Live2DStageContext, wireLive2DModel } from './live2d-stage-model'

export type { Live2DStageContext } from './live2d-stage-model'

/** Same cadence as VrmCanvas's QUALITY_RECHECK_MS: a paused avatar is re-evaluated twice a second. */
const PAUSED_RECHECK_MS = 500

/** Mounts the stage once Pixi is up; its init is async, so an unmount may arrive before there is anything to undo. */
export function mountLive2DStage(ctx: Live2DStageContext): () => void {
  const app = new Application()
  let isMounted = true
  let unmountStage: (() => void) | null = null

  const start = async () => {
    try {
      await initPixi(app)
      if (isMounted) unmountStage = runStage(ctx, app)
      else app.destroy(true, PIXI_FULL_DESTROY)
    } catch (err: unknown) {
      if (!isMounted) return
      ctx.setLoadError(toDisplayError(err, t('shell.avatar.canvasInitFailed')))
      ctx.setIsModelLoading(false)
      rendererLog.error('[Live2DCanvas] Failed to initialize PixiJS:', err)
    }
  }
  void start()

  return () => {
    isMounted = false
    unmountStage?.()
  }
}

async function initPixi(app: Application): Promise<void> {
  const { Live2DPlugin } = await loadLive2DRuntime()
  extensions.add(Live2DPlugin)
  await app.init({
    width: window.innerWidth,
    height: window.innerHeight,
    // The engine's WebGPU path is still experimental.
    preference: 'webgl',
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: currentRenderPixelRatio(),
    powerPreference: 'high-performance',
  })
  app.ticker.maxFPS = 60
}

/** The model is laid out in the stage; the canvas runs past it over the whole window. */
function placeOnWindow(app: Application): void {
  const { bleedX, bleedY } = stageMargin()
  app.stage.position.set(bleedX, bleedY)
}

/** Reads her pixels after each frame, for the click-through. */
function probeEachFrame(app: Application): () => void {
  const { gl } = app.renderer as WebGLRenderer
  const probe = new AvatarProbe(gl as WebGL2RenderingContext, app.canvas)
  // LOW is where the application renders: UTILITY comes after it, in the same task.
  const sample = () => probe.sample(performance.now())
  app.ticker.add(sample, undefined, UPDATE_PRIORITY.UTILITY)
  return () => {
    app.ticker.remove(sample)
    probe.dispose()
  }
}

/** Sharp enough for a photo whatever the size she has on screen. */
const PHOTO_RESOLUTION = 3
/** Beyond this some graphics cards refuse the canvas. */
const PHOTO_MAX_SIDE = 4096

/** Drawn and copied in one go, before the browser clears the canvas or shows the larger one. */
function photograph(app: Application): HTMLCanvasElement {
  const { width, height } = app.screen
  const { resolution } = app.renderer
  const sharp = Math.min(PHOTO_RESOLUTION, PHOTO_MAX_SIDE / Math.max(width, height, 1))
  const photo = document.createElement('canvas')
  app.renderer.resize(width, height, Math.max(sharp, resolution))
  app.render()
  photo.width = app.canvas.width
  photo.height = app.canvas.height
  photo.getContext('2d')?.drawImage(app.canvas, 0, 0)
  app.renderer.resize(width, height, resolution)
  app.render()
  return photo
}

function runStage(ctx: Live2DStageContext, app: Application): () => void {
  const {
    containerRef,
    appRef,
    modelRef,
    engineRef,
    onAvatarInteractRef,
    isSpeakingRef,
    syncTickerRef,
    frozenRef,
    onBatteryRef,
    modelPath,
    setLoadError,
    setIsModelLoading,
  } = ctx
  const { width, height } = stageSize()
  placeOnWindow(app)
  let isMounted = true

  const wireUpLoadedModel = (model: Awaited<ReturnType<typeof loadLive2DModel>>) =>
    wireLive2DModel(ctx, app, model, width, height)

  const loadAndWireModel = async () => {
    try {
      const model = await loadLive2DModel(app, modelPath, () => !isMounted)
      if (!isMounted) return
      wireUpLoadedModel(model)
    } catch (err: unknown) {
      if (!isMounted) return
      const message = toErrorMessage(err)
      setLoadError(message)
      setIsModelLoading(false)
      rendererLog.error('[Live2DCanvas] Model failed to load:', err)
    }
  }

  // The window may have been resized while Pixi was still initializing.
  app.renderer.resize(window.innerWidth, window.innerHeight, currentRenderPixelRatio())
  containerRef.current?.appendChild(app.canvas)
  appRef.current = app
  void loadAndWireModel()

  let resizeTimer: ReturnType<typeof setTimeout> | null = null
  const handleResize = () => {
    if (resizeTimer) return
    resizeTimer = setTimeout(() => {
      resizeTimer = null
      if (!app.renderer || isStageResizing()) return
      const targetResolution = currentRenderPixelRatio()
      if (app.renderer.resolution !== targetResolution) {
        app.renderer.resolution = targetResolution
      }
      app.renderer.resize(window.innerWidth, window.innerHeight)
      placeOnWindow(app)
      const { width, height } = stageSize()
      if (modelRef.current) applyResponsiveModelLayout(modelRef.current, width, height)
    }, 100)
  }

  const handlePointerDown = (event: PointerEvent) => {
    handleWindowDragPointerDown(event, {
      onClick: (e) => {
        const engine = engineRef.current
        if (!engine || !appRef.current) return
        const bounds = appRef.current.canvas.getBoundingClientRect()
        if (!bounds.width || !bounds.height) return
        const xFrac = (e.clientX - bounds.left) / bounds.width
        const yFrac = (e.clientY - bounds.top) / bounds.height
        const onStage = toStageFraction(xFrac, yFrac)
        engine.setCursorTarget(onStage.xFrac * 2 - 1, onStage.yFrac * 2 - 1)
        if (isHeadHitArea(onStage)) engine.reactToHeadPat()
        else engine.reactToPoke()
        onAvatarInteractRef.current?.(e.clientX, e.clientY)
      },
    })
  }

  const syncTickerActive = () => {
    if (frozenRef.current) {
      app.ticker.stop()
      return
    }
    const quality = resolveEffectQuality({
      hidden: document.hidden,
      focused: document.hasFocus(),
      onBattery: onBatteryRef.current,
      ceiling: getPowerSnapshot().ceiling,
      reducedMotion: prefersReducedMotion(),
      speaking: isSpeakingRef.current,
    })
    if (quality === 'paused') {
      app.ticker.stop()
      // WebView2 can miss focus/visibility events; re-check on a timer so the ticker cannot stay frozen.
      pauseRecheck.arm()
      return
    }
    pauseRecheck.disarm()
    app.ticker.maxFPS = EFFECT_QUALITY_MAX_FPS[quality]
    app.ticker.start()
  }
  const pauseRecheck = createRecheckTimer(syncTickerActive, PAUSED_RECHECK_MS)
  syncTickerRef.current = syncTickerActive
  const reducedMotionQuery =
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
  reducedMotionQuery?.addEventListener?.('change', syncTickerActive)

  const removeDebugBridge = installLive2DDebugBridge({
    getAnimator: () => engineRef.current?.animator ?? null,
    setTickerRunning: (running) => {
      frozenRef.current = !running
      syncTickerActive()
    },

    renderFrame: () => {
      app.render()
    },
  })

  window.addEventListener('resize', handleResize)
  const stopDprWatch = watchRenderPixelRatio(handleResize)
  window.addEventListener('focus', syncTickerActive)
  const unsubscribeDrag = subscribeWindowDragging(syncTickerActive)
  window.addEventListener('blur', syncTickerActive)
  document.addEventListener('visibilitychange', syncTickerActive)
  app.canvas.addEventListener('pointerdown', handlePointerDown)
  const detachHeadPat = attachHeadPatHover(
    app.canvas,
    (xFrac, yFrac) => isHeadHitArea(toStageFraction(xFrac, yFrac)),
    (e) => {
      engineRef.current?.reactToHeadPat()
      onAvatarInteractRef.current?.(e.clientX, e.clientY)
    },
  )
  const stopProbe = probeEachFrame(app)
  const withdrawSnapshot = offerAvatarSnapshot(() => photograph(app))
  syncTickerActive()

  return () => {
    isMounted = false
    stopProbe()
    withdrawSnapshot()
    unsubscribeDrag()
    pauseRecheck.disarm()
    if (resizeTimer) clearTimeout(resizeTimer)
    window.removeEventListener('resize', handleResize)
    stopDprWatch()
    window.removeEventListener('focus', syncTickerActive)
    window.removeEventListener('blur', syncTickerActive)
    document.removeEventListener('visibilitychange', syncTickerActive)
    reducedMotionQuery?.removeEventListener?.('change', syncTickerActive)
    app.canvas.removeEventListener('pointerdown', handlePointerDown)
    detachHeadPat()
    removeDebugBridge()
    frozenRef.current = false
    syncTickerRef.current = null
    modelRef.current = null
    if (engineRef.current) {
      engineRef.current.dispose()
      engineRef.current = null
    }
    app.destroy(true, PIXI_FULL_DESTROY)
    appRef.current = null
  }
}
