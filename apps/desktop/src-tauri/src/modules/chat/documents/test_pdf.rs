//! Real PDF files built by hand, for the tests that go through the parser.

pub(super) enum Page<'a> {
    Text(&'a str),
    /// A page that is one grey picture, like a scan.
    Picture,
}

/// One line of 11 pt text per `\n`; accents go as WinAnsi octal escapes.
fn text_stream(text: &str) -> String {
    let escaped = |line: &str| -> String {
        line.chars().map(|c| match c {
            '(' | ')' | '\\' => format!("\\{c}"),
            c if c.is_ascii() => c.to_string(),
            c => format!("\\{:03o}", c as u32),
        }).collect()
    };
    let lines: String = text.lines().map(|line| format!("({}) Tj T*\n", escaped(line))).collect();
    format!("BT /F1 11 Tf 14 TL 50 780 Td\n{lines}ET")
}

fn stream(dictionary: &str, content: &[u8]) -> Vec<u8> {
    let mut object = format!("<< {dictionary} /Length {} >>\nstream\n", content.len()).into_bytes();
    object.extend_from_slice(content);
    object.extend_from_slice(b"\nendstream");
    object
}

pub(super) fn build(pages: &[Page]) -> Vec<u8> {
    let kids: String = (0..pages.len()).map(|n| format!("{} 0 R ", 5 + n * 2)).collect();
    let mut objects = vec![
        b"<< /Type /Catalog /Pages 2 0 R >>".to_vec(),
        format!("<< /Type /Pages /Kids [{kids}] /Count {} >>", pages.len()).into_bytes(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>".to_vec(),
        stream("/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8", &[90, 90, 90, 90]),
    ];
    for (n, page) in pages.iter().enumerate() {
        let content = match page {
            Page::Text(text) => text_stream(text),
            Page::Picture => "q 595 0 0 842 0 0 cm /Im1 Do Q".into(),
        };
        objects.push(format!("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> /XObject << /Im1 4 0 R >> >> /Contents {} 0 R >>", 6 + n * 2).into_bytes());
        objects.push(stream("", content.as_bytes()));
    }
    let mut file = b"%PDF-1.4\n".to_vec();
    let mut places = Vec::new();
    for (n, object) in objects.iter().enumerate() {
        places.push(file.len());
        file.extend(format!("{} 0 obj\n", n + 1).bytes());
        file.extend_from_slice(object);
        file.extend_from_slice(b"\nendobj\n");
    }
    let table: String = places.iter().map(|at| format!("{at:010} 00000 n \n")).collect();
    let size = objects.len() + 1;
    let start = file.len();
    file.extend(format!("xref\n0 {size}\n0000000000 65535 f \n{table}trailer\n<< /Size {size} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF").bytes());
    file
}
