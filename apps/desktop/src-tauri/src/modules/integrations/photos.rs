//! Her photos on the way out: the owner wrote from Telegram or Discord, so that is where the picture has to
//! arrive. Both take a file in a `multipart/form-data` body, which `reqwest` only builds with a feature this
//! crate leaves off.

use tauri::AppHandle;

use crate::modules::features::selfie;

const FILE_NAME: &str = "mika.jpg";

pub(super) struct Form {
    boundary: String,
    body: Vec<u8>,
}

impl Form {
    pub(super) fn new() -> Self {
        Self { boundary: format!("mika-{}", uuid::Uuid::new_v4().simple()), body: Vec::new() }
    }

    fn part(mut self, headers: &str, content: &[u8]) -> Self {
        self.body.extend_from_slice(format!("--{}\r\nContent-Disposition: form-data; {headers}\r\n\r\n", self.boundary).as_bytes());
        self.body.extend_from_slice(content);
        self.body.extend_from_slice(b"\r\n");
        self
    }

    /// `name` is a constant of the caller, never text of a message.
    pub(super) fn field(self, name: &str, value: &str) -> Self {
        self.part(&format!("name=\"{name}\""), value.as_bytes())
    }

    pub(super) fn photo(self, name: &str, jpeg: &[u8]) -> Self {
        self.part(&format!("name=\"{name}\"; filename=\"{FILE_NAME}\"\r\nContent-Type: image/jpeg"), jpeg)
    }

    pub(super) fn on(mut self, request: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        self.body.extend_from_slice(format!("--{}--\r\n", self.boundary).as_bytes());
        request.header("Content-Type", format!("multipart/form-data; boundary={}", self.boundary)).body(self.body)
    }
}

/// The pictures behind the addresses of a reply. One that is gone is left out.
pub(super) fn open(app: &AppHandle, addresses: &[String]) -> Vec<Vec<u8>> {
    let Ok(data) = crate::state::app_data_dir(app) else { return vec![] };
    addresses.iter().filter_map(|address| selfie::read_photo(&data.join(selfie::ALBUM_DIR), address)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_form_closes_and_carries_the_picture_untouched() {
        let jpeg = [0xFF, 0xD8, b'\r', b'\n', 0x00, 0xFF, 0xD9];
        let form = Form::new().field("chat_id", "42").photo("photo", &jpeg);
        let boundary = form.boundary.clone();
        let request = form.on(reqwest::Client::new().post("http://localhost/")).build().unwrap();
        assert_eq!(request.headers()["Content-Type"], format!("multipart/form-data; boundary={boundary}"));

        let body = request.body().and_then(|body| body.as_bytes()).unwrap();
        let expected = [
            format!("--{boundary}\r\nContent-Disposition: form-data; name=\"chat_id\"\r\n\r\n42\r\n").as_bytes(),
            format!("--{boundary}\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"mika.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n").as_bytes(),
            &jpeg,
            format!("\r\n--{boundary}--\r\n").as_bytes(),
        ]
        .concat();
        assert_eq!(body, expected);
    }
}
