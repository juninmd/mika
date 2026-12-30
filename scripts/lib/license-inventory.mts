/**
 * Inventário de licenças do que o instalador carrega: dependências Rust (`cargo metadata`), npm
 * (`pnpm licenses list --prod --json`) e o inventário MANUAL de assets e modelos, que nenhum
 * gerenciador de pacotes enxerga (modelos de voz, VRM, motions, runtime Live2D).
 *
 * Fonte única de `scripts/generators/third-party-notices.mts` (escreve `THIRD-PARTY-NOTICES.md`) e
 * de `scripts/checks/license-policy.mts` (reprova licença proibida e arquivo desatualizado).
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export const REPO_ROOT = resolve(import.meta.dirname, '..', '..')
export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.md'
export const TEXTS_DIR = 'scripts/generators/license-texts'
/** Sobe quando o FORMATO do arquivo gerado muda — invalida o hash mesmo sem mudança de lockfile. */
export const GENERATOR_VERSION = 2

const CARGO_MANIFEST = 'apps/desktop/src-tauri/Cargo.toml'
const LICENSE_FILE = /^(?:LICEN[CS]E|COPYING|UNLICENSE|NOTICE)(?:[-_.].*)?$/i
const MAX_LICENSE_BYTES = 120_000

export type Component = {
  ecosystem: 'rust' | 'npm'
  name: string
  version: string
  /** Expressão SPDX como declarada pelo pacote. */
  license: string
  repository: string
  /** Textos de licença/aviso encontrados na raiz do pacote. */
  texts: string[]
}

export type Delivery = 'bundled' | 'on-demand' | 'user-supplied' | 'steam-build' | 'not-shipped'

export type ManualAsset = {
  name: string
  role: string
  license: string
  holder: string
  source: string
  delivery: Delivery
  note: string
  /** Arquivo em `TEXTS_DIR` com o texto integral, quando a licença é redistribuível. */
  textFile?: string
}

/**
 * Manual inventory. Every statement here was checked at the source (metadata embedded in the file,
 * Hugging Face API, repository LICENSE) — whatever was NOT checked says "verify" in the note, and is
 * the list of open legal items, never a presumed license.
 */
