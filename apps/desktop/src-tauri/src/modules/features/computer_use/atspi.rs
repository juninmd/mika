//! The little of AT-SPI (the accessibility bus of Linux desktops) that `computer` needs, over the
//! `zbus` that is already in the app: apps, their windows, and what each element says and accepts.
//! Protocol: <https://gitlab.gnome.org/GNOME/at-spi2-core/-/tree/main/xml>.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use futures::future::join_all;
use serde::de::DeserializeOwned;
use serde::Serialize;
use zbus::zvariant::{DynamicType, OwnedObjectPath, OwnedValue, Type};
use zbus::Connection;

use super::window_focus::OpenWindow;

const ROOT: &str = "/org/a11y/atspi/accessible/root";
const ACCESSIBLE: &str = "org.a11y.atspi.Accessible";
const PROPERTIES: &str = "org.freedesktop.DBus.Properties";
/// An app that does not answer (stopped, busy) must not hold the others back.
const CALL_TIMEOUT: Duration = Duration::from_millis(1500);
/// The first question may have to start the accessibility service.
const START_TIMEOUT: Duration = Duration::from_secs(5);
const COORDS_SCREEN: u32 = 0;
const COORDS_WINDOW: u32 = 1;

pub type Error = String;

/// One accessible object: the app on the bus, and the element inside it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Object {
    pub app: String,
    pub path: OwnedObjectPath,
}

/// Bits of `AtspiStateType`.
#[derive(Debug, Clone, Copy, Default)]
pub struct States(u64);

impl States {
    pub const ACTIVE: u32 = 1;
    pub const EDITABLE: u32 = 7;
    pub const ENABLED: u32 = 8;
    pub const FOCUSED: u32 = 12;
    pub const SENSITIVE: u32 = 24;
    pub const SHOWING: u32 = 25;
    pub const VISIBLE: u32 = 30;

    pub fn has(self, state: u32) -> bool {
        self.0 >> state & 1 == 1
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Clone)]
pub struct Bus(Connection);

impl Bus {
    /// Kept between calls; opened again after the bus goes away.
    pub async fn open() -> Result<Self, Error> {
        static BUS: Mutex<Option<Bus>> = Mutex::new(None);
        let known = BUS.lock().unwrap_or_else(|e| e.into_inner()).clone();
        if let Some(bus) = known {
            if bus.children(&registry()).await.is_ok() {
                return Ok(bus);
            }
        }
        let bus = Self::connect().await.map_err(|error| format!("the accessibility service of this desktop did not answer: {error}"))?;
        *BUS.lock().unwrap_or_else(|e| e.into_inner()) = Some(bus.clone());
        Ok(bus)
    }

    async fn connect() -> zbus::Result<Self> {
        const SERVICE: &str = "org.a11y.Bus";
        const PATH: &str = "/org/a11y/bus";
        const STATUS: &str = "org.a11y.Status";
        let session = zbus::connection::Builder::session()?.method_timeout(START_TIMEOUT).build().await?;
        // Qt and the browsers only describe their windows while this is on. Never `ScreenReaderEnabled`:
        // GNOME answers that one by starting Orca, which reads the screen aloud.
        let on = zbus::zvariant::Value::from(true);
        if let Err(error) = session.call_method(Some(SERVICE), PATH, Some(PROPERTIES), "Set", &(STATUS, "IsEnabled", on)).await {
            log::debug!("atspi: {error}");
        }
        let address: String = session.call_method(Some(SERVICE), PATH, Some(SERVICE), "GetAddress", &()).await?.body().deserialize()?;
        let bus = zbus::connection::Builder::address(address.as_str())?.method_timeout(CALL_TIMEOUT).build().await?;
        Ok(Self(bus))
    }

    async fn call<A, R>(&self, object: &Object, interface: &str, method: &str, args: &A) -> Result<R, Error>
    where
        A: Serialize + DynamicType,
        R: DeserializeOwned + Type,
    {
        let reply = self.0.call_method(Some(object.app.as_str()), &object.path, Some(interface), method, args).await;
        reply.and_then(|reply| reply.body().deserialize::<R>()).map_err(|error| error.to_string())
    }

    async fn property<R: TryFrom<OwnedValue>>(&self, object: &Object, interface: &str, name: &str) -> Option<R> {
        self.call::<_, OwnedValue>(object, PROPERTIES, "Get", &(interface, name)).await.ok().and_then(|value| R::try_from(value).ok())
    }

    pub async fn children(&self, object: &Object) -> Result<Vec<Object>, Error> {
        let children: Vec<(String, OwnedObjectPath)> = self.call(object, ACCESSIBLE, "GetChildren", &()).await?;
        Ok(children.into_iter().filter(|(app, path)| !app.is_empty() && !path.as_str().ends_with("/null")).map(|(app, path)| Object { app, path }).collect())
    }

