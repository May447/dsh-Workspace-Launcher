# 开发与维护文档

> 面向接手维护的人和 AI agent。目标：**读完这一份就能改代码、能验证、能发版**，不用回头问原作者。
> 仓库：`May447/dsh-Workspace-Launcher`（产品名仍是 DSH-starter）｜ 版本：0.3.0 ｜ 许可：MIT
> 最后更新：2026-11-29（v0.3.0：中英双语 + 启动动画时机可配）

---

## 0. 这份文档怎么用

| 你要做什么 | 先读 |
| --- | --- |
| 第一次接手 | §1 → §4 → §5，然后跑 §9.1 的冒烟 |
| 加一个功能 | §6.2（契约流程）+ §8（约束）+ §15（工作协议） |
| 排查一个 bug | §13 排错手册 → 必要时 §9.3 CDP 验证 |
| 发新版 | §12 发版流程 |
| 只想了解设计取向 | `docs/DESIGN.md`；历史决策见 `docs/HANDOVER.md` |

维护约定：架构变了就改这份文档；踩到新坑就加进 §8 和 §13，并编号。

---

## 1. 项目定位

**一句话**：`dsh`（DeepSeek Harness）已经是个完整的工具，缺的是一个像 Steam/战网那样的**入口**。本项目就是那个入口。

**做什么**

1. 工作区（目录）管理，选中目录作为 `dsh` 子进程的 `cwd`
2. `spawn dsh <profile>`，把 stdout/stderr 实时喂进日志抽屉
3. 解析就绪行拿到 Web GUI 的 URL，交给系统浏览器
4. 进程生命周期：启动 / 取消 / 停止 / 退出清理
5. 一个高自定义的壳：壁纸、四色主题、窗口比例、界面文案

**明确不做**（防止后来者扩权）

- 不做聊天 / 会话 / 审批 / 插件 UI —— 这些属于 DSH Web GUI
- 不自建 pty、不做内嵌浏览器窗口（早期做过，已移除，见 §8 D-06）
- 不管理模型凭据，不联网，无遥测

**目标用户**：本机已装好 `dsh`、想要一个双击就开的高级用户。

---

## 2. 环境与命令

```bash
pnpm install          # Node ≥ 22，pnpm ≥ 10
pnpm dev              # electron-vite dev（HMR）
pnpm typecheck        # 两个 tsconfig 都要过
pnpm build            # 构建到 out/
pnpm capture          # 构建 + 无界面截一张图
pnpm pack:dir         # 只出免安装目录（最低成本的打包验证）
pnpm dist:win         # NSIS 安装包 + 便携版
pnpm dist             # 当前平台安装包
```

技术栈：Electron 45 · React 19 · TypeScript 6 · Vite 8 · electron-vite 6 · electron-builder 26 · xterm 6。

运行时 `dependencies` 是**空的** —— 所有东西都打进 renderer bundle，这是 asar 只有 ~1.2 MB 的原因，别轻易引运行时依赖。

---

## 3. 仓库布局

```
src/
  main/            主进程
    index.ts       窗口、IPC 注册、安全加固、`dsh-media` 协议、调试旗标、before-quit 关停
    engine.ts      LaunchEngine：spawn / 就绪识别 / 状态机 / 超时 / 停止（核心）
    command.ts     命令解析与引号处理（绝对路径 / PATH 裸名 / .cmd / .bat / .ps1）
    process-tree.ts Windows 进程树强杀（先快照子树，再 taskkill /T /F）
    settings-store.ts  settings.json 原子读写
  preload/index.ts contextBridge 暴露 window.dshStarter（唯一 API 面）
  shared/          主进程与渲染进程共用
    contract.ts    IPC 契约 + 持久化类型 + CONTRACT_VERSION
    defaults.ts    默认值 + normalizeSettings（所有外部输入的守门人）
    window-shape.ts 比例 → 像素的换算（主进程与设置面板共用）
    i18n.ts        中英词表 + t() / setLocale()（以中文原文为 key）
  renderer/src/
    App.tsx               外壳装配 + 背景图/视频拖放 + 开屏动画挂载
    hooks/useLauncher.ts  状态与日志的唯一来源
    lib/phase.ts          相位 → 文案（PHASE_COPY）
    lib/format.ts         掩码 token、路径截断
    lib/logHub.ts         日志环形缓冲
    lib/settingsDraft.ts  设置草稿与脏检查
    lib/errors.ts         IPC 错误 → 人话
    components/           见 §7
    theme/                四色主题推导、预设配色、内置壁纸
    styles/               tokens / base / layout / shell / settings / controls / overlay / animation / terminal / theme-settings
scripts/smoke.ps1         无界面冒烟：启动 → 截图 → DOM dump → 收尸
docs/                     本文件 + DESIGN.md + HANDOVER.md + screenshots/
build/icon.png            应用图标（electron-builder 由它生成 exe 图标）
resources/icon.png        运行时窗口图标（打包进 extraResources）
```