export const MANUAL_ASSETS: readonly ManualAsset[] = [
  {
    name: 'Live2D Cubism Core (live2dcubismcore.min.js)',
    role: 'JavaScript runtime that animates Live2D avatars',
    license: 'Live2D Proprietary Software License Agreement',
    holder: 'Live2D Inc.',
    source: 'https://www.live2d.com/en/sdk/license/',
    delivery: 'bundled',
    note: 'Redistributable runtime, not material. Verify whether commercial publication requires the Cubism SDK publishing contract (Release License) for the company revenue tier.',
  },
  {
    name: 'mika.vrm (Mika Aurora — Arcade, derived from VRM1_Constraint_Twist_Sample)',
    role: 'Default official 3D avatar',
    license:
      'VRM Public License 1.0 — embedded metadata: commercialUsage=corporation, allowRedistribution=true, modification and redistribution allowed, credit waivable, antisocial use/hate speech forbidden',
    holder: '(c) 2022 pixiv Inc.',
    source: 'https://vrm.dev/licenses/1.0/',
    delivery: 'bundled',
    note: 'Arcade outfit and visual tweaks by the Mika project; terms retained from the base and read from the VRMC_vrm.meta block. The original base is preserved at scripts/generators/assets/mika-base.vrm to regenerate Mika Mel.',
  },
  {
    name: 'mika-mel.vrm (Mika Mel)',
    role: '3D variant with procedural clothing and hair',
    license: 'VRM Public License 1.0 (same metadata as the base)',
    holder: '(c) 2022 pixiv Inc. (base); procedural clothing and hair: Mika project',
    source: 'https://vrm.dev/licenses/1.0/',
    delivery: 'bundled',
    note: 'Derived from the immutable base scripts/generators/assets/mika-base.vrm by scripts/generators/generate-mika-mel-vrm.mjs; it does not use the official mika.vrm, and the modification and redistribution permission comes from the base.',
  },
  {
    name: 'VRMA clips: Angry, Blush, Clapping, Goodbye, LookAround, Relax, Sad, Sleepy, Surprised, Thinking',
    role: 'Gesture animations of the 3D avatar',
    license: 'MIT',
    holder: 'tk256ailab (vrm-viewer)',
    source: 'https://github.com/tk256ailab/vrm-viewer',
    delivery: 'bundled',
    note: 'Per apps/desktop/src/renderer/public/vrm/animations/CREDITS.md. Verify the MIT text of the source repository and attach it.',
  },
  {
    name: 'VRMA clip: idle_loop',
    role: 'Rest animation of the 3D avatar',
    license: 'MIT',
    holder: 'pixiv Inc. (ChatVRM), obtained via semperai/amica',
    source: 'https://github.com/pixiv/ChatVRM',
    delivery: 'bundled',
    note: 'Per CREDITS.md. Verify the MIT text of the source repository and attach it.',
  },
  {
    name: 'VRMA clips: modelPose, peaceSign, shoot',
    role: 'Gesture animations of the 3D avatar',
    license: 'VRoid Project terms (credit required)',
    holder: '(c) pixiv Inc.',
    source: 'https://github.com/semperai/amica',
    delivery: 'bundled',
    note: 'Terms NOT checked at the official source in this pass. Verify commercial use and the exact credit wording before publishing; when in doubt, replace with in-house clips.',
  },
  {
    name: 'Inter (variable), IBM Plex Mono and Space Grotesk fonts (@fontsource)',
    role: 'Interface typography, packaged locally (no Google Fonts)',
    license: 'OFL-1.1',
    holder: 'Per the LICENSE file of each package (npm dependencies section)',
    source: 'https://fontsource.org',
    delivery: 'bundled',
    note: 'SIL Open Font License 1.1: commercial use and redistribution allowed; forbids selling the fonts on their own and using reserved names in modified derivatives.',
  },
  {
    name: 'ONNX Runtime',
    role: 'Runs the local voice and embedding models (via the ort crate)',
    license: 'MIT',
    holder: 'Microsoft Corporation',
    source: 'https://github.com/microsoft/onnxruntime',
    delivery: 'bundled',
    note: "Binary downloaded by the ort crate build. On Windows, the build includes the DirectML provider: verify the redistribution terms of Microsoft's DirectML DLL. The CUDA/TensorRT builds (optional features) are NOT part of the standard installer.",
    textFile: 'onnxruntime-mit.txt',
  },
  {
    name: 'GStreamer plugins (base and good sets)',
    role: 'Sound and microphone of the Linux AppImage',
    license: 'LGPL-2.1-or-later',
    holder: 'GStreamer project contributors',
    source: 'https://gstreamer.freedesktop.org',
    delivery: 'bundled',
    note: 'Linux AppImage only. Unmodified files of the Ubuntu packages gstreamer1.0-plugins-base, -good and -alsa (list in .github/scripts/gstreamer-plugins.sh), kept as separate shared libraries in usr/lib/gstreamer-1.0 that can be replaced. The "ugly" and "libav" sets, with GPL and patent terms, are NOT included.',
  },
  {
    name: 'Silero VAD (silero_vad.onnx)',
    role: 'Local voice-activity detection',
    license: 'MIT',
    holder: 'Silero Team (2020-present)',
    source: 'https://github.com/snakers4/silero-vad',
    delivery: 'bundled',
    note: 'Model included in the binary and verified by SHA-256 before filling the local cache.',
    textFile: 'silero-vad-mit.txt',
  },
  {
    name: 'YAMNet (yamnet.onnx)',
    role: 'Local sound classifier: drops music before speech recognition and names what the computer is playing',
    license: 'Apache-2.0',
    holder: 'Google',
    source: 'https://huggingface.co/zeropointnine/yamnet-onnx',
    delivery: 'bundled',
    note: 'ONNX conversion of Google YAMNet (revision ac2ca3bd45d12ec1f19f1144205ea529b4e9dedf). Model included in the binary and verified by SHA-256 before filling the local cache. The class names (yamnet_classes.txt) come from yamnet_class_map.csv of tensorflow/models.',
    textFile: 'apache-2.0.txt',
  },
  {
    name: 'Smart Turn v3.2 (smart-turn-v3.2-cpu.onnx)',
    role: 'End-of-turn classifier (opt-in)',
    license: 'BSD-2-Clause',
    holder: 'Daily (pipecat-ai)',
    source: 'https://huggingface.co/pipecat-ai/smart-turn-v3',
    delivery: 'on-demand',
    note: 'Downloaded on first use of the voice.smartTurnEnabled toggle, from pinned revision f766f81d3cfdf7737ac64aad813d91bbfd56bf93, with checked SHA-256 (2bb02631…). The log-mel reuses the already-bundled Whisper extractor; the model runs locally on CPU (~8.7 MB).',
    textFile: 'bsd-2-clause.txt',
  },
  {
    name: 'Whisper tiny/base/small (onnx-community ONNX conversion)',
    role: 'Local speech recognition',
    license: 'Apache-2.0 (as declared in openai/whisper-base); Whisper code: MIT',
    holder: 'OpenAI',
    source: 'https://huggingface.co/onnx-community/whisper-base',
    delivery: 'on-demand',
    note: "Downloaded from Hugging Face at a pinned revision. The onnx-community conversion card declares no license of its own: the original openai/whisper-base model's license applies.",
    textFile: 'apache-2.0.txt',
  },
  {
    name: 'Nemotron 3.5 ASR Streaming 0.6B (int4 ONNX)',
    role: 'Default local speech recognition',
    license:
      'CONFLICTING DECLARATIONS — source NVIDIA repository: OpenMDW-1.1; ONNX conversion repository: "license: mit" with license_name nvidia-open-model-license',
    holder: 'NVIDIA Corporation (model); onnx-community (conversion)',
    source: 'https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b',
    delivery: 'on-demand',
    note: 'Open legal item: confirm which term governs the distributed conversion. Until then, the OpenMDW-1.1 text (which requires retaining the license and source notices) is attached and the NVIDIA Open Model License must be read at https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/.',
    textFile: 'openmdw-1.1.txt',
  },
  {
    name: 'Parakeet TDT 0.6B v3 (int8 ONNX conversion)',
    role: 'Optional local speech recognition (multilingual)',
    license: 'CC-BY-4.0',
    holder: 'NVIDIA Corporation (model); istupakov (ONNX conversion)',
    source: 'https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx',
    delivery: 'on-demand',
    note: 'Original nvidia/parakeet-tdt-0.6b-v3 model and the ONNX conversion under CC-BY-4.0; the attribution "Parakeet TDT 0.6B v3 © NVIDIA, CC-BY-4.0" appears on the provider card. Downloaded from pinned revision (8f23f0c) with per-file SHA-256; never in the installer.',
    textFile: 'cc-by-4.0.txt',
  },
  {
    name: 'Supertonic 3 (ONNX)',
    role: 'Default local voice (TTS)',
    license: 'BigScience OpenRAIL-M (model); MIT (sample code)',
    holder: 'Copyright (c) 2026 Supertone Inc.',
    source: 'https://huggingface.co/supertone-oss-archive/supertonic-3',
    delivery: 'on-demand',
    note: 'OpenRAIL-M imposes use restrictions (Attachment A) that the distributor MUST pass on to users (clause 5): the EULA incorporates them. Supertone ceased operations in 2026 and moved weights and code to the supertone-oss-archive organization; the model license did not change. Pinned revision (aafc6e3) with per-file SHA-256.',
    textFile: 'openrail-m-bigscience.txt',
  },
  {
    name: 'Phonon 40M PT / 40M Multilingual / 31M EN (ptts)',
    role: 'Alternative local voice (TTS) — in-process, pure Rust',
    license: 'CC BY-NC 4.0 (40M PT and 40M Multilingual — NON-commercial use, Hugging Face gate); Apache-2.0 (31M EN)',
    holder: 'Gradium AI',
    source: 'https://huggingface.co/gradium/phonon-40m-pt',
    delivery: 'on-demand',
    note: 'Downloaded on first speech to <data>/supertonic/phonon/<model>/, at a pinned revision, with checked SHA-256 (LFS) and git-blob SHA-1 (JSON). Nothing is bundled in the installer. The 40M models require accepting the terms on the model page and a Hugging Face token; the 31M EN is public. The ptts crate (MIT OR Apache-2.0) appears in the Rust list from cargo metadata.',
  },
  {
    name: 'Kokoro-82M v1.0 (ONNX)',
    role: 'Alternative local voice (TTS): Dora, Brazilian Portuguese',
    license: 'Apache-2.0',
    holder: 'hexgrad (original model); onnx-community (conversion)',
    source: 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX',
    delivery: 'on-demand',
    note: 'Downloaded on first speech to <data>/supertonic/kokoro/, at a pinned revision, with checked SHA-256. eSpeak NG (GPL) is NOT used: Portuguese phonemes come from rules written for Mika plus the WikiPron word list below.',
    textFile: 'apache-2.0.txt',
  },
  {
    name: 'Portuguese word lists derived from WikiPron (open-vowels.txt, x-sounds.txt)',
    role: 'Words whose pronunciation the spelling does not tell, for the Kokoro voice',
    license: 'CC BY-SA 4.0',
    holder: 'Wiktionary contributors; extracted by WikiPron (CUNY-CL)',
    source: 'https://github.com/CUNY-CL/wikipron',
    delivery: 'bundled',
    note: 'Adapted from por_latn_bz_broad.tsv: only the words that break the spelling rules, without the transcriptions. The two lists stay under CC BY-SA 4.0 (attribution and share-alike apply to the lists, not to the app that reads them).',
  },
  {
    name: 'Pocket TTS, Portuguese models and the voices Vera, Anna and Eve',
    role: 'Alternative local voice (TTS) — in-process, pure Rust',
    license: 'CC BY 4.0 (attribution required)',
    holder: 'Kyutai (models and voice states); VCTK corpus, University of Edinburgh (voice recordings)',
    source: 'https://huggingface.co/kyutai/pocket-tts-without-voice-cloning',
    delivery: 'on-demand',
    note: 'Downloaded on first speech to <data>/supertonic/pocket/<model>/, at a pinned revision, with checked SHA-256 (LFS) and git-blob SHA-1 (JSON). It is the public repository WITHOUT the voice-cloning encoder: the app only speaks with these three voices. Credit is shown on the provider card.',
    textFile: 'cc-by-4.0.txt',
  },
  {
    name: 'Pocket TTS inference code (generation loop and voice-state import)',
    role: 'Parts of voice/tts/providers/pocket/ ported from the official Rust binary',
    license: 'MIT',
    holder: 'Kyutai Labs',
    source: 'https://github.com/kyutai-labs/pocket-tts',
    delivery: 'bundled',
    note: 'The runtime under it is the ptts crate, listed in the Rust section.',
    textFile: 'mit-kyutai-pocket-tts.txt',
  },
  {
    name: 'granite-embedding-97m-multilingual-r2 (ONNX conversion)',
    role: 'Local embeddings for semantic memory',
    license: 'Apache-2.0',
    holder: 'IBM (original model); onnx-community (conversion)',
    source: 'https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2',
    delivery: 'on-demand',
    note: 'Conversion onnx-community/granite-embedding-97m-multilingual-r2-ONNX (Apache-2.0), pinned revision 536a9f2 with SHA-256. Replaces multilingual-e5-small.',
    textFile: 'apache-2.0.txt',
  },
  {
    name: 'Piper (external binary) and rhasspy/piper-voices voices',
    role: 'Optional local voice (TTS)',
    license: 'Voices repository: MIT. DATASET licenses vary by voice',
    holder: 'rhasspy; authors of each voice dataset',
    source: 'https://huggingface.co/rhasspy/piper-voices',
    delivery: 'user-supplied',
    note: 'The Piper binary is not distributed: the user installs it (Piper 1.5+, OHF-Voice/piper1-gpl, required by the retrained voices). Offered voices (catalog with SHA-256 at repository revision 6b9cfaa, apps/desktop/src-tauri/src/modules/voice/tts/providers/piper/catalog.rs): pt_BR-faber-medium and it_IT-paola-medium (OHF-Voice/voice-datasets datasets, CC0; fine-tuned from the hifi_tts_92 base, trained on Hi-Fi TTS, CC BY 4.0 — attribution required), de_DE-thorsten-medium (Thorsten-Voice dataset, CC0; rdh base, CC0), ru_RU-denis-medium (OHF-Voice/voice-datasets dataset, CC0; rdh base, CC0) and pt_BR-edresson-low (CC BY 4.0 dataset — attribution required). The first four were retrained in Nov 2026 and NO longer derive from the en_US-lessac checkpoint (Lessac/Blizzard 2013 dataset, research-only): the previously recorded lineage item is closed for them. en_US-lessac-high and en_US-amy-medium remain WITHDRAWN. No Piper voice offered for en (Supertonic already speaks it), ja and ko (Piper has no voice in those languages) or zh (zh_CN-huayan: dataset license "Unknown"); irina (ru: "Unknown"), ruslan (ru: CC BY-NC-SA) and pavoque (de: CC BY-NC-SA) must NOT be offered in a sold product. Before widening the list, check each voice\'s MODEL_CARD and origin.',
  },
  {
    name: 'Steamworks SDK (steam_api64.dll / libsteam_api.so)',
    role: 'Integration with the Steam client (Rich Presence, achievements)',
    license: 'Valve Steamworks SDK Access Agreement',
    holder: 'Valve Corporation',
    source: 'https://partner.steamgames.com/',
    delivery: 'steam-build',
    note: 'Only in the build compiled with the steam feature. Redistributable only under the Steamworks partner agreement; the steamworks crate (binding) is MIT/Apache-2.0 and appears in the Rust list.',
  },
  {
    name: 'Code agent logos (apps/desktop/src/renderer/src/components/acp/harness-icons)',
    role: 'Identify each third-party code agent (ACP) in the interface',
    license: 'Apache-2.0 (registry repository)',
    holder: 'The respective agent vendors; collected by the Agent Client Protocol registry',
    source: 'https://github.com/agentclientprotocol/registry',
    delivery: 'bundled',
    note: 'Unmodified SVG files. The logos are trademarks of their owners and appear only next to the agent they name; Apache-2.0 grants no trademark rights (section 6). Vendor brand guidelines NOT checked: verify before publishing.',
  },
  {
    name: 'Application icon (apps/desktop/build/icon.png, icon.ico)',
    role: 'Visual identity',
    license: 'Proprietary — all rights reserved',
    holder: 'Mika System',
    source: 'scripts/generators/generate-app-icon.mts',
    delivery: 'bundled',
    note: 'Original work generated by the project from its own avatar. Confirm the chain of title of the base avatar.',
  },
]

