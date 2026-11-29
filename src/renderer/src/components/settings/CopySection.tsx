import { useEffect, useRef, useState } from 'react'
import type { LauncherCopy } from '@shared/contract'
import { t } from '@shared/i18n'
import { SegmentedControl } from './SegmentedControl'
import { SettingField } from './SettingField'

export interface CopySectionProps {
  copy: LauncherCopy
  onApply(next: LauncherCopy): void
}

/** How long a text field waits after the last keystroke before it saves. */
const COMMIT_DELAY_MS = 320

const PATH_OPTIONS = [
  { value: 'show', label: '显示' },
  { value: 'hide', label: '隐藏' },
] as const

/**
 * "High customisation" section: the words on the main screen are data.
 *
 * Text saves on a debounce so a sentence does not cost 40 disk writes; the path
 * switch saves immediately because it is a single click. Leaving 品牌名 empty is
 * not allowed (it would leave an unnamed window) — the normalizer restores the
 * shipped name — while an empty kicker simply hides that line.
 */
export function CopySection({ copy, onApply }: CopySectionProps) {
  const [title, setTitle] = useState(copy.title)
  const [appName, setAppName] = useState(copy.appName)
  const [kicker, setKicker] = useState(copy.kicker)
  const [readyNote, setReadyNote] = useState(copy.readyNote)

  const copyRef = useRef(copy)
  copyRef.current = copy
  const applyRef = useRef(onApply)
  applyRef.current = onApply

  useEffect(() => { setTitle(copy.title) }, [copy.title])
  useEffect(() => { setAppName(copy.appName) }, [copy.appName])
  useEffect(() => { setKicker(copy.kicker) }, [copy.kicker])
  useEffect(() => { setReadyNote(copy.readyNote) }, [copy.readyNote])

  useEffect(() => {
    const current = copyRef.current
    if (
      title === current.title &&
      appName === current.appName &&
      kicker === current.kicker &&
      readyNote === current.readyNote
    ) {
      return
    }
    const timer = window.setTimeout(() => {
      applyRef.current({ ...copyRef.current, title, appName, kicker, readyNote })
    }, COMMIT_DELAY_MS)
    return () => { window.clearTimeout(timer) }
  }, [title, appName, kicker, readyNote])

  return (
    <section className="group" data-action="copysec">
      <h3 className="group__title">{t('文案')}</h3>
      <SettingField id="settings-copy-title" label={t('大标题')}>
        <input
          id="settings-copy-title"
          className="input"
          value={title}
          maxLength={60}
          placeholder={t('（工作区名）')}
          onChange={(event) => { setTitle(event.target.value) }}
        />
      </SettingField>

      <SettingField id="settings-copy-app-name" label={t('品牌名')}>
        <input
          id="settings-copy-app-name"
          className="input"
          value={appName}
          maxLength={40}
          placeholder="DSH-starter"
          onChange={(event) => { setAppName(event.target.value) }}
        />
      </SettingField>

      <SettingField id="settings-copy-kicker" label={t('标题上方小字')}>
        <input
          id="settings-copy-kicker"
          className="input input--mono"
          value={kicker}
          maxLength={48}
          placeholder="DEEPSEEK HARNESS"
          onChange={(event) => { setKicker(event.target.value) }}
        />
      </SettingField>

      <SettingField id="settings-copy-ready-note" label={t('就绪后那句')}>
        <input
          id="settings-copy-ready-note"
          className="input"
          value={readyNote}
          maxLength={120}
          placeholder={t('在浏览器里干活就行。')}
          onChange={(event) => { setReadyNote(event.target.value) }}
        />
      </SettingField>

      <SettingField id="settings-copy-show-path" label={t('工作区路径')}>
        <SegmentedControl
          name={t('显示工作区路径')}
          value={copy.showPath ? 'show' : 'hide'}
          options={PATH_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
          onChange={(value) => { onApply({ ...copyRef.current, showPath: value === 'show' }) }}
        />
      </SettingField>
    </section>
  )
}
