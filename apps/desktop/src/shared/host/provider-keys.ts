import type { ProviderKeys } from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'

/**
 * The shell's key storage. The key goes to Rust once, as an argument of this call, and Rust
 * hands it to the engine's own key command; nothing here keeps it or reads it back.
 */
export const providerKeys: ProviderKeys = {
    store: (name, key) => invoke('provider_key_store', { name, key }),
    remove: name => invoke('provider_key_delete', { name }),
    openKeyPage: id => invoke('provider_key_page', { id }),
}
