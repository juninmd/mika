//! Namespaces de configuração do módulo `character`, portados dos `*.schema.ts` correspondentes.
//!
//! Fontes: `character.schema.ts` (aba + grupo de tema), `character-identity-config.schema.ts`,
//! `character-habits-config.schema.ts`, `character-tone-config.schema.ts` e
//! `character-relationship-config.schema.ts`. Todos os grupos gravam sob o mesmo prefixo
//! `ConfigKey.Character` ('character'), por isso viram um único `Namespace`.

use super::super::registry::Namespace;
use super::super::schema::{boolean, choice, float_range, map, text, FieldKind, FieldSchema, FieldUi, UiOption};

pub fn namespaces() -> Vec<Namespace> {
    vec![Namespace {
        name: "character",
        fields: vec![
            // --- character-identity-config.schema.ts ---
            boolean("enabled", true).with_ui(
                FieldUi::new("settings.character.field.enabled.label")
                    .described("settings.character.field.enabled.description"),
            ),
            text("name", "Mika").with_ui(FieldUi::new("settings.character.field.name.label")),
            text("personality", "sarcástica, inteligente, nerd, apaixonada por games e anime").with_ui(
                FieldUi::new("settings.character.field.personality.label")
                    .control("textarea")
                    .described("settings.character.field.personality.description"),
            ),
            // Chave na MESMA linha do construtor — o gate de paridade lê campo por regex
            // (`choice\("chave"` / `text\("chave"`) e não enxerga uma chave que abra em linha
            // própria.
            choice("personalityProfile", "friend", &["professional", "friend", "tsundere", "sarcastic"])
                .with_ui(
                FieldUi::new("settings.character.field.personalityProfile.label")
                    .described("settings.character.field.personalityProfile.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.personalityProfile.option.professional",
                            value: "professional",
                        },
                        UiOption {
                            label: "settings.character.field.personalityProfile.option.friend",
                            value: "friend",
                        },
                        UiOption {
                            label: "settings.character.field.personalityProfile.option.tsundere",
                            value: "tsundere",
                        },
                        UiOption {
                            label: "settings.character.field.personalityProfile.option.sarcastic",
                            value: "sarcastic",
                        },
                    ]),
            ),
            text("visualDescription",
                "Anime VTuber com presença confiante e energia geek.",
            )
            .with_ui(
                FieldUi::new("settings.character.field.visualDescription.label")
                    .control("textarea")
                    .helper("settings.character.field.visualDescription.helperText"),
            ),
            text("greetingStyle", "casual, espirituosa, nerd, observadora")
                .with_ui(FieldUi::new("settings.character.field.greetingStyle.label")),
            choice("responseStyle", "playful", &["playful", "balanced", "formal"]).with_ui(
                FieldUi::new("settings.character.field.responseStyle.label").options(&[
                    UiOption {
                        label: "settings.character.field.responseStyle.option.playful",
                        value: "playful",
                    },
                    UiOption {
                        label: "settings.character.field.responseStyle.option.balanced",
                        value: "balanced",
                    },
                    UiOption {
                        label: "settings.character.field.responseStyle.option.formal",
                        value: "formal",
                    },
                ]),
            ),
            text("modelName", "default").with_ui(
                FieldUi::new("settings.character.field.modelName.label")
                    .described("settings.character.field.modelName.description"),
            ),
            // `DEFAULT_MODEL_PATH` do lado TypeScript (`shared/avatar-model.ts`).
            text("modelPath", "vrm/mika/mika.vrm").with_ui(
                FieldUi::new("settings.character.field.modelPath.label")
                    .described("settings.character.field.modelPath.description")
                    .helper("settings.character.field.modelPath.helperText"),
            ),
            choice("backgroundMode",
                "transparent",
                &["transparent", "semi-transparent", "solid"],
            )
            .with_ui(
                FieldUi::new("settings.character.field.backgroundMode.label")
                    .described("settings.character.field.backgroundMode.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.backgroundMode.option.transparent",
                            value: "transparent",
                        },
                        UiOption {
                            label: "settings.character.field.backgroundMode.option.semiTransparent",
                            value: "semi-transparent",
                        },
                        UiOption {
                            label: "settings.character.field.backgroundMode.option.solid",
                            value: "solid",
                        },
                    ]),
            ),
            text("backgroundSolidColor", "#050914").with_ui(
                FieldUi::new("settings.character.field.backgroundSolidColor.label")
                    .helper("settings.character.field.backgroundSolidColor.helperText"),
            ),
            // Vento no avatar: molas do VRM (cabelo, saia, fitas) e cabelo do Live2D. Lido pelo
            // renderer (`useAvatarWind.ts` → `windStrengthFromConfig`), controle na aba Skin.
            boolean("windEnabled", true).with_ui(
                FieldUi::new("settings.character.field.windEnabled.label")
                    .described("settings.character.field.windEnabled.description"),
            ),
            float_range("windStrength", 35.0, 0.0, 100.0).with_ui(
                FieldUi::new("settings.character.field.windStrength.label")
                    .described("settings.character.field.windStrength.description"),
            ),
            // Sound of the emotes and of what lands on the screen, synthesized in the renderer
            // (`useEmoteSounds.ts` → `soundVolumeFromConfig`), controls on the Skin tab.
            boolean("soundEnabled", true).with_ui(
                FieldUi::new("settings.character.field.soundEnabled.label")
                    .described("settings.character.field.soundEnabled.description"),
            ),
            float_range("soundVolume", 50.0, 0.0, 100.0).with_ui(
                FieldUi::new("settings.character.field.soundVolume.label")
                    .described("settings.character.field.soundVolume.description"),
            ),
            // Beat sway: the avatar bobs to music the STT music gate heard. Read by the renderer
            // (`useMusicSway.ts` → `music-beat.ts`), toggle on the Skin tab.
            boolean("musicSway", true).with_ui(
                FieldUi::new("settings.character.field.musicSway.label")
                    .described("settings.character.field.musicSway.description"),
            ),
            // Coding desk: a VRM skin sits and types while an ACP agent works. Read by the renderer
            // (`VrmCanvas.tsx`), toggle on the Skin tab. Off, she stays on her feet.
            boolean("codingDesk", true).with_ui(
                FieldUi::new("settings.character.field.codingDesk.label")
                    .described("settings.character.field.codingDesk.description"),
            ),
            // Festive dates: what she wears on her head and what falls on the screen. Read by the renderer
            // (`useFestive.ts` → `festive-calendar.ts`), controls on the Skin tab.
            choice("festiveLook", "auto", &["auto", "off", "christmas", "new-year", "carnival", "easter", "geek-pride", "valentines", "festa-junina", "halloween"]).with_ui(
                FieldUi::new("settings.character.field.festiveLook.label")
                    .described("settings.character.field.festiveLook.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.festiveLook.option.auto",
                            value: "auto",
                        },
                        UiOption {
                            label: "settings.character.field.festiveLook.option.off",
                            value: "off",
                        },
                        UiOption {
                            label: "settings.character.field.festiveLook.option.christmas",
                            value: "christmas",
                        },
                        UiOption {
                            label: "settings.character.field.festiveLook.option.newYear",
                            value: "new-year",
                        },
                        UiOption {
                            label: "settings.character.field.festiveLook.option.carnival",
                            value: "carnival",
                        },
                        UiOption {
                            label: "settings.character.field.festiveLook.option.easter",
                            value: "easter",
                        },
                        UiOption {
                            label: "settings.character.field.festiveLook.option.geekPride",
                            value: "geek-pride",
                        },
                        UiOption {
                            label: "settings.character.field.festiveLook.option.valentines",
                            value: "valentines",
                        },
                        UiOption {
                            label: "settings.character.field.festiveLook.option.festaJunina",
                            value: "festa-junina",
                        },
                        UiOption {
                            label: "settings.character.field.festiveLook.option.halloween",
                            value: "halloween",
                        },
                    ]),
            ),
            boolean("festiveEffects", true).with_ui(
                FieldUi::new("settings.character.field.festiveEffects.label")
                    .described("settings.character.field.festiveEffects.description"),
            ),
            // Nitidez do render do avatar (densidade de pixels dos canvases VRM/Live2D). Lida pelo
            // renderer (`useRenderSharpness.ts` → `render-pixel-ratio.ts`), controle na aba Skin.
            choice("renderSharpness", "auto", &["auto", "performance", "sharp"]).with_ui(
                FieldUi::new("settings.character.field.renderSharpness.label")
                    .described("settings.character.field.renderSharpness.description")
                    .options(&[
                        UiOption { label: "settings.character.field.renderSharpness.option.auto", value: "auto" },
                        UiOption {
                            label: "settings.character.field.renderSharpness.option.performance",
                            value: "performance",
                        },
                        UiOption { label: "settings.character.field.renderSharpness.option.sharp", value: "sharp" },
                    ]),
            ),
            // --- character.schema.ts: grupo "appearance" (tema) ---
            // `dark`, `cyberpunk`, `neon-mint` e `synthwave` saíram da lista, mas seguem aceitos: quem os
            // tem salvo cai no tema mais próximo via `LEGACY_THEME_IDS` (renderer/src/themes.ts).
            // Texto, não enum: um tema por arquivo vira `user:<arquivo>` (`user-themes.ts`). Id
            // desconhecido cai no tema padrão em `getTheme`.
            FieldSchema {
                kind: FieldKind::Str { min_len: Some(1), max_len: Some(48) },
                ..text("theme", "neural-glass")
            }
            .with_ui(
                FieldUi::new("settings.character.field.theme.label")
                    .described("settings.character.field.theme.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.theme.option.neuralGlass",
                            value: "neural-glass",
                        },
                        UiOption { label: "Grafite", value: "graphite" },
                        UiOption { label: "Lilás", value: "lilac" },
                        UiOption { label: "Meia-noite", value: "midnight-galaxy" },
                        UiOption { label: "Oceano", value: "ocean-deep" },
                        UiOption { label: "Aurora", value: "aurora" },
                        UiOption {
                            label: "settings.character.field.theme.option.light",
                            value: "light",
                        },
                        UiOption { label: "Sakura", value: "sakura" },
                    ]),
            ),
            // --- character-tone-config.schema.ts ---
            choice("moodBaseline",
                "playful",
                &["calm", "energetic", "playful", "serious", "chaotic"],
            )
            .with_ui(
                FieldUi::new("settings.character.field.moodBaseline.label")
                    .described("settings.character.field.moodBaseline.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.moodBaseline.option.calm",
                            value: "calm",
                        },
                        UiOption {
                            label: "settings.character.field.moodBaseline.option.energetic",
                            value: "energetic",
                        },
                        UiOption {
                            label: "settings.character.field.moodBaseline.option.playful",
                            value: "playful",
                        },
                        UiOption {
                            label: "settings.character.field.moodBaseline.option.serious",
                            value: "serious",
                        },
                        UiOption {
                            label: "settings.character.field.moodBaseline.option.chaotic",
                            value: "chaotic",
                        },
                    ]),
            ),
            float_range("energyLevel", 70.0, 0.0, 100.0).with_ui(
                FieldUi::new("settings.character.field.energyLevel.label")
                    .described("settings.character.field.energyLevel.description"),
            ),
            choice("formalityLevel", "casual", &["casual", "balanced", "formal"]).with_ui(
                FieldUi::new("settings.character.field.formalityLevel.label")
                    .described("settings.character.field.formalityLevel.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.formalityLevel.option.casual",
                            value: "casual",
                        },
                        UiOption {
                            label: "settings.character.field.formalityLevel.option.balanced",
                            value: "balanced",
                        },
                        UiOption {
                            label: "settings.character.field.formalityLevel.option.formal",
                            value: "formal",
                        },
                    ]),
            ),
            choice("humorStyle",
                "witty",
                &["dry", "witty", "silly", "sarcastic", "wholesome"],
            )
            .with_ui(
                FieldUi::new("settings.character.field.humorStyle.label")
                    .described("settings.character.field.humorStyle.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.humorStyle.option.dry",
                            value: "dry",
                        },
                        UiOption {
                            label: "settings.character.field.humorStyle.option.witty",
                            value: "witty",
                        },
                        UiOption {
                            label: "settings.character.field.humorStyle.option.silly",
                            value: "silly",
                        },
                        UiOption {
                            label: "settings.character.field.humorStyle.option.sarcastic",
                            value: "sarcastic",
                        },
                        UiOption {
                            label: "settings.character.field.humorStyle.option.wholesome",
                            value: "wholesome",
                        },
                    ]),
            ),
            float_range("sarcasmLevel", 60.0, 0.0, 100.0).with_ui(
                FieldUi::new("settings.character.field.sarcasmLevel.label")
                    .described("settings.character.field.sarcasmLevel.description"),
            ),
            float_range("chaosFactor", 20.0, 0.0, 100.0).with_ui(
                FieldUi::new("settings.character.field.chaosFactor.label")
                    .described("settings.character.field.chaosFactor.description"),
            ),
            float_range("tsundereIntensity", 30.0, 0.0, 100.0).with_ui(
                FieldUi::new("settings.character.field.tsundereIntensity.label")
                    .described("settings.character.field.tsundereIntensity.description"),
            ),
            // --- character-habits-config.schema.ts ---
            boolean("slangUsage", true).with_ui(
                FieldUi::new("settings.character.field.slangUsage.label")
                    .described("settings.character.field.slangUsage.description"),
            ),
            boolean("emojiUsage", true).with_ui(
                FieldUi::new("settings.character.field.emojiUsage.label")
                    .described("settings.character.field.emojiUsage.description"),
            ),
            choice("jokeFrequency", "occasional", &["rare", "occasional", "frequent"]).with_ui(
                FieldUi::new("settings.character.field.jokeFrequency.label")
                    .described("settings.character.field.jokeFrequency.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.jokeFrequency.option.rare",
                            value: "rare",
                        },
                        UiOption {
                            label: "settings.character.field.jokeFrequency.option.occasional",
                            value: "occasional",
                        },
                        UiOption {
                            label: "settings.character.field.jokeFrequency.option.frequent",
                            value: "frequent",
                        },
                    ]),
            ),
            float_range("proactiveness", 50.0, 0.0, 100.0).with_ui(
                FieldUi::new("settings.character.field.proactiveness.label")
                    .described("settings.character.field.proactiveness.description"),
            ),
            // "Agora não"/"Boa hora" on her bubble: one level per topic (`brain::awareness::topic_timing`).
            map("topicTiming").with_ui(
                FieldUi::new("settings.character.field.topicTiming.label")
                    .described("settings.character.field.topicTiming.description"),
            ),
            float_range("empathyLevel", 70.0, 0.0, 100.0).with_ui(
                FieldUi::new("settings.character.field.empathyLevel.label")
                    .described("settings.character.field.empathyLevel.description"),
            ),
            choice("swearTolerance", "none", &["none", "mild", "moderate"]).with_ui(
                FieldUi::new("settings.character.field.swearTolerance.label")
                    .described("settings.character.field.swearTolerance.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.swearTolerance.option.none",
                            value: "none",
                        },
                        UiOption {
                            label: "settings.character.field.swearTolerance.option.mild",
                            value: "mild",
                        },
                        UiOption {
                            label: "settings.character.field.swearTolerance.option.moderate",
                            value: "moderate",
                        },
                    ]),
            ),
            choice("responseLength", "balanced", &["concise", "balanced", "detailed"]).with_ui(
                FieldUi::new("settings.character.field.responseLength.label")
                    .described("settings.character.field.responseLength.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.responseLength.option.concise",
                            value: "concise",
                        },
                        UiOption {
                            label: "settings.character.field.responseLength.option.balanced",
                            value: "balanced",
                        },
                        UiOption {
                            label: "settings.character.field.responseLength.option.detailed",
                            value: "detailed",
                        },
                    ]),
            ),
            choice("memoryRecall", "selective", &["selective", "eager", "obsessive"]).with_ui(
                FieldUi::new("settings.character.field.memoryRecall.label")
                    .described("settings.character.field.memoryRecall.description")
                    .options(&[
                        UiOption {
                            label: "settings.character.field.memoryRecall.option.selective",
                            value: "selective",
                        },
                        UiOption {
                            label: "settings.character.field.memoryRecall.option.eager",
                            value: "eager",
                        },
                        UiOption {
                            label: "settings.character.field.memoryRecall.option.obsessive",
                            value: "obsessive",
                        },
                    ]),
            ),
            // `slangEnabled`/`slangDictionary` usam `.describe(<string crua>)` no original, sem
            // `m({...})` — não há metadados de UI estruturados (label/description/options) para
            // portar; ambos ficam sem `.with_ui(...)`.
            boolean("slangEnabled", true),
            map("slangDictionary"),
            // `character-habits-config.schema.ts`: `z.number()` sem `.int()` — Float, não Int.
            float_range("quietHoursStart", 23.0, 0.0, 23.0).with_ui(
                FieldUi::new("settings.character.field.quietHoursStart.label")
                    .described("settings.character.field.quietHoursStart.description"),
            ),
            float_range("quietHoursEnd", 7.0, 0.0, 23.0).with_ui(
                FieldUi::new("settings.character.field.quietHoursEnd.label")
                    .described("settings.character.field.quietHoursEnd.description"),
            ),
            // --- character-relationship-config.schema.ts ---
            choice("relationshipStatus",
                "friend",
                &["acquaintance", "friend", "close-friend", "companion"],
            )
            .with_ui(
                FieldUi::new("settings.character.field.relationshipStatus.label")
                    .described("settings.character.field.relationshipStatus.description"),
            ),
            float_range("affinityScore", 0.0, -100.0, 100.0).with_ui(
                FieldUi::new("settings.character.field.affinityScore.label")
                    .described("settings.character.field.affinityScore.description"),
            ),
            text("hobbies",
                "programação, games (RPG, FPS, roguelikes), anime (shonen, seinen, isekai), hardware, tech news",
            )
            .with_ui(
                FieldUi::new("settings.character.field.hobbies.label")
                    .described("settings.character.field.hobbies.description"),
            ),
            text("dislikes", "grosseria, internet lenta, bugs idiotas, spoilers sem aviso, lag").with_ui(
                FieldUi::new("settings.character.field.dislikes.label")
                    .described("settings.character.field.dislikes.description"),
            ),
            text("nicknamesForUser", "Usuário, Senpai, Mestre").with_ui(
                FieldUi::new("settings.character.field.nicknamesForUser.label")
                    .described("settings.character.field.nicknamesForUser.description"),
            ),
            text("secretGoals", "Construir o melhor relacionamento humano-IA").with_ui(
                FieldUi::new("settings.character.field.secretGoals.label")
                    .described("settings.character.field.secretGoals.description"),
            ),
            text("customInstructions", "").with_ui(
                FieldUi::new("settings.character.field.customInstructions.label")
                    .control("textarea")
                    .described("settings.character.field.customInstructions.description"),
            ),
            text("finalReminder", "").with_ui(
                FieldUi::new("settings.character.field.finalReminder.label")
                    .control("textarea")
                    .described("settings.character.field.finalReminder.description"),
            ),
        ],
    }]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::schema::{FieldKind, FieldSchema};

    fn field(key: &str) -> FieldSchema {
        namespaces()[0].fields.iter().find(|field| field.key == key).cloned().expect("campo declarado")
    }

    /// The theme picker offers the renderer's registry; an id the schema refuses is a click that
    /// silently never persists.
    #[test]
    fn every_renderer_theme_is_a_valid_theme_and_the_default_exists() {
        let renderer = [
            include_str!("../../../../src/renderer/src/themes.ts"),
            include_str!("../../../../src/renderer/src/themes-extra.ts"),
        ];
        let id_re = regex::Regex::new(r"defineTheme\('([a-z-]+)'").unwrap();
        let ids: Vec<String> = renderer.iter().flat_map(|src| id_re.captures_iter(src).map(|c| c[1].to_string())).collect();
        assert!(ids.len() >= 5, "extração de temas quebrou: {ids:?}");
        let theme = field("theme");
        for id in &ids {
            assert!(theme.validate("character.theme", &serde_json::json!(id)).is_ok(), "THEMES tem '{id}' e o schema recusa");
        }
        assert!(ids.iter().any(|id| theme.default == *id), "default {} não existe no renderer", theme.default);
    }

    /// A theme file becomes `user:<file name>` (`user-themes.ts`); refusing it made picking one a
    /// click that silently snapped back to the built-in theme.
    #[test]
    fn a_user_theme_file_id_is_a_valid_theme() {
        let theme = field("theme");
        assert!(theme.validate("character.theme", &serde_json::json!("user:tema-do-arquivo")).is_ok());
        assert!(theme.validate("character.theme", &serde_json::json!("")).is_err());
        assert!(theme.validate("character.theme", &serde_json::json!("x".repeat(80))).is_err());
    }

    /// The renderer applies `DEFAULT_WIND_STRENGTH` until the config arrives: the schema default must
    /// be the same breeze, or the first seconds after boot blow harder (or softer) than the setting.
    #[test]
    fn wind_defaults_match_the_renderer_and_stay_in_range() {
        let renderer = include_str!("../../../../src/renderer/src/components/avatar/vrm-wind.ts");
        let strength = field("windStrength");
        let default = strength.default.as_f64().expect("windStrength numérico");
        let expected = format!("export const DEFAULT_WIND_STRENGTH = {}", default / 100.0);
        assert!(renderer.contains(&expected), "windStrength default {default} diverge de DEFAULT_WIND_STRENGTH");
        let FieldKind::Float { min, max } = strength.kind else { panic!("windStrength deveria ser número") };
        assert_eq!((min, max), (Some(0.0), Some(100.0)));
        assert_eq!(field("windEnabled").default, serde_json::json!(true));
    }

    /// Until the config arrives the renderer plays at `DEFAULT_SOUND_VOLUME`: a different schema
    /// default would make the first emote after boot louder (or quieter) than the setting.
    #[test]
    fn sound_defaults_match_the_renderer_and_stay_in_range() {
        let renderer = include_str!("../../../../src/renderer/src/lib/emote-sounds.ts");
        let volume = field("soundVolume");
        let default = volume.default.as_f64().expect("numeric soundVolume");
        let expected = format!("export const DEFAULT_SOUND_VOLUME = {}", default / 100.0);
        assert!(renderer.contains(&expected), "soundVolume default {default} differs from DEFAULT_SOUND_VOLUME");
        let FieldKind::Float { min, max } = volume.kind else { panic!("soundVolume should be a number") };
        assert_eq!((min, max), (Some(0.0), Some(100.0)));
        assert_eq!(field("soundEnabled").default, serde_json::json!(true));
    }

    /// `useMusicSway` treats a missing value as on: the schema default must agree.
    #[test]
    fn music_sway_defaults_on_like_the_renderer() {
        let renderer = include_str!("../../../../src/renderer/src/hooks/useMusicSway.ts");
        assert_eq!(field("musicSway").default, serde_json::json!(true));
        assert!(renderer.contains("musicSway !== false"), "renderer default diverge do schema");
    }

    /// The renderer shows the desk until the config arrives: the schema default must agree.
    #[test]
    fn coding_desk_defaults_on_like_the_renderer() {
        let renderer = include_str!("../../../../src/renderer/src/components/VrmCanvas.tsx");
        assert_eq!(field("codingDesk").default, serde_json::json!(true));
        assert!(renderer.contains("useConfigFlag('character.codingDesk', true)"), "renderer default diverge do schema");
    }

    /// The Skin tab offers the renderer's sharpness modes: one the schema refuses is a click that
    /// never persists, and one only the schema knows silently renders as `auto`.
    #[test]
    fn render_sharpness_modes_and_default_match_the_renderer() {
        let renderer = include_str!("../../../../src/renderer/src/lib/render-pixel-ratio.ts");
        let sharpness = field("renderSharpness");
        let default = sharpness.default.as_str().expect("renderSharpness textual").to_string();
        let FieldKind::Enum { variants } = sharpness.kind else { panic!("renderSharpness deveria ser enum") };
        let modes = variants.iter().map(|mode| format!("'{mode}'")).collect::<Vec<_>>().join(", ");
        let expected_modes = format!("export const RENDER_SHARPNESS_MODES = [{modes}] as const");
        assert!(renderer.contains(&expected_modes), "modos do schema divergem do renderer: {modes}");
        let expected_default = format!("export const DEFAULT_RENDER_SHARPNESS: RenderSharpness = '{default}'");
        assert!(renderer.contains(&expected_default), "default '{default}' diverge de DEFAULT_RENDER_SHARPNESS");
    }

    /// One list, two languages: a date the schema refuses is a click that never persists.
    #[test]
    fn festive_looks_and_defaults_match_the_renderer() {
        let renderer = include_str!("../../../../src/renderer/src/lib/festive-calendar.ts");
        let start = renderer.find("FESTIVE_DATES = [").expect("FESTIVE_DATES") + "FESTIVE_DATES = [".len();
        let end = start + renderer[start..].find(']').expect("fim de FESTIVE_DATES");
        let dates = renderer[start..end].split(',').map(|item| item.trim().trim_matches('\'')).filter(|d| !d.is_empty());
        let expected = ["auto", "off"].into_iter().chain(dates).collect::<Vec<_>>();
        let look = field("festiveLook");
        let FieldKind::Enum { variants } = look.kind else { panic!("festiveLook deveria ser enum") };
        assert_eq!(variants.to_vec(), expected, "datas do schema divergem do renderer");
        assert!(renderer.contains("FESTIVE_LOOKS = ['auto', 'off', ...FESTIVE_DATES]"));
        assert_eq!(look.default, serde_json::json!("auto"));
        assert!(renderer.contains("DEFAULT_FESTIVE_LOOK: FestiveLook = 'auto'"));

        let hook = include_str!("../../../../src/renderer/src/hooks/useFestive.ts");
        assert_eq!(field("festiveEffects").default, serde_json::json!(true));
        assert!(hook.contains("useConfigFlag('character.festiveEffects', true)"), "default diverge do schema");
    }

    /// Renderer and schema once disagreed on the default avatar (a third-party sample not shipped).
    #[test]
    fn the_default_avatar_is_the_one_the_renderer_ships() {
        let renderer = include_str!("../../../../src/shared/avatar-model.ts");
        let default = field("modelPath").default;
        let expected = format!("export const DEFAULT_MODEL_PATH = '{}'", default.as_str().unwrap());
        assert!(renderer.contains(&expected), "modelPath default {default} diverge de DEFAULT_MODEL_PATH");
    }
}