---

## 4. 架构总览

```
┌──────────── 渲染进程（sandbox: true, 无 Node） ────────────┐
│  React 组件树                                              │
│    useLauncher ── 唯一状态源（settings / status / log）      │
│         │                                                  │
│         └── window.dshStarter（preload 桥，见 §6.2）             │
└───────────────────────────┬────────────────────────────────┘
                            │ IPC（15 个通道，见 §6.2）
┌───────────────────────────┴────────────────────────────────┐
│  主进程                                                     │
│    registerIpc()  ── 校验参数 → 调 engine / settings        │
│    LaunchEngine   ── spawn dsh，解析 stdout/stderr          │
│    SettingsStore  ── userData/settings.json（原子写）        │
│         │                                                   │
│         └── 事件 log / status ──webContents.send──> 渲染进程 │
└───────────────────────────┬────────────────────────────────┘
                            │ child_process.spawn
                        ┌───┴────┐
                        │  dsh   │  node bin.js web --port …
                        └────────┘
```

**数据流要点**

- 渲染进程**从不**直接读写文件或起进程；所有能力都过 IPC。
- 主进程推 `log` / `status` 事件，渲染层不轮询（首次挂载时调一次 `getStatus()` 对齐）。
- 设置每次保存都回传完整对象（不是增量 patch），由 `normalizeSettings` 归一化后落盘。

---

## 5. 文件职责速查

| 文件 | 职责 | 改动风险 |
| --- | --- | --- |
| `main/engine.ts` | 进程状态机与就绪识别 | 高（影响启动成功率） |
| `main/index.ts` | 窗口、IPC、安全、退出、`dsh-media` 媒体协议 | 高（安全与退出清理） |
| `shared/contract.ts` | 契约 | 高（三处同步） |
| `shared/defaults.ts` | 默认值与归一化 | 中（老配置兼容） |
| `renderer/hooks/useLauncher.ts` | 状态编排 | 中（全 UI 依赖） |
| `renderer/components/*` | 展示 | 低（但注意 §8 的布局约束） |
| `renderer/components/StartupAnimation.tsx` | 开屏视频幕布：播放 / 跳过 / 淡出 / 失败放行 | 低（但失败必须放行，见 D-12） |
| `renderer/theme/theme.ts` | 四色 → token | 中（对比度） |

---

## 6. 核心机制

### 6.1 进程生命周期（`src/main/engine.ts`）

```
idle ──start()──> starting ──就绪行──> ready ──stop()/退出──> stopped
                     └──── 超时 / 早退 / spawn 失败 ────> failed
```

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `READY_TIMEOUT_MS` | 120 000 | 超时判失败 |
| `STOP_GRACE_MS` | 8 000 | 发停止信号后等待优雅退出的上限 |
| `READY_SETTLE_MS` | 50 | 拿到 URL 后再等一会儿收尾输出 |
| `READY_LINE` | `/dsh\s+[^\s:]+:\s+(https?:\/\/[^\s"'<>]+)/i` | 主匹配 |
| `READY_URL_FALLBACK` | 任何带 `?token=` 的本地 URL | 输出格式变了时的兜底 |

**行为约定**

- stdout 与 stderr 都参与就绪匹配（`dsh` 有时把提示打到 stderr）。
- 停止是两段式：先优雅（Ctrl+C / kill），`STOP_GRACE_MS` 后仍是活的就走 `process-tree.ts` 的树杀。
- `status` 事件每次变化都必须发出，UI 完全依赖它。
- Windows 上子进程隐藏控制台窗口（`windowsHide: true`）。

**退出顺序（`app.on('before-quit')`）**

