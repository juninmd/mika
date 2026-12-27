//! The little of the macOS Accessibility API that `computer` needs: asking an element for its
//! attributes and telling it to act. Everything here needs the user to have allowed Mika in
//! System Settings > Privacy & Security > Accessibility; [`allowed`] says so by name.

use std::ptr::NonNull;
use std::sync::Once;

use objc2_application_services::{AXCopyMultipleAttributeOptions, kAXTrustedCheckOptionPrompt, AXError, AXIsProcessTrusted, AXIsProcessTrustedWithOptions, AXUIElement, AXValue, AXValueType};
use objc2_core_foundation::{CFArray, CFBoolean, CFDictionary, CFNumber, CFRetained, CFString, CFType, CGPoint, CGSize, ConcreteType};
use serde_json::{json, Value};

/// An app that does not answer must not hold Mika.
const ANSWER_TIMEOUT_SECONDS: f32 = 1.5;

/// The first refusal also opens the system's own request, which takes the user to the right screen.
pub fn allowed() -> Result<(), Value> {
    static ASKED: Once = Once::new();
    // SAFETY: plain queries about this process.
    if unsafe { AXIsProcessTrusted() } {
        return Ok(());
    }
    ASKED.call_once(|| {
        // SAFETY: the dictionary holds the one key this call documents, with the boolean it asks for.
        unsafe {
            let options = CFDictionary::<CFString, CFBoolean>::from_slices(&[kAXTrustedCheckOptionPrompt], &[CFBoolean::new(true)]);
            AXIsProcessTrustedWithOptions(Some(options.as_opaque()));
        }
    });
    Err(json!({
        "success": false, "errorCode": "permission_denied",
        "error": "macOS has not allowed Mika to control other apps: the user has to turn her on in System Settings > Privacy & Security > Accessibility",
    }))
}

/// What the app said to a request to act.
#[derive(Clone, Copy, PartialEq)]
pub enum Reply {
    Done,
    /// It did not answer in time, which is what a button that runs a dialog does.
    Silent,
    Refused,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Element(CFRetained<AXUIElement>);

/// Attributes read together, in one request to the app.
pub struct Attributes(Vec<CFRetained<CFType>>);

impl Attributes {
    fn at<T: ConcreteType>(&self, index: usize) -> Option<&T> {
        self.0.get(index)?.downcast_ref::<T>()
    }

    pub fn text(&self, index: usize) -> String {
        if let Some(number) = self.at::<CFNumber>(index) {
            return number.as_f64().map(|number| number.to_string()).unwrap_or_default();
        }
        self.at::<CFString>(index).map(CFString::to_string).unwrap_or_default()
    }

    pub fn flag(&self, index: usize) -> Option<bool> {
        self.at::<CFBoolean>(index).map(CFBoolean::as_bool)
    }

    pub fn point(&self, index: usize) -> Option<CGPoint> {
        unpack(self.at(index)?, AXValueType::CGPoint)
    }

    pub fn size(&self, index: usize) -> Option<CGSize> {
        unpack(self.at(index)?, AXValueType::CGSize)
    }

    pub fn elements(&self, index: usize) -> Vec<Element> {
        self.at::<CFArray>(index).map(elements_of).unwrap_or_default()
    }
}

fn unpack<T: Default>(value: &AXValue, kind: AXValueType) -> Option<T> {
    let mut out = T::default();
    // SAFETY: `AXValueGetValue` checks `kind` against the value and only then writes that struct.
    unsafe { value.value(kind, NonNull::from(&mut out).cast()) }.then_some(out)
}

fn elements_of(array: &CFArray) -> Vec<Element> {
    // SAFETY: every item of a CFArray that the Accessibility API returns is a CF object.
    let items = unsafe { array.cast_unchecked::<CFType>() };
    items.iter().filter_map(|item| item.downcast::<AXUIElement>().ok()).map(Element).collect()
}

/// Takes over a value the API returned with +1 retain count (the "Copy" rule).
fn owned<T: objc2_core_foundation::Type>(error: AXError, value: *const T) -> Option<CFRetained<T>> {
    let value = NonNull::new(value.cast_mut()).filter(|_| error == AXError::Success)?;
    // SAFETY: a "Copy" function that succeeded gives its caller one reference.
    Some(unsafe { CFRetained::from_raw(value) })
}

/// Set here, the time limit holds for every element this process asks about.
fn system_wide() -> CFRetained<AXUIElement> {
    // SAFETY: no arguments.
    let element = unsafe { AXUIElement::new_system_wide() };
    static LIMITED: Once = Once::new();
    // SAFETY: plain setter.
    LIMITED.call_once(|| unsafe {
        element.set_messaging_timeout(ANSWER_TIMEOUT_SECONDS);
    });
    element
}

impl Element {
    pub fn app(pid: u32) -> Self {
        system_wide();
        // SAFETY: any pid is accepted; one that is gone only makes the questions fail.
        Self(unsafe { AXUIElement::new_application(pid as i32) })
    }

