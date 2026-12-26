import { crc32 } from 'node:zlib'

/** Files in a zip without compression, which is all that an Office file is. */
function zip(files: Record<string, string>): Buffer {
    const parts: Buffer[] = []
    const index: Buffer[] = []
    let at = 0
    for (const [name, text] of Object.entries(files)) {
        const data = Buffer.from(text)
        const common = Buffer.alloc(26)
        common.writeUInt16LE(20, 0)
        common.writeUInt32LE(crc32(data), 10)
        common.writeUInt32LE(data.length, 14)
        common.writeUInt32LE(data.length, 18)
        common.writeUInt16LE(name.length, 22)
        const local = Buffer.concat([Buffer.from('PK\x03\x04'), common, Buffer.from(name), data])
        const rest = Buffer.alloc(14)
        rest.writeUInt32LE(at, 10)
        const made = Buffer.from([20, 0])
        index.push(
            Buffer.concat([Buffer.from('PK\x01\x02'), made, common, rest, Buffer.from(name)])
        )
        parts.push(local)
        at += local.length
    }
    const entries = Buffer.concat(index)
    const end = Buffer.alloc(18)
    end.writeUInt16LE(index.length, 4)
    end.writeUInt16LE(index.length, 6)
    end.writeUInt32LE(entries.length, 8)
    end.writeUInt32LE(at, 12)
    return Buffer.concat([...parts, entries, Buffer.from('PK\x05\x06'), end])
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const OPEN = 'http://schemas.openxmlformats.org'
const MAIN = `xmlns="${OPEN}/spreadsheetml/2006/main"`
const LINKS = `xmlns="${OPEN}/package/2006/relationships"`
const KIND = `${OPEN}/officeDocument/2006/relationships`
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml'

/** Two sheets; cell B2 of the first is a formula whose result was never saved. */
export function workbook(first: string): Buffer {
    const sheet = (rows: string) =>
        `${HEAD}<worksheet ${MAIN}><sheetData>${rows}</sheetData></worksheet>`
    return zip({
        '[Content_Types].xml': `${HEAD}<Types xmlns="${OPEN}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${TYPE}.worksheet+xml"/></Types>`,
        '_rels/.rels': `${HEAD}<Relationships ${LINKS}><Relationship Id="r1" Type="${KIND}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        'xl/workbook.xml': `${HEAD}<workbook ${MAIN} xmlns:r="${KIND}"><sheets><sheet name="${first}" sheetId="1" r:id="r1"/><sheet name="Other" sheetId="2" r:id="r2"/></sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships ${LINKS}><Relationship Id="r1" Type="${KIND}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${KIND}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`,
        'xl/worksheets/sheet1.xml': sheet(
            '<row r="2"><c r="A2"><v>1</v></c><c r="B2"><f>A2*2</f></c></row>'
        ),
        'xl/worksheets/sheet2.xml': sheet('<row r="1"><c r="A1"><v>2</v></c></row>'),
    })
}
