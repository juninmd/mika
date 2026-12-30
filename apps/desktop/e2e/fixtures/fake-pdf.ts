/** Real PDF files, small enough to read here: what the app parses is a file, not a double of the parser. */

/** Lines of text, or `null` for a page that is one red picture, like a scan. */
type PdfPage = string[] | null

const escaped = (line: string) =>
  [...line]
    .map((char) => (/[()\\]/.test(char) ? `\\${char}` : char.charCodeAt(0) < 128 ? char : `\\${char.charCodeAt(0).toString(8).padStart(3, '0')}`))
    .join('')

const stream = (dictionary: string, content: string) =>
  `<< ${dictionary} /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`

function pageContent(page: PdfPage): string {
  if (!page) return 'q 595 0 0 842 0 0 cm /Im1 Do Q'
  return `BT /F1 11 Tf 14 TL 50 780 Td\n${page.map((line) => `(${escaped(line)}) Tj T*`).join('\n')}\nET`
}

export function buildPdf(pages: PdfPage[]): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, n) => `${5 + n * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    stream(
      '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8',
      '\xdc\x14\x14',
    ),
    ...pages.flatMap((page, n) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> /XObject << /Im1 4 0 R >> >> /Contents ${6 + n * 2} 0 R >>`,
      stream('', pageContent(page)),
    ]),
  ]
  let file = '%PDF-1.4\n'
  const places = objects.map((object, n) => {
    const at = file.length
    file += `${n + 1} 0 obj\n${object}\nendobj\n`
    return `${String(at).padStart(10, '0')} 00000 n \n`
  })
  const start = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`
  return Buffer.from(file, 'latin1')
}
