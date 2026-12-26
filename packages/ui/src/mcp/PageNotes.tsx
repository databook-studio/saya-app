type Props = {
    failure: string | undefined
    note: string | undefined
    /** What is wrong with the folder's own settings file. */
    problem: string | undefined
}

/** What the page has to say above the servers. */
export function PageNotes({ failure, note, problem }: Props) {
    return (
        <>
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            {note && (
                <p className="saya-banner" role="status">
                    {note}
                </p>
            )}
            {problem && (
                <p className="saya-banner" role="status" data-level="warning">
                    {problem}
                </p>
            )}
        </>
    )
}
