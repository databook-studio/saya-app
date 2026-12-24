import { useCallback, useEffect, useState } from 'react'
import type { RemindersHost, ReminderListing } from './types'

/** The app's list, read again when it says it changed. */
export function useReminders(host: RemindersHost | undefined) {
    const [listing, setListing] = useState<ReminderListing>()
    const refresh = useCallback(() => {
        void host?.list().then(setListing, () => undefined)
    }, [host])
    useEffect(() => {
        refresh()
        return host?.onChange(refresh)
    }, [host, refresh])
    return { listing, refresh }
}
