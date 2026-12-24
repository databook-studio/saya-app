import { useEffect, useState } from 'react'

const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [data-saya-overlay]'

/**
 * True while a dialog, popover or menu is on screen. A native view paints above the page, so the
 * preview steps aside while one is open and returns when it closes.
 */
export function useOverlayOpen(): boolean {
    const [open, setOpen] = useState(false)
    useEffect(() => {
        const check = () => setOpen(document.querySelector(OVERLAY) !== null)
        check()
        const observer = new MutationObserver(check)
        observer.observe(document.body, { childList: true, subtree: true })
        return () => observer.disconnect()
    }, [])
    return open
}
