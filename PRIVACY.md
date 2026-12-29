# Mika Privacy Policy

> Effective date: December 5, 2026. This English version is the canonical (default) version of the
> legal documents bundled with Mika. Every statement below was checked against the code of this
> version of Mika.

## 1. Summary

- Mika runs **on your computer**. **There is no account, login or server of ours** receiving your
  conversations, your voice or your screen.
- Your data stays in a local folder (section 2). It only leaves the computer when **you** turn on a
  feature that talks to an external service (section 3) or trigger an action that depends on it.
- **In this version, no usage, error or telemetry data is sent to us or to anyone else** (section
  4). There is no analytics or crash-reporting SDK in the application.
- Offline mode (section 5) blocks all external communication.
- **Steam Cloud:** Mika does **not** sync data through Steam Cloud. Your data stays only in the
  local folder (section 2); if a future version syncs anything, it will be opt-in and this policy
  will say what.
- Everything Mika says is **generated live by AI** (EULA, section 3) and may be wrong.

Controller: **Mika System**. Contact: **https://github.com/juninmd/mika/issues** (privacy requests:
same channel). For data that stays only on your computer, we have no access to it; for data you send
to an AI provider, the provider handles it under its own policy.

## 2. What stays on your computer

Data folder: `%APPDATA%/com.mika.desktop` on Windows (`~/.local/share/com.mika.desktop` on Linux,
`~/Library/Application Support/com.mika.desktop` on macOS). Inside it:

