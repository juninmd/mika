# Mika End User License Agreement (EULA)

> Effective date: December 5, 2026. This English version is the canonical (default) version of the
> legal documents bundled with Mika.

This agreement is between you ("you") and **Mika System** ("we"), concerning the use of the Mika
application. It supplements the license text in the LICENSE file, the Privacy Policy (PRIVACY.md)
and the third-party notices (THIRD-PARTY-NOTICES.md). If you buy Mika on Steam, the Steam Subscriber
Agreement governs the purchase; this EULA governs the use of the software.

By installing or using Mika, you declare that you have read and accepted these terms. If you do not
accept them, do not install or use Mika. The application shows an acceptance screen on first use
(and whenever these texts change), which also requires confirmation that you are 18 years of age or
older.

## 1. What Mika is

Mika is an AI companion with an avatar (VTuber) for games, code and nerd culture. It runs on your
computer. **The character is fictional and software-generated**; she is not a person, has no
consciousness and does not replace human contact, health professionals or advice of any kind.

## 2. License

We grant a personal, non-exclusive, non-transferable, non-sublicensable and revocable license to
install and use Mika on devices you own or control. Mika is licensed, not sold. The full terms and
restrictions are in the LICENSE file.

In short, you **may not**: copy or modify Mika; reverse engineer, decompile or extract code, prompts,
models or assets (except where the law prohibits this restriction); redistribute, rent or resell;
remove rights notices; circumvent technical protections; use Mika to violate the law or other
people's rights.

## 3. Live AI-generated content

Everything Mika says, writes or does is **generated live by language models**, at the moment of the
conversation. Therefore:

- the output is probabilistic and **may be wrong, incomplete, outdated or offensive**;
- it **is not** medical, legal, financial, mental-health or other professional advice;
- you are responsible for checking the output and for any decision or use you make of it;
- the output may resemble existing content; we do not guarantee that it is original or free of
  third-party rights;
- we claim no ownership over the output Mika generates for you;
- Mika is instructed to treat signs of self-harm supportively and to point to support services, but
  **it is not an emergency or mental-health service**: in a crisis, call your country's emergency
  number (Brazil: CVV 188 or SAMU 192; US: 988; Europe: 112);
- if you publish or distribute Mika output (text, speech, code), indicate that it was
  machine-generated — the default voice model requires this (section 8).

## 4. Optional features and what you authorize

Some features access your screen, voice, files or computer. This section says how each one behaves
in this version.

| Feature                                              | How it is controlled                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Screen capture and vision**                        | Off by default. It only captures when **two** toggles are on: "Vision" (`vision.enabled`) and "Screen capture" (Privacy, `privacy.screenCapture`). Windows whose title matches the blocklist (by default: password managers, banks, email, messengers, private browsing, crypto wallets, health and authenticators; you can edit it) are not captured, and capture is refused when the focused window is Mika's own Settings or assistant window. Without a probe of the focused window (Linux/Wayland) periodic capture does not run at all, and the tray item "Pause mic and screen" suspends audio and capture at once. The image is not recorded to disk; it is sent to the vision provider you configured (local, if it is local Ollama). |
| **Clipboard**                                        | Off by default. It is only read with "Clipboard history" (Privacy) on; images, only with the separate vision option.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Microphone and voice**                             | The default speech recognition runs on your computer. Audio only leaves the machine if you choose a remote provider (Groq or OpenAI) in Voice → Recognition. The operating system asks for microphone permission.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Computer control** (mouse, keyboard, windows)      | **Off by default** (new profiles): you turn it on in Computer control. When on, **no action runs without your approval on each call**. On Windows, it also refuses to act when the focused window is Mika's own or in password fields (on other systems, only your approval protects you, and screen-element lookup is not supported). It can be turned off again at any time.                                                                                                                                                                                                                                                                                                                                                                |
| **Code execution**                                   | Mika executes JavaScript in an isolated interpreter, with no access to files, network or the system, and **only with your approval on each execution**. Even isolated, a malicious script can hang the app: only approve what you understand.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **MCP servers**                                      | Off by default. MCP servers are third-party programs you install that run as processes on your computer, with their own network access and the access your user account reaches. **Every tool call from an MCP server asks for your approval.** You are responsible for which servers you add.                                                                                                                                                                                                                                                                                                                                                                                    |
| **Web search**                                       | Off by default (new profiles): when turned on in Browser, Mika may search the web (Bing, DuckDuckGo or Yahoo) when the conversation asks, and the search text and your IP reach those services.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Looking people up on the web**                     | Off by default (new profiles): when turned on in the People catalog, the name of newly cataloged public figures, characters, games and movies is sent to Wikipedia and search engines. People you have a relationship with are never looked up.                                                                                                                                                                                                                                                                                                                                                                                             |
| **Steam**                                            | Optional. If you provide a Steam Web API key and your SteamID64, Mika queries the Steam API (games and achievements).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Offline mode**                                     | In Privacy, it blocks every external request (only `localhost` remains allowed) and disconnects MCP servers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Approving an action is your decision: you are responsible for what Mika does at your request or with
your approval, including content from web pages, files or screens that try to instruct Mika
("instruction injection"). Do not approve actions you did not ask for.

