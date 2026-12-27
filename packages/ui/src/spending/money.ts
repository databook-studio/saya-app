export type Money = { value: number } | { problem: string }

const PLAIN = 'Write an amount in US dollars, such as 5 or 2.50.'
const DOLLARS_ONLY = 'This takes only US dollars.'

/** The dollar signs a person may write, before or after. */
const DOLLAR = /^(us\$|usd|\$)|(us\$|usd|\$)$/i
const OTHER_MONEY = /\p{Sc}|[a-z]{3}/iu
/** Between thousands in several countries; never a decimal sign. */
const SPACED = /[ \u00a0\u2009\u202f'’]/

const digits = (text: string) => /^[0-9]+$/.test(text)
/** 1500 in groups: one to three digits, then threes. */
const grouped = (parts: string[]) =>
    parts.every((part, i) => digits(part) && (i === 0 ? part.length <= 3 : part.length === 3))

/** The whole part without its separators, or nothing when they do not sit between thousands. */
function whole(text: string, mark: RegExp | string): string | undefined {
    const parts = text.split(mark)
    if (parts.length === 1) return text === '' || digits(text) ? text || '0' : undefined
    return grouped(parts) ? parts.join('') : undefined
}

/**
 * An amount in US dollars as people write one: comma or point, a dollar sign, thousands apart.
 * One that can be read two ways is asked about, never guessed: 1,500 is not 1.5.
 */
export function readMoney(typed: string): Money {
    const text = typed.trim().replace(DOLLAR, '').trim()
    if (text.length > 30) return { problem: PLAIN }
    if (!/^[0-9.,'’ \u00a0\u2009\u202f]+$/.test(text) || !/[0-9]/.test(text))
        return {
            problem: OTHER_MONEY.test(text) && /[0-9]/.test(text) ? DOLLARS_ONLY : PLAIN,
        }
    const marks = [...text].filter(c => c === ',' || c === '.')
    const last = marks.at(-1)
    // The same mark twice stands between thousands; so there are no cents.
    const cents = last !== undefined && marks.indexOf(last) === marks.length - 1
    const at = cents ? text.lastIndexOf(last) : text.length
    const front = text.slice(0, at)
    const back = text.slice(at + 1)
    if (back !== '' && !digits(back)) return { problem: PLAIN }
    const between = marks.find(mark => mark !== last) ?? (cents ? SPACED : (last ?? SPACED))
    const units = whole(front, between)
    if (units === undefined || (cents && front === '' && back === '')) return { problem: PLAIN }
    if (marks.length === 1 && back.length === 3 && /^[1-9][0-9]{0,2}$/.test(front)) {
        const fraction = back.replace(/0+$/, '')
        const other = fraction.length === 3 ? `${fraction}0` : fraction.padEnd(2, '0')
        return {
            problem: `${text} can be read two ways. Write ${front}${back} or ${front}.${other}.`,
        }
    }
    return { value: Number(`${units}.${back || '0'}`) }
}

const format = (most: number) =>
    new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: most,
    })
const EXACT = format(6)
const CENTS = format(2)

/** A limit or a price: every digit counts. */
export const moneyText = (amount: number): string => EXACT.format(amount)

/** What was spent, to the cent. */
export const spentText = (amount: number): string =>
    amount > 0 && amount < 0.005 ? 'less than $0.01' : CENTS.format(amount)

/** An amount as the box shows it, so that it is read back as the same one. */
export function fieldText(amount: number): string {
    const text = EXACT.format(amount).replace(/[$,]/g, '')
    return 'problem' in readMoney(text) ? `${text}0` : text
}
