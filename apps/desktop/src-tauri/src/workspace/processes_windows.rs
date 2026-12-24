//! The system's process list, from the Tool Help functions of kernel32. Declared here: four
//! calls do not earn a dependency.

use super::Process;

type Handle = *mut core::ffi::c_void;

/// PROCESSENTRY32W.
#[repr(C)]
struct Entry {
    size: u32,
    usage: u32,
    id: u32,
    default_heap: usize,
    module: u32,
    threads: u32,
    parent: u32,
    priority: i32,
    flags: u32,
    name: [u16; 260],
}

const PROCESSES: u32 = 0x0000_0002;
const INVALID: isize = -1;

#[link(name = "kernel32")]
unsafe extern "system" {
    fn CreateToolhelp32Snapshot(flags: u32, process: u32) -> Handle;
    fn Process32FirstW(snapshot: Handle, entry: *mut Entry) -> i32;
    fn Process32NextW(snapshot: Handle, entry: *mut Entry) -> i32;
    fn CloseHandle(handle: Handle) -> i32;
}

/// Every process now; empty if Windows would not say.
pub fn list() -> Vec<Process> {
    let mut found = Vec::new();
    // SAFETY: the snapshot is checked before use and closed once. `entry` is a plain C record
    // of integers, valid when zeroed, whose size field says how much Windows may write.
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(PROCESSES, 0);
        if snapshot as isize == INVALID {
            return found;
        }
        let mut entry: Entry = std::mem::zeroed();
        entry.size = size_of::<Entry>() as u32;
        let mut more = Process32FirstW(snapshot, &mut entry);
        while more != 0 {
            let end = entry
                .name
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(entry.name.len());
            found.push(Process {
                id: entry.id,
                parent: entry.parent,
                name: String::from_utf16_lossy(&entry.name[..end]),
            });
            more = Process32NextW(snapshot, &mut entry);
        }
        CloseHandle(snapshot);
    }
    found
}
