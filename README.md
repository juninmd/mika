<div align="center">

**Language:** [English](README.md) · [Português (Brasil)](README.pt-BR.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/assets/mika-3d-keyart.webp" alt="Mika in 3D key art, smiling and waving" height="280" /><br/><sub><b>3D</b> · key art of the VRM look</sub></td>
    <td align="center" width="33%"><img src="docs/assets/mika-pixel-keyart.webp" alt="Mika in pixel art, smiling and waving" height="280" /><br/><sub><b>Pixel</b> · sprite skin in the app</sub></td>
    <td align="center" width="33%"><img src="docs/assets/mika-anime-keyart.webp" alt="Mika in 2D anime style, smiling and waving" height="280" /><br/><sub><b>Anime</b> · sprite skin in the app</sub></td>
  </tr>
</table>

<sub>Key art of Mika's three styles. In the app, 3D is the live-rendered VRM model and pixel/anime are selectable sprite skins; real app screenshots are under Screens.</sub>

# Mika

**Desktop VTuber companion for games, code and nerd culture.**<br/>
She listens, watches your screen, talks by voice or text, uses tools — and says what she is doing while she does it.

![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-backend-000000?logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Local-first](https://img.shields.io/badge/100%25-local--first-A855F7)

[What she does](#-what-she-does) ·
[Screens](#-screens) ·
[Download](#-download) ·
[Architecture](#-architecture) ·
[Quick start](#-quick-start) ·
[Quality](#-quality) ·
[Specifications](#-specifications)

</div>

---

<img src="docs/assets/demo.gif" alt="Mika product demo: avatar, chat, voice, memory, screen vision and gamer companion" width="100%" />

Runs entirely on the user's machine: **one Tauri app (Rust + WebView), no server.** No conversation, screen
or voice leaves your PC unless you choose a remote provider.

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/assets/gallery-03.png" alt="Vision settings with screen capture and OCR" width="100%" /><br/><sub>Screen vision, with an indicator on every capture cycle</sub></td>
    <td align="center" width="50%"><img src="docs/assets/gallery-04.png" alt="Memory panel with editable facts" width="100%" /><br/><sub>Memory you can inspect, search, edit and delete</sub></td>
  </tr>
</table>

## ✨ What she does

|     | Capability                          | Highlight                                                                                              |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 🎙️  | **Voice both ways**                 | Local speech recognition in Rust (Nemotron, Parakeet or Whisper); Supertonic, Pocket TTS, Kokoro, Piper or Phonon to speak offline, plus four cloud voices |
| ⚡  | **Speaks before she finishes thinking** | LLM stream deltas become spoken sentences as soon as they close; the first can start after 12 characters |
| ✋  | **You can interrupt her**           | Silero VAD listens while she speaks: 5 ms fade, generation aborted, 300 ms pre-roll                     |
| 👀  | **Watches your screen**             | Capture and OCR with an indicator that lights on **every** cycle, not only on cycles that produce a comment |
| 👂  | **Hears the computer**              | Opt-in: answers about the video, call or song that just played; only the last minute, only in memory     |
| 🛠️  | **Uses tools**                      | Real loop in Rust (`rig-core`), cost ceiling per turn, human approval **per action**                    |
| 🔌  | **MCP**                             | Stdio and HTTP servers join the same tool registry; they do not start in offline mode                   |
| 📚  | **Skills**                          | `SKILL.md` folders and MCP server prompts, loaded on demand: the prompt lists only name and description |
| 🧩  | **Agent Plugins**                   | Open-standard packages, 1.0 and 1.1: skills, MCP servers and hooks, previewed before install            |
| 🎭  | **VRM, Live2D and sprites**         | Three engines under the same `AvatarEngine` contract, lip-sync from the real TTS audio                  |
| 🎮  | **Gamer companion**                 | Reacts to the focused game and starts a topic on her own, with a cooldown                               |

<details>
<summary><b>🎙️ Voice, interruption and activity signals</b></summary>

<br/>

The user's speech is transcribed inside the app, in Rust (`ort`, ONNX Runtime), by Nemotron (the default), Parakeet
or Whisper, or by Groq/OpenAI if you choose them. The reply is spoken locally by Supertonic (the default), Pocket TTS,
Kokoro, Piper or Phonon, or by ElevenLabs, Azure, Google or OpenAI with your key.

**You can cut her off mid-sentence.** A dedicated VAD (Silero, ONNX) listens while she speaks; when it detects
sustained voice, audio stops with a 5 ms fade, LLM generation is aborted, and what you said during the
interruption is transcribed from a 300 ms pre-roll.

The main process reports what it is doing through a single event (`mika:activity`), and the UI **derives** its
state from it — it does not reconstruct it. It covers listening, thinking, speaking, watching the screen and
reading text from the screen (OCR). Capturing someone's screen without a visible signal is a trust problem,
not a UI problem.

History distinguishes what was **spoken** from what was **typed**, and the Logs panel records both on the same
timeline, on the side of whoever said it.

</details>

<details>
<summary><b>🧠 LLM, providers and privacy</b></summary>

<br/>

Tool loop in Rust on top of `rig-core` (`modules/brain/`).
Approval is scoped **per action**: a "yes" to a `user_profile:get` does not authorize a
`user_profile:forget`.

| Provider              | Use                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| **Ollama**            | local default                                                                                          |
| **OpenRouter**        | stamped with `zdr` / `data_collection: deny`, and **refused** if the body cannot be inspected          |
| **Google**            | chat and `gemini-embedding-001`                                                                        |
| **OpenAI-compatible** | any endpoint                                                                                           |

Embeddings run inside the app by default (Granite, ONNX Runtime); Ollama, with `nomic-embed-text`, is optional.

The `mcp.json` read at runtime is `<userData>/Mika/plugins/mika.mcp/mcp.json` — **not** the
`mcp.json` at the repository root, which is a development-tool config. With **offline mode** on, MCP servers
do not start: they are external processes with their own network, outside the funnel where the key is applied.
A server without `cwd` always runs from `workspace/` next to that file, and the browser Mika opens through Playwright keeps your logins between uses.

**Skills** live in `<userData>/Mika/skills/<name>/SKILL.md` (front matter with `name`, equal to the folder, and `description`; body in markdown, up to 64 KB). Each connected MCP server's prompts also show up as skills (`mcp:<server>/<prompt>`). The LLM sees only the list and calls the `skill` tool to load one; MCP text is marked as third-party and its tool calls still need your approval. Manage both under Settings › Tools › MCP › Skills.

**Agent Plugins** ([agent-plugins.org](https://agent-plugins.org), 1.0.0 and 1.1.0) install from a local folder or a GitHub repository under Settings › Tools › MCP › Agent Plugins. The preview lists every command before anything is installed, and a plugin starts turned off. Its skills, MCP servers and hooks (`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`) work on Windows, macOS and Linux. A hook can block a tool call, but never skips your approval. Details in [specs/15](specs/15-agent-plugins.md).

</details>

<details>
<summary><b>🎭 Avatar: VRM, Live2D and sprites</b></summary>

<br/>

Three rendering backends, chosen by the model file extension. All implement the same `AvatarEngine`
contract, and capability differences are declared, not silenced: the pixel and anime sprites have no body rig. See
[`specs/12-avatar-render.md`](specs/12-avatar-render.md).

She can also send **selfies** in the conversation: her own model, in the skin she wears, posed in one of 15
drawn places that match the subject. They are drawn on your computer, with no image service, and reach you in the
chat, on Telegram and on Discord.

Lip-sync comes from the **real TTS audio** (RMS + formants), not from text phonemes.

The installer ships Mika's own VRM models (Aurora, the default, Mel and Suave) and her pixel and anime sprites. Textures embedded in the
`.vrm` are loaded through `<img>`, not `fetch`: on the `file://` origin Chromium refuses `fetch('blob:…')`
and the model would load without textures.

> [!NOTE]
> The installer ships only Mika's own models. Live2D models are third-party samples under the Live2D Free
> Material License and are **not** distributed — see [`LICENSE-ASSETS.md`](LICENSE-ASSETS.md).

</details>

## 📸 Screens

Captures from the real app (Tauri binary with the `e2e` feature, a stub LLM and an isolated profile), generated
with `pnpm readme:shots` on Linux. The spoken lines come from the test LLM, not from a real model.
The Coding agents one comes from the pull request that redesigned that screen.

### 🧍 Avatar, chat and commands

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/avatar.png" alt="Mika's VRM avatar on the desktop" height="300" /><br/><sub>VRM avatar on the desktop</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/chat.png" alt="Chat open over the avatar with quick actions" height="300" /><br/><sub>Chat with quick actions</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/ouvindo.png" alt="Microphone open, with its status next to the avatar" height="300" /><br/><sub>Listening to you (STT)</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/pensando.png" alt="Activity signals: thinking and running a tool" height="300" /><br/><sub>Activity signals and mood</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/efeito-matrix.png" alt="Matrix effect active with the effect chip" height="300" /><br/><sub>Screen effects (/matrix)</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/chat-comandos.png" alt="Composer with a /help command suggestion" height="300" /><br/><sub>Slash commands</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/paleta-de-comandos.png" alt="Command and tool palette open" height="300" /><br/><sub>Command palette (Ctrl+K)</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/menu-de-contexto.png" alt="Avatar context menu" height="300" /><br/><sub>Context menu</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/historico.png" alt="Conversation history panel" height="300" /><br/><sub>Conversation history</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/resumo-diario.png" alt="Daily recap cards in the edge dock" height="300" /><br/><sub>Daily recap in the dock</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/resumo-diario-passageiro.png" alt="Daily recap with statistics only in passenger mode" height="300" /><br/><sub>Recap in passenger mode</sub></td>
    <td align="center" width="33%"></td>
  </tr>
</table>

### 🆕 Recent features

| Feature | Screen |
| --- | --- |
| **Read a PDF** — attach, drop or paste a PDF in the chat: she sums it up and answers questions about it, also in the messages that follow. A scanned PDF is read by the vision model (first 5 pages) | <img src="docs/pr-assets/ler-pdf/chat-pdf-composer.png" alt="Chat composer with a PDF attached" width="360" /> |
| **Pin a card** — click the pin on a desktop card and it stays: the countdown bar goes away, new cards do not push it out, and it comes back after reloading the window. "Unpin card" gives it its reading time back | <img src="docs/evidence/card-pin/card-pin-2-pinned.png" alt="Pinned desktop card with the unpin button and no countdown bar" width="360" /> |
| **Desktop cards (A2UI)** — see each action she takes on the PC, review a message before you send it, answer from the card, and get charts, tables, checklists, quizzes, timers, the weather or a trip in place of long answers. Ask for the dollar, an index or a stock and the quote comes on a card. Reminders, searches, sums, Steam progress, suggestions, a full memory and a working code agent get their card by themselves, with buttons that act at once. So do the forecast ([Open-Meteo](https://open-meteo.com/), free for non-commercial use), a currency conversion, a quote she keeps an eye on, your morning, the text of your screen, the song that is playing, the price and news of a game on Steam, the games you play most, the next episode of an anime ([AniList](https://anilist.co/)) with a reminder one click away, dice and how busy the PC is. An MCP connector can send its own card, and its buttons call that connector back | <img src="docs/evidence/a2ui-widgets/desktop-actions.png" alt="Card beside Mika with three finished steps: opening the calculator, lowering the volume and opening a site" width="480" /> |
| **Emote wheel** — press <kbd>B</kbd> and pick a dance or a gesture for the avatar | <img src="docs/screenshots/readme/shell/roda-de-emotes.png" alt="Emote wheel open over the avatar" height="300" /> |
| **Coding agents** — run Claude Code, Codex and other agents from Mika, with permission per action | <img src="docs/evidence/acp-redesign/depois-4-resposta.png" alt="Tools › Coding agents: a finished session with its plan and changed files (Portuguese UI)" width="480" /> |
| **Agent tasks next to her** — see which projects the agents are in, send another request or stop them; click her laptop to open | <img src="docs/evidence/acp-tarefas-perto/painel.png" alt="Main window: the panel with two projects, their current step, the stop buttons and the request field" height="300" /> |
| **Routines** — tasks she runs on her own, on a schedule you set | <img src="docs/screenshots/readme/settings/04-ferramentas-rotinas.png" alt="Settings: Tools › Routines" width="480" /> |
| **Map of your discoveries** — the places she saw you find in each game, without spoilers | <img src="docs/screenshots/readme/features/mapa-de-descobertas.png" alt="Map of places discovered in a game" width="480" /> |
| **Help with your game** — ask where an item is or how to beat a boss: Mika reads the wikis of the game and answers on a card with the steps, the map, pictures and numbers (or a hint first, if you turn that on). Ask for a picture of any character or subject and it comes on a card too. For a series like Counter-Strike or Half-Life she uses the wiki of the series, only with what is true of your game, plus the walkthrough of the chapter ([StrategyWiki](https://strategywiki.org/)). The wiki kept by the players or the studio comes first, from the list of [Indie Wiki Buddy](https://getindie.wiki/). Ask what is free to claim now ([GamerPower](https://www.gamerpower.com/)) or for the speedrun records of a game ([speedrun.com](https://www.speedrun.com/), CC BY-NC 4.0). Without spoilers unless you want them | <img src="docs/evidence/a2ui-widgets/game-cards-3-map.png" alt="Card with the map of a game and a pin on the place where the item is" width="360" /> |
| **PC control by voice and mouse** — explicit permission, visible cursor, approval per action and an emergency stop | <img src="docs/screenshots/readme/features/controle-do-pc.png" alt="Computer control settings with the safeguards" width="480" /> |
| **Memory panel** — view, search, edit and delete what she remembers | <img src="docs/screenshots/readme/features/painel-memoria.png" alt="Memory panel with editable learned facts" width="480" /> |
| **Memory panel in passenger mode** — read-only plus delete | <img src="docs/screenshots/readme/features/painel-memoria-passageiro.png" alt="Memory panel locked in passenger mode" width="480" /> |
| **Plays Minecraft with you** — she joins your Java world and helps: follows you, collects, mines, crafts, fights monsters and hands you things, and tells you when the job is done. Needs Node.js 22+ and a server with `online-mode=false`, from 1.20.1 to 26.1 | <img src="docs/evidence/minecraft/minecraft-collect-craft-come.gif" alt="Mika cutting a tree, crafting a pickaxe and coming back to the player" width="360" /> |
| **Game co-pilot** — danger and missed-item warnings during a match | <img src="docs/screenshots/readme/features/co-piloto-de-jogo.png" alt="Gamer Companion with co-pilot mode on" width="480" /> |
| **Real-time reactions** — comments on the focused video, live stream or music | <img src="docs/screenshots/readme/features/reacao-tempo-real.png" alt="Watching card in the edge dock" width="480" /> |

### 🪟 Floating widgets

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/widget-hud-jogo.png" alt="Game HUD widget" height="220" /><br/><sub>Game HUD</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/widget-mini-games.png" alt="Mini games widget" height="220" /><br/><sub>Mini games (Truco, Pong, Tic-tac-toe…)</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/widget-catalogo-pessoas.png" alt="People catalog widget" height="220" /><br/><sub>People catalog</sub></td>
  </tr>
</table>

<details>
<summary><b>🧭 First run: the setup wizard (9 steps)</b></summary>

<br/>

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/01-language.png" alt="Step 1: language" height="200" /><br/><sub>1. Language</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/02-avatar.png" alt="Step 2: avatar" height="200" /><br/><sub>2. Avatar</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/03-llm.png" alt="Step 3: LLM" height="200" /><br/><sub>3. LLM</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/04-tts.png" alt="Step 4: voice" height="200" /><br/><sub>4. Voice (TTS)</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/05-stt.png" alt="Step 5: listening" height="200" /><br/><sub>5. Listening (STT)</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/06-embedding.png" alt="Step 6: embeddings" height="200" /><br/><sub>6. Embeddings</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/07-privacy.png" alt="Step 7: privacy" height="200" /><br/><sub>7. Privacy</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/08-identity.png" alt="Step 8: identity" height="200" /><br/><sub>8. Identity</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/09-done.png" alt="Setup complete" height="200" /><br/><sub>Done</sub></td>
  </tr>
</table>

</details>

<details>
<summary><b>⚙️ Settings: every tab</b></summary>

<br/>

**Mika**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-personagem.png" alt="Settings: Mika › Character" width="100%" /><br/><sub>Character</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-skin.png" alt="Settings: Mika › Skin" width="100%" /><br/><sub>Skin</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-humor-e-afinidade.png" alt="Settings: Mika › Mood and affinity" width="100%" /><br/><sub>Mood and affinity</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-usuario.png" alt="Settings: Mika › User" width="100%" /><br/><sub>User</sub></td>
  </tr>
</table>

**Cognition**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-nucleo-llm.png" alt="Settings: Cognition › LLM core" width="100%" /><br/><sub>LLM core</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-embeddings.png" alt="Settings: Cognition › Embeddings" width="100%" /><br/><sub>Embeddings</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-memoria.png" alt="Settings: Cognition › Memory" width="100%" /><br/><sub>Memory</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-visao.png" alt="Settings: Cognition › Vision" width="100%" /><br/><sub>Vision</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-decisao.png" alt="Settings: Cognition › Decision" width="100%" /><br/><sub>Decision</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-prompts.png" alt="Settings: Cognition › Prompts" width="100%" /><br/><sub>Prompts</sub></td>
  </tr>
</table>

**Voice**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/02-voz-fala-tts.png" alt="Settings: Voice › Speech (TTS)" width="100%" /><br/><sub>Speech (TTS)</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/02-voz-escuta-stt.png" alt="Settings: Voice › Listening (STT)" width="100%" /><br/><sub>Listening (STT)</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/02-voz-dispositivos-de-audio.png" alt="Settings: Voice › Audio devices" width="100%" /><br/><sub>Audio devices</sub></td>
  </tr>
</table>

**Interaction**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/03-interacao-gamer-companion.png" alt="Settings: Interaction › Gamer Companion" width="100%" /><br/><sub>Gamer Companion</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/03-interacao-catalogo-de-pessoas.png" alt="Settings: Interaction › People catalog" width="100%" /><br/><sub>People catalog</sub></td>
  </tr>
</table>

**Tools**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-catalogo.png" alt="Settings: Tools › Tool catalog" width="100%" /><br/><sub>Tool catalog</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-controle-do-computador.png" alt="Settings: Tools › Computer control" width="100%" /><br/><sub>Computer control</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-navegador.png" alt="Settings: Tools › Browser" width="100%" /><br/><sub>Browser</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-lembretes.png" alt="Settings: Tools › Reminders" width="100%" /><br/><sub>Reminders</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-permissoes.png" alt="Settings: Tools › Permissions" width="100%" /><br/><sub>Permissions</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-mcp.png" alt="Settings: Tools › MCP" width="100%" /><br/><sub>MCP</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-rotinas.png" alt="Settings: Tools › Routines" width="100%" /><br/><sub>Routines</sub></td>
    <td align="center" width="50%"><img src="docs/evidence/acp-redesign/depois-4-resposta.png" alt="Tools › Coding agents: a finished session with its plan and changed files (Portuguese UI)" width="100%" /><br/><sub>Coding agents</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-integracoes.png" alt="Settings: Tools › Integrations" width="100%" /><br/><sub>Integrations</sub></td>
  </tr>
</table>

**Account**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/05-conta-credenciais.png" alt="Settings: Account › Credentials" width="100%" /><br/><sub>Credentials</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/05-conta-privacidade.png" alt="Settings: Account › Privacy" width="100%" /><br/><sub>Privacy</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/05-conta-backup.png" alt="Settings: Account › Backup" width="100%" /><br/><sub>Backup</sub></td>
  </tr>
</table>

**System**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-resumo.png" alt="Settings: System › Summary" width="100%" /><br/><sub>Summary</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-modulos.png" alt="Settings: System › Modules" width="100%" /><br/><sub>Modules</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-diagnostico.png" alt="Settings: System › Diagnostics" width="100%" /><br/><sub>Diagnostics</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-logs.png" alt="Settings: System › Logs" width="100%" /><br/><sub>Logs</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-atualizacoes.png" alt="Settings: System › Updates" width="100%" /><br/><sub>Updates</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-sobre-e-licencas.png" alt="Settings: System › About and licenses" width="100%" /><br/><sub>About and licenses</sub></td>
  </tr>
</table>

</details>

## ⬇️ Download

Installers are published on [GitHub Releases](https://github.com/juninmd/mika/releases/latest). Each release
is tagged `vX.Y.Z`, and the mirrored Pages site resolves the latest assets through the GitHub API.

| Platform | Package |
| --- | --- |
| **Windows x64** | [NSIS installer](https://github.com/juninmd/mika/releases/latest) (`Mika_<version>_x64-setup.exe`) |
| **Linux x86_64** | [AppImage](https://github.com/juninmd/mika/releases/latest) (`Mika_<version>_amd64.AppImage`) |

Both packages ship with a `.sig` signature, and `latest.json` feeds the Tauri updater. The Steam build is a
separate channel — see [`steam/README.md`](steam/README.md).

> [!NOTE]
> The release workflow is also written for a macOS arm64 dmg, but it is not available in the current GitHub
> Release.

## 🧩 Architecture

There is no API/frontend split and no per-capability package. The app is a single piece; each capability is a
folder named after the **context** it covers — including MCP, local skills and community extensions installed
from pinned GitHub commits. Where it lives is decided by the boot cycle, not by taste — details in
[`specs/01-architecture.md`](specs/01-architecture.md).

```mermaid
flowchart LR
  subgraph R[WebView]
    UI[React UI + avatar]
    B[window.electronAPI<br/>invoke/listen bridge]
  end
  subgraph T[Tauri · Rust]
    C[Core<br/>brain · chat · llm · memory<br/>voice · vision · browser · inference]
    F[Features<br/>character · gamer · mcp<br/>mood · privacy · scheduler · ...]
    E((EventBus))
  end
  UI --> B -- typed IPC --> C
  C <--> E <--> F
```

```
apps/desktop/src-tauri/src/modules/   Rust backend: core + features/<context>
apps/desktop/src/features/<context>/  UI for each feature (renderer/)
apps/desktop/src/renderer/            the UI and the bridge (bridge/)
apps/mobile/                          Android prototype (VRM avatar + chat)
packages/sdk/                         shared IPC contracts, types and i18n
packages/sdk-ui/                      shared React components and hooks
scripts/checks/                       invariant gates (run by `pnpm gates`)
```

**Core** (`modules/`): `brain`, `browser`, `chat`, `credentials`, `inference`, `llm`, `memory`, `telemetry`,
`vision`, `voice`, plus supporting contexts such as `agent_plugins`, `extensions`, `integrations`, `mcp`, `plugins`, `privacy`,
`settings`, `skills`, `system`, `themes`, `tools` and `update`. **Features** (`modules/features/`): `calculator`,
`character`, `code_runner`, `computer_use`, `desktop`, `dice`, `market_quote`, `mood`, `person_catalog`, `privacy`, `scheduler`,
`unit_converter`, `user`. `gamer`
lives in `modules/gamer/`; renderer features live in `apps/desktop/src/features/`.

> [!IMPORTANT]
> **The roster is the governance.** Nothing loads by automatic discovery. In the Rust backend, a
> feature exists because someone wrote `pub mod <feature>;` by hand in
> [`apps/desktop/src-tauri/src/modules/features/mod.rs`](apps/desktop/src-tauri/src/modules/features/mod.rs)
> — a folder without registration is a compile error, not a gate. If it has late UI, it must also be in
> [`apps/desktop/src/renderer/src/lib/feature-ui-registry.ts`](apps/desktop/src/renderer/src/lib/feature-ui-registry.ts).
> `pnpm check:topology` fails if a folder and the UI roster diverge: the previous catalog, derived from
> `package.json`, left **8 capabilities dormant with no error or log**.

New feature: a folder in `apps/desktop/src-tauri/src/modules/features/<context>/` + `pub mod` in the roster; UI, if any, in `apps/desktop/src/features/<context>/renderer/`.

## 🚀 Quick start

**Requirements:** Rust stable ≥ 1.100.1 (the manifest's `rust-version`; `pnpm setup:check` warns if you are
below it) + [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/); Node.js `^26.14.0` and pnpm ≥ 12
only for the renderer build and the gates.

```bash
pnpm install
pnpm setup:check   # checks Node, Rust and (on Linux) the Tauri libraries before the first build
pnpm dev
```

LLM keys: the app **does not read `.env`** — save them in Settings › LLM (the first-run wizard guides you
through it) or export `GOOGLE_API_KEY` / `OPENROUTER_API_KEY` / `OLLAMA_BASE_URL` in your shell ([`.env.example`](.env.example)).

## 🛠️ Building from source

| Command            | What it does                                                                 |
| ------------------ | ---------------------------------------------------------------------------- |
| `pnpm setup:check` | Diagnoses missing prerequisites (Node, Rust, Tauri libs on Linux)              |
| `pnpm dev`         | Starts the app in development mode                                           |
| `pnpm lint`        | Biome                                                                        |
| `pnpm gates`       | Invariant gate suite (ends with `test:rust`)                                 |
| `pnpm test:rust`   | Tauri shell tests, including contract tests that read TypeScript source      |
| `pnpm typecheck`   | Strict typecheck across every workspace                                      |
| `pnpm test:unit`   | Unit and contract tests (Vitest)                                             |
| `pnpm test`        | E2E (Playwright)                                                             |
| `pnpm build`       | Production build of prompts and renderer                                     |
| `pnpm readme:shots` | Retakes every screenshot in the READMEs (after `build:e2e`)                 |

Native installer: `pnpm --filter @mika/desktop tauri:build`. It requires the Rust toolchain and the Tauri
system dependencies listed above.

### 📦 Releases

Every push to `main` publishes a release automatically (the version is derived from the commits), with two channel deliveries that
never mix — see [`.github/workflows/release.yml`](.github/workflows/release.yml) and
[`steam/README.md`](steam/README.md):

- **direct (GitHub):** Windows x64 NSIS installer (`Mika_X.Y.Z_x64-setup.exe`), Linux x86_64 AppImage, each
  with its `.sig` signature, plus `latest.json` for the `tauri-plugin-updater` auto-update. It only publishes
  with `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_UPDATER_PUBKEY`.
- **Steam:** a `--features steam` build (without the Tauri updater), uploaded with `steamcmd` to the `beta`
  branch; the Steam client handles updates. `default` (production) only by manual dispatch with confirmation.

The version comes from conventional commits since the last tag: `feat` raises the minor, `!`/`BREAKING CHANGE`
raises the major (minor before 1.0), everything else raises the patch. `[skip ci]` in the commit message skips
the release. Pull requests and pushes to `main` run [`validate.yml`](.github/workflows/validate.yml) (lint,
types, unit tests, build, audit and secret scan), [`ci.yml`](.github/workflows/ci.yml) (Ubuntu 24.04: lint,
types, unit tests, build, gates and `cargo test`, plus full module homologation on `main`),
[`security.yml`](.github/workflows/security.yml) (history secret scan) and
[`sast.yml`](.github/workflows/sast.yml) (filesystem SAST). [`comments-scan.yml`](.github/workflows/comments-scan.yml)
scans secrets in issues, PRs, reviews, comments and releases when they are created or edited, and on demand.
Cross-platform builds and E2E smoke tests in [`cross-platform.yml`](.github/workflows/cross-platform.yml) run
only on `v*` tags or manual dispatch; [`audit.yml`](.github/workflows/audit.yml) runs on demand (`cargo deny`,
`pnpm audit`, gitleaks).

### ⌨️ Global shortcuts

| Default shortcut (Cmd instead of Ctrl on macOS)       | Action                                       |
| ----------------------------------------------------- | -------------------------------------------- |
| <kbd>F9</kbd>                                         | Toggle the microphone                        |
| <kbd>F8</kbd> (hold)                                  | Push to talk                                 |
| <kbd>Ctrl</kbd>+<kbd>Space</kbd>                      | Open the chat                                |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Space</kbd>     | Compact chat and mic, focus stays in the game |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>         | Show/hide the main window                    |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>         | Mute her voice for 15 minutes                |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd>         | Look at the screen now                       |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd>         | Ask about the screen                         |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F9</kbd>        | Pause mic and screen                         |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>End</kbd> (fixed) | Emergency stop of PC control                 |

They work without window focus. Change a key or turn one off in **Settings > System > Shortcuts**; the
emergency stop can't be changed. Code: [`apps/desktop/src-tauri/src/modules/shortcuts/`](apps/desktop/src-tauri/src/modules/shortcuts).

With Mika's window focused, <kbd>B</kbd> opens the **emote wheel**: aim and click, press <kbd>1</kbd> to <kbd>8</kbd>, or hold
<kbd>B</kbd> and let go over a slice. <kbd>Q</kbd> and <kbd>E</kbd> switch pages.

The wheel's **Games** tab puts her inside a hundred of the most played games, from GTA San Andreas and Counter-Strike to
Tetris. In the chat, just ask: "enter Minecraft".

While a tool runs, the 3D Mika holds an object that goes with it: a magnifying glass to search the web, a photo album for
memories, a camera for the screen, an alarm clock for reminders. When she hears music, she takes out a lightstick.

## ✅ Quality

```bash
pnpm lint && pnpm gates && pnpm typecheck && pnpm test:unit && pnpm build && pnpm test
```

> [!TIP]
> Changed UI? Open the PNGs in `apps/desktop/e2e/screenshots/`. **A green gate does not prove the screen.**

Each gate answers **one** question about the tree and exits 1 if the answer is wrong. They all exist because
the class of defect they catch already happened here — the story of each one is in the header of its own
script, in [`scripts/checks/`](scripts/checks).

<details>
<summary><b>The gates in <code>pnpm gates</code></b></summary>

<br/>

| Gate                               | Question                                                                                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check:topology`                   | do the roster and feature folders diverge?                                                                                                         |
| `check:file-naming`                | does a file name break the pattern (`index.<x>.ts`, PascalCase without JSX)?                                                                        |
| `check:renderer`                   | does the renderer import Node, the `@mika/sdk` entrypoint, or grab the bridge from the global object?                                               |
| `check:boundaries`                 | does a module reach into another's internals? does the core see a feature?                                                                          |
| `check:events`                     | does an emitted event have a listener, and a listener have an emitter?                                                                              |
| `check:event-literals`             | is an event addressed by a raw string instead of the constant?                                                                                      |
| `check:doc-paths`                  | does a path cited in a doc exist?                                                                                                                   |
| `check:log-discipline`             | `console.*` in production code instead of the logger?                                                                                               |
| `check:dead-deps`                  | a declared dependency that nobody imports?                                                                                                          |
| `check:dormant-modules`            | a module whose only importer is its own test?                                                                                                       |
| `check:config-keys`                | a config key that nobody reads or writes?                                                                                                           |
| `check:pinned-downloads`           | a model download pointing at `master`/`main` instead of a pinned commit?                                                                            |
| `check:external-http-logged`       | network output outside the observed funnel, through `fetch` or a child process?                                                                     |
| `check:privacy-chokepoint`         | is PII redaction or network authorization done by the caller instead of the source?                                                                 |
| `check:avatar-parity`              | do the two avatar backends implement the whole contract?                                                                                            |
| `check:packaged-assets`            | is a third-party asset entering the installer?                                                                                                      |
| `check:no-hardcoded-speech`        | is Mika's speech written by hand instead of generated by an LLM?                                                                                    |
| `check:module-manifest`            | is the boundary declared in `*.module.ts` the real one? did the frozen contract change?                                                             |
| `check:module-ownership`           | a production file that no module owns, and therefore no homologation covers?                                                                         |
| `check:prompt-files`               | does every `loadPrompt('x')` have an `x.md`, and does every `prompts/` folder enter the bundle?                                                      |
| `test:rust` › `tool_coverage_gate` | a tool in the LLM catalog that no test calls?                                                                                                       |
| `check:test-reach`                 | does the unit suite reach fewer files than it used to?                                                                                              |
| `check:settings-nav`               | a settings tab that no section of the rail reaches?                                                                                                 |
| `check:ui-controls`                | a raw form control outside the design system?                                                                                                       |
| `check:dead-ui`                    | a React UI piece that nobody imports?                                                                                                               |
| `check:tauri-shell-actions`        | a shell action requested by the renderer that Rust does not handle — or a Rust arm with no caller?                                                   |
| `check:versions`                   | do `package.json`, `apps/desktop/package.json` and `Cargo.toml` disagree on versions?                                                               |
| `check:expression-parity`          | do the two avatar backends diverge on expressions?                                                                                                  |
| `check:external-links`             | an external link in the UI outside `open-external` (the webview silently drops `target="_blank"`)?                                                  |
| `check:ui-style`                   | a font below the legibility floor, or a raw color outside the theme?                                                                                |
| `check:ui-i18n`                    | UI text written in code instead of `t()`?                                                                                                           |
| `check:i18n-orphans`               | an i18n key that no code cites?                                                                                                                     |
| `check:rust-logger`                | `log::*!` in the shell without a registered logger (the macro becomes a no-op)?                                                                     |
| `check:tauri-custom-protocol`      | is the `custom-protocol` feature missing, or does some packaging (package.json, workflows, `steam/`) use `cargo build --release` instead of the Tauri CLI? |
| `check:sidecar-attrition`          | a channel that still falls back to the Node sidecar (the ratchet is at 0)?                                                                          |
| `check:rust-include-paths`         | does `include_str!`/`include_bytes!` point at a missing file?                                                                                       |
| `check:rust-event-consumers`       | an event without an emitter or listener on the Rust side?                                                                                           |
| `check:config-schema-parity`       | a config schema field without a control in the UI?                                                                                                  |
| `check:config-read-paths`          | a Rust config read for a field that does not exist in the schema?                                                                                   |
| `check:config-ui-consumed`         | a settings control that nobody reads at runtime?                                                                                                    |
| `check:license-policy`             | a production dependency with a forbidden license, or a stale `THIRD-PARTY-NOTICES.md`?                                                              |
| `check:release-docs`               | a secret/variable read by the workflows that `steam/README.md` does not document, or one cited there and read by nobody?                            |

</details>

## 🧭 Principles

- **Nothing disappears silently.** A capability that fails to load is a named error, not an absence.
- **Fewer lines.** Less code, fewer bugs, less maintenance. No premature abstraction.
- **Feature isolation.** A capability lives in one place, with one responsibility.
- **Security.** A feature receives only what it declares in `capabilities`, through `MikaContext`.
- **Every spoken line is generated by an LLM.** A hand-written phrase makes the companion sound like a bot
  the third time you hear it.

## 📚 Specifications

The product contract lives in [`specs/`](specs/README.md) — 17 documents (00–15 and 12a), each invariant
carrying the story of the incident that originated it.

## 🔗 Links

- [Source repository](https://github.com/juninmd/mika)
- [Releases](https://github.com/juninmd/mika/releases/latest)
- [License](LICENSE) — Proprietary. See [LICENSE](LICENSE). End-user terms: [EULA.md](EULA.md).
- [Privacy policy](PRIVACY.md)
- [Third-party notices](THIRD-PARTY-NOTICES.md) and [asset licenses](LICENSE-ASSETS.md)
- [Specifications](specs/README.md)
- [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/)
- [Steam channel](steam/README.md)
- [Launch kit](docs/launch-kit.md)

<div align="center">
<sub>Made with care for people who play, code and talk to the screen.</sub>
</div>
