import type { AnimationTrigger, LauncherAnimation } from '@shared/contract'
import { DEFAULT_ANIMATION } from '@shared/defaults'
import { t } from '@shared/i18n'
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

/** The three moments a clip can own. `launch` is the shipped default. */
const TRIGGER_OPTIONS: readonly SegmentedOption<AnimationTrigger>[] = [
  { value: 'launch', label: '启动时', hint: '点启动就播' },
  { value: 'ready', label: '就绪后', hint: 'DSH 成功那一刻' },
  { value: 'boot', label: '开屏', hint: '打开启动器时' },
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
    animation.trigger === DEFAULT_ANIMATION.trigger &&
    animation.fullscreen === DEFAULT_ANIMATION.fullscreen &&
    animation.sound === DEFAULT_ANIMATION.sound &&
    animation.showHint === DEFAULT_ANIMATION.showHint

  /* `TRIGGER_OPTIONS` carries the Chinese source text; translate as it renders
     so a language switch does not need a module reload. */
  const triggerOptions = TRIGGER_OPTIONS.map((option) => ({
    value: option.value,
    label: t(option.label),
    hint: option.hint === undefined ? undefined : t(option.hint),
  }))

  return (
    <section className="group" data-action="animationsec">
      <div className="group__head">
        <h3 className="group__title">{t('启动动画')}</h3>
        <Button
          variant="quiet"
          size="sm"
          disabled={saving || isDefault}
          onClick={() => { onApply({ ...DEFAULT_ANIMATION }) }}
        >
          {t('重置')}
        </Button>
      </div>

      <SettingField
        id="settings-animation-video"
        label={t('视频文件')}
        aside={fileName === undefined ? undefined : <span className="value-badge" title={animation.videoPath ?? ''}>{fileName}</span>}
      >
        <div className="bg-image-actions">
          <Button variant="ghost" size="sm" onClick={onPickVideo} disabled={saving} data-action="animationpick">
            {t('选择视频')}
          </Button>
          {animation.videoPath === null ? null : (
            <Button variant="quiet" size="sm" onClick={() => { patch({ videoPath: null }) }} disabled={saving}>
              {t('清除')}
            </Button>
          )}
        </div>
      </SettingField>

      <SettingField id="settings-animation-trigger" label={t('播放时机')}>
        <SegmentedControl
          name={t('播放时机')}
          value={animation.trigger}
          options={triggerOptions}
          onChange={(trigger) => { patch({ trigger }) }}
        />
      </SettingField>

      <SettingField id="settings-animation-options" label={t('播放选项')}>
        <div className="toggle-row" role="group" aria-label={t('播放选项')}>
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
                {t(option.label)}
              </button>
            )
          })}
        </div>
      </SettingField>
    </section>
  )
}