const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')
const readRepo = (rel: string, root = REPO_ROOT): Buffer => readFileSync(join(root, rel))

/** Hash do texto SEM depender do fim de linha: o checkout no Windows (`core.autocrlf`) troca LF por CRLF
 * e os bytes crus mudam sem o conteúdo mudar — o gate reprovava `Cargo.lock` idêntico. */
const sha256Text = (value: Buffer): string => sha256(value.toString('utf8').replace(/\r\n/g, '\n'))

/** Hash de tudo que muda o conteúdo do arquivo gerado — o gate compara com o cabeçalho. */
export function inputHash(root = REPO_ROOT): string {
  const parts = [
    `generator:${GENERATOR_VERSION}`,
    `cargo.lock:${sha256Text(readRepo('Cargo.lock', root))}`,
    `pnpm-lock:${sha256Text(readRepo('pnpm-lock.yaml', root))}`,
    `manual:${sha256(JSON.stringify(MANUAL_ASSETS))}`,
  ]
  for (const file of readdirSync(join(root, TEXTS_DIR), { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort()) {
    parts.push(`${file}:${sha256Text(readRepo(`${TEXTS_DIR}/${file}`, root))}`)
  }
  return sha256(parts.join('\n'))
}

function readLicenseTexts(dir: string): string[] {
  let names: string[]
  try {
    names = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && LICENSE_FILE.test(entry.name))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
  const texts: string[] = []
  for (const name of names) {
    const raw = readFileSync(join(dir, name)).subarray(0, MAX_LICENSE_BYTES).toString('utf8')
    const text = raw.replace(/\r\n/g, '\n').trim()
    if (text !== '') texts.push(text)
  }
  return texts
}

type CargoPackage = {
  id: string
  name: string
  version: string
  license: string | null
  repository: string | null
  manifest_path: string
}

type CargoNode = { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }

/** Pacotes alcançáveis por dependência NORMAL (não dev, não build) a partir do crate do app. */
function reachableRustPackages(): CargoPackage[] {
  const output = execFileSync(
    'cargo',
    ['metadata', '--format-version', '1', '--locked', '--all-features', '--manifest-path', CARGO_MANIFEST],
    { cwd: REPO_ROOT, maxBuffer: 256 * 1024 * 1024, encoding: 'utf8' },
  )
  const metadata = JSON.parse(output) as {
    packages: CargoPackage[]
    workspace_members: string[]
    resolve: { nodes: CargoNode[] }
  }
  const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]))
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]))
  const seen = new Set<string>()
  const stack = [...metadata.workspace_members]
  while (stack.length > 0) {
    const id = stack.pop() as string
    if (seen.has(id)) continue
    seen.add(id)
    for (const dep of nodes.get(id)?.deps ?? []) {
      if (dep.dep_kinds.some((kind) => kind.kind === null)) stack.push(dep.pkg)
    }
  }
  for (const member of metadata.workspace_members) seen.delete(member)
  return [...seen].map((id) => packages.get(id) as CargoPackage)
}