`preventDefault()` 一次 → `await engine.stop()` → 再 `app.quit()`。
少了这一步，退出时会留下 `node bin.js web` 孤儿进程（Windows 上尤其明显）。第二次进入靠 `shutdownStarted` 标记放行。

### 6.2 IPC 契约

`src/shared/contract.ts` 是**唯一事实源**。现有 15 个通道：

| 通道 | 方向 | 说明 |
| --- | --- | --- |
| `settings:get` / `settings:save` | invoke | 读写设置；save 后主进程顺带应用窗口形状 |
| `settings:sync` | sendSync | preload 在首帧前同步读设置（防闪出厂默认值） |
| `workspace:pick` | invoke | 系统目录选择框 → `WorkspaceEntry` |
| `launch:start` / `launch:stop` / `launch:status` | invoke | 生命周期 |
| `ui:open` | invoke | 仅 http/https，交 `shell.openExternal` |
| `background:pick` / `background:load` | invoke | 选图 / 读图（读图限定当前选中路径） |
| `animation:pick` | invoke | 选开屏视频（只返回路径，文件由 `dsh-media` 协议供给） |
| `window:fullscreen` | invoke | 开屏播放期间临时全屏 / 播完还原 |
| `clipboard:write` | invoke | 写系统剪贴板 |
| `launch:log` / `launch:status-event` | event | 主进程 → 渲染进程 |

`CONTRACT_VERSION = 9`，preload 暴露为 `window.dshStarter.version`。

**新增一个能力的完整步骤（缺一步就会运行时报错）**

1. `contract.ts`：加 `CHANNELS` 键 + 类型；`LauncherBridge` 加方法签名
2. `main/index.ts`：`ipcMain.handle(CHANNELS.xxx, ...)`，**参数在主进程校验**
3. `preload/index.ts`：把方法挂到 bridge 上
4. `useLauncher.ts`（或调用方组件）：消费它
5. 不兼容的签名变更 → `CONTRACT_VERSION + 1`
6. 更新本文件 §6.2 的表

### 6.3 设置持久化

