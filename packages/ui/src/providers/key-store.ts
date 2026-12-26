import { systemOf, type System } from '../utils/platform'

/** What this system calls the place keys are kept. */
export const keyStoreName = (system: System = systemOf()): string =>
    ({ mac: 'Keychain', windows: 'Credential Manager', linux: 'system keyring' })[system]
