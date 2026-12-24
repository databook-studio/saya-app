import { ShortcutsDialog, useShortcutsHelp } from '../composer'
import { SHORTCUT_GROUPS } from './shortcut-groups'

/** The keyboard help: opens on the help key, from anywhere in the shell. */
export function ShortcutsHelp() {
    const help = useShortcutsHelp()
    return <ShortcutsDialog open={help.open} onOpenChange={help.setOpen} groups={SHORTCUT_GROUPS} />
}
