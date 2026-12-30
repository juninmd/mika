<div align="center">

**言語：** [English](README.md) · [Português (Brasil)](README.pt-BR.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<img src="docs/assets/logo-512.png" alt="Mika アプリのアイコン" width="160" />

# Mika

**ゲーム、コード、そしてナードカルチャーのためのデスクトップ VTuber コンパニオン。**<br/>
彼女はあなたの声を聞き、画面を見て、声やテキストで話し、ツールを使います——そして、やっていることをその場で伝えます。

![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-backend-000000?logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Local-first](https://img.shields.io/badge/100%25-local--first-A855F7)

[Mika ができること](#-mika-ができること) ·
[画面](#-画面) ·
[ダウンロード](#-ダウンロード) ·
[アーキテクチャ](#-アーキテクチャ) ·
[クイックスタート](#-クイックスタート) ·
[品質](#-品質) ·
[仕様](#-仕様)

</div>

---

<img src="docs/assets/demo.gif" alt="Mika のプロダクトデモ：アバター、チャット、音声、メモリ、画面ビジョン、ゲーマーコンパニオン" width="100%" />

すべてユーザーのマシン上で動作します：**1 つの Tauri アプリ（Rust + WebView）、サーバーなし。** リモートプロバイダーを選ばない限り、会話・画面・音声があなたの PC の外に出ることはありません。

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/assets/gallery-03.png" alt="画面キャプチャと OCR を備えた Vision 設定" width="100%" /><br/><sub>キャプチャサイクルごとにインジケーターが点灯する画面ビジョン</sub></td>
    <td align="center" width="50%"><img src="docs/assets/gallery-04.png" alt="編集可能な事実を備えたメモリパネル" width="100%" /><br/><sub>確認・検索・編集・削除ができるメモリ</sub></td>
  </tr>
</table>

## ✨ Mika ができること

|     | 機能                                  | ハイライト                                                                                                  |
| --- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 🎙️  | **両方向の音声**                      | Rust でのローカル音声認識（Nemotron、Parakeet、Whisper）；オフラインの発話は Supertonic、Pocket TTS、Kokoro、Piper、Phonon、クラウド音声も 4 種類 |
| ⚡  | **考え終わる前に話し始める**          | LLM のストリーム差分が文として閉じられ次第読み上げられます；最初の文は 12 文字後にも開始できます              |
| ✋  | **途中で割り込める**                  | Silero VAD が彼女の発話中も聞き続けます：5 ms フェード、生成中止、300 ms プリロール                          |
| 👀  | **あなたの画面を見る**                | キャプチャと OCR を行い、コメントが生じるサイクルだけでなく**すべての**サイクルでインジケーターが点灯します |
| 🛠️  | **ツールを使う**                      | Rust での本物のループ（`rig-core`）、ターンごとのコスト上限、アクションごとの人間による承認                |
| 🔌  | **MCP**                               | Stdio と HTTP のサーバーも同じツールレジストリに参加します；オフライン モードでは起動しません                         |
| 🎭  | **VRM、Live2D、スプライト**            | 同じ `AvatarEngine` コントラクトの下にある 3 つのエンジン、実際の TTS 音声からのリップシンク               |
| 🎮  | **ゲーマーコンパニオン**              | フォーカス中のゲームに反応し、クールダウン付きで自ら話題を振ります                                          |

<details>
<summary><b>🎙️ 音声、割り込み、アウトプティビティ信号</b></summary>

<br/>

ユーザーの発話は、アプリ内の Rust（`ort`、ONNX Runtime）で動作する Nemotron（既定）、Parakeet、Whisper によって文字起こしされ、Groq/OpenAI も選べます。返答は Supertonic（既定）、Pocket TTS、Kokoro、Piper、Phonon によるローカル発話、あるいは設定された他の TTS プロバイダーで読み上げられます。

**彼女を文の途中で遮れます。** 専用の VAD（Silero、ONNX）が彼女の発話中も聞き続け、持続的な音声を検出すると、音声は 5 ms フェードで停止し、LLM 生成は中止され、割り込み中にあなたが言った内容は 300 ms プリロールから文字起こしされます。

メイン・プロセスは単一のイベント（`mika:activity`）を通じて何をしているかを報告し、UI はそこから状態を**導出**します——再構成するわけではありません。聞き取り中、思考中、発話中、画面を見ている最中、画面からテキストを読み取っている最中（OCR）をカバーします。誰かの画面を可視シグナルなしにキャプチャすることは、UI の問題ではなく信頼の問題です。

履歴では**話された**内容と**タイプされた**内容が区別され、ログパネルは両者を同じタイムライン上に、発言した側の横に記録します。

</details>

<details>
<summary><b>🧠 LLM、プロバイダー、プライバシー</b></summary>

<br/>

`rig-core`（`modules/brain/`）上の Rust でのツールループ。
承認は**アクションごと**にスコープされます：`user_profile:get` への「はい」は `user_profile:forget` を許可しません。

| プロバイダー          | 用途                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Ollama**            | ローカルデフォルト                                                                                                 |
| **OpenRouter**        | `zdr` / `data_collection: deny` でスタンプされ、本文を検査できない場合は**拒否**されます                           |
| **Google**            | チャットと `gemini-embedding-001`                                                                                  |
| **OpenAI 互換**       | あらゆるエンドポイント                                                                                             |

埋め込みは既定でアプリ内（Granite、ONNX Runtime）で動作し、Ollama の `nomic-embed-text` も選べます。

ランタイムで読み込まれる `mcp.json` は `<userData>/Mika/plugins/mika.mcp/mcp.json` です——リポジトリ ルートの `mcp.json`（開発ツール用設定）**ではありません**。**オフライン モード**がオンの場合、MCP サーバーは起動しません：独自のネットワークを持つ外部プロセスであり、キーが適用されるファンネルの外にあるためです。

</details>

<details>
<summary><b>🎭 アバター：VRM、Live2D、スプライト</b></summary>

<br/>

モデルファイルの拡張子によって選ばれる 3 つのレンダリングバックエンド。いずれも同じ `AvatarEngine` コントラクトを実装し、機能差は黙殺されず宣言されます——ピクセルとアニメのスプライトにはボディリグがありません。[`specs/12-avatar-render.md`](specs/12-avatar-render.md) を参照してください。

会話の中で**自撮り**も送れます。今着ているスキンの自分のモデルを、話題に合った 15 種類の手描き風の場所で撮ります。画像生成サービスは使わず、すべてお使いの PC で描画し、チャット、Telegram、Discord に届きます。

リップシンクはテキストの音素ではなく、**実際の TTS 音声**（RMS + フォルマント）から得られます。

デフォルトアバターは Mika 自身の VRM で、インストーラに同梱される唯一のモデルです。`.vrm` に埋め込まれたテクスチャは `fetch` ではなく `<img>` を通じて読み込まれます：`file://` オリジンでは Chromium が `fetch('blob:…')` を拒否し、モデルがテクスチャなしで読み込まれてしまうためです。

> [!NOTE]
> インストーラに同梱されるのは Mika 自身の VRM のみです。Live2D モデルは Live2D Free Material License に基づく第三者のサンプルであり、**配布されません**——[`LICENSE-ASSETS.md`](LICENSE-ASSETS.md) を参照してください。

</details>

## 📸 画面

実際のアプリ（`e2e` フィーチャー付き Tauri バイナリ、スタブ LLM、隔離されたプロファイル）からのキャプチャで、Linux で Playwright スイートによって生成されました。セリフはテスト用スタブ LLM のもので、本物のモデルからではありません。

### 🧍 アバター、チャット、コマンド

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/avatar.png" alt="デスクトップ上の Mika の VRM アバター" height="300" /><br/><sub>デスクトップ上の VRM アバター</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/chat.png" alt="クイックアクション付きでアバターの上に開いたチャット" height="300" /><br/><sub>クイックアクション付きチャット</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/ouvindo.png" alt="「聞き取り中」バッジ付きで開いたマイク" height="300" /><br/><sub>聞き取り中（STT）</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/pensando.png" alt="アクティビティ信号：思考中とメモリへの問い合わせ" height="300" /><br/><sub>アクティビティ信号とムード</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/efeito-matrix.png" alt="エフェクトチップ付きで有効な Matrix エフェクト" height="300" /><br/><sub>画面エフェクト（/matrix）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/chat-comandos.png" alt="/help コマンドの提案がある入力欄" height="300" /><br/><sub>スラッシュコマンド</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/paleta-de-comandos.png" alt="開いたコマンド／ツールパレット" height="300" /><br/><sub>コマンドパレット（Ctrl+K）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/menu-de-contexto.png" alt="アバターのコンテキストメニュー" height="300" /><br/><sub>コンテキストメニュー</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/shell/historico.png" alt="会話履歴パネル" height="300" /><br/><sub>会話履歴</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/resumo-diario.png" alt="エッジドック内のデイリーレキャップカード" height="300" /><br/><sub>ドック内のデイリーレキャップ</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/resumo-diario-passageiro.png" alt="パッセンジャーモードでの統計のみのデイリーレキャップ" height="300" /><br/><sub>パッセンジャーモードのレキャップ</sub></td>
    <td align="center" width="33%"></td>
  </tr>
</table>

### 🆕 最近の機能

| 機能 | 画面 |
| --- | --- |
| **音声とマウスによる PC 制御** —— 明示的な許可、可視カーソル、アクションごとの承認、緊急停止 | <img src="docs/screenshots/readme/features/controle-do-pc.png" alt="安全策を備えたコンピューター制御設定" width="480" /> |
| **メモリパネル** —— 彼女が覚えていることを表示・検索・編集・削除 | <img src="docs/screenshots/readme/features/painel-memoria.png" alt="編集可能な学習事実を備えたメモリパネル" width="480" /> |
| **パッセンジャーモードのメモリパネル** —— 読み取り専用＋削除 | <img src="docs/screenshots/readme/features/painel-memoria-passageiro.png" alt="パッセンジャーモードでロックされたメモリパネル" width="480" /> |
| **ゲームコパイロット** —— 試合中の危険や取り逃したアイテムの警告 | <img src="docs/screenshots/readme/features/co-piloto-de-jogo.png" alt="コパイロット モードがオンの Gamer Companion" width="480" /> |
| **リアルタイムリアクション** —— フォーカス中の動画・ライブ配信・音楽へのコメント | <img src="docs/screenshots/readme/features/reacao-tempo-real.png" alt="エッジドック内の視聴中カード" width="480" /> |

### 🪟 フローティングウィジェット

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/widget-hud-jogo.png" alt="ゲーム HUD ウィジェット" height="220" /><br/><sub>ゲーム HUD</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/widget-mini-games.png" alt="ミニゲーム ウィジェット" height="220" /><br/><sub>ミニゲーム（Truco、Pong、三目並べ…）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/features/widget-catalogo-pessoas.png" alt="人物カタログ ウィジェット" height="220" /><br/><sub>人物カタログ</sub></td>
  </tr>
</table>

<details>
<summary><b>🧭 初回起動：セットアップ ウィザード（9 ステップ）</b></summary>

<br/>

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/01-language.png" alt="ステップ 1：言語" height="200" /><br/><sub>1. 言語</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/02-avatar.png" alt="ステップ 2：アバター" height="200" /><br/><sub>2. アバター</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/03-llm.png" alt="ステップ 3：LLM" height="200" /><br/><sub>3. LLM</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/04-tts.png" alt="ステップ 4：音声" height="200" /><br/><sub>4. 音声（TTS）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/05-stt.png" alt="ステップ 5：聞き取り" height="200" /><br/><sub>5. 聞き取り（STT）</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/06-embedding.png" alt="ステップ 6：埋め込み" height="200" /><br/><sub>6. 埋め込み</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/07-privacy.png" alt="ステップ 7：プライバシー" height="200" /><br/><sub>7. プライバシー</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/08-identity.png" alt="ステップ 8：アイデンティティ" height="200" /><br/><sub>8. アイデンティティ</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/readme/wizard/09-done.png" alt="セットアップ完了" height="200" /><br/><sub>完了</sub></td>
  </tr>
</table>

</details>

<details>
<summary><b>⚙️ 設定：すべてのタブ</b></summary>

<br/>

**Mika**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-personagem.png" alt="設定：Mika › キャラクター" width="100%" /><br/><sub>キャラクター</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-skin.png" alt="設定：Mika › スキン" width="100%" /><br/><sub>スキン</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-humor-e-afinidade.png" alt="設定：Mika › ムードと親密度" width="100%" /><br/><sub>ムードと親密度</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/00-mika-usuario.png" alt="設定：Mika › ユーザー" width="100%" /><br/><sub>ユーザー</sub></td>
  </tr>
</table>

**Cognition（認知）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-nucleo-llm.png" alt="設定：Cognition › LLM コア" width="100%" /><br/><sub>LLM コア</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-embeddings.png" alt="設定：Cognition › 埋め込み" width="100%" /><br/><sub>埋め込み</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-memoria.png" alt="設定：Cognition › メモリ" width="100%" /><br/><sub>メモリ</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-visao.png" alt="設定：Cognition › ビジョン" width="100%" /><br/><sub>ビジョン</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-decisao.png" alt="設定：Cognition › 意思決定" width="100%" /><br/><sub>意思決定</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/01-cognicao-prompts.png" alt="設定：Cognition › プロンプト" width="100%" /><br/><sub>プロンプト</sub></td>
  </tr>
</table>

**Voice（音声）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/02-voz-fala-tts.png" alt="設定：Voice › 発話（TTS）" width="100%" /><br/><sub>発話（TTS）</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/02-voz-escuta-stt.png" alt="設定：Voice › 聞き取り（STT）" width="100%" /><br/><sub>聞き取り（STT）</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/02-voz-dispositivos-de-audio.png" alt="設定：Voice › オーディオデバイス" width="100%" /><br/><sub>オーディオデバイス</sub></td>
  </tr>
</table>

**Interaction（インタラクション）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/03-interacao-gamer-companion.png" alt="設定：Interaction › Gamer Companion" width="100%" /><br/><sub>Gamer Companion</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/03-interacao-catalogo-de-pessoas.png" alt="設定：Interaction › 人物カタログ" width="100%" /><br/><sub>人物カタログ</sub></td>
  </tr>
</table>

**Tools（ツール）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-catalogo.png" alt="設定：Tools › ツール カタログ" width="100%" /><br/><sub>ツール カタログ</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-controle-do-computador.png" alt="設定：Tools › コンピューター制御" width="100%" /><br/><sub>コンピューター制御</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-navegador.png" alt="設定：Tools › ブラウザー" width="100%" /><br/><sub>ブラウザー</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-lembretes.png" alt="設定：Tools › リマインダー" width="100%" /><br/><sub>リマインダー</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-permissoes.png" alt="設定：Tools › 権限" width="100%" /><br/><sub>権限</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/04-ferramentas-mcp.png" alt="設定：Tools › MCP" width="100%" /><br/><sub>MCP</sub></td>
  </tr>
</table>

**Account（アカウント）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/05-conta-credenciais.png" alt="設定：Account › 資格情報" width="100%" /><br/><sub>資格情報</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/05-conta-privacidade.png" alt="設定：Account › プライバシー" width="100%" /><br/><sub>プライバシー</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/05-conta-backup.png" alt="設定：Account › バックアップ" width="100%" /><br/><sub>バックアップ</sub></td>
  </tr>
</table>

**System（システム）**

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-resumo.png" alt="設定：System › 概要" width="100%" /><br/><sub>概要</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-modulos.png" alt="設定：System › モジュール" width="100%" /><br/><sub>モジュール</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-diagnostico.png" alt="設定：System › 診断" width="100%" /><br/><sub>診断</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-logs.png" alt="設定：System › ログ" width="100%" /><br/><sub>ログ</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-atualizacoes.png" alt="設定：System › アップデート" width="100%" /><br/><sub>アップデート</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/readme/settings/06-sistema-sobre-e-licencas.png" alt="設定：System › バージョン情報とライセンス" width="100%" /><br/><sub>バージョン情報とライセンス</sub></td>
  </tr>
</table>

</details>

## ⬇️ ダウンロード

インストーラーは [GitHub Releases](https://github.com/juninmd/mika/releases/latest) で公開されています。各リリースは `vX.Y.Z` タグで、ミラーされる Pages サイトが GitHub API から最新アセットを解決します。

| プラットフォーム | パッケージ |
| --- | --- |
| **Windows x64** | [NSIS インストーラー](https://github.com/juninmd/mika/releases/latest)（`Mika_<version>_x64-setup.exe`） |
| **Linux x86_64** | [AppImage](https://github.com/juninmd/mika/releases/latest)（`Mika_<version>_amd64.AppImage`） |

どちらのパッケージにも `.sig` 署名が同梱され、`latest.json` が Tauri アップデーターに供給します。Steam ビルドは別チャンネルです——[`steam/README.md`](steam/README.md) を参照してください。

> [!NOTE]
> リリースワークフローは macOS arm64 用 dmg にも対応していますが、現在の GitHub Release では入手できません。

## 🧩 アーキテクチャ

API／フロントエンドの分割も、機能ごとのパッケージもありません。アプリは単一の部品であり、各機能はカバーする**コンテキスト**の名を冠したフォルダーです——MCP、ローカル skills、固定した GitHub コミットからインストールするコミュニティ拡張も含みます。どこに置かれるかは好みではなくブートサイクルで決まります——詳細は [`specs/01-architecture.md`](specs/01-architecture.md) を参照してください。

```mermaid
flowchart LR
  subgraph R[WebView]
    UI[React UI + アバター]
    B[window.electronAPI<br/>invoke/listen ブリッジ]
  end
  subgraph T[Tauri · Rust]
    C[コア<br/>brain · chat · llm · memory<br/>voice · vision · browser · inference]
    F[フィーチャー<br/>character · gamer · mcp<br/>mood · privacy · scheduler · ...]
    E((EventBus))
  end
  UI --> B -- 型付き IPC --> C
  C <--> E <--> F
```

```
apps/desktop/src-tauri/src/modules/   Rust バックエンド：コア + features/<context>
apps/desktop/src/features/<context>/  各フィーチャーの UI（renderer/）
apps/desktop/src/renderer/            UI とブリッジ（bridge/）
apps/mobile/                          Android プロトタイプ（VRM アバター + チャット）
packages/sdk/                         共有 IPC コントラクト、型、i18n
packages/sdk-ui/                      共有 React コンポーネントと hooks
scripts/checks/                       不変条件ゲート（`pnpm gates` が実行）
```

**コア**（`modules/`）：`brain`、`browser`、`chat`、`credentials`、`inference`、`llm`、`memory`、`telemetry`、
`vision`、`voice`。さらに `extensions`、`integrations`、`mcp`、`plugins`、`privacy`、`settings`、`skills`、
`system`、`themes`、`tools`、`update` などの支援コンテキストがあります。**フィーチャー**（`modules/features/`）：`calculator`、`character`、`code_runner`、`computer_use`、`desktop`、`dice`、`market_quote`、`mood`、`person_catalog`、`privacy`、`scheduler`、`unit_converter`、`user`。`gamer` は `modules/gamer/` にあり、レンダラーの各フィーチャーは `apps/desktop/src/features/` にあります。

> [!IMPORTANT]
> **名簿が統治です。** 自動発見による読み込みはありません。Rust バックエンドでは、誰かが
> [`apps/desktop/src-tauri/src/modules/features/mod.rs`](apps/desktop/src-tauri/src/modules/features/mod.rs) に `pub mod <feature>;` を手で書いたからこそフィーチャーが存在します
> ——登録のないフォルダーはゲートではなくコンパイルエラーです。遅延 UI がある場合は、
> [`apps/desktop/src/renderer/src/lib/feature-ui-registry.ts`](apps/desktop/src/renderer/src/lib/feature-ui-registry.ts) にも登録しなければなりません。
> `pnpm check:topology` はフォルダーと UI 名簿の乖離で失敗します：従来の `package.json` から導出されたカタログは、エラーもログもなく **8 つの機能を休眠状態**にしていました。

新規フィーチャー：`apps/desktop/src-tauri/src/modules/features/<context>/` にフォルダー + 名簿に `pub mod`；UI がある場合は `apps/desktop/src/features/<context>/renderer/`。

## 🚀 クイックスタート

**必要条件：** Rust stable ≥ 1.100.1（マニフェストの `rust-version`；下回っている場合 `pnpm setup:check` が警告します）+ [Tauri 2 の前提条件](https://tauri.app/start/prerequisites/)；Node.js `^26.14.0` と pnpm ≥ 12 はレンダラーのビルドとゲート専用です。

```bash
pnpm install
pnpm setup:check   # 初回ビルド前に Node、Rust、そして（Linux では）Tauri ライブラリを確認します
pnpm dev
```

LLM キー：アプリは **`.env` を読みません** —— 設定 › LLM に保存してください（初回起動ウィザードが案内します）、あるいはシェルで `GOOGLE_API_KEY` / `OPENROUTER_API_KEY` / `OLLAMA_BASE_URL` をエクスポートしてください（[`.env.example`](.env.example)）。

## 🛠️ ソースからのビルド

| コマンド            | 内容                                                                               |
| ------------------- | ---------------------------------------------------------------------------------- |
| `pnpm setup:check`  | 欠けている前提条件（Node、Rust、Linux の Tauri ライブラリ）を診断します            |
| `pnpm dev`          | 開発モードでアプリを起動します                                                     |
| `pnpm lint`         | Biome                                                                              |
| `pnpm gates`        | 不変条件ゲート スイート（`test:rust` で終了します）                                |
| `pnpm test:rust`    | TypeScript ソースを読み取るコントラクト テストを含む Tauri シェルのテスト          |
| `pnpm typecheck`    | 全ワークスペースの厳格な型チェック                                                 |
| `pnpm test:unit`    | ユニット テストとコントラクト テスト（Vitest）                                     |
| `pnpm test`         | E2E（Playwright）                                                                  |
| `pnpm build`        | プロンプトとレンダラーのプロダクションビルド                                        |

ネイティブ インストーラー：`pnpm --filter @mika/desktop tauri:build`。Rust ツールチェーンと、上記の Tauri システム依存が必要です。

### 📦 リリース

`main` へのすべてのプッシュは `vX.Y.Z` タグになり、決して混ざらない 2 つのチャンネル配信となります——[`.github/workflows/release.yml`](.github/workflows/release.yml) と [`steam/README.md`](steam/README.md) を参照してください：

- **direct（GitHub）：** Windows x64 NSIS インストーラー（`Mika_X.Y.Z_x64-setup.exe`）、Linux x86_64 AppImage、それぞれ `.sig` 署名付きで、さらに `tauri-plugin-updater` 自動アップデート用の `latest.json` を備えます。`TAURI_SIGNING_PRIVATE_KEY` と `TAURI_UPDATER_PUBKEY` がある場合のみ公開されます。
- **Steam：** `--features steam` ビルド（Tauri アップデーターなし）を `steamcmd` で `beta` ブランチへアップロードし、アップデートは Steam クライアントが担います。`default`（本番）は確認付き手動ディスパッチのみです。

バージョンは前回タグからの Conventional Commits から決まります：`feat` はマイナーを上げ、`!`/`BREAKING CHANGE` はメジャーを上げ（1.0 前はマイナー）、それ以外はパッチを上げます。コミット メッセージ内の `[skip ci]` でリリースをスキップできます。プルリクエストは [`ci.yml`](.github/workflows/ci.yml)（lint、ゲート、型、ユニット テスト、Linux と Windows での `cargo check`）を通過し、[`audit.yml`](.github/workflows/audit.yml) は週次で実行されます（`cargo deny`、`pnpm audit`、gitleaks）。

### ⌨️ グローバル ショートカット

| ショートカット                                                                                 | アクション                          |
| -------------------------------------------------------------------------------------------- | ----------------------------------- |
| <kbd>F9</kbd>                                                                                | マイクの切り替え                    |
| <kbd>Ctrl</kbd>+<kbd>Space</kbd> / <kbd>Cmd</kbd>+<kbd>Space</kbd>                           | キーボード キャプチャの切り替え     |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> / <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> | メイン ウィンドウの表示/非表示      |

ウィンドウにフォーカスがなくても動作します。すべてのショートカットは**設定 > システム > ショートカット**にあり、キーの変更やオフができます。

Mika のウィンドウにフォーカスがあるとき、<kbd>B</kbd> で**エモートホイール**が開きます。狙ってクリックするか、<kbd>1</kbd>〜<kbd>8</kbd> を押すか、
<kbd>B</kbd> を押したまま選んで離します。<kbd>Q</kbd> と <kbd>E</kbd> でページを切り替えます。

ツールの実行中、3D の Mika はそれに合った物を手に持ちます。ウェブ検索なら虫眼鏡、思い出ならアルバム、画面ならカメラ、
リマインダーなら目覚まし時計です。音楽が聞こえるとペンライトを振ります。

## ✅ 品質

```bash
pnpm lint && pnpm gates && pnpm typecheck && pnpm test:unit && pnpm build && pnpm test
```

> [!TIP]
> UI を変更しましたか？`apps/desktop/e2e/screenshots/` の PNG を開いてください。**緑のゲートは画面を証明しません。**

各ゲートはツリーについての問いを **1 つ** に答え、答えが間違っていれば 1 で終了します。すべて、すでにここで実際に起きた欠陥のクラスを捉えるために存在します——各ゲートの物語は [`scripts/checks/`](scripts/checks) の各スクリプトのヘッダーにあります。

<details>
<summary><b><code>pnpm gates</code> のゲート</b></summary>

<br/>

| ゲート                               | 問い                                                                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check:topology`                     | 名簿とフィーチャー フォルダーが乖離していますか？                                                                                                   |
| `check:file-naming`                  | ファイル名がパターンを破っていますか（`index.<x>.ts`、JSX なしの PascalCase）？                                                                      |
| `check:renderer`                     | レンダラーが Node、 `@mika/sdk` エントリーポイントをインポートしたり、グローバル オブジェクトからブリッジを取得したりしていますか？                  |
| `check:boundaries`                   | モジュールが他のモジュールの内部に手を伸ばしていますか？コアがフィーチャーを見ていますか？                                                            |
| `check:events`                       | 発行されたイベントにリスナーがあり、リスナーに発行元がありますか？                                                                                   |
| `check:event-literals`               | イベントが定数ではなく生文字列でアドレス指定されていますか？                                                                                         |
| `check:doc-paths`                    | ドキュメントに引用されたパスが存在しますか？                                                                                                         |
| `check:log-discipline`               | 本番コードでロガーの代わりに `console.*` が使われていますか？                                                                                       |
| `check:dead-deps`                    | 誰もインポートしていない宣言済み依存がありますか？                                                                                                   |
| `check:dormant-modules`              | 唯一のインポーターが自身のテストであるモジュールがありますか？                                                                                       |
| `check:config-keys`                  | 誰も読んだり書いたりしていない設定キーがありますか？                                                                                                  |
| `check:pinned-downloads`             | モデル ダウンロードがピン留めされたコミットではなく `master`/`main` を指していますか？                                                                 |
| `check:external-http-logged`         | `fetch` や子プロセスを通じた、記録されたファンネルの外へのネットワーク出力がありますか？                                                              |
| `check:privacy-chokepoint`           | PII のマスキングやネットワーク認可が、ソースではなく呼び出し側で行われていますか？                                                                      |
| `check:avatar-parity`                | 2 つのアバター バックエンドがコントラクト全体を実装していますか？                                                                                     |
| `check:packaged-assets`              | 第三者アセットがインストーラに入り込んでいますか？                                                                                                   |
| `check:no-hardcoded-speech`          | Mika のセリフが LLM 生成ではなく手書きですか？                                                                                                        |
| `check:module-manifest`              | `*.module.ts` に宣言された境界は本物ですか？凍結されたコントラクトが変わりましたか？                                                                  |
| `check:module-ownership`             | どのモジュールにも所有されず、したがって同等性確認の対象になっていない本番ファイルがありますか？                                                       |
| `check:prompt-files`                 | すべての `loadPrompt('x')` に `x.md` があり、すべての `prompts/` フォルダーがバンドルに入りますか？                                                    |
| `test:rust` › `tool_coverage_gate`   | テストが誰も呼び出していない LLM カタログ内のツールがありますか？                                                                                     |
| `check:test-reach`                   | ユニット スイートが従来より少ないファイルしかカバーしていませんか？                                                                                  |
| `check:settings-nav`                 | レールのどのセクションからも到達できない設定タブがありますか？                                                                                       |
| `check:ui-controls`                  | デザイン システムの外にある生のフォーム コントロールがありますか？                                                                                   |
| `check:dead-ui`                      | 誰もインポートしていない React UI 部品がありますか？                                                                                                 |
| `check:tauri-shell-actions`          | レンダラーが要求したのに Rust が処理しないシェル アクション——あるいは呼び出し側のない Rust の分岐——がありますか？                                       |
| `check:versions`                     | `package.json`、`apps/desktop/package.json`、`Cargo.toml` のバージョンが食い違っていますか？                                                           |
| `check:expression-parity`            | 2 つのアバター バックエンドが表情で乖離していますか？                                                                                                 |
| `check:external-links`               | `open-external` の外にある UI の外部リンクがありますか（WebView は `target="_blank"` を黙って破棄します）？                                              |
| `check:ui-style`                     | 可読性の下限を下回るフォント、テーマの外にある生の色がありますか？                                                                                    |
| `check:ui-i18n`                      | UI テキストが `t()` ではなくコードに書かれていますか？                                                                                               |
| `check:i18n-orphans`                 | コードがどこも引用していない i18n キーがありますか？                                                                                                 |
| `check:rust-logger`                  | ロガーが登録されていないシェルで `log::*!` が使われていますか（マクロが no-op になります）？                                                         |
| `check:tauri-custom-protocol`        | `custom-protocol` フィーチャーが欠けているか、あるパッケージング（package.json、ワークフロー、`steam/`）が Tauri CLI ではなく `cargo build --release` を使っていますか？ |
| `check:sidecar-attrition`            | まだ Node サイドカーにフォールバックするチャンネルがありますか（ラチェットは 0 です）？                                                                  |
| `check:rust-include-paths`           | `include_str!`/`include_bytes!` が存在しないファイルを指していますか？                                                                                 |
| `check:rust-event-consumers`         | Rust 側で発行元もリスナーもないイベントがありますか？                                                                                                  |
| `check:config-schema-parity`          | UI コントロールのない設定スキーマ フィールドがありますか？                                                                                            |
| `check:config-read-paths`            | スキーマに存在しないフィールドについて Rust が設定を読み取っていますか？                                                                               |
| `check:config-ui-consumed`           | ランタイムで誰も読み取っていない設定コントロールがありますか？                                                                                         |
| `check:license-policy`               | 禁止されたライセンスを持つ本番依存、あるいは陳腐化した `THIRD-PARTY-NOTICES.md` がありますか？                                                          |
| `check:release-docs`                 | ワークフローが読み取るのに `steam/README.md` に記載されていない secret／変数、あるいは記載されているのに誰も読み取っていないものがありますか？            |

</details>

## 🧭 原則

- **何も黙って消えません。** 読み込みに失敗した機能は、不在ではなく名前付きエラーです。
- **少ない行数。** コードが少なければ、バグもメンテナンスも少なくなります。時期尚早な抽象化はしません。
- **機能の隔離。** 機能は 1 つの場所に、1 つの責務で存在します。
- **セキュリティ。** フィーチャーは `MikaContext` を通じて、`capabilities` で宣言したものだけを受け取ります。
- **すべてのセリフは LLM が生成します。** 手書きのフレーズは、3 回目に聞くころにはコンパニオンをボットの音にします。

## 📚 仕様

製品コントラクトは [`specs/`](specs/README.md) にあります——17 件のドキュメント（00–15 および 12a）で、各不変条件に、それを生んだインシデントの物語が添えられています。

## 🔗 リンク

- [ソース リポジトリ](https://github.com/juninmd/mika)
- [リリース](https://github.com/juninmd/mika/releases/latest)
- [ライセンス](LICENSE) —— プロプライエタリ。 [LICENSE](LICENSE) を参照してください。エンド ユーザー条項：[EULA.md](EULA.md)。
- [プライバシー ポリシー](PRIVACY.md)
- [第三者通知](THIRD-PARTY-NOTICES.md) と [アセット ライセンス](LICENSE-ASSETS.md)
- [仕様](specs/README.md)
- [Tauri 2 の前提条件](https://tauri.app/start/prerequisites/)
- [Steam チャンネル](steam/README.md)
- [ローンチ キット](docs/launch-kit.md)

<div align="center">
<sub>ゲームをし、コードを書き、画面に語りかける人々のために、心を込めて作られました。</sub>
</div>