- 位置：`app.getPath('userData')/settings.json`
  - Windows `%APPDATA%\DSH-starter\`、macOS `~/Library/Application Support/DSH-starter/`、Linux `~/.config/DSH-starter/`
  - **每个系统账号一份**；目录名来自 `productName`，改产品名等于让所有人配置"消失"
- 覆盖：环境变量 `DSH_STARTER_USER_DATA` 可改整个 userData 目录（测试必用，别污染真实配置）
- 写入是原子的：写 `.tmp` → `rename`；读取容忍 BOM
- **`normalizeSettings()` 是守门人**：未知字段丢弃、数值 clamp、字符串按 `COPY_LIMITS` 截断、缺字段补默认

| 字段 | 限制 |
| --- | --- |
| `copy.appName` | ≤ 40 字，空则回默认 |
| `copy.title` / `copy.kicker` / `copy.readyNote` | ≤ 60 / 48 / 120 字，允许空（空=用内置或隐藏） |
| `window.widthFactor` | 0.5 – 1 |
| `language` | `auto`（默认，跟随系统）/ `zh` / `en`；非法值回 `auto` |
| `animation.videoPath` | 绝对路径；空 = 关闭（不复制、不转码） |
| `animation.trigger` | `launch`（默认）/ `ready` / `boot`；非法值回默认 |
| `animation.fullscreen` / `sound` / `showHint` | 布尔，缺省回默认；声音默认关 |
| `port` | 0 = 系统分配 |
| `extraArgs` / `env` | 数组 / 键值对，逐项做类型检查 |

新增设置字段时，**必须**同时在 `DEFAULT_*`、`normalizeSettings`、设置面板三处落地，否则老配置升级会拿到 `undefined`。

### 6.4 主题系统

用户只填四个颜色（背景 / 卡片 / 主色 / 强调），`theme/theme.ts` 的 `resolveTokens()` 推导其余全部变量：

- 文字层级（主/次/弱）、边框（hairline / strong）、内凹输入面、玻璃边、悬停色
- 浅色主题做对比度修正（纸白 / 黑白两套最容易翻车，改色板前先看这两套）
- 四色**只作用于启动按钮和设置面板**，壁纸不受影响

预设：`midnight` 午夜蓝、`graphite` 石墨橙、`forest` 林间绿、`plum` 梅子紫、`ocean` 深海青、`ember` 余烬红、`paper` 纸白、`mono` 黑白。
内置壁纸 6 套：极光 / 黄昏 / 深海 / 林间 / 余烬 / 石墨。

### 6.5 窗口形状

```js
宽 = 工作区宽 × widthFactor            // 0.5 ~ 1.0
高 = 宽 / ratioValue(ratio)            // 16:9 | 16:10 | 21:9 | 2:1
再按工作区 96% / 90% 封顶               // 保证小屏放得下
```

`shared/window-shape.ts` 被主进程（真正 setSize）与设置面板（预览 `1366 × 768`）共用，两处不可能算出不同结果。
设置保存后主进程立即 `setSize` + `center`，不重启。

### 6.6 日志管道

`engine` 发 `log` 事件 → 主进程 `webContents.send` → `useLauncher` 收 → `lib/logHub.ts` 环形缓冲（上限 `MAX_CHUNKS = 600` / `MAX_CHARS = 480_000`，防止长跑吃内存）→ `TerminalPanel` 喂给 xterm。
ANSI 颜色由 xterm 自己解析，主进程不做任何转义处理。

### 6.7 启动动画（`dsh-media` + `StartupAnimation.tsx`）

一段**本地视频**，在设定的时机盖在一层不透明幕布上，放完 / 跳过后再露出主界面。刻意不引入视频库、也不复制文件：

- **时机**：`animation.trigger` 三档——`launch`（点启动就播，正好盖住等 dsh 的那段死时间，默认）、`ready`（就绪那一瞬间）、`boot`（打开启动器时）。启动中途失败 / 提前停止会立刻收幕，绝不让动画盖住错误。
- **只存路径**：`animation.videoPath` 是绝对路径，与背景图同一套约定（不复制、不转码、不占打包体积）。
- **主进程供给**：启动时注册 privileged scheme `dsh-media`；`protocol.handle` 只认 `dsh-media://animation/video`，每次请求都从设置里取出路径（URL 里不带路径，渲染层拿不到任意文件，见 D-11）。按 `Range` 返回 206 + `Readable.toWeb(createReadStream(...))`，大文件流式读取，首帧不用等整个文件。
- **全屏**：不另开窗口。渲染层先把幕布铺满（不透明），主进程再把主窗口 `setFullScreen(true)`；结束后先 `setFullScreen(false)`（幕布还盖着，看不见窗口跳变）→ 460ms 淡出 → 卸载。省掉了第二套 renderer 入口和一份 bundle。
- **跳过**：Enter / Esc / 点幕布都行，350ms 内不算（躲开刚打开时的连点惯性）；另有 6s 未起播看门狗兜底。
- **失败放行**：文件被删、编解码不支持、`play()` 被拒 → 直接淡出露出主界面（D-12）。启动动画永远不能挡住启动。
- **不重播**：`launch` / `ready` 每轮启动只触发一次（`animFiredRef`），一轮结束（stopped/failed）才武装下一轮；`boot` 整个进程只一次。设置面板保存不会重播。

体积：0 个运行时依赖、0 个打包资源；视频留在用户原地，项目只多几 KB 代码。

---

### 6.8 多语言（`shared/i18n.ts`）

词表以**中文原文为 key**：`t('设置')`、`t('保存失败：{error}', { error })`。好处是 key 不会和显示文案脱节、缺词自动回退中文、加文案不用登记 key；代价是中文改字必须同步改 `EN` 里那一条（改不到就退化成中文，不会崩）。

- **当前语言**存在 `settings.language`（`auto` / `zh` / `en`），由 `normalizeSettings` 守门
- 渲染层：`App` 每次渲染先 `setLocale(resolveLanguage(settings.language, navigator.language))`，子组件随后才 `t()`——放进 effect 会晚一帧，切语言瞬间能看到旧表
- 主进程：`whenReady` 时与每次 `settings:save` 后都 `setLocale(...)`，所以系统对话框（选图 / 选动画）和启动错误跟界面同一语言
- **不要在模块顶层常量里调 `t()`**：语言会在模块加载那一刻被冻住。`lib/phase.ts`、`theme/palettes.ts`、`theme/backgrounds.ts` 保持中文原文，在渲染处 `t(...)`；`lib/errors.ts` / `lib/settingsDraft.ts` 是函数内构造，可以直接用
- 用户自定义的 `copy` 字段**不进词表**：那是用户自己的文案，不该被翻译
- 新增文案：中文 + `t()` 包起来；要英文就在 `EN` 里补同名条目

