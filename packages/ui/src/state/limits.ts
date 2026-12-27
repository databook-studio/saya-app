/** The engine refuses prompts over 256 KiB, so the composer stops them first. */
export const MAX_PROMPT_BYTES = 256 * 1024

/** Images per prompt, and the largest file read for one; it is made smaller to be sent. */
export const MAX_IMAGES = 4
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024
/**
 * The most base64 characters one picture is sent as, whatever room the request has: what a
 * 1 MiB request left it. Each picture is sent again with every later turn. A longer request
 * is for more pictures, long text and files. This is also well inside the engine's bound for
 * one picture, which the engine does not state.
 */
export const MAX_SENT_IMAGE_LENGTH = 1024 * 1024 - 40 * 1024

/** Characters of sent pictures a chat keeps for a saved copy; older ones are named only. */
export const MAX_KEPT_PICTURES = 3_000_000
