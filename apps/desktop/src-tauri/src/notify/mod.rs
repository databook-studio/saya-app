//! Native notifications for chats that finish or need approval while out of view. The shell
//! shows each one with the chat id attached and reports a click with that id, so the click opens
//! exactly that chat. Titles and bodies are bounded and carry no chat text.

pub mod commands;
mod note;
#[cfg(any(target_os = "macos", test))]
mod slots;
