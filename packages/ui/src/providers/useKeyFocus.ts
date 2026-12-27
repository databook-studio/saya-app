import { useEffect } from 'react'
import { keyProblem } from './CheckNotice'
import type { Candidate } from './useCandidate'

/** After a refused key, the cursor is in the key field, as soon as that field is there. */
export function useKeyFocus(c: Candidate): void {
    const refused = keyProblem(c)
    const { keyRef, showField } = c.key
    useEffect(() => {
        if (refused && showField) keyRef.current?.focus()
    }, [refused, showField, keyRef])
}
