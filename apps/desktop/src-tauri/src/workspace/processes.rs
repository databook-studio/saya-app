//! Whether a terminal is running a program, as opposed to a shell waiting at its prompt.
//! Unix asks the terminal which process group is in front. Windows has no such thing, so there
//! it is whether the shell has a child process.

use portable_pty::MasterPty;

/// One process of the system's list (Windows).
#[cfg(any(windows, test))]
pub struct Process {
    pub id: u32,
    pub parent: u32,
    pub name: String,
}

/// Whether `shell` has a child that the user ran. A console host is Windows' own.
#[cfg(any(windows, test))]
pub fn has_program(shell: u32, table: &[Process]) -> bool {
    table
        .iter()
        .any(|p| p.parent == shell && p.id != shell && !p.name.eq_ignore_ascii_case("conhost.exe"))
}

/// How many of these terminals (each with its shell's process id) are running a program. One
/// that cannot be told counts: a needless question costs less than lost work.
#[cfg(unix)]
pub fn running<'a>(tabs: impl Iterator<Item = (&'a dyn MasterPty, Option<u32>)>) -> usize {
    tabs.filter(|(master, shell)| {
        let front = master
            .process_group_leader()
            .and_then(|p| u32::try_from(p).ok());
        front.is_none() || front != *shell
    })
    .count()
}

#[cfg(windows)]
pub fn running<'a>(tabs: impl Iterator<Item = (&'a dyn MasterPty, Option<u32>)>) -> usize {
    let table = list();
    tabs.filter(|(_, shell)| shell.is_none_or(|shell| has_program(shell, &table)))
        .count()
}

#[cfg(windows)]
#[path = "processes_windows.rs"]
mod system;
#[cfg(windows)]
use system::list;

#[cfg(test)]
#[path = "processes_tests.rs"]
mod tests;
