/** The engine refuses prompts over 256 KiB, so the composer stops them first. */
export const MAX_PROMPT_BYTES = 256 * 1024

/** Images per prompt, and the size of each (raw bytes), enforced when attaching. */
export const MAX_IMAGES = 4
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024
