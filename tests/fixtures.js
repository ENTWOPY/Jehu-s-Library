// Created 2026-12-26 UTC. Synthetic ASCII PDF with two pages, no user documents.
export function pdfFixture({ scan = false, mixed = false, columns = false } = {}) {
  const stream = text => '<< /Length ' + text.length + ' >>\nstream\n' + text + '\nendstream'
  const page = content => '<< /Type /Page /Parent 2 0 R /Contents ' + content + ' 0 R >>'
  const drawing = '30 30 40 40 re f'
  const title = scan ? 'Scanned pages' : 'Two pages'
  let first = 'BT /F1 12 Tf 35 660 Td (First page) Tj ET'
  if (mixed) first = 'BT /F1 12 Tf 35 660 Td (First paragraph.) Tj 0 -34 Td (2 + 2 = 4) Tj ET'
  if (columns) {
    first = [
      'BT /F1 12 Tf 35 660 Td (Left column.) Tj 0 -16 Td (One more line.) Tj ET',
      'BT /F1 12 Tf 260 660 Td (Right column.) Tj 0 -16 Td (Second line.) Tj ET',
      'BT /F1 9 Tf 35 30 Td (1. Footnote.) Tj ET'
    ].join('\n')
  }
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [0 0 500 700] /Resources << /Font << /F1 5 0 R >> >> >>',
    page(6), page(7),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream(scan ? drawing : first),
    stream(scan || mixed ? drawing : 'BT /F1 12 Tf 35 660 Td (Second page) Tj ET'),
    '<< /Title (' + title + ') /Author (Writer) >>'
  ]
  let data = '%PDF-1.4\n'
  let xref = 'xref\n0 9\n0000000000 65535 f \n'
  for (const [index, object] of objects.entries()) {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n'
    data += (index + 1) + ' 0 obj\n' + object + '\nendobj\n'
  }
  return Buffer.from(data + xref + 'trailer\n<< /Size 9 /Root 1 0 R /Info 8 0 R >>\nstartxref\n' + data.length + '\n%%EOF\n')
}
