// Reads the first sheet of an .xlsx file into rows of text, in the browser, with no library: an
// .xlsx is a zip of XML files, and the browser can inflate zip entries itself (DecompressionStream).
// Enough for Monday's board exports; formulas come in as their last saved value.

const td = new TextDecoder()

async function inflate(bytes: Uint8Array, method: number) {
  if (method === 0) return td.decode(bytes)
  if (method !== 8) throw new Error('This Excel file is packed in a way Steamhub cannot read')
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return await new Response(stream).text()
}

/** The files inside a zip, by name, unpacked on demand. */
function zipEntries(buf: ArrayBuffer) {
  const v = new DataView(buf)
  let eocd = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66_000); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  if (eocd < 0) throw new Error('This is not an Excel (.xlsx) file')
  const count = v.getUint16(eocd + 10, true)
  let at = v.getUint32(eocd + 16, true)
  const out = new Map<string, () => Promise<string>>()
  for (let n = 0; n < count; n++) {
    if (v.getUint32(at, true) !== 0x02014b50) break
    const method = v.getUint16(at + 10, true)
    const size = v.getUint32(at + 20, true)
    const nameLen = v.getUint16(at + 28, true)
    const extraLen = v.getUint16(at + 30, true)
    const commentLen = v.getUint16(at + 32, true)
    const local = v.getUint32(at + 42, true)
    const name = td.decode(new Uint8Array(buf, at + 46, nameLen))
    out.set(name, () => {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
      return inflate(new Uint8Array(buf, start, size), method)
    })
    at += 46 + nameLen + extraLen + commentLen
  }
  return out
}

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml')
const col = (ref: string) => {
  let n = 0
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

/** Dates saved as Excel day numbers come back as YYYY-MM-DD. */
const DATE_FORMATS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 50, 57])
function serialDay(n: number) {
  const ms = Math.round((n - 25569) * 86_400_000)
  return new Date(ms).toISOString().slice(0, 10)
}

