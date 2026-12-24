use super::*;

#[test]
fn a_shell_has_a_program_when_another_process_is_its_child() {
    // (process, parent, program name)
    let table = [
        (10, 1, "powershell.exe"),
        (11, 1, "powershell.exe"),
        (12, 11, "node.exe"),
        (13, 10, "conhost.exe"),
    ];
    let row = |&(id, parent, name): &(u32, u32, &str)| Process {
        id,
        parent,
        name: name.to_owned(),
    };
    let table: Vec<Process> = table.iter().map(row).collect();
    assert!(
        !has_program(10, &table),
        "the console host is not a program the user ran"
    );
    assert!(has_program(11, &table));
    assert!(!has_program(12, &table));
}

#[cfg(windows)]
#[test]
fn the_system_list_names_a_child_this_process_started() {
    let mut child = std::process::Command::new("ping")
        .args(["-n", "30", "127.0.0.1"])
        .stdout(std::process::Stdio::null())
        .spawn()
        .unwrap();
    let found = has_program(std::process::id(), &list());
    child.kill().unwrap();
    child.wait().unwrap();
    assert!(found);
}
