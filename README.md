# HackHub Ctrl+Tab 窗口切换模组 v1.0.2

![Ctrl+Tab Window Switcher 封面](cover.png)

适用于 HackHub 2.0.37（Steam appId `2980270`）。

在游戏内按 **Ctrl+Tab**（或你在模组设置里自定义的快捷键）弹出窗口切换器，按 MRU（最近使用 / z-index 从上到下）顺序在游戏内打开的窗口间循环切换。松开修饰键确认，`Esc` 取消。因为默认使用 `Ctrl+Tab` 而不是 `Alt+Tab`，不会被 Windows 系统截走，也不会把焦点切出游戏；且监听器运行在游戏渲染进程内，**只在游戏窗口处于焦点时生效，切到游戏外自动失效**，无需全局键盘钩子、后台辅助进程或管理员权限。

功能如下：

`1)自定义快捷键录制`

`2)三主题适配-Doors(Windows 11) / PearOS(macOS) / RabbitOS(Linux)`

`3)原生开关样式设置页`

`4)支持29 种语言实时跟随游戏语言。`

`5)禁止把 Alt+Tab / Win+D / Win+Tab 系统保留快捷键设为切换快捷键。`

## 使用

- 默认 `Ctrl+Tab`（可在“模组 → 本地模组 → 设置 → 切换快捷键”中更改）：打开切换器 / 选中下一个窗口
- 保持按住修饰键（默认 `Ctrl`），多次按主键（默认 `Tab`）可在窗口列表里循环移动（自动环绕，一定能选到列表末尾的窗口）
- 松开修饰键（默认 `Ctrl`；无修饰键的 F 键快捷键则在松开主键时）：聚焦高亮窗口并关闭切换器
- `Esc`：取消切换
- 游戏窗口失去焦点（如 Alt+Tab 出去、最小化）：自动取消并关闭切换器
- 默认快捷键为 `Ctrl+Tab`，不会响应 `Ctrl+Shift+Tab`；若你自己把快捷键设成带 Shift 的组合，则按你设置的来

## 系统主题适配

模组从游戏窗口所在的 OS 根节点读取：

- `data-os`：`doors`（Windows 11 风格）、`pearos`（macOS 风格）、`rabbitos`（Linux 风格，默认回退）
- `data-os-scheme`：`dark` / `light`
- CSS 设计变量：`--os-accent`、`--os-text`、`--os-text-dim`、`--os-popover`、`--os-panel`、`--os-window`、`--os-surface`、`--os-hover`、`--os-border`、`--os-radius-window` 等

各主题的切换器样式：

| 系统主题 | 切换器外观 |
| --- | --- |
| **Doors / Windows 11**（已实测深色 + 浅色） | 居中悬浮亚克力面板，图标 + 名称网格卡片，选中项为浅色高亮圆角块并带底部强调色短条，底部有小号操作提示 |
| **PearOS / macOS** | 横向圆角毛玻璃图标条（大图标、无卡片文字），选中图标带圆角高亮，图标条下方单独显示当前应用名的悬浮胶囊标签 |
| **RabbitOS / Linux（GNOME 风格）**（已实测深色） | 深色圆角毛玻璃悬浮面板，图标 + 名称网格，选中项为浅色半透明高亮块、无描边，选中项下方带一条强调色短横条（与任务栏活动项下划线呼应），底部小号操作提示 |

三种主题均已切换实测。

## 设置

游戏内 **模组 → 本地模组 → Ctrl+Tab Window Switcher → 设置** 会打开模组的自定义设置页（`settings.html`，由游戏通过 `mod-asset://` iframe 加载；因为该桥接不一定存在，设置页通过 `window.postMessage` 与渲染进程里的 `mod.js` 通信，不依赖 `window.HackhubSDK`）。底部提示“点击右侧按键即可录制新的快捷键，修改会立即生效并自动保存。”

| key | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 是否启用窗口切换器 |
| `showOverlay` | `true` | 是否显示切换器浮层 |
| `includeMinimized` | `true` | 是否把最小化的窗口也算进列表 |
| `hotkey` | `"Ctrl+Tab"` | 切换快捷键（在设置页点击按键框后直接按下组合键录制；存为 `Ctrl+Alt+K`、`F8` 这类规范字符串。`Alt+Tab`、`Win+D`、`Win+Tab` 会被拒绝且不会保存） |

