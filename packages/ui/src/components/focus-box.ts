/**
 * Puts the cursor back in the message box after a control that goes away had it: an answered
 * card, or the button that started a new chat. Another card waiting keeps the attention.
 * `from` picks the box of the same pane where two chats are side by side.
 */
export function focusMessageBox(from: Element | null = null): void {
    const pane = from?.closest('.saya-chat-pane, .saya-main')
    setTimeout(() => {
        const root: ParentNode = pane?.isConnected ? pane : document
        if (root.querySelector('[role="alertdialog"]')) return
        root.querySelector<HTMLTextAreaElement>('.saya-composer textarea')?.focus()
    })
}
