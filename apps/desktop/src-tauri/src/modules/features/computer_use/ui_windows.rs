//! UI Automation (crate `uiautomation`). The whole window is read in ONE cached request: the crate's
//! own matcher walks element by element across processes and stops at depth 7, which is slow and
//! never reaches the buttons of a browser page.

use serde_json::Value;
use uiautomation::patterns::UIInvokePattern;
use uiautomation::types::{ControlType, TreeScope, UIProperty};
use uiautomation::{UIAutomation, UIElement};

use super::super::element_match::{Bounds, Candidate};
use super::super::window_focus::Target;
use super::tree::{Node, Press};

pub(super) type Element = UIElement;

const UIA_E_TIMEOUT: i32 = 0x8013_1505_u32 as i32;

const CACHED: [UIProperty; 8] = [
    UIProperty::Name, UIProperty::AutomationId, UIProperty::ControlType, UIProperty::IsEnabled, UIProperty::IsOffscreen,
    UIProperty::BoundingRectangle, UIProperty::IsPassword, UIProperty::ValueValue,
];

/// What a control declares it accepts. Asked of the control itself, not guessed from its type.
const ACTIVATIONS: [UIProperty; 5] = [
    UIProperty::IsInvokePatternAvailable, UIProperty::IsTogglePatternAvailable, UIProperty::IsSelectionItemPatternAvailable,
    UIProperty::IsExpandCollapsePatternAvailable, UIProperty::IsValuePatternAvailable,
];

fn role_of(control_type: ControlType) -> Option<&'static str> {
    Some(match control_type {
        ControlType::Button => "button",
        ControlType::CheckBox => "checkbox",
        ControlType::ComboBox => "combobox",
        ControlType::Edit => "edit",
        ControlType::Text => "text",
        ControlType::Hyperlink => "hyperlink",
        ControlType::Image => "image",
        ControlType::ListItem => "listitem",
        ControlType::List => "list",
        ControlType::Menu => "menu",
        ControlType::MenuBar => "menubar",
        ControlType::MenuItem => "menuitem",
        ControlType::RadioButton => "radiobutton",
        ControlType::SplitButton => "splitbutton",
        ControlType::DataItem => "dataitem",
        ControlType::Slider => "slider",
        ControlType::Spinner => "spinner",
        ControlType::Tab => "tab",
        ControlType::TabItem => "tabitem",
        ControlType::Tree => "tree",
        ControlType::TreeItem => "treeitem",
        ControlType::Window => "window",
        ControlType::Pane => "pane",
        ControlType::Group => "group",
        ControlType::Table => "table",
        ControlType::ToolBar => "toolbar",
        _ => return None,
    })
}

fn declares(element: &UIElement, property: UIProperty) -> bool {
    element.get_cached_property_value(property).and_then(|value| TryInto::<bool>::try_into(value)).unwrap_or(false)
}

fn on_screen_bounds(element: &UIElement) -> Option<Bounds> {
    let rect = element.get_cached_bounding_rectangle().ok()?;
    let bounds = Bounds { left: rect.get_left(), top: rect.get_top(), right: rect.get_right(), bottom: rect.get_bottom() };
    let empty = bounds.right <= bounds.left || bounds.bottom <= bounds.top;
    (!empty && !element.is_cached_offscreen().unwrap_or(false)).then_some(bounds)
}

/// The "value" of a link is its address, which says nothing about the screen.
fn value_of(element: &UIElement) -> String {
    if declares(element, UIProperty::IsPassword) || element.get_cached_control_type().is_ok_and(|kind| kind == ControlType::Hyperlink) {
        return String::new();
    }
    element.get_cached_property_value(UIProperty::ValueValue).and_then(|value| value.get_string()).unwrap_or_default()
}

fn read_element(element: UIElement) -> (Node, Candidate) {
    let candidate = Candidate {
        name: element.get_cached_name().unwrap_or_default(),
        clickable: ACTIVATIONS.into_iter().any(|property| declares(&element, property)),
        bounds: on_screen_bounds(&element),
    };
    let node = Node {
        id: element.get_cached_automation_id().unwrap_or_default(),
        enabled: element.is_cached_enabled().unwrap_or(true),
        role: element.get_cached_control_type().ok().and_then(role_of).unwrap_or_default(),
        value: value_of(&element),
        element,
    };
    (node, candidate)
}

pub(super) fn read(target: &Target) -> Result<Vec<(Node, Candidate)>, Value> {
    let elements = || -> uiautomation::Result<Vec<UIElement>> {
        let automation = UIAutomation::new()?;
        let root = automation.element_from_handle(target.handle.into())?;
        let cache = automation.create_cache_request()?;
        for property in CACHED.into_iter().chain(ACTIVATIONS) {
            cache.add_property(property)?;
        }
        root.find_all_build_cache(TreeScope::Descendants, &automation.create_true_condition()?, &cache)
    };
    let elements = elements().map_err(|error| super::error_result(error, "internal"))?;
    Ok(elements.into_iter().map(read_element).collect())
}

pub(super) fn activate(element: &Element) -> Press {
    let Ok(pattern) = element.get_pattern::<UIInvokePattern>() else { return Press::NotOffered };
    match pattern.invoke() {
        Ok(()) => Press::Done,
        Err(error) if error.code() == UIA_E_TIMEOUT => Press::Unconfirmed,
        Err(_) => Press::NotOffered,
    }
}

pub(super) fn focus(element: &Element) {
    let _ = element.set_focus();
}

pub(super) fn click_point(_target: &Target, element: &Element, _bounds: Option<Bounds>) -> Option<(i32, i32)> {
    element.get_click_point().ok().map(|point| (point.get_x(), point.get_y()))
}

pub fn focused_element_is_password() -> Option<bool> {
    UIAutomation::new().ok()?.get_focused_element().ok()?.is_password().ok()
}
