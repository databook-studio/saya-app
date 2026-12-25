/**
 * Runs `body`, then undoes what it opened, newest first, however it ended. A step that fails
 * to close does not keep the others open or hide why the body failed.
 */
export async function withCleanup(body) {
    const undo = []
    try {
        return await body(step => undo.unshift(step))
    } finally {
        for (const step of undo) {
            try {
                await step()
            } catch (error) {
                console.error(`could not close: ${error.message}`)
            }
        }
    }
}
