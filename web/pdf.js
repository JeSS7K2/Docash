const LINES_PER_PAGE = 54;
const MAX_CHARS = 92;

/** Latin-1 con escapes de PDF; lo que no exista en la fuente sale como «?». */
function encode(line) {
  const text = line.replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u202f\u2009]/g, ' ').replace(/€/g, 'EUR');
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0);
    if (char === '(' || char === ')' || char === '\\') { out += `\\${char}`; }
    else if (code >= 32 && code < 127) { out += char; }
    else if (code >= 160 && code < 256) { out += `\\${code.toString(8)}`; }
    else { out += '?'; }
  }
  return out;
}

/** PDF de texto paginado en A4, con Helvetica incluida en el lector. */
export function buildPdf(lines) {
  const wrapped = lines.flatMap(line => line.match(new RegExp(`.{1,${MAX_CHARS}}`, 'gu')) ?? ['']);
  const pages = [];
  for (let i = 0; i < Math.max(1, wrapped.length); i += LINES_PER_PAGE) {
    pages.push(wrapped.slice(i, i + LINES_PER_PAGE));
  }
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  pages.forEach((page, i) => {
    const stream = `BT /F1 10 Tf 14 TL 40 800 Td ${page.map(line => `(${encode(line)}) Tj T*`).join(' ')} ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  });
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  return `${pdf}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}
