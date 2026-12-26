/**
 * How a failed command ended. The engine puts it as the last line of the step's output:
 * `exit code N` or `timed out`.
 */
export const commandEnding = (output: string): string | undefined =>
    /(?:^|\n)(exit code -?\d+|timed out)\s*$/.exec(output)?.[1]
