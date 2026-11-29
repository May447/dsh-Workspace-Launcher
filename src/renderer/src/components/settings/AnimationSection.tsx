import type { LauncherAnimation } from '@shared/contract'
import { DEFAULT_ANIMATION } from '@shared/defaults'
import { Button } from '../ui/Button'
import { SegmentedControl } from './SegmentedControl'
import type { SegmentedOption } from './SegmentedControl'
import { SettingField } from './SettingField'

export interface AnimationSectionProps {
  animation: LauncherAnimation
  saving: boolean
  onApply(next: LauncherAnimation): void
  onPickVideo(): void
}

/** `"on"` / `"off"` for the segmented booleans; the stored value stays a boolean. */
const ON_OFF: readonly SegmentedOption<'on' | 'off'>[] = [
  { value: 'on', label: '开' },
  { value: 'off', label: '关' },
]

/** Playback switches that read better as one dense row than as three field rows. */
interface PlayOption {
  key: 'fullscreen' | 'sound' | 'showHint'
  label: string
}

const PLAY_OPTIONS: readonly PlayOption[] = [
  { key: 'fullscreen', label: '铺满屏幕' },
  { key: 'sound', label: '播放声音' },
  { key: 'showHint', label: '跳过提示' },
]

/**
 * Startup clip editor.
 *
 * A clip is just a path plus four switches: it plays over an opaque curtain,
 * optionally taking the whole screen, and every switch is a plain toggle that
 * saves immediately — the same "see it while you choose it" rule the backdrop
 * and palette sections follow. The file itself is never copied: the launcher
 * streams it from wherever the user keeps it.
 */
export function AnimationSection({ animation, saving, onApply, onPickVideo }: AnimationSectionProps) {
  const patch = (values: Partial<LauncherAnimation>): void => {
    onApply({ ...animation, ...values })
  }

  /** Flip one of the three playback switches without losing the other two. */
  const toggle = (key: PlayOption['key']): void => {
    const next = { ...animation }
    if (key === 'fullscreen') next.fullscreen = !animation.fullscreen
    else if (key === 'sound') next.sound = !animation.sound
    else next.showHint = !animation.showHint
    onApply(next)
  }

  const fileName = animation.videoPath === null ? undefined : animation.videoPath.split(/[\\/]/).pop()
  const isDefault =
    animation.videoPath === null &&
    animation.playOnStart === DEFAULT_ANIMATION.playOnStart &&
    animation.fullscreen === DEFAULT_ANIMATION.fullscreen &&
    animation.sound === DEFAULT_ANIMATION.sound &&
    animation.showHint === DEFAULT_ANIMATION.showHint

  return (
    <section className="group" data-action="animationsec">
      <div className="group__head">
        <h3 className="group__title">启动动画</h3>
        <Button
          variant="quiet"
          size="sm"
          disabled={saving || isDefault}
          onClick={() => { onApply({ ...DEFAULT_ANIMATION }) }}
        >
          重置
        </Button>
      </div>

      <SettingField
        id="settings-animation-video"
        label="视频"
        aside={fileName === undefined ? undefined : <span className="value-badge" title={animation.videoPath ?? ''}>{fileName}</span>}
      >
        <div className="bg-image-actions">
          <Button variant="ghost" size="sm" onClick={onPickVideo} disabled={saving} data-action="animationpick">
            选择视频
          </Button>
          {animation.videoPath === null ? null : (
            <Button variant="quiet" size="sm" onClick={() => { patch({ videoPath: null }) }} disabled={saving}>
              清除
            </Button>
          )}
        </div>
      </SettingField>

      <SettingField id="settings-animation-play" label="开屏播放">
        <SegmentedControl
          name="开屏播放"
          value={animation.playOnStart ? 'on' : 'off'}
          options={ON_OFF}
          onChange={(value) => { patch({ playOnStart: value === 'on' }) }}
        />
      </SettingField>

      <SettingField id="settings-animation-options" label="播放选项">
        <div className="toggle-row" role="group" aria-label="播放选项">
          {PLAY_OPTIONS.map((option) => {
            const on = animation[option.key]
            return (
              <button
                key={option.key}
                type="button"
                className="toggle-pill"
                data-on={on}
                aria-pressed={on}
                disabled={saving}
                onClick={() => { toggle(option.key) }}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      </SettingField>
    </section>
  )
}
