import { describe, expect, it } from 'vitest'
import { moneyText, readMoney, spentText } from './money'

const value = (text: string) => {
    const read = readMoney(text)
    return 'value' in read ? read.value : read.problem
}

describe('an amount as a person types it', () => {
    it.each([
        ['5', 5],
        [' 2.50 ', 2.5],
        ['2,50', 2.5],
        ['0,5', 0.5],
        ['.5', 0.5],
        ['5.', 5],
        ['$5', 5],
        ['5 $', 5],
        ['US$ 12.25', 12.25],
        ['12 USD', 12],
        ['usd 12', 12],
        ['1,500.00', 1500],
        ['1.500,00', 1500],
        ['1 500', 1500],
        ['1\u00a0500,5', 1500.5],
        ['1\u202f500', 1500],
        ["1'500.25", 1500.25],
        ['1’500', 1500],
        ['1,234,567', 1234567],
        ['1.234.567,8', 1234567.8],
        ['0.075', 0.075],
        ['0,075', 0.075],
        ['1.3750', 1.375],
        ['1500,125', 1500.125],
        ['0', 0],
    ])('reads %s', (text, expected) => expect(value(text)).toBe(expected))

    it('asks when an amount can be read two ways, and says how to write each', () => {
        expect(value('1,500')).toBe('1,500 can be read two ways. Write 1500 or 1.50.')
        expect(value('1.500')).toBe('1.500 can be read two ways. Write 1500 or 1.50.')
        expect(value('$1.375')).toBe('1.375 can be read two ways. Write 1375 or 1.3750.')
        for (const way of ['1500', '1.50', '1375', '1.3750'])
            expect(value(way)).toEqual(expect.any(Number))
    })

    it.each(['€5', '5 £', '¥500', 'A$5', '5 EUR', 'CA$ 5', '₹50', '5 aud'])(
        'takes only US dollars, not %s',
        text => expect(value(text)).toMatch(/only US dollars/)
    )

    it.each([
        '',
        '  ',
        '-5',
        '−5',
        '+5',
        '1e5',
        'five',
        '5 5',
        '1,50,000',
        '1,2.3,4',
        '1.500.00',
        '12,34.5',
        '1 50',
        '5..',
        '$',
        '0x10',
        'NaN',
        'Infinity',
        '1,500 000',
        '٥',
        '5%',
        '5/2',
        '9'.repeat(400),
    ])('refuses %j rather than guess', text => expect(value(text)).toEqual(expect.any(String)))
})

describe('an amount as it is shown', () => {
    it('keeps every digit of a limit or a price', () => {
        expect(moneyText(5)).toBe('$5.00')
        expect(moneyText(1500)).toBe('$1,500.00')
        expect(moneyText(1.375)).toBe('$1.375')
        expect(moneyText(0.0375)).toBe('$0.0375')
    })

    it('rounds what was spent to cents, and never hides that something was', () => {
        expect(spentText(4.2)).toBe('$4.20')
        expect(spentText(0)).toBe('$0.00')
        expect(spentText(0.004)).toBe('less than $0.01')
        expect(spentText(1234.567)).toBe('$1,234.57')
    })
})
