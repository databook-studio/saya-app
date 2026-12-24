import type { McpStatement } from '@saya/acp-client'
import type { McpKeyRow, McpWarning } from '@saya/acp-client'
import { keyStoreName } from '../providers/key-store'

const REASONS: Record<string, string> = {
    'hidden-characters': 'has characters that cannot be seen',
    'non-ascii-letters': 'has letters that look like other letters',
    'hidden-secret': 'has a part that reads as a key; it is not shown here',
}

export const warningText = (w: McpWarning) =>
    `${w.field}: ${REASONS[w.reason] ?? 'should be read carefully'}.`

/** Where one key comes from and whether it is there. */
export function keyText(k: McpKeyRow): string {
    const where =
        k.from === 'env'
            ? `the environment variable ${k.key}`
            : k.from === 'keyring'
              ? `${k.key} in ${keyStoreName()}`
              : `${k.from} ${k.key}`
    const found = k.resolves === undefined ? '' : k.resolves ? ' (found)' : ' (not found)'
    return `${k.name}: ${where}${found}`
}

export const reachText = (reach: string) =>
    reach === 'this-computer'
        ? 'On this computer'
        : reach === 'local-network'
          ? 'On your local network'
          : 'On the internet'

/** Apps opened from the desktop see fewer folders than a terminal does. */
/** A bare name is searched for; a path already says where the program is. */
export const missing = (s: McpStatement) =>
    s.kind === 'program' && !s.foundAt && !/[/\\]/.test(s.command)

export const NOT_FOUND =
    'SAYA could not find this program. An app opened from your dock or menu sees only a few folders, so give the full path to the program.'

export const notStarted = (error: string | undefined) =>
    error !== undefined && /could not start/i.test(error)