---

## 7. 渲染层结构

```
App
├── BackgroundLayer        壁纸 + 压暗 + 模糊 + 暗角
├── StartupAnimation       开屏视频幕布（z-index 90，可跳过，播完淡出）
├── TitleBar               品牌标 + 工具插槽
│   ├── MoreMenu           更多：Web GUI 状态 / 掩码地址 / 打开 / 复制 / 日志
│   └── 设置按钮
├── HeroStage              kicker / 标题 / 路径 / 一句话 / 空态 / 错误
├── LaunchDock             右下唯一动作（启动 / 取消 / 停止）
├── TerminalPanel          日志抽屉（bottom: 100px，悬在 dock 上方）
├── SettingsDrawer         右侧内联浮动卡（inset: 44px 0 0）
│   └── settings/*         背景 / 启动动画 / 配色 / 窗口 / 文案 / 参数 / 环境变量
├── NoticeBar              轻提示（6 秒自动消失）
└── ErrorNotice            失败面板
```

**`useLauncher` 暴露**：`settings` `status` `statusKnown` `selected` `notice` `picking` `saving` + `select` `addWorkspace` `start` `stop` `openUi` `saveSettings` `dismissNotice`。
组件不要自己维护 status/settings 副本（设置面板的草稿态除外）。

**布局要点**（详见 §8）

- 标题栏 44px；`.app > .titlebar` 在 `shell.css` 被提到 `z-index: 60`（`layout.css` 的基础值是 10），舞台 `.stage` 是 `1`
- 日志抽屉 `.logsheet`：`bottom: 100px`（让开启停坞）、`z-index: 3`、`max-height: 46vh`
- 设置面板 `.drawer-layer`：`inset: 44px 0 0`（避开系统窗口按钮）、`z-index: 50`
- 玻璃只给浮层，主界面保持干净
- 段落与字号由 `layout.css` 控制，`shell.css` 负责外壳与抽屉换肤

---

## 8. 不可回归的约束

每条都是踩过的坑，带编号方便在 issue/PR 里引用。

| 编号 | 约束 | 症状（如果破坏） | 原因/做法 |
| --- | --- | --- | --- |
| D-01 | `.app > .titlebar` 必须 `z-index: 60` | 「更多」菜单看得见、点不到 | `.stage` 也是 `z-index: 1` 且在 DOM 后面，同层时盖住标题栏溢出的面板 |
| D-02 | 滑块不能 `disabled={saving}` | 拖不动、拖到一半卡住 | 每次 input 都保存会让 `saving` 立刻为真 → 组件被禁用。用本地值 + 防抖（背景 220ms / 文案 320ms / 窗口 260ms） |
| D-03 | `backgroundThrottling: false` | 冒烟截图拍到几秒前的旧画面 | 窗口被遮挡时 Chromium 限流绘制，`capturePage()` 拿到过期帧 |
| D-04 | `sandbox: true` 下 preload 只能 import `ipcRenderer` / `contextBridge` / `webUtils` | 白屏、`window.dshStarter` 不存在 | 沙箱 preload 的 `require` 是白名单 |
| D-05 | `background:load` 只读当前选中的图 | 变成任意文件转 base64 的通道 | 主进程比对 `settings.background.imagePath` |
| D-06 | 不加内嵌浏览器窗口 / 不自建 pty | 两套状态、焦点与滚动打架 | Web GUI 右侧栏自带终端，重造只会更差 |
| D-07 | 标题优先级：`copy.title` > 工作区名 > `DeepSeek Harness` | 空态时标题显示成品牌名，重复 | 品牌名已经在标题栏了 |
| D-08 | 剪贴板走主进程 | 打包后复制无反应 | `file://` 页面没有安全上下文，`navigator.clipboard` 不可靠 |
| D-09 | 不要用 GitHub 网页上传改多文件 | 历史里出现 `Add files via upload`，Markdown 被重排（`---` 变 `\---`） | 网页保存会走一遍格式化 |
| D-10 | 不改 `productName` / `appId` | 所有用户配置"消失" | userData 目录名跟着变 |
| D-11 | `dsh-media` 只服务 `animation.videoPath` 指向的那一个文件 | 变成任意文件流式读取的通道 | URL 里不出现路径；主进程每次请求都回查 `settings` |
| D-12 | 启动动画任何失败都必须静默放行 | 文件坏了 / 编码不支持 → 卡在黑屏，应用打不开 | 幕布组件监听 `error`、看门狗 6s；失败即淡出，主界面早已在背后渲染好 |
| D-13 | 冒烟脚本只收本次自己的进程子树 | 杀掉开发者正在运行的 `dsh`（退出码 `4294967295`） | 启动器给 dsh 也带 `--no-open`，按命令行匹配会命中真实会话；改为从 Electron pid 往下走 `ParentProcessId`（`scripts/smoke.ps1`） |
| D-14 | `DSH_STARTER_USER_DATA` 必须先解析成绝对路径 | 主进程启动即抛 `Path must be absolute`，弹窗崩溃 | `app.setPath('userData', resolve(value))`；Electron 不接受相对路径 |