| What                                                    | File or folder                                                                                                    | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings                                                | `config.json`                                                                                                       | API keys are encrypted (AES-256-GCM) with a master key kept in `master.key` **in the same folder**: that prevents casual reading, it does not protect against whoever has access to your system account.                                                                                                                                                                                                                                                                                                           |
| Conversation history                                    | `chat.db`                                                                                                           | Configurable retention (section 7).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Mika's memory (facts and episodes) and search vectors   | `memory.db`                                                                                                         | May include facts Mika extracts from the conversation and the screen.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Your profile                                            | inside `config.json`                                                                                             | Only what you fill in: name, nickname, birth date, city, profession, hobbies, partner and similar. Everything is optional.                                                                                                                                                                                                                                                                                                                                                                                      |
| People catalog                                          | `plugins/mika.person-catalog`                                                                                       | People mentioned in the conversation or seen on screen (name, relationship, biography, photos). For people seen on screen, the photo is a crop of their face from the analyzed capture, saved in `person-images/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Reminders and routines                                  | `scheduler.db`                                                                                                      |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Usage habits                                            | `usage-habits.json`                                                                                                 | **On by default** (Mood → "Usage habits"): every minute of use, it adds the time to the **foreground process name** (never the title), per day, pruning old days. It does not count while you are away, with the window watcher stopped, or in blocklisted windows. It stays only here; the LLM reads the top programs.                                                                                                                                                                                |
| Copies before updating                                  | `backups/pre-<version>/`                                                                                            | Before running an installer, Mika copies chat, memory, scheduler, game sessions, token usage, people catalog and config; it keeps the last two.                                                                                                                                                                                                                                                                                       |
| Response reports                                        | `reports/<timestamp>.json`                                                                                          | Created only when you click "Report this response": the reply text, the model and the persona. No screen, no audio, not your message. **Nothing is sent**: the file is yours to show to whomever you like.                                                                                                                                                                                                                                                                                                 |
| Game sessions and goals                                 | `gamer-sessions.db`                                                                                                 |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Token usage counters                                    | `token_usage.db`                                                                                                    | Aggregated sums per provider and model. They stay only here.                                                                                                                                                                                                                                                                                                                                                                                         |
| Runtime logs                                            | `logs` folder: `mika-human.log` (events that matter to the person) and `mika-ai.ndjson` (everything, one JSON line per event) | Maximum of 10 MiB per file (above that, the file is truncated, with no history). Before writing, Mika redacts known API keys (`sk-…`, `sk-or-v1-…`, `AIza…`, `gsk_…`), `Bearer` tokens, `Authorization` headers, JWTs and `key=`/`token=`/`password=` pairs; redaction is by plain text, so a credential of unknown format in an error message may slip through. They may contain content excerpts (for example, window title and provider errors). They stay only on your computer. |
| Public list of models | `models-dev.json` | Prices and capabilities from models.dev, saved while Google Gemini is in use. |
| Exports                                                 | `exports` folder                                                                                                    | Generated only when you ask. The `.zip` **has no password** in this version: keep it on an encrypted disk or delete it after use.                                                                                                                                                                                                                                                                                                                                                                                   |
| Downloaded models                                       | `whisper-cache`, `nemotron-cache`, `parakeet-cache`, `vad-cache`, `e5-cache`, `supertonic`                          | Model files; they contain none of your data.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Live2D avatars you install                              | `live2d` folder                                                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Crisis-signal detection (self-harm, suicide) in your message runs **on your computer**, from a fixed
list of phrases: nothing is recorded, sent or counted; it only adds an instruction to the turn's
request and shows a card with support services.

Screenshots are **not recorded to disk**: the image goes from the screen to the vision provider you
configured and is discarded (the `captures` folder, if it exists, is only deleted by "erase my
data").

Mika locally reads the name of the foreground process and window title to detect games and context
(emails, phone numbers, CPF/CNPJ, cards and tokens are redacted before use). That context may enter
the request sent to the configured language model.

## 3. What leaves the computer, and when

Nothing below happens without the feature being on or you requesting the action. "Default" is the
state of a fresh installation.

| Feature                                   | To where                                                                                                                                                                                                                                          | What is sent                                                                                                                                                                         | Default                                                                                                                                                                                                        |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Language model (chat)**                 | Ollama on your computer (`localhost`) by default. If you choose: Google Gemini (`generativelanguage.googleapis.com`), OpenRouter (`openrouter.ai`), an OpenAI-compatible endpoint (the address you type) or an Ollama on another host | Your messages, recent history, memory excerpts, the profile fields used by the persona, tool results and, if vision uses a remote provider, screen images      | **Local**                                                                                                                                                                                                     |
| **Memory embeddings**                     | Local by default. If you choose Google, OpenRouter, Ollama or a compatible endpoint: the chosen provider                                                                                                                                          | The texts that become vectors                                                                                                                                                             | **Local**                                                                                                                                                                                                     |
| **Speech recognition (STT)**              | Local (Nemotron/Parakeet/Whisper) by default. If you choose: Groq (`api.groq.com`) or OpenAI (`api.openai.com`)                                                                                                                                          | The audio of your speech                                                                                                                                                                  | **Local**                                                                                                                                                                                                     |
| **"Browser (Web Speech)" recognition**    | The speech service of the system browser component, whose operation depends on its vendor                                                                                                                                               | Audio, per that service                                                                                                                                                            | Not the default; avoid it if you want 100% local speech                                                                                                                                                               |
| **Voice (TTS)**                           | Local (Supertonic) by default. If you choose: ElevenLabs (`api.elevenlabs.io`), Azure (`*.tts.speech.microsoft.com`), Google (`texttospeech.googleapis.com`) or an OpenAI-compatible endpoint                                               | The text of Mika's replies                                                                                                                                                           | **Local**                                                                                                                                                                                                     |
| **Vision (screen)**                       | The configured vision provider (local or remote)                                                                                                                                                                                                  | Screen images                                                                                                                                                                         | **Off**; requires "Vision" **and** "Screen capture"                                                                                                                                                          |
| **Web search**                            | Bing, DuckDuckGo or Yahoo (you choose, or "automatic"), Wikipedia when they do not answer, and, for the pictures of a search or the ones you ask for, Wikipedia, Bing Images (only with Bing or "automatic") and the wiki of the work; pages opened by Mika pass through a filter against internal-network access                                                                                                             | The search text, including the detected game name when Mika searches about it; the IP reaches the site                                                                               | **Off** (opt-in in Browser → "Allow web search"; applies to new profiles — whoever already had a `config.json` keeps the stored value)                                                                  |
| **People-catalog enrichment**             | Wikipedia (`en.wikipedia.org`, `upload.wikimedia.org`) and the search engines above                                                                                                                                                                 | The **name** of newly added public figures, characters, games, movies etc. People you have a relationship with (relative, boss...) are **never** looked up          | **Off** (opt-in in People catalog → "Look up new people on the web", independent of web search; offline mode also blocks it; profiles that already had a `config.json` keep the stored value) |
| **Steam Web API**                         | `api.steampowered.com`                                                                                                                                                                                                                             | Your Steam key and your SteamID64, to list games and achievements                                                                                                                      | Only if you provide the key                                                                                                                                                                                   |
| **Test credential**                       | The provider of the tested key                                                                                                                                                        | The key, in a list query                                                                                                                                                       | Only when you click "Test"                                                                                                                                                                                      |
| **Model downloads**                       | `huggingface.co` and `raw.githubusercontent.com`                                                                                                                                                                                                     | None of your data; the server sees your IP. Files come from pinned versions and are hash-verified when a hash is published                                                           | When you turn on the feature or in the setup wizard                                                                                                                                                           |
| **Gemini prices and capabilities**         | `models.dev`, a public list of models | Nothing about you or the model you use; the server sees your IP | At most once a day while Google Gemini is the provider; never in offline mode |
| **MCP servers**                           | Whatever each server does: they are third-party programs on your computer, with their own network                                                                                                                                                          | What the server receives in the calls you approved                                                                                                                                  | **Off**                                                                                                                                                                                                 |
| **Ollama: download model**                | The Ollama you configured                                                                                                                                                       | The model name                                                                                                                                                                        | Only when you ask                                                                                                                                                                                           |
| **Update**                                | Steam: through the Steam client. Other distributions: in this version **no update address is configured**, so nothing is queried                                                                                                         | —                                                                                                                                                                                       | —                                                                                                                                                                                                             |
| **Steam integration (Steam build)**       | Steam client (Rich Presence, achievements), under Valve's policy                                                                                                                                                                                 | Game/achievement state                                                                                                                                                               | Only in the Steam build                                                                                                                                                                                             |
| **Steam Cloud**                           | —                                                                                                                                                                                                                                                  | **Nothing.** Steam Auto-Cloud is not enabled for this app (`steam/README.md`): `config.json` holds your profile and encrypted keys, and the databases hold your conversations and memories | Off                                                                                                                                                                                                     |
| **Links**                                 | Your browser, when you click an allowed link                                                                                                                                                                                                    | —                                                                                                                                                                                       | On click                                                                                                                                                                                                      |

What the provider does with the data depends on it. **Only on OpenRouter** does Mika request zero
retention: every chat and vision request carries `provider: { zdr: true, data_collection: "deny" }`,
which restricts routing to endpoints with zero data retention that do not collect the content (the
model catalog also only lists models like that; it is a request to OpenRouter, which applies it under
its terms). Embeddings through OpenRouter and the other providers (Google, OpenAI-compatible
endpoint, Groq, ElevenLabs etc.) do **not** receive that request: if that matters to you, choose a
provider whose terms guarantee it and use local Ollama.

## 4. Telemetry

- There is a telemetry consent window (off by default: `telemetry.enabled = false`). Your choice and
  a random session identifier (UUID) are recorded **only locally**. The window's text says the same:
  today nothing is collected or sent, and the option does not change anything yet (decision of this
  version: the window describes what the code does, not future events; when there is collection, the
  text will list it).
- **In this version there is no code that records or transmits telemetry events.** Turning the option
  on or off does not change what is collected: nothing is sent.
- The only counters kept are token counters (`token_usage.db`), local, always active, aggregated
  (no message content). You can reset them in settings.
- If a future version sends telemetry, it will remain **opt-in**, its content will be described here
  and this policy will be updated beforehand.

## 5. Offline mode

In Privacy → Offline mode (or with the `MIKA_BLOCK_EXTERNAL_HTTP=1` variable), Mika blocks every
network request that is not to your own computer (`localhost`) and disconnects MCP servers. With
local Ollama, local voice and local recognition, Mika works without sending anything to the internet.
Model downloads require network: download them beforehand.

## 6. Security

API keys encrypted on disk (limit warning in section 2); keys and tokens redacted from logs; filter
against access to internal addresses in requests to addresses you type; sensitive actions (computer
control, code execution, MCP tools, erasing data) require your approval; the tray has "Pause mic and
screen", which suspends audio processing and screen capture until you resume (the system microphone
stays open, but nothing it captures is processed or sent); the capture blocklist covers, by default,
passwords, banks, email, messengers, private browsing, crypto wallets, health and authenticators;
computer control, web search and people lookups on the web come **off** in new profiles. No software
is fully secure; use your system's protection (password-protected account, encrypted disk).

## 7. Retention

| Data                        | How long                                                                            | How to change                      |
| --------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------- |
| Conversation history        | **Forever** by default; options: 1, 7, 30 or 90 days                                 | Privacy → Conversation retention |
| Short-term memory           | 168 hours (default)                                                                      | Memory settings           |
| Long-term memory            | 365 days (default)                                                                       | Memory settings           |
| Logs                        | Up to 10 MiB per file (`mika-human.log` and `mika-ai.ndjson`), with no rotated history | "Erase my data"                |
| Other local data            | Until you delete                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Data sent to providers      | Per the provider's policy                                                         | See the provider                    |

## 8. Your rights (LGPD and GDPR)

You have the right to confirmation of processing, access, correction, anonymization/blocking/deletion,
portability, information about sharing, revocation of consent and objection (LGPD, art. 18; GDPR,
arts. 15 to 22). Since the data stays on your computer, you exercise them directly:

- **Access and portability:** ask Mika to export your data (the `export_data` tool): it generates a
  `.zip` in the `exports` folder with profile, reminders, episodic memory, people catalog, social
  memory, game sessions, goals, **the conversation-history messages** and saved reports, plus a
  `manifest.json`. Token counters and usage habits are **not** included in that export; the data
  files in section 2 can be copied directly. The `.zip` is not password-protected.
- **Deletion:** ask Mika to erase the data (the `clear_history` tool, always with your approval):
  erases history, memory, profile, reminders, goals, voice cache, people catalog, social memory, game
  sessions, captures, saved secrets, logs, previous exports, **usage habits, pre-update copies
  (`backups/pre-*`) and response reports**. **Not yet covered:** the current session's memory, local
  telemetry, mood state, screen-analysis and OCR caches and the embedded-browser session (the tool
  itself lists, when finished, what it did not touch). Token counters have their own reset button in
  settings. To erase everything, close Mika and delete the data folder (section 2); uninstalling may
  not remove it.
- **Revoke consents:** turn the feature off in Settings (Vision, Screen capture, Clipboard, MCP,
  Browser, remote providers) or turn on offline mode.
- **Data sent to providers:** ask the provider directly for deletion.
- **Complaint:** to the Autoridade Nacional de Proteção de Dados (ANPD) or your country's authority.

For any request, write to **https://github.com/juninmd/mika/issues**. We hold no copy of your
conversations; we can only fulfill what is in our power (for example, sales records).

## 9. Legal bases

Performance of the license contract (providing the application) and **consent** for each optional
feature, which you may revoke at any time.

## 10. International transfer

When you use a remote provider, the data goes to its servers, which may be outside your country. That
follows from your provider choice.

## 11. Children

Mika is for people **18 or older**: accepting the terms requires ticking "I am 18 years of age or
older" (a statement of yours; we do not verify age) and, without that tick, the persona's romantic
link stays blocked. We do not knowingly collect data from minors; if you are under 18, do not use
Mika. If Mika perceives it is talking to a minor, it is instructed to end any romantic tone.

## 12. Changes to this policy

The current version ships with the application. Changes affecting what leaves the computer will be
announced in the update.

## 13. Contact

**Mika System** — https://github.com/juninmd/mika/issues