    /// The element drawn at a point, whatever the app.
    pub fn at_point(x: i32, y: i32) -> Option<Self> {
        let mut found: *const AXUIElement = std::ptr::null();
        // SAFETY: `found` outlives the call.
        let error = unsafe { system_wide().copy_element_at_position(x as f32, y as f32, NonNull::from(&mut found)) };
        owned(error, found).map(Self)
    }

    pub fn focused() -> Option<Self> {
        Self(system_wide()).element("AXFocusedUIElement")
    }

    fn attribute<T: ConcreteType>(&self, name: &str) -> Option<CFRetained<T>> {
        let mut value: *const CFType = std::ptr::null();
        // SAFETY: `value` outlives the call.
        let error = unsafe { self.0.copy_attribute_value(&CFString::from_str(name), NonNull::from(&mut value)) };
        owned(error, value)?.downcast::<T>().ok()
    }

    pub fn text(&self, name: &str) -> String {
        self.attribute::<CFString>(name).map(|text| text.to_string()).unwrap_or_default()
    }

    pub fn flag(&self, name: &str) -> bool {
        self.attribute::<CFBoolean>(name).is_some_and(|flag| flag.as_bool())
    }

    pub fn element(&self, name: &str) -> Option<Self> {
        self.attribute::<AXUIElement>(name).map(Self)
    }

    pub fn elements(&self, name: &str) -> Vec<Self> {
        self.attribute::<CFArray>(name).map(|array| elements_of(&array)).unwrap_or_default()
    }

    /// Several attributes at once; the ones the element lacks read as empty.
    pub fn attributes(&self, names: &CFArray) -> Attributes {
        let mut values: *const CFArray = std::ptr::null();
        // SAFETY: `names` holds only strings (`attribute_names`) and `values` outlives the call.
        let error = unsafe { self.0.copy_multiple_attribute_values(names, AXCopyMultipleAttributeOptions(0), NonNull::from(&mut values)) };
        // SAFETY: as in `elements_of`.
        Attributes(owned(error, values).map(|values| unsafe { values.cast_unchecked::<CFType>() }.to_vec()).unwrap_or_default())
    }

    pub fn actions(&self) -> Vec<String> {
        let mut names: *const CFArray = std::ptr::null();
        // SAFETY: `names` outlives the call.
        let error = unsafe { self.0.copy_action_names(NonNull::from(&mut names)) };
        let Some(names) = owned(error, names) else { return Vec::new() };
        // SAFETY: as in `elements_of`.
        unsafe { names.cast_unchecked::<CFType>() }.iter().filter_map(|name| name.downcast::<CFString>().ok()).map(|name| name.to_string()).collect()
    }

    pub fn perform(&self, action: &str) -> Reply {
        // SAFETY: a plain request to the app.
        match unsafe { self.0.perform_action(&CFString::from_str(action)) } {
            AXError::Success => Reply::Done,
            AXError::CannotComplete => Reply::Silent,
            _ => Reply::Refused,
        }
    }

    pub fn set_flag(&self, name: &str, value: bool) -> bool {
        // SAFETY: the value is a CF object, as the call asks.
        unsafe { self.0.set_attribute_value(&CFString::from_str(name), CFBoolean::new(value).as_ref()) == AXError::Success }
    }

    pub fn pid(&self) -> Option<u32> {
        let mut pid = 0;
        // SAFETY: `pid` outlives the call.
        let error = unsafe { self.0.pid(NonNull::from(&mut pid)) };
        u32::try_from(pid).ok().filter(|pid| error == AXError::Success && *pid != 0)
    }
}

pub fn attribute_names(names: &[&str]) -> CFRetained<CFArray> {
    let names: Vec<CFRetained<CFString>> = names.iter().map(|name| CFString::from_str(name)).collect();
    let array = CFArray::from_retained_objects(&names);
    // SAFETY: forgetting the type of the items never makes reading them wrong.
    unsafe { CFRetained::cast_unchecked(array) }
}
