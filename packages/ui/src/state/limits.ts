/** The engine refuses prompts over 256 KiB, so the composer stops them first. */
export const MAX_PROMPT_BYTES = 256 * 1024

/** Images per prompt, and the largest file read for one; it is made smaller to be sent. */
export const MAX_IMAGES = 4
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024

/** Characters of sent pictures a chat keeps for a saved copy; older ones are named only. */
export const MAX_KEPT_PICTURES = 3_000_000
