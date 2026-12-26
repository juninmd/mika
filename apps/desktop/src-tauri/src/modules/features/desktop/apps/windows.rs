//! The Start menu (`shell:AppsFolder`): desktop programs and Store apps, under the name Windows shows
//! in the user's language.

use std::path::Path;

use windows::core::{Interface, Result, HSTRING};
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::Storage::EnhancedStorage::{PKEY_Link_Arguments, PKEY_Link_TargetParsingPath};
use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED};
use windows::Win32::UI::Shell::{BHID_EnumItems, IEnumShellItems, IShellItem, IShellItem2, SHCreateItemFromParsingName, SIGDN, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING};
use super::start_menu::{names, opens_a_window, plain_command, program_of};
use super::{InstalledApp, OpenWith};

const APPS_FOLDER: &str = "shell:AppsFolder";

/// COM needs its own apartment, and the caller may be an async worker thread.
pub(super) fn system_apps() -> Vec<InstalledApp> {
    std::thread::spawn(|| {
        // SAFETY: paired with `CoUninitialize` on this same thread, after every COM object was dropped.
        let started = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok();
        let apps = read_start_menu(&uninstall_commands());
        if started {
            unsafe { CoUninitialize() };
        }
        apps.unwrap_or_else(|error| {
            log::warn!("desktop: não li os apps do menu Iniciar: {error}");
            Vec::new()
        })
    })
    .join()
    .unwrap_or_default()
}

fn read_start_menu(uninstallers: &[String]) -> Result<Vec<InstalledApp>> {
    // SAFETY: plain COM calls on interfaces owned by this function.
    let items: IEnumShellItems = unsafe {
        let folder: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(APPS_FOLDER), None)?;
        folder.BindToHandler(None, &BHID_EnumItems)?
    };
    let mut apps = Vec::new();
    loop {
        let mut item = [None];
        let mut read = 0;
        // SAFETY: `item` has room for the one element asked for.
        if unsafe { items.Next(&mut item, Some(&mut read)) }.is_err() || read == 0 {
            return Ok(apps);
        }
        apps.extend(item[0].take().and_then(|item| read_item(&item, uninstallers)));
    }
}

fn read_item(item: &IShellItem, uninstallers: &[String]) -> Option<InstalledApp> {
    let shown = name_of(item, SIGDN_NORMALDISPLAY)?;
    let id = name_of(item, SIGDN_PARENTRELATIVEPARSING)?;
    let link: IShellItem2 = item.cast().ok()?;
    // File Explorer and the like point to a folder of the shell (`::{CLSID}`), which runs no program.
    let target = property(&link, &PKEY_Link_TargetParsingPath).filter(|target| !target.starts_with("::"));
    eprintln!("RAW {shown} | {id} | {:?}", property(&link, &PKEY_Link_TargetParsingPath));
    let arguments = property(&link, &PKEY_Link_Arguments);
    if let Some(target) = &target {
        let command = plain_command(&format!("{target} {}", arguments.as_deref().unwrap_or_default()));
        if uninstallers.contains(&command) || !opens_a_window(Path::new(target)) {
            return None;
        }
    }
    let program = program_of(target.as_deref().unwrap_or(&id));
    let names = names(shown, &program, &program_of(&id), arguments.is_some());
    Some(InstalledApp { names, program, open: OpenWith::System(format!("{APPS_FOLDER}\\{id}")) })
}

fn name_of(item: &IShellItem, form: SIGDN) -> Option<String> {
    // SAFETY: the shell allocates the text and the caller frees it.
    unsafe {
        let text = item.GetDisplayName(form).ok()?;
        let name = text.to_string().ok();
        CoTaskMemFree(Some(text.0 as *const _));
        name.filter(|name| !name.is_empty())
    }
}

fn property(item: &IShellItem2, key: &PROPERTYKEY) -> Option<String> {
    // SAFETY: same ownership rule as in `name_of`.
    unsafe {
        let text = item.GetString(key).ok()?;
        let value = text.to_string().ok();
        CoTaskMemFree(Some(text.0 as *const _));
        value.filter(|value| !value.is_empty())
    }
}

/// The commands Windows itself runs to remove each program.
fn uninstall_commands() -> Vec<String> {
    use windows_registry::{CURRENT_USER, LOCAL_MACHINE};
    const KEYS: [&str; 2] = [r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"];
    let mut commands = Vec::new();
    for list in [CURRENT_USER, LOCAL_MACHINE].iter().flat_map(|root| KEYS.iter().filter_map(|key| root.open(key).ok())) {
        for program in list.keys().into_iter().flatten() {
            commands.extend(list.open(&program).and_then(|entry| entry.get_string("UninstallString")).map(|command| plain_command(&command)));
        }
    }
    commands
}
