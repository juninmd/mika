use super::*;

fn parse(bytes: &[u8]) -> Result<Value, String> {
    parse_card(bytes, Some("Bia".into()))
}

fn png_with(keyword: &[u8], payload: &[u8]) -> Vec<u8> {
    let mut out = PNG_SIGNATURE.to_vec();
    let mut body = keyword.to_vec();
    body.push(0);
    body.extend_from_slice(payload);
    out.extend_from_slice(&(body.len() as u32).to_be_bytes());
    out.extend_from_slice(b"tEXt");
    out.extend_from_slice(&body);
    out.extend_from_slice(&[0, 0, 0, 0]);
    out.extend_from_slice(&[0, 0, 0, 0]);
    out.extend_from_slice(b"IEND");
    out.extend_from_slice(&[0, 0, 0, 0]);
    out
}

fn encode(json: &str) -> Vec<u8> {
    base64::engine::general_purpose::STANDARD.encode(json).into_bytes()
}

#[test]
fn v2_png_card_maps_persona_and_first_message() {
    let card = r#"{"spec":"chara_card_v2","data":{"name":"Capitã Exemplo","description":"Direta.","personality":"Brincalhona.","first_mes":"Pronta?","tags":["jogos"]}}"#;
    let got = parse(&png_with(b"chara", &encode(card))).unwrap();
    assert_eq!(got["name"], "Capitã Exemplo");
    assert_eq!(got["persona"], "Direta.\n\nBrincalhona.");
    assert_eq!(got["greetings"], json!(["Pronta?"]));
    assert_eq!(got["tags"][0], "jogos");
}

#[test]
fn v3_chunk_wins_over_v2_when_both_exist() {
    let mut png = png_with(b"chara", &encode(r#"{"data":{"name":"Antigo"}}"#));
    let v3 = png_with(b"ccv3", &encode(r#"{"data":{"name":"Novo"}}"#));
    png.truncate(png.len() - 12);
    png.extend_from_slice(&v3[PNG_SIGNATURE.len()..]);
    assert_eq!(parse(&png).unwrap()["name"], "Novo");
}

#[test]
fn v1_json_reads_fields_from_the_root() {
    let got = parse(br#"{"name":"Ana","description":"Calma."}"#).unwrap();
    assert_eq!(got["name"], "Ana");
    assert_eq!(got["persona"], "Calma.");
}

#[test]
fn card_without_name_is_rejected() {
    assert!(parse(br#"{"data":{"description":"x"}}"#).is_err());
}

#[test]
fn png_without_card_chunk_is_rejected() {
    assert!(parse(&png_with(b"Software", b"gimp")).unwrap_err().contains("não tem dados"));
}

#[test]
fn truncated_png_does_not_panic() {
    let mut png = png_with(b"chara", &encode(r#"{"name":"A"}"#));
    png.truncate(png.len() - 20);
    assert!(parse(&png).is_err());
}

#[test]
fn fields_are_capped_and_stripped_of_controls() {
    let long = "a".repeat(MAX_FIELD_CHARS * 2);
    let card = format!(r#"{{"name":"Ana\u0007","description":"{long}"}}"#);
    let got = parse(card.as_bytes()).unwrap();
    assert_eq!(got["name"], "Ana");
    assert_eq!(got["persona"].as_str().unwrap().chars().count(), MAX_FIELD_CHARS);
    assert_eq!(got["cut"], json!(["description"]), "the preview has to say what was lost");
}

/// What the importer used to lose: the names stayed as blanks and half of the card was dropped.
#[test]
fn the_whole_card_arrives_with_the_names_filled() {
    let card = json!({ "spec": "chara_card_v3", "data": {
        "name": "Áurea, a Exilada", "nickname": "Áurea",
        "description": "{{char}} protege {{user}}.", "scenario": "No bar.",
        "first_mes": "Oi, {{user}}.", "alternate_greetings": ["Você de novo, {{user}}?", "Oi, {{user}}."],
        "mes_example": "<START>\n{{user}}: oi\n{{char}}: hm.",
        "system_prompt": "{{original}}\nFale pouco.", "post_history_instructions": "{{char}} nunca pede desculpa.",
        "creator_notes": "Feita à mão.",
        "character_book": { "entries": [{ "keys": ["reino"], "content": "{{char}} perdeu o reino.", "enabled": true }, { "keys": [], "content": "" }] },
    }});
    let got = parse(&serde_json::to_vec(&card).unwrap()).unwrap();
    assert_eq!(got["name"], "Áurea");
    assert_eq!(got["persona"], "Áurea protege Bia.\n\nNo bar.");
    assert_eq!(got["greetings"], json!(["Oi, Bia.", "Você de novo, Bia?"]));
    assert_eq!(got["examples"], "Bia: oi\nÁurea: hm.");
    assert_eq!(got["systemPrompt"], "Fale pouco.");
    assert_eq!(got["finalReminder"], "Áurea nunca pede desculpa.");
    assert_eq!(got["creatorNotes"], "Feita à mão.");
    assert_eq!(got["notes"][0]["content"], "Áurea perdeu o reino.");
    assert_eq!((got["skippedNotes"].clone(), got["cut"].clone(), got["needsUserName"].clone()), (json!(1), json!([]), json!(false)));
}

#[test]
fn a_card_that_names_a_user_nobody_named_says_so() {
    let card = br#"{"name":"Ana","description":"Amiga de {{user}}."}"#;
    let got = parse_card(card, None).unwrap();
    assert_eq!((got["persona"].as_str(), got["needsUserName"].as_bool()), (Some("Amiga de {{user}}."), Some(true)));
    assert_eq!(parse_card(br#"{"name":"Ana"}"#, None).unwrap()["needsUserName"], false);
}

#[test]
fn a_charx_archive_is_read_and_a_broken_one_is_refused() {
    let zipped = |file: &str| {
        let mut writer = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        writer.start_file(file, zip::write::SimpleFileOptions::default()).unwrap();
        std::io::Write::write_all(&mut writer, b"\xef\xbb\xbf{\"data\":{\"name\":\"Ana\"}}").unwrap();
        writer.finish().unwrap().into_inner()
    };
    assert_eq!(parse(&zipped("card.json")).unwrap()["name"], "Ana");
    assert!(parse(&zipped("outra.json")).is_err());
    assert!(parse(b"PK\x03\x04lixo").is_err());
}