设置存储于游戏 `__mod_settings__hackhub-ctrl-tab`；`mod.js` 在每次按键时读取当前 `hotkey`，所以改完立刻生效。声明式的 `Settings` 数组仍保留，用于提供 `ModSettings.get()` 的默认值；`SettingsHTML = "settings.html"` 让游戏渲染自定义设置页。

## 多国语言

- `mod.js` 通过游戏自带的 ContentSDK `Localization` API 读取当前界面语言（`Localization.language()`），并用 `Localization.onLanguageChange(cb)` 订阅语言切换事件；同时保留每 1.5 秒 / 窗口重新获得焦点时的轮询作为兜底。在游戏设置里切换语言后，已打开的切换器浮层和已打开的模组设置页都会立即跟着切换，无需重启游戏。
- 支持的语言代码按 HTML / ISO 形式规范化，兼容游戏内部的 `ZH_CN`、`ZH_HANT_TW`、`PT_BR`、`EN` 等写法：`en`、`zh-cn`、`zh-tw`、`ja`、`ko`、`ru`、`es`、`pt`、`pt-br`、`fr`、`de`、`it`、`pl`、`tr`、`uk`、`vi`、`id`、`th`、`ar`、`bg`、`cs`、`da`、`fi`、`hu`、`nb`、`nl`、`ro`、`sv`、`el`；未识别的语言回退到 English。
- 翻译文件：`i18n.js` 保存设置页的全部文案（29 种语言 × 28 条，含系统保留快捷键提示）；`mod.js` 内的 `OVERLAY_I18N` 保存切换器浮层的简短文案（如“松开 Ctrl 确认”“最小化”）。

快捷键录制规则：

- 必须包含 `Ctrl` / `Alt` / `Win`（Windows 键；内部字段名仍为 `meta`，旧配置里写的 `Meta` 同样会被解析）之一，或单独使用 `F1–F24`；
- 可叠加 `Shift`；不接受纯修饰键或单个普通字符（避免和游戏打字冲突）；
- 录制时按 `Esc` 取消；非法组合会抖动提示并保持录制状态；
- 禁止设置为系统保留组合：`Alt+Tab`、`Win+D`、`Win+Tab`——设置页录制时会抖动并显示保留快捷键提示，前端与 `mod.js` 设置处理端都会校验，不会写入设置；已保存的旧值若命中也会回退到默认值 `Ctrl+Tab`。带额外修饰键的 `Ctrl+Alt+Tab`、`Alt+Shift+Tab`、`Win+Shift+Tab`、`Ctrl+D`、`Win+Shift+D` 等不受影响。
- 支持：`Tab`、`Enter`、`Space`、`Backspace`、`Delete`、`Insert`、`Home`、`End`、`PageUp` / `PageDown`、方向键、`` ` - = [ ] \ ; ' , . / ``、字母、数字、`F1–F24`。


## 实现要点（逆向结论）

- 游戏渲染层用 React 渲染游戏内窗口：每个窗口是
  `<div class="program program_<id> _window_xxx" data-app="<应用名>" style="z-index:...">`，
  内部为 `.program_animator`；窗口点击聚焦走 `onPointerDownCapture`，最终调用 Surfaces / `eo.Focus`。
  因此模组不依赖任何私有 IPC：直接按 z-index 取窗口、派发 `pointerdown` 并调用 `.focus()` 即可让游戏自己把该窗口提到最前。
- 游戏主题 keymap 里已有 `"switch-window": ["Alt+Tab"]` 但没有实现；且 Alt+Tab 会被 Windows 拦截导致切出游戏，所以改用 Ctrl+Tab。
- 游戏 OS 主题根节点带有 `data-os`（`rabbitos` / `pearos` / `doors`）、`data-os-scheme` 以及 `--os-*` / `--hh-*` 设计变量，是外观自适应的依据。
- 只有游戏内 Surfaces 窗口（`.program[data-app]`）参与切换；剧情对话/任务提示面板（如“记者的妹妹第四部分”）是剧情 UI 浮层而非独立窗口，不会出现在切换器里。
- 最小化窗口（`.program` 带 minimized/hidden 类）若纳入列表，`pointerdown` 可能不会自动恢复显示——若遇到此情况可在设置里关闭 `includeMinimized`。
