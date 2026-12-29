//! The commit of Windows ("Confirmado" in the Task Manager): what the programs reserved, of all that the RAM and the
//! pagefile can hold. Other systems do not refuse a reservation, and have none.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Commit {
    pub(super) limit: u64,
    pub(super) used: u64,
}

#[cfg(windows)]
pub(super) fn read() -> Option<Commit> {
    use windows::Win32::System::ProcessStatus::{K32GetPerformanceInfo, PERFORMANCE_INFORMATION};

    let mut info = PERFORMANCE_INFORMATION::default();
    let size = u32::try_from(size_of::<PERFORMANCE_INFORMATION>()).ok()?;
    // SAFETY: `info` is a live struct of the size told, and the call keeps no pointer to it.
    let is_read = unsafe { K32GetPerformanceInfo(&mut info, size) }.as_bool();
    // They come in pages.
    let bytes = |pages: usize| (pages as u64).saturating_mul(info.PageSize as u64);
    (is_read && info.CommitLimit > 0).then(|| Commit { limit: bytes(info.CommitLimit), used: bytes(info.CommitTotal) })
}

#[cfg(not(windows))]
pub(super) fn read() -> Option<Commit> {
    None
}

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn windows_tells_how_much_is_committed() {
        let commit = super::read().expect("the system answers");
        let mut system = sysinfo::System::new().unwrap();
        system.refresh_memory();
        assert!(commit.used > 0 && commit.used <= commit.limit, "{commit:?}");
        assert!(commit.limit >= system.total_memory(), "the RAM and the pagefile: {commit:?}");
    }
}