    pub async fn name(&self, object: &Object) -> String {
        self.property(object, ACCESSIBLE, "Name").await.unwrap_or_default()
    }

    pub async fn id(&self, object: &Object) -> String {
        self.property(object, ACCESSIBLE, "AccessibleId").await.unwrap_or_default()
    }

    /// The number: the name of the role changes with the toolkit and the language.
    pub async fn role(&self, object: &Object) -> u32 {
        self.call(object, ACCESSIBLE, "GetRole", &()).await.unwrap_or_default()
    }

    /// Chromium and Electron only build the tree of a window after someone asks for its attributes.
    pub async fn wake(&self, window: &Object) {
        let _: Result<HashMap<String, String>, Error> = self.call(window, ACCESSIBLE, "GetAttributes", &()).await;
    }

    pub async fn states(&self, object: &Object) -> States {
        let words: Vec<u32> = self.call(object, ACCESSIBLE, "GetState", &()).await.unwrap_or_default();
        States(words.iter().take(2).enumerate().fold(0, |all, (index, word)| all | u64::from(*word) << (32 * index)))
    }

    pub async fn actions(&self, object: &Object) -> Vec<String> {
        let actions: Vec<(String, String, String)> = self.call(object, "org.a11y.atspi.Action", "GetActions", &()).await.unwrap_or_default();
        actions.into_iter().map(|(name, _, _)| name).collect()
    }

    pub async fn do_action(&self, object: &Object, index: i32) -> Result<bool, Error> {
        self.call(object, "org.a11y.atspi.Action", "DoAction", &index).await
    }

    pub async fn grab_focus(&self, object: &Object) -> bool {
        self.call(object, "org.a11y.atspi.Component", "GrabFocus", &()).await.unwrap_or(false)
    }

    pub async fn text(&self, object: &Object) -> String {
        const MAX_CHARS: i32 = 400;
        self.call(object, "org.a11y.atspi.Text", "GetText", &(0, MAX_CHARS)).await.unwrap_or_default()
    }

    async fn rect(&self, object: &Object, coords: u32) -> Option<Rect> {
        let (x, y, width, height) = self.call::<_, (i32, i32, i32, i32)>(object, "org.a11y.atspi.Component", "GetExtents", &coords).await.ok()?;
        (width > 0 && height > 0).then_some(Rect { x, y, width, height })
    }

    pub async fn rect_on_screen(&self, object: &Object) -> Option<Rect> {
        self.rect(object, COORDS_SCREEN).await
    }

    pub async fn rect_in_window(&self, object: &Object) -> Option<Rect> {
        self.rect(object, COORDS_WINDOW).await
    }

    async fn pid(&self, app: &str) -> Option<u32> {
        let name = zbus::names::BusName::try_from(app).ok()?;
        zbus::fdo::DBusProxy::new(&self.0).await.ok()?.get_connection_unix_process_id(name).await.ok()
    }

    /// Windows of every app, or only of the ones `pid` owns, the active one first.
    pub async fn windows(&self, pid: Option<u32>) -> Result<Vec<(Object, OpenWindow)>, Error> {
        let apps = self.children(&registry()).await?;
        let mut windows: Vec<(bool, Object, OpenWindow)> = join_all(apps.iter().map(|app| self.windows_of(app, pid))).await.into_iter().flatten().collect();
        windows.sort_by_key(|(active, _, _)| !active);
        Ok(windows.into_iter().map(|(_, object, window)| (object, window)).collect())
    }

    async fn windows_of(&self, app: &Object, wanted: Option<u32>) -> Vec<(bool, Object, OpenWindow)> {
        let pid = self.pid(&app.app).await.unwrap_or(0);
        if wanted.is_some_and(|wanted| wanted != pid) {
            return Vec::new();
        }
        let app_name = self.name(app).await;
        let frames = self.children(app).await.unwrap_or_default();
        join_all(frames.into_iter().map(|frame| async {
            let states = self.states(&frame).await;
            let window = OpenWindow { title: self.name(&frame).await, app: app_name.clone(), pid, on_screen: states.has(States::SHOWING) };
            (states.has(States::ACTIVE), frame, window)
        }))
        .await
    }
}

fn registry() -> Object {
    Object { app: "org.a11y.atspi.Registry".into(), path: OwnedObjectPath::try_from(ROOT).expect("a valid constant path") }
}

/// [`Bus::windows`] for a caller that is not async.
pub fn windows() -> Result<Vec<(Object, OpenWindow)>, Error> {
    zbus::block_on(async { Bus::open().await?.windows(None).await })
}