---

## 9. 调试与验证

### 9.1 冒烟脚本（改界面必跑）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\smoke.ps1 -Out .dev-shots\smoke
```

| 参数 | 作用 |
| --- | --- |
| `-Out <path>` | 输出前缀，产出 `<path>.png` / `.txt`（DOM）/ `-window.png` |
| `-Delay <ms>` | 额外等待，就绪态建议 2400+ |
| `-UserData <dir>` | 换配置目录（**必用**） |
| `-NoAutostart` | 不启动 dsh，拍待机/空态 |
| `-Ui a,b` | 点击 `[data-action]`，如 `settings,windowsec` |
| `-SendKey <key>` | 截图前给页面发一个按键，如 `Enter`（跳过开屏动画） |
| `-Exe <path>` | 用打包产物跑，而不是开发版 |
| `-WindowCapture` | 额外拍一张含原生窗口按钮的合成图 |

可用的 `data-action`：`start` `more` `open` `copy` `log` `settings` `advanced` `resetwin` `windowsec` `copysec` `workspaces` `animationsec` `animationpick`。

### 9.2 调试旗标（`main/index.ts`）

| 旗标 | 作用 |
| --- | --- |
| `--capture <file>` | 渲染一帧存 PNG，然后退出 |
| `--dump-dom <file>` | 把 `body.innerText` 写文件，然后退出 |
| `--autostart` | 捕获前先启动 dsh |
| `--capture-delay <ms>` | 额外等待 |
| `--capture-window <file>` | 用 `desktopCapturer` 拍合成窗口（含系统按钮） |
| `--ui <action[,action]>` | 捕获前依次点击 |
| `--send-key <key>` | 捕获前发一个按键（走 Chromium 输入管线，能测快捷键） |
| `--quit-while-running` | 跳过 `engine.stop()`，验证退出清理路径 |

任一旗标存在即进入 smoke 模式：跳过单实例锁、权限放开 `display-capture`。

### 9.3 交互级验证（截图不够时）

`capturePage` 只能证明"画出来了"，证明不了"点得动"。

```powershell
Start-Process electron.exe -ArgumentList '.', '--no-sandbox', '--remote-debugging-port=9223'
```

连 `http://127.0.0.1:9223/json/list`，用 Node 24 自带 `WebSocket` 发 `Runtime.evaluate`：

- 真实鼠标：`Input.dispatchMouseEvent`（`mousePressed` / `mouseReleased`）——**不要用 `el.click()`**，它绕过命中测试，漏掉 D-01 那类 bug
- 命中测试：`document.elementFromPoint(x, y)` 看返回哪个元素
- 拖放取路径：`Input.dispatchDragEvent` + `data.files`
- 局部放大：`Page.captureScreenshot` 带 `clip` + `scale: 3`

### 9.4 几种"看起来坏了"其实是假象

| 现象 | 先排除 |
| --- | --- |
| 截图里按钮被裁掉 | 整图缩放导致的错觉，用 `getBoundingClientRect()` 量 |
| 截图是旧画面 | D-03，或窗口被遮挡 |
| exe 图标没换 | Windows 图标缓存：`ie4uinit.exe -show`；再确认跑的是哪份 exe |
| 改了设置没生效 | 看 `%APPDATA%\DSH-starter\settings.json` 是否真写进去了 |

