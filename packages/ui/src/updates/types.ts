/** A newer version the host found. */
export interface UpdateOffer {
    version: string
    /** The release page, an https address; absent when the release gave none. */
    notesUrl?: string
}

export type UpdateCheck = { configured: false } | { configured: true; offer?: UpdateOffer }

/**
 * The app's own updates. Nothing is fetched beyond the check until `download`, and nothing is
 * installed until `install`: both run on the user's click only.
 */
export interface UpdatesHost {
    check(): Promise<UpdateCheck>
    /** Fetches and verifies the package; changes nothing. */
    download(): Promise<void>
    /**
     * Stops the engine, installs and relaunches. A terminal that is running a program is asked
     * about first: `false` means the user kept it, and nothing was touched.
     */
    install(): Promise<boolean>
}
