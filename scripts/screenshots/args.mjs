/** What `shoot.mjs` was asked to take. Anything it does not know means: take nothing. */
export function parseArgs(argv, names) {
    const usage = `usage: node scripts/screenshots/shoot.mjs [scene ...]\nscenes: ${names.join(' ')}`
    if (argv.some(a => a === '--help' || a === '-h')) return { take: [], message: usage }
    const unknown = argv.find(a => !names.includes(a))
    if (unknown !== undefined)
        return { take: [], failed: true, message: `unknown argument: ${unknown}\n${usage}` }
    return { take: argv.length ? argv : names }
}
