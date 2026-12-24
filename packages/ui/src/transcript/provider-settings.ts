import { createContext } from 'react'

/** Opens Settings on the provider page. Absent where the app has no such page. */
export const ProviderSettingsContext = createContext<(() => void) | undefined>(undefined)