## 5. Third-party services and remote LLMs

Mika works with a local model (Ollama) by default. You may, of your own will, connect remote
providers — Google (Gemini), OpenRouter, any OpenAI-compatible endpoint, ElevenLabs, Azure, Google
TTS, Groq, OpenAI. When you do so:

- the content described in PRIVACY.md (messages, memory excerpts, profile, screen images, audio) is
  sent to that provider, which handles it under **its own terms and privacy policy**, not ours;
- the keys and costs are yours; we are not a party to your contract with the provider;
- we do not control the provider's availability, accuracy, moderation or data retention, and we are
  not liable for them (on OpenRouter, Mika requests zero retention and no data collection on each
  chat and vision request — a request OpenRouter applies under its terms; with other providers there
  is no such request);
- you are responsible for complying with each provider's acceptable-use rules.

## 6. Third-party components and downloads

Mika includes third-party libraries, runtimes, 3D models, animations and fonts, and **downloads
voice and AI models (Hugging Face, GitHub) when you use the corresponding feature**. Each component
follows its own license, listed in THIRD-PARTY-NOTICES.md and LICENSE-ASSETS.md. Those licenses
prevail over this EULA with respect to the component. Sample Live2D models do not ship with the
installer; if you install them yourself, you accept the Live2D license.

## 7. Your data

Mika keeps your data on your computer. What is sent and to where is in PRIVACY.md.

## 8. Third-party models with use restrictions

The default local voice model (Supertonic, by Supertone Inc.) is licensed under the **BigScience
OpenRAIL-M**, which obliges us to pass use restrictions on to you. By using Mika, you agree **not to
use the voice model or its outputs** to:

1. violate any applicable law or regulation;
2. exploit or harm minors, in any way;
3. generate or spread demonstrably false information intended to harm others;
4. generate or spread personal data that could be used to harm someone;
5. publish machine-generated content without making clear that it is machine-generated;
6. defame, disqualify or harass people;
7. impersonate other people without their consent (including _deepfakes_);
8. make fully automated decisions affecting someone's legal rights or creating binding obligations;
9. discriminate against or harm people or groups based on social behavior, known or predicted
   personal characteristics, or legally protected categories;
10. exploit group vulnerabilities (age, social, physical or mental condition) to distort behavior in
    a way that causes harm;
11. provide medical advice or interpret medical results;
12. produce information for the administration of justice, police, immigration or asylum, such as
    predicting that someone will commit fraud or a crime.

The full, binding text is the OpenRAIL-M license in THIRD-PARTY-NOTICES.md. Other models may carry
their own restrictions; see the same file.

## 9. Minimum age

Mika is intended for people **18 years of age or older**. By accepting this agreement you declare
that you are 18 or older (the acceptance screen requires this confirmation). If you are under 18, do
not use Mika.

## 10. Updates

On Steam, updates are delivered by the Steam client. In other distributions, the application may
offer signed updates. We may change, suspend or withdraw features; features that depend on
third-party services may stop working without notice.

## 11. Intellectual property

Mika, the character, the prompts, the code, the icon and the project's own assets belong to
Mika System and its licensors. This EULA grants no rights beyond the license in section 2. Third-party
trademarks mentioned belong to their owners.

## 12. No warranty

To the maximum extent permitted by law, Mika is provided **"as is"**, without warranty of any kind,
express or implied, including fitness for a particular purpose, absence of errors or availability.

## 13. Limitation of liability

To the maximum extent permitted by law, we are not liable for indirect, incidental, special or
consequential damages, for loss of data, profits or use, nor for acts of third-party providers you
choose. Our total liability is limited to the amount you paid for Mika. **Nothing in this agreement
limits rights that the law of your country does not allow to be limited**, including consumer rights.

## 14. Termination

The license terminates automatically if you breach this agreement. You may end it at any time by
uninstalling Mika. Sections 3, 8, 11, 12, 13 and 15 survive termination.

## 15. Governing law and venue

Applicable law: **the laws of Brazil**. Venue: **the courts of Brazil**. Where the law so provides,
the consumer may sue in the courts of their domicile.

## 16. Changes to this agreement

We may update this agreement. The current version ships with the application; material changes will
be announced in the update or on the product page, and continued use indicates acceptance.

## 17. Contact

**Mika System** — https://github.com/juninmd/mika/issues
