//! The approvals no app callback, page or message can give (Fable 5.2's security review): the core's own card, a top-level window of Windows'
//! own that shows the tool, its exact inputs and the agent's self-declared, unverified name; and Windows Hello, asked by the core itself through
//! UserConsentVerifier, whose secure prompt nothing else on the desktop can press. Hello counts only when Windows says Verified (a PIN counts);
//! anything else, Hello missing included, is a no. Away from Windows neither exists, so both fail closed.

/// The core's own yes card: true only when the person pressed its yes.
pub fn card(app: &str, tool: &str, what: &str, inputs: &str, by: &str, strong: bool) -> bool {
    let body = format!(
        "An agent wants {app} to do this:\n\n{what}\n(tool: {tool})\n\nWith exactly:\n{inputs}\n\nAsked by: {by}{}",
        if strong { "\n\nWindows Hello comes next." } else { "" }
    );
    sys::card(&format!("AppDoor · {app}: allow an agent?"), &body)
}
/// Windows Hello, asked by the core: true only for Verified.
pub fn hello(message: &str) -> bool {
    #[cfg(test)]
    if let Some(v) = test_hello::get() { return v; }
    sys::hello(message)
}

/// Takes the card off the screen, as a no: what it asks about was stopped.
pub fn dismiss() { sys::dismiss(); }

#[cfg(windows)]
mod sys {
    use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
    use windows::{core::HSTRING, Foundation::IAsyncOperation, Security::Credentials::UI::{UserConsentVerificationResult, UserConsentVerifier, UserConsentVerifierAvailability}, Win32::{Foundation::{BOOL, HWND, LPARAM, WPARAM}, System::Threading::GetCurrentThreadId, System::WinRT::IUserConsentVerifierInterop, UI::WindowsAndMessaging::{EnumThreadWindows, GetForegroundWindow, MessageBoxW, PostMessageW, IDNO, IDYES, MB_DEFBUTTON2, MB_ICONWARNING, MB_SETFOREGROUND, MB_TOPMOST, MB_YESNO, WM_COMMAND}}};
    pub fn card(title: &str, body: &str) -> bool {
        CARD.store(unsafe { GetCurrentThreadId() }, SeqCst);
        /* (No is the default button: a stray Enter never says yes) */
        let yes = unsafe { MessageBoxW(None, &HSTRING::from(body), &HSTRING::from(title), MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2 | MB_TOPMOST | MB_SETFOREGROUND) == IDYES };
        CARD.store(0, SeqCst);
        yes
    }
    /* the thread whose card is on the screen; 0 for none */
    static CARD: AtomicU32 = AtomicU32::new(0);
    unsafe extern "system" fn say_no(w: HWND, _: LPARAM) -> BOOL { let _ = PostMessageW(w, WM_COMMAND, WPARAM(IDNO.0 as usize), LPARAM(0)); BOOL(1) }
    pub fn dismiss() { let t = CARD.load(SeqCst); if t != 0 { let _ = unsafe { EnumThreadWindows(t, Some(say_no), LPARAM(0)) }; } }
    pub fn hello(message: &str) -> bool {
        let ready = UserConsentVerifier::CheckAvailabilityAsync().and_then(|o| o.get());
        if !matches!(ready, Ok(UserConsentVerifierAvailability::Available)) { return false; }
        let Ok(f) = windows::core::factory::<UserConsentVerifier, IUserConsentVerifierInterop>() else { return false };
        let op: windows::core::Result<IAsyncOperation<UserConsentVerificationResult>> = unsafe { f.RequestVerificationForWindowAsync(GetForegroundWindow(), &HSTRING::from(message)) };
        matches!(op.and_then(|o| o.get()), Ok(UserConsentVerificationResult::Verified))
    }
}
#[cfg(not(windows))]
mod sys {
    pub fn card(_: &str, _: &str) -> bool { false }
    pub fn hello(_: &str) -> bool { false }
    pub fn dismiss() {}
}

#[cfg(test)]
pub mod test_hello {
    use std::sync::Mutex;
    static V: Mutex<Option<bool>> = Mutex::new(None);
    pub fn set(v: Option<bool>) { *V.lock().unwrap() = v; }
    pub fn get() -> Option<bool> { *V.lock().unwrap() }
}