---

## 10. 安全基线

| 项 | 现状 |
| --- | --- |
| `contextIsolation` / `sandbox` | `true` / `true` |
| `nodeIntegration` | `false`（默认） |
| CSP | `default-src 'self'`，无外链脚本、无 `eval` |
| 新窗口 | `setWindowOpenHandler` 一律 deny，http(s) 交系统浏览器 |
| 导航 | `will-navigate` 只允许当前 URL；`will-attach-webview` 拦截 |
| 权限 | `setPermissionRequestHandler` / `CheckHandler` 默认全拒（smoke 放开 `display-capture`） |
| IPC 校验 | `ui:open` 白名单协议；`background:load` 限定路径；`settings:save` 过 normalize |
| 单实例 | `requestSingleInstanceLock`（smoke 模式跳过） |

完整威胁模型见 `SECURITY.md`。**这个启动器按用户配置执行命令，是功能不是漏洞** —— 文档里别写成 RCE。

---

## 11. 构建与打包

`electron-builder.yml`：Windows NSIS + portable，mac dmg、linux AppImage（未实测）。

- 产物名：`DSH-starter-Setup-<version>.exe`、`DSH-starter-<version>-portable.exe`
- 图标有**三处**，换图标要一起换：`build/icon.png`（exe/安装包）、`resources/icon.png`（运行时窗口图标，走 extraResources）、`src/renderer/src/assets/logo.png`（左上品牌标）
- `asar` 只含 `out/**` + `package.json`（约 1.2 MB）
- 体积参考：免安装目录 ~310 MB，安装包 ~108 MB，便携版 ~99 MB
- 当前**无代码签名**，首次运行会触发 SmartScreen

打包注意：`electron-builder` 内部会再跑一次包管理命令；若遇见 store 校验报错，可直接 `node node_modules/electron-builder/cli.js --dir` 绕过包装脚本。输出目录若被占用（`EBUSY ... app.asar`），换 `--config.directories.output=<别的目录>`。

---

## 12. 发版流程

1. 改 `package.json` 的 `version`（语义化版本），必要时更新 `CHANGELOG.md`
2. `pnpm typecheck && pnpm dist:win`
3. 产物在 `release/`，生成校验和：

```powershell
Get-FileHash .\release\DSH-starter-Setup-*.exe -Algorithm SHA256
# 两个 exe 都算一遍，写入 sha256sums.txt
```

4. 打 tag 并推送：`git tag -a v0.1.1 -m "..." && git push origin main --tags`
5. GitHub → Releases → Draft a new release → 选该 tag
6. 附件放：安装包、便携版、`sha256sums.txt`（**必须**，未签名时这是唯一的完整性凭据）
7. 勾 `Latest`，不要勾 `Pre-release`

Release body 模板在仓库外的 `宣传/` 目录有一份可复用（下载表格 + 校验方法 + 已知问题）。

---

## 13. 排错手册

| 症状 | 可能原因 | 处理 |
| --- | --- | --- |
| 启动失败「找不到 dsh」 | PATH 没有 / 命令名不对 | 设置里填绝对路径；Windows 可为 `dsh.cmd` |
| 卡在「正在启动」 | 就绪行格式变了 | 看日志抽屉；必要时更新 `READY_LINE` / `READY_URL_FALLBACK` |
| 就绪了但浏览器没开 | `openOnReady=none` | 「更多」里手动打开，或改设置 |
| 退出后仍有 node 进程 | `before-quit` 被改坏 | 检查 §6.1 的退出顺序与 `shutdownTree` |
| 界面白屏 | preload 抛错（D-04） | 打开 DevTools 看 console；确认 preload 只 import 那三个模块 |
| 设置保存后不生效 | normalize 把字段丢了 | 检查字段是否加进 `normalizeSettings` |
| 截图是旧画面 | D-03 / 窗口被遮挡 | 见 §9.4 |
| 开屏黑着不动 | 视频路径失效 / 编码不支持 | 检查 `settings.json` 的 `animation.videoPath`；mp4(H.264) / webm 最稳，失败本来会静默放行，仍在黑屏说明卡在别处 |
| 主进程弹窗 `Path must be absolute` | `DSH_STARTER_USER_DATA` 传了相对路径 | 已修（D-14）；旧构建请传绝对路径 |
| 冒烟把正在用的 dsh 杀了 | 旧版收尸脚本按命令行匹配 | 已修（D-13）；旧版请先关掉正在运行的启动器再冒烟 |
| 打包 `EBUSY app.asar` | 输出目录被占用 | 换输出目录或先关掉正在运行的 exe |

