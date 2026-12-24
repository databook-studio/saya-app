import { PrChip } from './PrChip'
import type { ShipHost } from './types'
import { usePrStatus } from './usePrStatus'

type Props = {
    ship: ShipHost | undefined
    folder: string
    /** GitHub is asked only when the user turned that on in Settings. */
    prefs: { checkPullRequests: boolean }
}

/** The header chip for the folder's branch: reads the pull request (see `usePrStatus`). */
export function ShipChip({ ship, folder, prefs }: Props) {
    const status = usePrStatus(ship, folder, prefs.checkPullRequests)
    if (!ship) return null
    return <PrChip status={status} onOpen={url => ship.openPr(url)} />
}