const byNameVersion = (a: Component, b: Component): number =>
  a.name.localeCompare(b.name) || a.version.localeCompare(b.version)

export function collectRust(withTexts: boolean): Component[] {
  return reachableRustPackages()
    .map(
      (pkg): Component => ({
        ecosystem: 'rust',
        name: pkg.name,
        version: pkg.version,
        license: pkg.license ?? '',
        repository: pkg.repository ?? '',
        texts: withTexts ? readLicenseTexts(dirname(pkg.manifest_path)) : [],
      }),
    )
    .sort(byNameVersion)
}

type PnpmEntry = { name: string; versions: string[]; paths: string[]; license: string; homepage?: string }

/** Quando o `package.json` não declara licença, o texto do arquivo ainda diz qual é (khroma: MIT). */
function sniffLicense(texts: string[]): string {
  const text = texts.join('\n')
  if (/Permission is hereby granted, free of charge/i.test(text)) return 'MIT'
  if (/Apache License\s+Version 2\.0/i.test(text)) return 'Apache-2.0'
  if (/Redistribution and use in source and binary forms/i.test(text)) return 'BSD-3-Clause'
  return ''
}

export function collectNpm(withTexts: boolean): Component[] {
  const output = execFileSync('pnpm', ['-r', 'licenses', 'list', '--prod', '--json'], {
    cwd: REPO_ROOT,
    maxBuffer: 256 * 1024 * 1024,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  const groups = JSON.parse(output) as Record<string, PnpmEntry[]>
  const components: Component[] = []
  for (const entries of Object.values(groups)) {
    for (const entry of entries) {
      entry.versions.forEach((version, index) => {
        const dir = realpathSync(entry.paths[index] ?? (entry.paths[0] as string))
        const texts = readLicenseTexts(dir)
        const declared = /^unknown$/i.test(entry.license) ? sniffLicense(texts) : entry.license
        components.push({
          ecosystem: 'npm',
          name: entry.name,
          version,
          license: declared,
          repository: entry.homepage ?? '',
          texts: withTexts ? texts : [],
        })
      })
    }
  }
  return components.sort(byNameVersion)
}

export { sha256 }
