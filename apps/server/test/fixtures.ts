/** Builds tiny books in memory, so that no real novel has to live in the repository. */
import { strToU8, zipSync } from 'fflate';

export interface Page { name: string; body: string; type?: string }

export function epub(pages: Page[], options: { nav?: string; ncx?: string; title?: string; author?: string; language?: string; cover?: Uint8Array } = {}): Uint8Array {
  const files: Record<string, Uint8Array> = {
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
  };
  const items = pages.map((p, i) => `<item id="p${i}" href="Text/${encodeURIComponent(p.name)}" media-type="application/xhtml+xml"/>`);
  if (options.nav) { files['OEBPS/nav.xhtml'] = strToU8(`<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${options.nav}</ol></nav></body></html>`); items.push('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'); }
  if (options.ncx) { files['OEBPS/toc.ncx'] = strToU8(`<?xml version="1.0"?><ncx><navMap>${options.ncx}</navMap></ncx>`); items.push('<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'); }
  if (options.cover) { files['OEBPS/Images/cover.png'] = options.cover; items.push('<item id="c" href="Images/cover.png" media-type="image/png" properties="cover-image"/>'); }
  files['OEBPS/content.opf'] = strToU8(`<?xml version="1.0"?><package version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${options.title ?? 'Libro'}</dc:title><dc:creator>${options.author ?? 'Autora'}</dc:creator>${options.language === '' ? '' : `<dc:language>${options.language ?? 'es-ES'}</dc:language>`}</metadata><manifest>${items.join('')}</manifest><spine${options.ncx ? ' toc="ncx"' : ''}>${pages.map((_, i) => `<itemref idref="p${i}"/>`).join('')}</spine></package>`);
  for (const p of pages) files[`OEBPS/Text/${p.name}`] = strToU8(`<?xml version="1.0" encoding="utf-8"?><html xmlns:epub="http://www.idpf.org/2007/ops"><head><title>x</title><style>p{}</style></head><body${p.type ? ` epub:type="${p.type}"` : ''}>${p.body}</body></html>`);
  return zipSync(files);
}

export interface Text { text: string; x?: number; y: number; size?: number; font?: 'F1' | 'F2' | 'F3' }

/** A plain PDF with text placed by hand. F1 regular, F2 bold, F3 italic. */
export function pdf(pages: Text[][], info: { Title?: string; Author?: string } = {}): Uint8Array {
  const escape = (t: string): string => [...t].map(c => { const code = ({ '—': 0x97, '–': 0x96, '“': 0x93, '”': 0x94, '…': 0x85, '’': 0x92 } as Record<string, number>)[c] ?? c.charCodeAt(0); return code > 126 || '()\\'.includes(c) ? `\\${code.toString(8).padStart(3, '0')}` : c; }).join('');
  const objects: string[] = [], fonts = '/Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>';
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${7 + i * 2} 0 R`).join(' ')}] >>`;
  ['Times-Roman', 'Times-Bold', 'Times-Italic'].forEach((name, i) => { objects[3 + i] = `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`; });
  objects[6] = `<< ${Object.entries(info).map(([k, v]) => `/${k} (${escape(v)})`).join(' ')} >>`;
  pages.forEach((texts, i) => {
    const stream = texts.map(t => `BT /${t.font ?? 'F1'} ${t.size ?? 11} Tf 1 0 0 1 ${t.x ?? 72} ${t.y} Tm (${escape(t.text)}) Tj ET`).join('\n');
    objects[7 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << ${fonts} >> /Contents ${8 + i * 2} 0 R >>`;
    objects[8 + i * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const at: number[] = [];
  for (let i = 1; i < objects.length; i++) { at[i] = out.length; out += `${i} 0 obj\n${objects[i]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n${at.slice(1).map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(out, c => c.charCodeAt(0));
}

const SENTENCES = ['La lluvia golpeaba los cristales de la torre mientras el reloj daba las nueve.', 'Nadie recordaba ya el nombre del faro ni de quien lo había encendido por última vez.', 'Marta dejó la lámpara sobre la mesa y miró hacia el camino vacío.', 'El viento traía olor a sal y a madera quemada desde el puerto.', 'Había algo en aquella casa que respiraba despacio cuando todos dormían.'];
export const prose = (n: number, seed = 0): string => Array.from({ length: n }, (_, i) => SENTENCES[(i + seed) % SENTENCES.length]).join(' ');
export const wrap = (text: string, width: number): string[] => { const rows: string[] = ['']; for (const w of text.split(' ')) { const last = rows[rows.length - 1]; if (last.length + w.length + 1 > width) rows.push(w); else rows[rows.length - 1] = last ? `${last} ${w}` : w; } return rows; };
