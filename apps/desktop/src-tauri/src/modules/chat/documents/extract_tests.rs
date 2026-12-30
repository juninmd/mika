use super::super::test_pdf::{build, Page};
use super::*;

const LONG_ENOUGH: &str = "Contrato de locação do imóvel na Rua das Acácias, 120.";

fn file(bytes: Vec<u8>) -> PdfFile {
    PdfFile { name: "teste.pdf".into(), source: Source::Bytes(bytes) }
}

#[tokio::test]
async fn every_page_comes_as_its_own_text_with_accents() {
    let read = read(file(build(&[Page::Text(LONG_ENOUGH), Page::Text("Multa por rescisão: três aluguéis,\ncobrada em até 30 dias.")]))).await.ok().unwrap();
    assert_eq!(read.total_pages, 2);
    assert!(read.pages[0].contains(LONG_ENOUGH), "{:?}", read.pages);
    assert!(read.pages[1].contains("Multa por rescisão: três aluguéis"), "{:?}", read.pages);
    assert!(!read.is_scanned() && read.pictures.is_empty());
}

#[tokio::test]
async fn a_scan_brings_a_picture_of_the_first_pages_only() {
    let pages: Vec<Page> = (0..SCANNED_PAGES + 2).map(|_| Page::Picture).collect();
    let read = read(file(build(&pages))).await.ok().unwrap();
    assert!(read.is_scanned());
    assert_eq!((read.total_pages, read.pictures.len()), (SCANNED_PAGES + 2, SCANNED_PAGES));
    let picture = image::load_from_memory(&read.pictures[0]).unwrap().to_luma8();
    assert!(picture.height() > 1_000, "legível para o modelo de visão");
    assert!((80..100).contains(&picture.get_pixel(300, 300).0[0]), "a imagem da página, não uma folha em branco");
}

/// Made with `pypdf`: open password "segredo", AES-256.
#[tokio::test]
async fn a_file_with_a_password_is_named_as_locked_not_as_broken() {
    use base64::Engine as _;
    let locked = base64::engine::general_purpose::STANDARD.decode(include_str!("locked.pdf.b64").trim()).unwrap();
    assert_eq!(read(file(locked)).await.err(), Some(PdfError::Locked));
}

#[tokio::test]
async fn what_is_not_a_pdf_is_an_error_with_the_name_of_the_file() {
    let whole = build(&[Page::Text(LONG_ENOUGH)]);
    for bytes in [Vec::new(), b"isto e um texto qualquer".to_vec(), whole[..40].to_vec()] {
        let error = read(file(bytes)).await.err().unwrap();
        assert_eq!(error, PdfError::Broken);
        assert!(error.message("nota.pdf").contains("nota.pdf"));
    }
}

#[tokio::test]
async fn a_file_that_left_the_disk_is_said_to_be_missing() {
    let gone = PdfFile { name: "sumiu.pdf".into(), source: Source::Path(std::env::temp_dir().join("mika-nao-existe.pdf")) };
    assert_eq!(read(gone).await.err(), Some(PdfError::Missing));
}
