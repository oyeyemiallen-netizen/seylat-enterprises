/**
 * Reads the first worksheet of an .xlsx file, or a .csv file, in the browser, with no extra library.
 * An .xlsx file is a zip of XML files; entries are unpacked with the browser's DecompressionStream.
 */

type Cell = string | number | null;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Unpacks the named entries of a zip archive. */
async function readZipEntries(buffer: ArrayBuffer, wanted: (name: string) => boolean): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // Find the end-of-central-directory record (signature 0x06054b50), searching back from the end.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('This file is not a valid Excel (.xlsx) file.');
  const count = view.getUint16(eocd + 10, true);
  let ptr = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const out = new Map<string, string>();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;
    if (!wanted(name)) continue;
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const raw = bytes.subarray(start, start + compSize);
    const data = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null;
    if (!data) throw new Error('This Excel file uses an unsupported compression. Save it again in Excel and retry.');
    out.set(name, decoder.decode(data));
  }
  return out;
}

const decodeXml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');

const textOf = (xml: string) => [...xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => decodeXml(m[1])).join('');

const columnIndex = (ref: string) => {
  let n = 0;
  for (const ch of ref.match(/^[A-Z]+/)![0]) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
};

async function readXlsx(buffer: ArrayBuffer): Promise<Cell[][]> {
  const files = await readZipEntries(buffer, n => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textOf(m[1]));
  // First sheet in the workbook's own order.
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const firstRid = (files.get('xl/workbook.xml') ?? '').match(/<sheet [^>]*r:id="([^"]+)"/)?.[1];
  const target = firstRid && (files.get('xl/_rels/workbook.xml.rels') ?? '').match(new RegExp(`Id="${firstRid}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${firstRid}"`));
  if (target) sheetPath = 'xl/' + (target[1] ?? target[2]).replace(/^\/?xl\//, '');
  const sheet = files.get(sheetPath) ?? [...files.entries()].find(([k]) => k.startsWith('xl/worksheets/'))?.[1];
  if (!sheet) throw new Error('No worksheet found in this file.');

  const rows: Cell[][] = [];
  for (const r of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: Cell[] = [];
    for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/r="([A-Z]+)\d+"/)?.[1];
      if (!ref) continue;
      const type = c[1].match(/t="(\w+)"/)?.[1];
      const body = c[2] ?? '';
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value: Cell = null;
      if (type === 's' && v != null) value = shared[+v] ?? null;
      else if (type === 'inlineStr') value = textOf(body);
      else if (type === 'str' && v != null) value = decodeXml(v);
      else if (v != null) value = Number.isNaN(Number(v)) ? decodeXml(v) : Number(v);
      row[columnIndex(ref)] = value;
    }
    rows.push(Array.from(row, x => x ?? null));
  }
  return rows;
}

function readCsv(text: string): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [], field = '', quoted = false;
  const push = () => { const t = field.trim(); row.push(t === '' ? null : t !== '' && !Number.isNaN(Number(t.replace(/,/g, ''))) && /^[\d.,\s-]+$/.test(t) ? Number(t.replace(/,/g, '')) : field); field = ''; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') push();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; push(); rows.push(row); row = []; }
    else field += ch;
  }
  if (field || row.length) { push(); rows.push(row); }
  return rows;
}

/** Rows of the first sheet (row 0 is usually the header). */
export async function readSpreadsheet(file: File): Promise<Cell[][]> {
  if (/\.csv$/i.test(file.name)) return readCsv(await file.text());
  if (/\.xlsx$/i.test(file.name)) return readXlsx(await file.arrayBuffer());
  throw new Error('Choose an Excel (.xlsx) or CSV file.');
}