---

## 14. 已知限制与待办

1. **无「恢复默认设置」按钮** —— 用户改乱了只能删 `settings.json`。建议在设置抽屉底部加动作（二次确认，工作区可选保留）。
2. **界面已双语（0.3.0）** —— 但用户自定义的 `copy` 字段不进词表；新增中文文案若忘了补 `EN`，英文界面会显示中文（静默回退，不报错）。
3. **无 CI** —— typecheck/build 靠手跑。建议 Actions：push/PR 跑 `pnpm typecheck && pnpm build`，tag 时打包上传 Release。
4. **未签名** —— 可选 Azure Trusted Signing（约 $9.99/月）。
5. **无首启引导** —— 空态卡片承担了说明。
6. **macOS / Linux 打包未实测**。
7. **启动动画只支持 Chromium 能解的格式**（mp4 / H.264、webm、ogv），不做转码；HEVC 之类会失败放行。播放器也不做音轨切换/字幕。

---

## 15. 给 AI agent 的工作协议

**动手前**

1. 读 §1（定位）、§8（约束）、§6（机制），别凭常识改架构
2. 跑一次 `pnpm typecheck`，确认基线是绿的
3. 确认你要改的东西属于"做什么"而不是"不做"那一栏

**改代码时**

- 契约先行：`contract.ts` → `ipcMain` → preload → 渲染层，四处对齐
- 新设置字段必须进 `normalizeSettings`
- 不给渲染进程加 Node 能力；要特权就开窄 IPC 并在主进程校验
- 注释用英文、解释"为什么"；界面文案用中文
- 动到安全相关代码，同步更新 `SECURITY.md` 的加固表

**验证时**

- 改界面 → `scripts\smoke.ps1` + 截图对照
- 改交互 → §9.3 的真实鼠标事件
- "看起来坏了" → 先测量（`getBoundingClientRect` / `elementFromPoint` / 裁剪放大）再下结论

**提交时**

- 消息格式：`type(scope): 中文摘要`，例 `fix(menu): 菜单被舞台盖住`
- 不提交 `.dev-*/`、`.dev-shots/`、`release/`、`node_modules`
- 不用网页上传改多文件（D-09）
- 不在一个提交里混"重构 + 行为变更"

**绝对不要**

- 改 `productName` / `appId`（D-10）
- 加运行时 `dependencies`（体积会翻倍）
- 删掉 §8 的约束而不说明原因

---

## 16. 术语表

| 词 | 含义 |
| --- | --- |
| 工作区 / workspace | 一个目录，作为 `dsh` 的 `cwd` |
| 相位 / phase | `idle` / `starting` / `ready` / `stopped` / `failed` |
| kicker | 大标题上方那行小字 |
| 启动坞 / dock | 右下角唯一的动作按钮 |
| 抽屉 / drawer | 右侧设置面板 |
| 舞台 / stage | 中间放标题的区域 |
| 四色 / slots | 用户可编辑的四个颜色，其余颜色由它推导 |
| 就绪行 | `dsh` 打印的 `dsh web: http://…?token=…` |
| 掩码地址 | 把 `?token=` 换成 `••••••` 后展示的地址 |
| 启动动画 | 在设定的时机盖在窗口上的那段本地视频（默认为点「启动 DSH」时，可切成就绪后 / 开屏） |
| 幕布 | 播放时盖住整个窗口的不透明黑层，播完淡出露出主界面 |
| 词表 / dictionary | `shared/i18n.ts` 里「中文原文 → 英文」的映射表 |
| 语言 setting | `auto`（跟随系统）/ `zh` / `en`，存在 `settings.json` |

---

_维护建议：这份文档跟架构同步更新；设计取向写进 `docs/DESIGN.md`，逐次变更写进 `docs/HANDOVER.md`。_