export async function readXlsx(file: File): Promise<string[][]> {
  const files = zipEntries(await file.arrayBuffer())
  const get = async (name: string) => (files.has(name) ? xml(await files.get(name)!()) : null)
  const strings: string[] = []
  const shared = await get('xl/sharedStrings.xml')
  for (const si of Array.from(shared?.getElementsByTagName('si') ?? [])) strings.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''))

  // Which cell styles are dates.
  const dateStyles = new Set<number>()
  const styles = await get('xl/styles.xml')
  if (styles) {
    const custom = new Map(Array.from(styles.getElementsByTagName('numFmt')).map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']))
    const xfs = styles.getElementsByTagName('cellXfs')[0]
    Array.from(xfs?.getElementsByTagName('xf') ?? []).forEach((xf, i) => {
      const id = Number(xf.getAttribute('numFmtId') ?? 0)
      const code = custom.get(id)
      if (DATE_FORMATS.has(id) || (code && /[dmy]/i.test(code.replace(/"[^"]*"/g, '')) && !/[h]/i.test(code))) dateStyles.add(i)
    })
  }

  // The first sheet in the workbook's order.
  const wb = await get('xl/workbook.xml')
  const rels = await get('xl/_rels/workbook.xml.rels')
  const firstId = wb?.getElementsByTagName('sheet')[0]?.getAttribute('r:id')
  const target = Array.from(rels?.getElementsByTagName('Relationship') ?? []).find((r) => r.getAttribute('Id') === firstId)?.getAttribute('Target')
  const path = target ? `xl/${target.replace(/^\/?xl\//, '').replace(/^\//, '')}` : 'xl/worksheets/sheet1.xml'
  const sheet = (await get(path)) ?? (await get('xl/worksheets/sheet1.xml'))
  if (!sheet) throw new Error('No sheet found in this file')

  const rows: string[][] = []
  for (const r of Array.from(sheet.getElementsByTagName('row'))) {
    const i = Number(r.getAttribute('r') ?? rows.length + 1) - 1
    const row: string[] = []
    for (const c of Array.from(r.getElementsByTagName('c'))) {
      const t = c.getAttribute('t')
      const v = c.getElementsByTagName('v')[0]?.textContent ?? ''
      let text = ''
      if (t === 's') text = strings[Number(v)] ?? ''
      else if (t === 'inlineStr') text = Array.from(c.getElementsByTagName('t')).map((x) => x.textContent ?? '').join('')
      else if (t === 'b') text = v === '1' ? 'TRUE' : 'FALSE'
      else if (t !== 'str' && t !== 'e' && v && dateStyles.has(Number(c.getAttribute('s') ?? -1))) text = serialDay(Number(v))
      else text = v
      row[col(c.getAttribute('r') ?? 'A1')] = text.trim()
    }
    rows[i] = Array.from(row, (x) => x ?? '')
  }
  return Array.from(rows, (x) => x ?? [])
}

// ===== Writing =====
// The other way round: rows of text and numbers to an .xlsx the browser downloads. Stored zip
// entries (no compression), so the only work is a CRC per file. Header row bold and frozen.

export type Cell = string | number | null | undefined
export interface Sheet {
  name: string
  rows: Cell[][]
  /** Column widths in characters. */
  widths?: number[]
  /** Filter arrows on the header row. */
  filter?: boolean
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(b: Uint8Array) {
  let c = 0xffffffff
  for (const x of b) c = CRC_TABLE[(c ^ x) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function zip(files: { name: string; data: string }[]): Blob {
  const te = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const f of files) {
    const name = te.encode(f.name)
    const data = te.encode(f.data)
    const crc = crc32(data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(8, 0, true) // stored
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, name.length, true)
    parts.push(new Uint8Array(local.buffer), name, data)
    const cd = new DataView(new ArrayBuffer(46))
    cd.setUint32(0, 0x02014b50, true)
    cd.setUint16(4, 20, true)
    cd.setUint16(6, 20, true)
    cd.setUint32(16, crc, true)
    cd.setUint32(20, data.length, true)
    cd.setUint32(24, data.length, true)
    cd.setUint16(28, name.length, true)
    cd.setUint32(42, offset, true)
    central.push(new Uint8Array(cd.buffer), name)
    offset += 30 + name.length + data.length
  }
  const size = central.reduce((n, p) => n + p.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

const escXml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[^\t\n\r\u0020-\uffff]/g, '') // XML can't hold other control characters
const colName = (i: number) => {
  let s = ''
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}

function sheetXml(s: Sheet) {
  const rows = s.rows
    .map((row, r) => {
      const cells = row
        .map((v, c) => {
          if (v == null || v === '') return ''
          const ref = `${colName(c)}${r + 1}`
          const style = r === 0 ? ' s="1"' : ''
          return typeof v === 'number' && Number.isFinite(v)
            ? `<c r="${ref}"${style}><v>${v}</v></c>`
            : `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${escXml(String(v))}</t></is></c>`
        })
        .join('')
      return `<row r="${r + 1}">${cells}</row>`
    })
    .join('')
  const cols = s.widths?.length
    ? `<cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : ''
  const filter = s.filter && s.rows.length > 1 ? `<autoFilter ref="A1:${colName(s.rows[0].length - 1)}${s.rows.length}"/>` : ''
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `${cols}<sheetData>${rows}</sheetData>${filter}</worksheet>`
  )
}

/** An .xlsx file with one tab per sheet. The first row of each is the header. */
export function writeXlsx(sheets: Sheet[]): Blob {
  const ns = 'http://schemas.openxmlformats.org/'
  // Excel tab names: at most 31 characters, none of : \ / ? * [ ]
  const names = sheets.map((s) => s.name.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Sheet')
  return zip([
    {
      name: '[Content_Types].xml',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        `<Types xmlns="${ns}package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets
          .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
          .join('') +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        `<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        `<workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${ns}officeDocument/2006/relationships"><sheets>` +
        names.map((n, i) => `<sheet name="${escXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        `<Relationships xmlns="${ns}package/2006/relationships">` +
        sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${ns}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="${ns}officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    },
    {
      name: 'xl/styles.xml',
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        `<styleSheet xmlns="${ns}spreadsheetml/2006/main">` +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        '</styleSheet>',
    },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ])
}

/** Hands a file to the browser as a download. */
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
