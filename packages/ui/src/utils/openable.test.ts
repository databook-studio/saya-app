import { describe, expect, it } from 'vitest'
import { openable } from './openable'

describe('which files are offered to the default app', () => {
    it.each([
        '/w/a.md',
        '/w/b.PDF',
        'C:\\w\\c.rs',
        '/w/Makefile',
        '/w/.gitignore',
        '/w/x.tar.json',
    ])('%s', path => expect(openable(path)).toBe(true))

    it.each([
        '/w/run.command',
        '/w/a.py',
        // A browser runs what is in these.
        '/w/page.html',
        '/w/page.HTM',
        '/w/drawing.svg',
        '/w/a.js',
        '/w/a.sh',
        '/w/a.exe',
        '/w/a.txt:b.exe',
        '/w/a.exe.',
        '/w/a.txt ',
        '/w/noext',
        '/w/a.unknown',
        '/w.md/tool',
        '/w/.md',
    ])('not %s', path => expect(openable(path)).toBe(false))
})
