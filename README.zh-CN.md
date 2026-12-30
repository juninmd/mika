<div align="center">

**语言：** [English](README.md) · [Português (Brasil)](README.pt-BR.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<img src="docs/assets/logo-512.png" alt="Mika 应用图标" width="160" />

# Mika

**面向游戏、代码与极客文化的桌面 VTuber 伙伴。**<br/>
她会倾听、看你的屏幕、用语音或文字交谈、调用工具——并在执行时说明自己正在做什么。

![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-backend-000000?logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Local-first](https://img.shields.io/badge/100%25-local--first-A855F7)

[她能做什么](#-她能做什么) ·
[界面截图](#-界面截图) ·
[下载](#-下载) ·
[架构](#-架构) ·
[快速开始](#-快速开始) ·
[质量](#-质量) ·
[规格说明](#-规格说明)

</div>

---

<img src="docs/assets/demo.gif" alt="Mika 产品演示：头像、聊天、语音、记忆、屏幕视觉与游戏伙伴" width="100%" />

全部在你的电脑上运行：**一个 Tauri 应用（Rust + WebView），没有服务器。** 除非你选择远程服务提供商，否则没有任何对话、屏幕或语音会离开你的电脑。

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/assets/gallery-03.png" alt="带有屏幕捕获与 OCR 的视觉设置" width="100%" /><br/><sub>屏幕视觉，每次捕获周期都有指示灯</sub></td>
    <td align="center" width="50%"><img src="docs/assets/gallery-04.png" alt="可编辑事实的记忆面板" width="100%" /><br/><sub>可以查看、搜索、编辑和删除的记忆</sub></td>
  </tr>
</table>

## ✨ 她能做什么

|     | 功能                                  | 亮点                                                                                                      |
| --- | ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 🎙️  | **双向语音**                          | Rust 中的本地语音识别（Nemotron、Parakeet 或 Whisper）；用 Supertonic、Pocket TTS、Kokoro、Piper 或 Phonon 离线发声，另有四种云端语音               |
| ⚡  | **还没想完就先开口**                   | LLM 流式增量一形成完整句子就被读出；第一句最快在 12 个字符后开始                                           |
| ✋  | **可以打断她**                        | Silero VAD 在她说话时持续监听：5 ms 淡出、中止生成、300 ms 预缓冲                                            |
| 👀  | **看你的屏幕**                        | 捕获与 OCR 带指示灯，**每个**周期都会亮起，而不只是产生评论的周期                                            |
| 🛠️  | **调用工具**                          | Rust 中的真实循环（`rig-core`）、每轮成本上限、**逐动作**的人工批准                                           |
| 🔌  | **MCP**                               | Stdio 与 HTTP 服务器都加入同一个工具注册表；离线模式下不会启动                                                        |
| 🎭  | **VRM、Live2D 与精灵**                | 同一 `AvatarEngine` 契约下的三种引擎，唇形同步来自真实的 TTS 音频                                           |
| 🎮  | **游戏伙伴**                          | 对聚焦的游戏作出反应，并带冷却地主动开启话题                                                               |

<details>
<summary><b>🎙️ 语音、打断与活动信号</b></summary>

<br/>

你的话语由应用内 Rust（`ort`，ONNX Runtime）运行的 Nemotron（默认）、Parakeet 或 Whisper 转写，也可选用 Groq/OpenAI。回复由本地的 Supertonic（默认）、Pocket TTS、Kokoro、Piper 或 Phonon 发声，或由其他已配置的 TTS 提供商朗读。

**你可以在一句话中间打断她。** 专用的 VAD（Silero，ONNX）在她说话时持续监听；当检测到持续语音时，音频以 5 ms 淡出停止，LLM 生成被中止，你在打断期间说的话会从 300 ms 预缓冲中转写出来。

主流程通过单一事件（`mika:activity`）报告自己正在做什么，界面从中**推导**状态——并不重构状态。它覆盖倾听、思考、说话、看屏幕和读取屏幕文字（OCR）。在没有任何可见信号的情况下捕获他人的屏幕是信任问题，而不是界面问题。

历史记录会区分**说出**的内容和**输入**的内容，日志面板将两者记录在同一时间线上，位于发言者的一侧。

</details>

<details>
<summary><b>🧠 LLM、提供商与隐私</b></summary>

<br/>

在 `rig-core`（`modules/brain/`）之上构建的 Rust 工具循环。
批准是按**动作**划分范围的：对 `user_profile:get` 的“是”并不授权 `user_profile:forget`。

| 提供商                | 用途                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Ollama**            | 本地默认                                                                                                             |
| **OpenRouter**        | 带有 `zdr` / `data_collection: deny` 标记，且在无法检查请求体时会被**拒绝**                                         |
| **Google**            | 聊天与 `gemini-embedding-001`                                                                                      |
| **OpenAI 兼容**       | 任意端点                                                                                                             |

嵌入默认在应用内运行（Granite，ONNX Runtime）；也可选用 Ollama 的 `nomic-embed-text`。

运行时读取的 `mcp.json` 是 `<userData>/Mika/plugins/mika.mcp/mcp.json`——**不是**仓库根目录的 `mcp.json`，那是开发工具配置。开启**离线模式**时，MCP 服务器不会启动：它们是拥有自身网络的外部进程，位于应用密钥的漏斗之外。

</details>

<details>
<summary><b>🎭 头像：VRM、Live2D 与精灵</b></summary>

<br/>

按模型文件扩展名选择的三种渲染后端。它们实现同一 `AvatarEngine` 契约，能力差异是明确声明而非隐瞒——像素与动漫精灵没有身体骨骼。参见 [`specs/12-avatar-render.md`](specs/12-avatar-render.md)。

她还能在对话中发送**自拍**：用她自己的模型和当前皮肤，在 15 个与话题相符的绘制场景中摆拍。全部在你的电脑上绘制，不使用任何图像服务，并会发到聊天、Telegram 和 Discord。

唇形同步来自**真实的 TTS 音频**（RMS + 共振峰），而不是文本音素。

默认头像是 Mika 自己的 VRM，也是安装包里唯一附带的一个。`.vrm` 内嵌纹理通过 `<img>` 而非 `fetch` 加载：在 `file://` 源下，Chromium 会拒绝 `fetch('blob:…')`，模型会缺少纹理加载出来。

> [!NOTE]
> 安装包只附带 Mika 自己的 VRM。Live2D 模型是根据 Live2D Free Material License 授权的第三方示例，**不**随软件分发——参见 [`LICENSE-ASSETS.md`](LICENSE-ASSETS.md)。

</details>

## 📸 界面截图

来自真实应用的截图（启用 `e2e` 功能的 Tauri 二进制、桩 LLM 与隔离配置档），由 Linux 上的 Playwright 测试套件生成。台词来自测试桩 LLM，而不是真实模型。

### 🧍 头像、聊天与命令

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/avatar.png" alt="桌面上的 Mika 的 VRM 头像" height="300" /><br/><sub>桌面上的 VRM 头像</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/chat.png" alt="头像上方打开的聊天，带快捷操作" height="300" /><br/><sub>带快捷操作的聊天</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/ouvindo.png" alt="打开的麦克风与“正在倾听”徽章" height="300" /><br/><sub>正在倾听（STT）</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/pensando.png" alt="活动信号：思考中与查询记忆" height="300" /><br/><sub>活动信号与心情</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/efeito-matrix.png" alt="带有特效芯片的 Matrix 特效启用状态" height="300" /><br/><sub>屏幕特效（/matrix）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/chat-comandos.png" alt="带 /help 命令建议的输入框" height="300" /><br/><sub>斜杠命令</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/paleta-de-comandos.png" alt="打开的命令与工具面板" height="300" /><br/><sub>命令面板（Ctrl+K）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/menu-de-contexto.png" alt="头像上下文菜单" height="300" /><br/><sub>上下文菜单</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/historico.png" alt="对话历史面板" height="300" /><br/><sub>对话历史</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/resumo-diario.png" alt="边缘停靠栏中的每日回顾卡片" height="300" /><br/><sub>停靠栏中的每日回顾</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/resumo-diario-passageiro.png" alt="乘客模式下仅含统计数据的每日回顾" height="300" /><br/><sub>乘客模式的回顾</sub></td>
    <td align="center" width="33%"></td>
  </tr>
</table>

### 🆕 近期功能

| 功能 | 界面 |
| --- | --- |
| **语音与鼠标控制电脑** —— 明确许可、可见光标、逐动作批准与紧急停止 | <img src="docs/screenshots/readme/features/controle-do-pc.png" alt="带安全保障的电脑控制设置" width="480" /> |
| **记忆面板** —— 查看、搜索、编辑和删除她记住的内容 | <img src="docs/screenshots/readme/features/painel-memoria.png" alt="带可编辑已学习事实的记忆面板" width="480" /> |
| **乘客模式的记忆面板** —— 只读加删除 | <img src="docs/screenshots/readme/features/painel-memoria-passageiro.png" alt="乘客模式下锁定的记忆面板" width="480" /> |
| **游戏副驾驶** —— 对局中的危险与错过物品警告 | <img src="docs/screenshots/readme/features/co-piloto-de-jogo.png" alt="开启副驾驶模式的 Gamer Companion" width="480" /> |
| **实时反应** —— 评论聚焦的视频、直播或音乐 | <img src="docs/screenshots/readme/features/reacao-tempo-real.png" alt="边缘停靠栏中的观看卡片" width="480" /> |

### 🪟 浮动小部件

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/widget-hud-jogo.png" alt="游戏 HUD 小部件" height="220" /><br/><sub>游戏 HUD</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/widget-mini-games.png" alt="迷你游戏小部件" height="220" /><br/><sub>迷你游戏（Truco、Pong、井字棋……）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/widget-catalogo-pessoas.png" alt="人物目录小部件" height="220" /><br/><sub>人物目录</sub></td>
  </tr>
</table>

<details>
<summary><b>🧭 首次运行：设置向导（9 步）</b></summary>

<br/>

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/01-language.png" alt="第 1 步：语言" height="200" /><br/><sub>1. 语言</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/02-avatar.png" alt="第 2 步：头像" height="200" /><br/><sub>2. 头像</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/03-llm.png" alt="第 3 步：LLM" height="200" /><br/><sub>3. LLM</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/04-tts.png" alt="第 4 步：语音" height="200" /><br/><sub>4. 语音（TTS）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/05-stt.png" alt="第 5 步：倾听" height="200" /><br/><sub>5. 倾听（STT）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/06-embedding.png" alt="第 6 步：嵌入" height="200" /><br/><sub>6. 嵌入</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/07-privacy.png" alt="第 7 步：隐私" height="200" /><br/><sub>7. 隐私</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/08-identity.png" alt="第 8 步：身份" height="200" /><br/><sub>8. 身份</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/09-done.png" alt="设置完成" height="200" /><br/><sub>完成</sub></td>
  </tr>
</table>

</details>

<details>
<summary><b>⚙️ 设置：全部标签页</b></summary>

<br/>

**Mika**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-personagem.png" alt="设置：Mika › 角色" width="100%" /><br/><sub>角色</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-skin.png" alt="设置：Mika › 皮肤" width="100%" /><br/><sub>皮肤</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-humor-e-afinidade.png" alt="设置：Mika › 心情与亲和度" width="100%" /><br/><sub>心情与亲和度</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-usuario.png" alt="设置：Mika › 用户" width="100%" /><br/><sub>用户</sub></td>
  </tr>
</table>

**Cognition（认知）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-nucleo-llm.png" alt="设置：Cognition › LLM 核心" width="100%" /><br/><sub>LLM 核心</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-embeddings.png" alt="设置：Cognition › 嵌入" width="100%" /><br/><sub>嵌入</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-memoria.png" alt="设置：Cognition › 记忆" width="100%" /><br/><sub>记忆</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-visao.png" alt="设置：Cognition › 视觉" width="100%" /><br/><sub>视觉</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-decisao.png" alt="设置：Cognition › 决策" width="100%" /><br/><sub>决策</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-prompts.png" alt="设置：Cognition › 提示词" width="100%" /><br/><sub>提示词</sub></td>
  </tr>
</table>

**Voice（语音）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/02-voz-fala-tts.png" alt="设置：Voice › 说话（TTS）" width="100%" /><br/><sub>说话（TTS）</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/02-voz-escuta-stt.png" alt="设置：Voice › 倾听（STT）" width="100%" /><br/><sub>倾听（STT）</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/02-voz-dispositivos-de-audio.png" alt="设置：Voice › 音频设备" width="100%" /><br/><sub>音频设备</sub></td>
  </tr>
</table>

**Interaction（交互）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/03-interacao-gamer-companion.png" alt="设置：Interaction › Gamer Companion" width="100%" /><br/><sub>Gamer Companion</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/03-interacao-catalogo-de-pessoas.png" alt="设置：Interaction › 人物目录" width="100%" /><br/><sub>人物目录</sub></td>
  </tr>
</table>

**Tools（工具）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-catalogo.png" alt="设置：Tools › 工具目录" width="100%" /><br/><sub>工具目录</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-controle-do-computador.png" alt="设置：Tools › 电脑控制" width="100%" /><br/><sub>电脑控制</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-navegador.png" alt="设置：Tools › 浏览器" width="100%" /><br/><sub>浏览器</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-lembretes.png" alt="设置：Tools › 提醒" width="100%" /><br/><sub>提醒</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-permissoes.png" alt="设置：Tools › 权限" width="100%" /><br/><sub>权限</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-mcp.png" alt="设置：Tools › MCP" width="100%" /><br/><sub>MCP</sub></td>
  </tr>
</table>

**Account（账户）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/05-conta-credenciais.png" alt="设置：Account › 凭据" width="100%" /><br/><sub>凭据</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/05-conta-privacidade.png" alt="设置：Account › 隐私" width="100%" /><br/><sub>隐私</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/05-conta-backup.png" alt="设置：Account › 备份" width="100%" /><br/><sub>备份</sub></td>
  </tr>
</table>

**System（系统）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-resumo.png" alt="设置：System › 概要" width="100%" /><br/><sub>概要</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-modulos.png" alt="设置：System › 模块" width="100%" /><br/><sub>模块</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-diagnostico.png" alt="设置：System › 诊断" width="100%" /><br/><sub>诊断</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-logs.png" alt="设置：System › 日志" width="100%" /><br/><sub>日志</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-atualizacoes.png" alt="设置：System › 更新" width="100%" /><br/><sub>更新</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-sobre-e-licencas.png" alt="设置：System › 关于与许可证" width="100%" /><br/><sub>关于与许可证</sub></td>
  </tr>
</table>

</details>

## ⬇️ 下载

安装包发布在 [GitHub Releases](https://github.com/juninmd/mika/releases/latest)。每个版本都带有 `vX.Y.Z` 标签，镜像的 Pages 站点通过 GitHub API 解析最新资源。

| 平台 | 安装包 |
| --- | --- |
| **Windows x64** | [NSIS 安装程序](https://github.com/juninmd/mika/releases/latest)（`Mika_<version>_x64-setup.exe`） |
| **Linux x86_64** | [AppImage](https://github.com/juninmd/mika/releases/latest)（`Mika_<version>_amd64.AppImage`） |

两个安装包都带有 `.sig` 签名，`latest.json` 为 Tauri 更新器提供更新信息。Steam 版本是独立渠道——参见 [`steam/README.md`](steam/README.md)。

> [!NOTE]
> 发布工作流也为 macOS arm64 dmg 编写，但当前 GitHub Release 中没有提供。

## 🧩 架构

没有 API/前端拆分，也没有按功能划分的包。应用是一个整体；每个功能是一个以其所覆盖的**上下文**命名的文件夹——包括 MCP、本地 skills，以及从固定 GitHub 提交安装的社区扩展。它位于何处由启动周期决定，而不是由个人喜好——详情见 [`specs/01-architecture.md`](specs/01-architecture.md)。

```mermaid
flowchart LR
  subgraph R[WebView]
    UI[React 界面 + 头像]
    B[window.electronAPI<br/>invoke/listen 桥接]
  end
  subgraph T[Tauri · Rust]
    C[核心<br/>brain · chat · llm · memory<br/>voice · vision · browser · inference]
    F[功能<br/>character · gamer · mcp<br/>mood · privacy · scheduler · ...]
    E((EventBus))
  end
  UI --> B -- 类型化 IPC --> C
  C <--> E <--> F
```

```
apps/desktop/src-tauri/src/modules/   Rust 后端：核心 + features/<context>
apps/desktop/src/features/<context>/  每个功能的界面（renderer/）
apps/desktop/src/renderer/            界面与桥接（bridge/）
apps/mobile/                          Android 原型（VRM 头像 + 聊天）
packages/sdk/                         共享 IPC 契约、类型与 i18n
packages/sdk-ui/                      共享 React 组件与 hooks
scripts/checks/                       不变式门禁（由 `pnpm gates` 运行）
```

**核心**（`modules/`）：`brain`、`browser`、`chat`、`credentials`、`inference`、`llm`、`memory`、`telemetry`、
`vision`、`voice`，以及 `extensions`、`integrations`、`mcp`、`plugins`、`privacy`、`settings`、`skills`、
`system`、`themes`、`tools`、`update` 等支撑上下文。**功能**（`modules/features/`）：`calculator`、`character`、
`code_runner`、`computer_use`、`desktop`、`dice`、`market_quote`、`mood`、`person_catalog`、`privacy`、`scheduler`、`unit_converter`、`user`。
`gamer` 位于 `modules/gamer/`，各功能的界面位于 `apps/desktop/src/features/`。

> [!IMPORTANT]
> **名册就是治理。** 不会通过自动发现加载任何东西。在 Rust 后端，功能之所以存在，是因为有人在
> [`apps/desktop/src-tauri/src/modules/features/mod.rs`](apps/desktop/src-tauri/src/modules/features/mod.rs)
> 中手写了 `pub mod <feature>;`——未注册的文件夹是编译错误，而不是门禁失败。如果功能有延迟加载的界面，它还必须出现在
> [`apps/desktop/src/renderer/src/lib/feature-ui-registry.ts`](apps/desktop/src/renderer/src/lib/feature-ui-registry.ts) 中。
> `pnpm check:topology` 会在文件夹与界面名册不一致时失败：旧的从 `package.json` 派生的目录曾让 **8 项能力处于休眠状态，既无错误也无日志**。

新增功能：在 `apps/desktop/src-tauri/src/modules/features/<context>/` 建文件夹 + 在名册中加 `pub mod`；界面（如有）在 `apps/desktop/src/features/<context>/renderer/`。

## 🚀 快速开始

**要求：** Rust stable ≥ 1.100.1（清单的 `rust-version`；低于该版本时 `pnpm setup:check` 会警告）+ [Tauri 2 前置条件](https://tauri.app/start/prerequisites/)；Node.js `^26.14.0` 与 pnpm ≥ 12 仅用于渲染器构建与门禁。

```bash
pnpm install
pnpm setup:check   # 在首次构建前检查 Node、Rust 以及（Linux 上）Tauri 库
pnpm dev
```

LLM 密钥：应用**不读取 `.env`**——请在“设置 › LLM”中保存（首次运行向导会引导你完成），或在 shell 中导出 `GOOGLE_API_KEY` / `OPENROUTER_API_KEY` / `OLLAMA_BASE_URL`（见 [`.env.example`](.env.example)）。

## 🛠️ 从源码构建

| 命令               | 作用                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `pnpm setup:check` | 诊断缺失的前置条件（Node、Rust、Linux 上的 Tauri 库）                                    |
| `pnpm dev`         | 以开发模式启动应用                                                                       |
| `pnpm lint`        | Biome                                                                                    |
| `pnpm gates`       | 不变式门禁套件（以 `test:rust` 结尾）                                                     |
| `pnpm test:rust`   | Tauri 外壳测试，包括读取 TypeScript 源码的契约测试                                       |
| `pnpm typecheck`   | 所有工作区的严格类型检查                                                                 |
| `pnpm test:unit`   | 单元与契约测试（Vitest）                                                                 |
| `pnpm test`        | E2E（Playwright）                                                                        |
| `pnpm build`       | 提示词与渲染器的生产构建                                                                 |

原生安装程序：`pnpm --filter @mika/desktop tauri:build`。需要 Rust 工具链以及上文列出的 Tauri 系统依赖。

### 📦 发布

每次向 `main` 推送都会生成 `vX.Y.Z` 标签和两个永不混杂的渠道投递——参见 [`.github/workflows/release.yml`](.github/workflows/release.yml) 与 [`steam/README.md`](steam/README.md)：

- **direct（GitHub）：** Windows x64 NSIS 安装程序（`Mika_X.Y.Z_x64-setup.exe`）、Linux x86_64 AppImage，各带 `.sig` 签名，外加供 `tauri-plugin-updater` 自动更新的 `latest.json`。仅在存在 `TAURI_SIGNING_PRIVATE_KEY` 与 `TAURI_UPDATER_PUBKEY` 时发布。
- **Steam：** `--features steam` 构建（不带 Tauri 更新器），用 `steamcmd` 上传到 `beta` 分支；更新由 Steam 客户端处理。`default`（生产）仅可通过带确认的手动分发。

版本号来自上个标签以来的约定式提交：`feat` 提升次版本号，`!`/`BREAKING CHANGE` 提升主版本号（1.0 之前提升次版本号），其余提升补丁版本号。提交信息中的 `[skip ci]` 会跳过本次发布。拉取请求需通过 [`ci.yml`](.github/workflows/ci.yml)（lint、门禁、类型、单元测试、Linux 与 Windows 上的 `cargo check`）；[`audit.yml`](.github/workflows/audit.yml) 每周运行（`cargo deny`、`pnpm audit`、gitleaks）。

### ⌨️ 全局快捷键

| 快捷键                                                                                         | 动作                              |
| ---------------------------------------------------------------------------------------------- | --------------------------------- |
| <kbd>F9</kbd>                                                                                  | 切换麦克风                          |
| <kbd>Ctrl</kbd>+<kbd>Space</kbd> / <kbd>Cmd</kbd>+<kbd>Space</kbd>                             | 切换键盘捕获                        |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> / <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>   | 显示/隐藏主窗口                     |

无需窗口焦点即可使用。全部快捷键见**设置 > 系统 > 快捷键**，可在那里更改按键或关闭。

Mika 窗口获得焦点时，按 <kbd>B</kbd> 打开**表情动作轮盘**：瞄准后点击，按 <kbd>1</kbd> 至 <kbd>8</kbd>，
或按住 <kbd>B</kbd> 在扇区上松开。<kbd>Q</kbd> 和 <kbd>E</kbd> 翻页。

工具运行时，3D Mika 会拿着与之相配的物品：搜索网页用放大镜，回忆用相册，看屏幕用相机，提醒用闹钟。
听到音乐时，她会挥动荧光棒。

## ✅ 质量

```bash
pnpm lint && pnpm gates && pnpm typecheck && pnpm test:unit && pnpm build && pnpm test
```

> [!TIP]
> 改了界面？打开 `apps/desktop/e2e/screenshots/` 中的 PNG。**绿色门禁不能证明界面正确。**

每个门禁回答关于代码树**一个**问题，答案错误时以 1 退出。它们存在的理由是，它们所捕获的那类缺陷已经在这里发生过——每个门禁的故事都在其自身脚本的开头，位于 [`scripts/checks/`](scripts/checks)。

<details>
<summary><b><code>pnpm gates</code> 中的门禁</b></summary>

<br/>

| 门禁                                 | 问题                                                                                                                                                             |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check:topology`                     | 名册与功能文件夹不一致吗？                                                                                                                                        |
| `check:file-naming`                | 文件名违反命名规范吗（`index.<x>.ts`、无 JSX 的 PascalCase）？                                                                                                 |
| `check:renderer`                   | 渲染器是否导入 Node、`@mika/sdk` 入口，或从全局对象获取桥接？                                                                                                      |
| `check:boundaries`                 | 某模块是否伸手进入另一个模块的内部？核心是否看到了某功能？                                                                                                          |
| `check:events`                     | 已发出的事件是否有监听者，监听者是否有发出者？                                                                                                                   |
| `check:event-literals`             | 事件是否用原始字符串而非常量寻址？                                                                                                                               |
| `check:doc-paths`                  | 文档引用的路径是否存在？                                                                                                                                          |
| `check:log-discipline`             | 生产代码是否用 `console.*` 代替记录器？                                                                                                                          |
| `check:dead-deps`                  | 有声明的依赖没人导入吗？                                                                                                                                          |
| `check:dormant-modules`            | 唯一导入者是其自身测试的模块？                                                                                                                                    |
| `check:config-keys`                | 没人读取也没人写入的配置键？                                                                                                                                      |
| `check:pinned-downloads`           | 模型下载指向 `master`/`main` 而非固定提交？                                                                                                                       |
| `check:external-http-logged`       | 通过 `fetch` 或子进程向受观测漏斗之外的网络输出？                                                                                                               |
| `check:privacy-chokepoint`         | 个人信息脱敏或网络授权是由调用方而非源头完成的？                                                                                                               |
| `check:avatar-parity`              | 两种头像后端是否实现了完整契约？                                                                                                                                 |
| `check:packaged-assets`            | 第三方资产是否进入了安装程序？                                                                                                                                  |
| `check:no-hardcoded-speech`        | Mika 的台词是手写的而不是由 LLM 生成的？                                                                                                                       |
| `check:module-manifest`            | `*.module.ts` 中声明的边界是真实边界吗？冻结契约改变了吗？                                                                                                     |
| `check:module-ownership`           | 没有模块拥有的生产文件，因此没有同等性验证覆盖？                                                                                                              |
| `check:prompt-files`               | 每个 `loadPrompt('x')` 都有 `x.md`，且每个 `prompts/` 文件夹都进入了打包产物吗？                                                                                |
| `test:rust` › `tool_coverage_gate` | LLM 目录中没有测试调用过的工具？                                                                                                                                 |
| `check:test-reach`                 | 单元测试套件覆盖的文件比以前更少了吗？                                                                                                                          |
| `check:settings-nav`               | 侧栏没有任何分区能到达的设置标签？                                                                                                                              |
| `check:ui-controls`                | 设计系统之外的原始表单控件？                                                                                                                                    |
| `check:dead-ui`                    | 没人导入的 React 界面组件？                                                                                                                                     |
| `check:tauri-shell-actions`        | 渲染器请求了 Rust 不处理的 Shell 动作——或者 Rust 的某个分支没有调用方？                                                                                        |
| `check:versions`                   | `package.json`、`apps/desktop/package.json` 与 `Cargo.toml` 版本不一致吗？                                                                                       |
| `check:expression-parity`          | 两种头像后端在表情上是否不一致？                                                                                                                                 |
| `check:external-links`             | 界面中在 `open-external` 之外的外部链接（WebView 会静默丢弃 `target="_blank"`）？                                                                                |
| `check:ui-style`                   | 低于可读性下限的字体，或主题之外的原始颜色？                                                                                                                   |
| `check:ui-i18n`                    | 界面文本写在代码里而不是 `t()` 里？                                                                                                                               |
| `check:i18n-orphans`               | 没有代码引用的 i18n 键？                                                                                                                                          |
| `check:rust-logger`                | Shell 中使用了 `log::*!` 但没有注册记录器（宏会变成空操作）？                                                                                                   |
| `check:tauri-custom-protocol`      | 缺少 `custom-protocol` 功能，或某打包方式（package.json、工作流、`steam/`）用 `cargo build --release` 代替 Tauri CLI？                                            |
| `check:sidecar-attrition`          | 仍回落到 Node 边车的通道（棘轮已为 0）？                                                                                                                        |
| `check:rust-include-paths`         | `include_str!`/`include_bytes!` 指向不存在的文件？                                                                                                               |
| `check:rust-event-consumers`       | Rust 端没有发出者或监听者的事件？                                                                                                                                |
| `check:config-schema-parity`       | 配置模式字段没有对应的界面控件？                                                                                                                                 |
| `check:config-read-paths`          | Rust 读取了模式中不存在字段的配置？                                                                                                                             |
| `check:config-ui-consumed`         | 运行时没人读取的设置控件？                                                                                                                                       |
| `check:license-policy`             | 生产依赖带有禁止的许可证，或 `THIRD-PARTY-NOTICES.md` 已过期？                                                                                                    |
| `check:release-docs`               | 工作流读取的机密/变量没有在 `steam/README.md` 中记录，或其中引用了无人读取的项？                                                                                  |

</details>

## 🧭 原则

- **绝不无声消失。** 加载失败的功能是命名的错误，而不是缺席。
- **更少的代码行。** 代码越少，错误越少，维护越少。拒绝过早抽象。
- **功能隔离。** 功能位于唯一地点，职责单一。
- **安全。** 功能只能通过 `MikaContext` 接收其在 `capabilities` 中声明的内容。
- **每一句话都由 LLM 生成。** 手写的句子第三次听到时，就会让伙伴听起来像机器人。

## 📚 规格说明

产品契约位于 [`specs/`](specs/README.md)——17 份文档（00–15 及 12a），每条不变式都附有其源头事件的故事。

## 🔗 链接

- [源代码仓库](https://github.com/juninmd/mika)
- [发布版本](https://github.com/juninmd/mika/releases/latest)
- [许可证](LICENSE) —— 专有。参见 [LICENSE](LICENSE)。最终用户条款：[EULA.md](EULA.md)。
- [隐私政策](PRIVACY.md)
- [第三方声明](THIRD-PARTY-NOTICES.md) 与 [资产许可证](LICENSE-ASSETS.md)
- [规格说明](specs/README.md)
- [Tauri 2 前置条件](https://tauri.app/start/prerequisites/)
- [Steam 渠道](steam/README.md)
- [发布工具包](docs/launch-kit.md)

<div align="center">
<sub>用心为爱玩游戏、写代码、和屏幕说话的人制作。</sub>
</div>
