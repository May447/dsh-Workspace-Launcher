import { useEffect, useRef, useState } from 'react'
import type { LauncherAnimation } from '@shared/contract'
import { t } from '@shared/i18n'

/** How long the black curtain takes to dissolve into the launcher. */
const FADE_OUT_MS = 460

/** Let the window finish resizing before the first frame is painted. */
const RESIZE_SETTLE_MS = 120

/** A clip that never starts (missing file, unknown codec) must not hold the screen. */
const START_WATCHDOG_MS = 6_000

/** How long the skip hint waits before fading in. */
const HINT_DELAY_MS = 900

/** Swallow skips this soon after mount: a carried-over double-click is not intent. */
const SKIP_GUARD_MS = 350

/**
 * Where the clip is fetched from. The main process serves exactly this URL and
 * resolves it through the stored path; see `dsh-media` in the main process.
 */
const VIDEO_URL = 'dsh-media://animation/video'

export interface StartupAnimationProps {
  animation: LauncherAnimation
  /** Called after the curtain has dissolved; the caller unmounts this. */
  onDone(): void
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, Math.max(0, ms)) })
}

/**
 * The startup clip, painted as an opaque curtain over the shell.
 *
 * It owns nothing but presentation: the window resize is requested from the
 * main process, the video is streamed by the private protocol, and every
 * failure path (missing file, undecodable codec, refused autoplay) ends the
 * same way — the curtain dissolves and the launcher is already there. A bad
 * intro video can never keep the app from opening.
 *
 * Skip: Enter, Escape and a click on the curtain all work; the hint is
 * deliberately faint and optional, because the point is the clip, not the
 * controls.
 */
export function StartupAnimation({ animation, onDone }: StartupAnimationProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const progressRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef(false)
  const playingRef = useRef(false)
  const mountedAtRef = useRef(Date.now())

  /** The video element is only attached once the window resize has settled. */
  const [armed, setArmed] = useState(false)
  const [fading, setFading] = useState(false)
  const [hintVisible, setHintVisible] = useState(false)

  /* Dissolve the curtain, restore the window, then hand control to the shell.
     Defined first so the effects below can hold it in a ref (a re-render must
     never swap the callback out from under a pending timer). */
  const finish = (): void => {
    if (doneRef.current) return
    doneRef.current = true
    void (async () => {
      if (animation.fullscreen) {
        try {
          /* Shrinking while the curtain is still opaque hides the jump. */
          await window.dshStarter.setFullscreen(false)
        } catch {
          /* Nothing to restore. */
        }
        await delay(RESIZE_SETTLE_MS)
      }
      setFading(true)
      await delay(FADE_OUT_MS)
      onDone()
    })()
  }
  const finishRef = useRef(finish)
  finishRef.current = finish

  /* Ask the main process for the full-screen size first, so the resize happens
     behind an already-opaque curtain instead of in front of the user's eyes. */
  useEffect(() => {
    let alive = true
    const arm = async (): Promise<void> => {
      if (animation.fullscreen) {
        try {
          await window.dshStarter.setFullscreen(true)
        } catch {
          /* The window keeps its normal size; the clip still plays. */
        }
        await delay(RESIZE_SETTLE_MS)
      }
      if (alive) setArmed(true)
    }
    void arm()
    return () => { alive = false }
  }, [animation.fullscreen])

  /* Fade the skip hint in late: at the start it would only steal attention. */
  useEffect(() => {
    if (!armed || !animation.showHint) return
    const timer = window.setTimeout(() => { setHintVisible(true) }, HINT_DELAY_MS)
    return () => { window.clearTimeout(timer) }
  }, [armed, animation.showHint])

  /* Watchdog: if playback never starts, the curtain still comes up. */
  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => {
      if (!playingRef.current) finishRef.current()
    }, START_WATCHDOG_MS)
    return () => { window.clearTimeout(timer) }
  }, [armed])

  /* Skip keys, registered on the window; the hint never has to be hovered. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Enter' && event.key !== 'Escape') return
      if (Date.now() - mountedAtRef.current < SKIP_GUARD_MS) return
      event.preventDefault()
      event.stopPropagation()
      finishRef.current()
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => { window.removeEventListener('keydown', onKeyDown, { capture: true }) }
  }, [])

  /* A click on the curtain skips too — same guard against carried-over clicks. */
  const onCurtainPointerDown = (): void => {
    if (Date.now() - mountedAtRef.current < SKIP_GUARD_MS) return
    finishRef.current()
  }

  /* The 1px progress line: written straight to the DOM, so 4 Hz timeupdates
     never re-render the tree. */
  const onTimeUpdate = (): void => {
    const video = videoRef.current
    const fill = progressRef.current
    if (video === null || fill === null) return
    const duration = video.duration
    if (!Number.isFinite(duration) || duration <= 0) return
    const ratio = Math.min(1, Math.max(0, video.currentTime / duration))
    fill.style.width = `${String(ratio * 100)}%`
  }

  return (
    <div
      className="boot-anim"
      data-fading={fading}
      aria-label={t('启动动画')}
      onPointerDown={onCurtainPointerDown}
    >
      {armed ? (
        <video
          ref={videoRef}
          className="boot-anim__video"
          src={VIDEO_URL}
          autoPlay
          muted={!animation.sound}
          playsInline
          disablePictureInPicture
          preload="auto"
          onPlaying={() => { playingRef.current = true }}
          onEnded={() => { finishRef.current() }}
          onError={() => { finishRef.current() }}
          onTimeUpdate={onTimeUpdate}
        />
      ) : null}

      <div className="boot-anim__progress" aria-hidden="true">
        <div className="boot-anim__progress-fill" ref={progressRef} />
      </div>

      {animation.showHint && hintVisible && !fading ? (
        <span className="boot-anim__hint">{t('按 Enter 跳过')}</span>
      ) : null}
    </div>
  )
}
