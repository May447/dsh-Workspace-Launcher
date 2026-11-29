/**
 * UI language: one dictionary, keyed by the Chinese source text.
 *
 * Why the Chinese string is the key: it cannot drift from the code that shows
 * it, a missing translation degrades to Chinese instead of showing a raw key,
 * and adding a string never needs a separate key registry. The cost is that a
 * reworded Chinese string needs its entry updated — worth it for a UI this
 * small.
 */

export type Locale = 'zh' | 'en'

/** What the user picks in Settings; `auto` follows the system locale. */
export type LanguageSetting = Locale | 'auto'

/** Chinese → English. Anything missing falls back to the Chinese text. */
const EN: Readonly<Record<string, string>> = {
  /* ---- main process: engine / command / dialogs ---- */
  '无法启动 dsh（{cmd}）：找不到可执行文件。请检查 dsh 命令路径，或确认它已经安装。':
    'Could not start dsh ({cmd}): executable not found. Check the dsh command path in Settings, or make sure it is installed.',
  '无法启动 dsh（{cmd}）：没有执行权限。': 'Could not start dsh ({cmd}): permission denied.',
  '无法启动 dsh（{cmd}）：系统拒绝了执行（权限不足）。': 'Could not start dsh ({cmd}): the system refused to run it (insufficient permission).',
  '无法启动 dsh（{cmd}）：Windows 拒绝启动该命令（可能不是可执行文件，或被安全策略拦截）。':
    'Could not start dsh ({cmd}): Windows refused to run it (not an executable, or blocked by security policy).',
  '无法启动 dsh（{cmd}）：{detail}': 'Could not start dsh ({cmd}): {detail}',
  '未知错误': 'Unknown error',
  '被信号 {signal} 终止': 'terminated by signal {signal}',
  '退出码 {code}': 'exit code {code}',
  '运行中': ' while running',
  '报告就绪前': ' before reporting ready',
  'dsh 在{context}退出（{how}）': 'dsh exited{context} ({how})',
  'dsh 在{context}退出（{how}）。': 'dsh exited{context} ({how}).',
  'dsh 在{context}退出（{how}）：{summary}': 'dsh exited{context} ({how}): {summary}',
  '工作区目录不存在或不是文件夹：{cwd}。请在设置里重新选择工作区。':
    'The workspace folder does not exist or is not a directory: {cwd}. Pick another workspace in Settings.',
  'dsh 在 {seconds} 秒内没有报告就绪。请检查 profile 与额外参数，或查看上面的输出日志。':
    'dsh did not report ready within {seconds}s. Check the profile and extra arguments, or read the output log above.',
  '启动：{cmd}': 'Launching: {cmd}',
  '正在停止 dsh…': 'Stopping dsh…',
  '启动失败：{message}': 'Launch failed: {message}',
  '就绪：{url}': 'Ready: {url}',
  '启动失败，子进程已退出。': 'Launch failed: the child process exited.',
  'dsh 已退出（退出码 {code}{signal}）': 'dsh exited (exit code {code}{signal})',
  '，信号 {signal}': ', signal {signal}',
  '未能确认 dsh 子进程退出，已按强制结束处理。': 'Could not confirm the dsh child exited; treated as force-stopped.',
  '未能确认 dsh 正常退出，已按强制结束处理。': 'Could not confirm dsh exited cleanly; treated as force-stopped.',
  '找不到 cmd.exe：Windows 的 ComSpec/System32 不可用，无法运行 dsh 的 .cmd/.bat 入口。':
    'cmd.exe not found: ComSpec/System32 is unavailable, so the .cmd/.bat entry cannot run.',
  '找不到 powershell.exe，无法运行 .ps1 入口：{script}': 'powershell.exe not found; cannot run the .ps1 entry: {script}',
  '找不到 dsh 命令文件：{path}': 'dsh command file not found: {path}',
  'PATH 上找不到命令行「{command}」（查找了 PATH 中的 .COM/.EXE/.BAT/.CMD）':
    'No command "{command}" on PATH (looked for .COM/.EXE/.BAT/.CMD entries)',
  '{hint}。请在设置里填写 dsh 的绝对路径，或确认它已安装。':
    '{hint}. Set the absolute path of dsh in Settings, or make sure it is installed.',
  'PATH 上找不到命令行「{command}」。请在设置里填写 dsh 的绝对路径，或确认它已安装。':
    'No command "{command}" on PATH. Set the absolute path of dsh in Settings, or make sure it is installed.',
  'dsh 命令为空：请填写 dsh 的绝对路径，或 PATH 上的命令名。':
    'The dsh command is empty: enter an absolute path, or a name that exists on PATH.',
  'dsh 命令包含非法字符（NUL）。': 'The dsh command contains an illegal character (NUL).',
  '参数中包含换行或 NUL 字符，无法安全传递给子进程。': 'An argument contains a newline or NUL, so it cannot be passed to the child safely.',
  'dsh 命令「{raw}」包含空格，看起来像把参数写进了命令里。命令请只填可执行文件本身，参数填到“额外参数”里。':
    'The dsh command "{raw}" contains a space and looks like it carries arguments. Put only the executable here and move the rest to "extra arguments".',
  '选择背景图片': 'Choose a background image',
  '选择启动动画': 'Choose a startup clip',
  '图片': 'Images',
  '视频': 'Videos',
  '所有文件': 'All files',

  /* ---- launch phase labels and stage copy ---- */
  '待机': 'Idle',
  '启动中': 'Starting',
  '已就绪': 'Ready',
  '已停止': 'Stopped',
  '未启动': 'Not running',
  '启动失败': 'Launch failed',
  '选好工作区，按下去。': 'Pick a workspace, then launch.',
  '在选中的目录里启动 dsh。': 'Starts dsh inside the selected folder.',
  '正在启动…': 'Starting…',
  '等它打印就绪地址，一般 3–8 秒。': 'Waiting for the ready address — usually 3–8 seconds.',
  '已就绪。': 'Ready.',
  '在浏览器里干活就行。': 'Work in your browser.',
  '已停下。': 'Stopped.',
  '日志还在，随时可以重来。': 'The log is still here; launch again any time.',
  '没起来。': 'It did not start.',
  '下面是原因，日志末尾通常更具体。': 'The reason is below; the end of the log is usually more specific.',

  /* ---- failure explanations ---- */
  '启动超时': 'Launch timed out',
  'dsh 在 120 秒内没有打印就绪地址。通常是插件加载失败、端口被占或权限问题——看下面日志的最后几行，那里一般有真正的原因。':
    'dsh did not print a ready address within 120 seconds. Usually a plugin failing to load, a busy port or a permission problem — the last lines of the log below usually name the real cause.',
  '权限被拒绝': 'Permission denied',
  'dsh 在访问某个目录、临时目录或端口时被拒绝了。换个可写的工作区，或者检查杀毒软件/沙箱策略。':
    'dsh was refused access to a directory, a temp folder or a port. Try a writable workspace, or check antivirus/sandbox policy.',
  '找不到 dsh': 'dsh not found',
  '设置里的「dsh 命令」可能不是有效路径，或者 PATH 上没有这个名字。填绝对路径最稳，比如 node ...\\bin.js 也可以。':
    'The "dsh command" in Settings may not be a valid path, or the name is missing from PATH. An absolute path is safest; `node ...\\bin.js` works too.',
  'dsh 提前退出（退出码 {code}）': 'dsh exited early (exit code {code})',
  '进程在打印就绪地址之前就结束了。下面日志的末尾几行通常就是原因；如果是配置问题，改完设置再启动一次。':
    'The process ended before printing a ready address. The last lines of the log below usually say why; if it is a config problem, fix it and launch again.',
  'dsh 没能走到就绪这一步。看下面日志的最后几行，或者去设置里检查命令、profile 和端口。':
    'dsh never reached ready. Read the last lines of the log below, or check the command, profile and port in Settings.',

  /* ---- settings validation ---- */
  'dsh 命令不能为空': 'The dsh command cannot be empty',
  'profile 不能为空': 'The profile cannot be empty',
  '端口必须是 0–65535 的整数': 'The port must be an integer between 0 and 65535',
  '端口必须在 0–65535 之间（0 = 自动挑选）': 'The port must be between 0 and 65535 (0 = pick a free one)',
  '终端字号必须是 {min}–{max} 的整数': 'The terminal font size must be an integer between {min} and {max}',
  '终端字号必须在 {min}–{max} 之间': 'The terminal font size must be between {min} and {max}',
  '键不能为空': 'The key cannot be empty',
  '键名只能包含字母、数字、下划线，且不能以数字开头': 'Keys may contain letters, digits and underscores, and cannot start with a digit',
  '键名重复': 'Duplicate key',
  '值里不能有换行': 'The value cannot contain a newline',

  /* ---- notices (renderer) ---- */
  '读取设置失败：{error}': 'Could not read settings: {error}',
  '读取启动状态失败：{error}': 'Could not read the launch state: {error}',
  '添加工作区失败：{error}': 'Could not add the workspace: {error}',
  '启动请求失败：{error}': 'The launch request failed: {error}',
  '停止失败：{error}': 'Could not stop: {error}',
  '还没有可打开的地址：等 dsh 报告就绪之后再试。': 'Nothing to open yet: wait until dsh reports ready.',
  '打开浏览器失败：{error}': 'Could not open the browser: {error}',
  '关闭提示': 'Dismiss notice',

  /* ---- shell: stage / dock / menu / terminal ---- */
  '启动舞台': 'Launch stage',
  '还没有工作区': 'No workspace yet',
  '先挑一个工作目录': 'Pick a working folder first',
  '选目录': 'Choose folder',
  '按启动': 'Press launch',
  '浏览器里干活': 'Work in the browser',
  '选择目录': 'Choose folder',
  '取消启动': 'Cancel',
  '停止 DSH': 'Stop DSH',
  '重新启动': 'Relaunch',
  '启动 DSH': 'Launch DSH',
  '启动器菜单': 'Launcher menu',
  '更多': 'More',
  '打开 Web GUI': 'Open Web GUI',
  '已复制': 'Copied',
  '复制失败': 'Copy failed',
  '复制地址': 'Copy address',
  '收起启动日志': 'Hide launch log',
  '启动日志': 'Launch log',
  '{count} 行': '{count} lines',
  '日志自动滚到底部（滚上去会自动暂停）': 'The log follows to the bottom (scrolling up pauses it)',
  '滚回底部并恢复自动跟随': 'Jump to the bottom and resume following',
  '跟随中': 'Following',
  '已暂停': 'Paused',
  '清空终端内容（不影响正在运行的 dsh）': 'Clear the terminal (does not touch the running dsh)',
  '清空': 'Clear',
  '收起日志面板': 'Hide the log panel',
  '收起': 'Hide',
  'dsh 的输出会实时滚在这里': 'dsh output streams here in real time',
  'stdout 保持原本 ANSI 颜色，stderr 用暖红标出': 'stdout keeps its ANSI colours; stderr is tinted warm red',
  '技术细节': 'Technical details',
  '松手设为背景或启动动画': 'Drop to use as wallpaper or startup clip',

  /* ---- settings drawer: chrome ---- */
  '启动器设置': 'Launcher settings',
  '设置': 'Settings',
  '语言': 'Language',
  '中文': 'Chinese',
  '自动': 'Auto',
  '关闭设置': 'Close settings',
  '高级设置': 'Advanced',
  'dsh 程序位置': 'dsh command',
  '启动模式': 'Profile',
  '端口': 'Port',
  '附加参数': 'Extra arguments',
  '就绪之后': 'When ready',
  '自动打开方式': 'Open automatically',
  '就绪后自动打开': 'Open when ready',
  '系统浏览器': 'System browser',
  '不自动打开': 'Do not open',
  '终端显示': 'Terminal',
  '日志字号': 'Log font size',
  '环境变量': 'Environment',
  '工作区': 'Workspaces',
  '还没有工作区。': 'No workspaces yet.',
  '重命名工作区 {name}': 'Rename workspace {name}',
  '移除工作区 {name}': 'Remove workspace {name}',
  '当前': 'Active',
  '添加工作区': 'Add workspace',
  '保存失败：{error}': 'Save failed: {error}',
  '还有 {count} 处需要修正，修正后才能保存。': '{count} item(s) need fixing before this can be saved.',
  '没有未保存的改动': 'No unsaved changes',
  '还原': 'Revert',
  '取消': 'Cancel',
  '保存': 'Save',

  /* ---- settings drawer: sections ---- */
  '背景': 'Background',
  '内置背景': 'Built-in backdrops',
  '自己的图片': 'Your own picture',
  '选择图片': 'Choose picture',
  '清除': 'Clear',
  '暗度': 'Dim',
  '模糊': 'Blur',
  '外观': 'Look',
  '预置配色': 'Preset palettes',
  '卡片': 'Cards',
  '主色': 'Primary',
  '强调': 'Accent',
  '当前是自定义配色，选上面任意一套可以还原。': 'This is a custom palette; pick any preset above to restore one.',
  '四个颜色': 'Four colours',
  '{slot}颜色': '{slot} colour',
  '窗口': 'Window',
  '重置': 'Reset',
  '比例': 'Aspect ratio',
  '窗口比例': 'Window aspect ratio',
  '宽度占比': 'Width share',
  '文案': 'Copy',
  '大标题': 'Headline',
  '（工作区名）': '(workspace name)',
  '品牌名': 'Brand name',
  '标题上方小字': 'Kicker',
  '就绪后那句': 'Ready sentence',
  '工作区路径': 'Workspace path',
  '显示工作区路径': 'Show workspace path',
  '显示': 'Show',
  '隐藏': 'Hide',
  '没有附加参数。': 'No extra arguments.',
  '附加参数 {n}': 'Extra argument {n}',
  '删除这个参数': 'Remove this argument',
  '添加参数': 'Add argument',
  '没有环境变量覆盖。': 'No environment overrides.',
  '环境变量名': 'Environment variable name',
  '环境变量值': 'Environment variable value',
  '删除这个环境变量': 'Remove this variable',
  '添加变量': 'Add variable',

  /* ---- settings drawer: startup clip ---- */
  '启动动画': 'Startup clip',
  '选择视频': 'Choose clip',
  '视频文件': 'Video file',
  '播放时机': 'When to play',
  '启动时': 'On launch',
  '点启动就播': 'plays as you press launch',
  '就绪后': 'On ready',
  'DSH 成功那一刻': 'the moment DSH is ready',
  '开屏': 'On open',
  '打开启动器时': 'when the launcher opens',
  '播放选项': 'Playback',
  '铺满屏幕': 'Full screen',
  '播放声音': 'Sound',
  '跳过提示': 'Skip hint',
  '按 Enter 跳过': 'Press Enter to skip',

  /* ---- palettes and backdrops (rendered as names) ---- */
  '午夜蓝': 'Midnight Blue',
  '石墨橙': 'Graphite Orange',
  '林间绿': 'Forest Green',
  '梅子紫': 'Plum',
  '深海青': 'Deep Sea',
  '余烬红': 'Ember Red',
  '纸白': 'Paper',
  '黑白': 'Mono',
  '极光': 'Aurora',
  '黄昏': 'Dusk',
  '深海': 'Abyss',
  '林间': 'Grove',
  '余烬': 'Ember',
  '石墨': 'Graphite',
}

/** The locale currently in effect (single window, single process). */
let active: Locale = 'zh'

export function setLocale(next: Locale): void {
  active = next
}

export function getLocale(): Locale {
  return active
}

export function isLocale(value: unknown): value is Locale {
  return value === 'zh' || value === 'en'
}

/** Resolve the stored setting against the system locale. */
export function resolveLanguage(setting: unknown, systemLocale: string): Locale {
  if (isLocale(setting)) return setting
  return systemLocale.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

/**
 * Translate one string.
 *
 * @param locale - Target language.
 * @param text - The Chinese source text (also the fallback).
 * @param params - Values for `{placeholders}`.
 */
export function translate(locale: Locale, text: string, params?: Readonly<Record<string, string | number>>): string {
  const template = locale === 'en' ? (EN[text] ?? text) : text
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  )
}

/** Translate into the locale currently in effect. */
export function t(text: string, params?: Readonly<Record<string, string | number>>): string {
  return translate(active, text, params)
}
