/** EPUB: a zip of web pages, with a list of the order to read them in and a table of contents. */
import { strFromU8, unzipSync } from 'fflate';
import { HTMLElement, NodeType, parse, type Node } from 'node-html-parser';
import { ITALIC_OFF, ITALIC_ON, type IndexSource } from '@nv/core';
import { bare, byHeadings, guessLanguage, isBackMatter, polish, tidy, UnreadableBook, wordsIn, type Block, type RawBook, type RawChapter } from './book.ts';

const BLOCKS = new Set(['p', 'div', 'section', 'article', 'main', 'blockquote', 'li', 'ul', 'ol', 'dl', 'dt', 'dd', 'pre', 'figure', 'figcaption', 'header', 'footer', 'center', 'address', 'hgroup', 'table', 'tr', 'td', 'th', 'tbody', 'body', 'aside']);
const SKIP = new Set(['script', 'style', 'svg', 'math', 'nav', 'head', 'template', 'audio', 'video', 'object', 'iframe', 'rt', 'rp', 'form', 'button']);
/** Project Gutenberg wraps every book in its own legal notes. */
const SKIP_CLASS = /\bpg-?(?:boilerplate|header|footer)\b/;
const SKIP_TYPE = /\b(?:footnotes?|endnotes?|rearnotes?|noteref|toc|pagebreak|landmarks|page-list|index)\b/;

const decode = (bytes: Uint8Array): string => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const named = /encoding=["']([\w-]+)["']/i.exec(strFromU8(bytes.subarray(0, 200), true))?.[1];
  try { return new TextDecoder(named ?? 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
};

const local = (e: HTMLElement): string => (e.rawTagName ?? '').toLowerCase().replace(/^.*:/, '');
const all = (root: HTMLElement, name: string): HTMLElement[] => {
  const out: HTMLElement[] = [];
  const walk = (e: HTMLElement): void => { for (const n of e.childNodes) if (n instanceof HTMLElement) { if (local(n) === name) out.push(n); walk(n); } };
  walk(root);
  return out;
};
const attr = (e: HTMLElement, name: string): string => e.attributes[name] ?? e.attrs[name.toLowerCase()] ?? '';
const xml = (text: string): HTMLElement => parse(text.replace(/<\?xml[^>]*\?>/, ''), { lowerCaseTagName: false, comment: false });

/** Resolves `../Text/ch1.xhtml#start` against the folder of the file that says it. */
function resolve(base: string, href: string): { path: string; fragment: string } {
  const [file, fragment = ''] = href.split('#'), parts = base.split('/').slice(0, -1);
  let clean = file;
  try { clean = decodeURIComponent(file); } catch { /* a stray % is part of the name */ }
  for (const piece of clean.split('/')) { if (piece === '..') parts.pop(); else if (piece && piece !== '.') parts.push(piece); }
  return { path: file ? parts.join('/') : base, fragment };
}

interface Mark { path: string; fragment: string; title: string; depth: number }

/** A small file can hold a huge one, and it would take all the memory. */
const LARGEST = 600 * 1024 * 1024;

export function readEpub(bytes: Uint8Array): RawBook {
  let files: Record<string, Uint8Array>, size = 0;
  try {
    files = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (/\.(?:ttf|otf|woff2?|mp3|mp4|m4a|css|js)$/i.test(name)) return false;
        if ((size += originalSize) > LARGEST) throw new Error('Too large.');
        return true;
      },
    });
  } catch {
    throw new UnreadableBook(size > LARGEST ? 'Lo que hay dentro del EPUB es demasiado grande.' : 'El archivo EPUB está dañado y no se puede abrir.');
  }
  const lower = new Map(Object.keys(files).map(k => [k.toLowerCase(), k]));
  const file = (path: string): Uint8Array | undefined => files[path] ?? files[lower.get(path.toLowerCase()) ?? ''];
  if (file('META-INF/rights.xml') || (file('META-INF/encryption.xml') && /content\.opf|xhtml|html/i.test(decode(file('META-INF/encryption.xml')!)))) throw new UnreadableBook('Este EPUB tiene protección anticopia (DRM) y su texto está cifrado.');

  const container = file('META-INF/container.xml');
  const root = (container && attr(all(xml(decode(container)), 'rootfile')[0] ?? xml(''), 'full-path')) || Object.keys(files).find(k => k.endsWith('.opf'));
  const opf = root ? file(root) : undefined;
  if (!root || !opf) throw new UnreadableBook('El archivo no parece un EPUB válido: le falta el índice interno.');
  const pack = xml(decode(opf));

  const manifest = new Map(all(pack, 'item').map(e => [attr(e, 'id'), { path: resolve(root, attr(e, 'href')).path, type: attr(e, 'media-type'), properties: attr(e, 'properties') }]));
  const spine = all(pack, 'itemref').filter(e => attr(e, 'linear') !== 'no').map(e => manifest.get(attr(e, 'idref'))).filter(i => i !== undefined && /html|xml/.test(i.type)).map(i => i!.path);
  if (!spine.length) spine.push(...Object.keys(files).filter(k => /\.x?html?$/i.test(k)).sort());

  // Everything as one long list of blocks, remembering where files and anchors are.
  const blocks: Block[] = [], places = new Map<string, number>(), kinds = new Map<string, string>(), pages = new Map<string, HTMLElement>();
  for (const path of spine) {
    const page = file(path);
    if (!page) continue;
    places.set(path, blocks.length);
    const doc = parse(decode(page), { comment: false, blockTextElements: { script: false, style: false } }), body = doc.querySelector('body') ?? doc;
    pages.set(path, body);
    kinds.set(path, `${attr(body, 'epub:type')} ${attr(body.querySelector('section') ?? body, 'epub:type')}`);
    collect(body, blocks, id => { const key = `${path}#${id}`; if (!places.has(key)) places.set(key, blocks.length); });
  }

  let marks = contents(manifest, file, pack).filter(m => places.has(m.path));
  if (marks.length < 2) marks = linked(pages) ?? marks;
  const text = (name: string): string => tidy(all(pack, name)[0]?.text ?? '');
  const sample = blocks.slice(0, 1500).map(b => b.text).join(' ').slice(0, 60000);
  const language = (text('language') || guessLanguage(sample)).slice(0, 2).toLowerCase();
  const { list, index } = divide(blocks, places, marks, spine, kinds), chapters = polish(list, language);
  if (!chapters.length) throw new UnreadableBook('No encontré texto en este EPUB. Puede que sus páginas sean imágenes.');
  const creators = all(pack, 'creator'), author = creators.map(c => tidy(c.text)).filter(Boolean).slice(0, 2).join(', ');
  return { title: text('title'), author, language, cover: findCover(manifest, file, pack), chapters, index, blocks };
}

/** Walks the page turning elements into paragraphs. */
function collect(root: HTMLElement, blocks: Block[], anchor: (id: string) => void): void {
  let text = '', level = 0;
  const flush = (): void => { const clean = tidy(text); if (clean) blocks.push({ text: clean, level }); text = ''; };
  const visit = (node: Node, italic: boolean): void => {
    if (node.nodeType === NodeType.TEXT_NODE) { text += node.text.replace(/\s+/g, ' '); return; }
    if (!(node instanceof HTMLElement)) return;
    const name = local(node), type = `${attr(node, 'epub:type')} ${attr(node, 'role')}`;
    if (SKIP.has(name) || SKIP_TYPE.test(type) || SKIP_CLASS.test(`${attr(node, 'class')} ${attr(node, 'id')}`) || node.hasAttribute('hidden')) { const id = attr(node, 'id'); if (id) anchor(id); return; }
    // Little numbers that point to notes.
    if ((name === 'sup' || name === 'a') && /^[\s[(]*[\d*†‡]{1,4}[\s\])]*$/.test(node.text)) return;
    const heading = /^h[1-6]$/.test(name), block = heading || BLOCKS.has(name);
    if (block) flush();
    const id = attr(node, 'id') || (name === 'a' ? attr(node, 'name') : '');
    if (id) anchor(id);
    if (name === 'br') { if (level) text += ' '; else flush(); return; }
    if (name === 'hr') { flush(); blocks.push({ text: '* * *', level: 0 }); return; }
    if (name === 'img' || name === 'image') return;
    const before = level;
    if (heading) level = Number(name[1]);
    const slanted = !italic && !heading && (name === 'i' || name === 'em' || name === 'cite' || /font-style:\s*italic/.test(attr(node, 'style')) || /\b(?:italics?|cursiva|ital)\b/i.test(attr(node, 'class')));
    if (slanted && !block) text += ITALIC_ON;
    const from = blocks.length;
    for (const child of node.childNodes) visit(child, italic || slanted);
    if (slanted && !block) text += ITALIC_OFF;
    if (block) flush();
    if (slanted && block) for (let i = from; i < blocks.length; i++) if (!blocks[i].level) blocks[i].text = `${ITALIC_ON}${bare(blocks[i].text)}${ITALIC_OFF}`;
    level = before;
  };
  visit(root, false);
  flush();
}

type Manifest = Map<string, { path: string; type: string; properties: string }>;

/** The table of contents, from the modern document or from the old one. */
function contents(manifest: Manifest, file: (path: string) => Uint8Array | undefined, pack: HTMLElement): Mark[] {
  const items = [...manifest.values()], marks: Mark[] = [];
  const modern = items.find(i => /\bnav\b/.test(i.properties)), page = modern && file(modern.path);
  if (modern && page) {
    const doc = parse(decode(page), { comment: false }), navs = doc.querySelectorAll('nav'), nav = navs.find(n => /\btoc\b/.test(attr(n, 'epub:type'))) ?? navs[0];
    const walk = (list: HTMLElement, depth: number): void => {
      for (const li of list.childNodes) {
        if (!(li instanceof HTMLElement) || local(li) !== 'li') continue;
        const link = li.childNodes.find((n): n is HTMLElement => n instanceof HTMLElement && ['a', 'span', 'p'].includes(local(n))), a = link && (local(link) === 'a' ? link : link.querySelector('a'));
        if (a) marks.push({ ...resolve(modern.path, attr(a, 'href')), title: tidy(a.text), depth });
        const inner = li.childNodes.find((n): n is HTMLElement => n instanceof HTMLElement && local(n) === 'ol');
        if (inner) walk(inner, depth + 1);
      }
    };
    const list = nav?.querySelector('ol');
    if (list) walk(list, 0);
  }
  if (marks.length > 1) return marks;
  const old = manifest.get(attr(all(pack, 'spine')[0] ?? pack, 'toc')) ?? items.find(i => /ncx/.test(i.type)), ncx = old && file(old.path);
  if (!old || !ncx) return marks;
  const walk = (e: HTMLElement, depth: number): void => {
    for (const n of e.childNodes) {
      if (!(n instanceof HTMLElement) || local(n) !== 'navpoint') continue;
      const label = n.childNodes.find((c): c is HTMLElement => c instanceof HTMLElement && local(c) === 'navlabel'), content = n.childNodes.find((c): c is HTMLElement => c instanceof HTMLElement && local(c) === 'content');
      if (content) marks.push({ ...resolve(old.path, attr(content, 'src')), title: tidy(label?.text ?? ''), depth });
      walk(n, depth + 1);
    }
  };
  const map = all(xml(decode(ncx)), 'navmap')[0];
  if (map) walk(map, 0);
  return marks;
}

/** Some books only have a page of links at the beginning, made by hand. */
function linked(pages: ReadonlyMap<string, HTMLElement>): Mark[] | null {
  for (const [path, body] of pages) {
    const marks = body.querySelectorAll('a').flatMap((a): Mark[] => {
      const href = attr(a, 'href'), title = tidy(a.text);
      if (!href || /^\w+:/.test(href) || !/[\p{L}\p{N}]/u.test(title)) return [];
      const to = resolve(path, href);
      return pages.has(to.path) && (to.path !== path || to.fragment) ? [{ ...to, title, depth: 0 }] : [];
    });
    // A page of notes or a chapter with links in it has much more text than links.
    if (marks.length > 2 && marks.reduce((n, m) => n + m.title.length, 0) > tidy(body.text).length * 0.6) return marks;
  }
  return null;
}

function divide(blocks: Block[], places: Map<string, number>, marks: Mark[], spine: string[], kinds: Map<string, string>): { list: RawChapter[]; index: IndexSource } {
  const loose = (from: number, to: number): string[] => blocks.slice(from, to).map(b => b.text);
  const total = wordsIn(blocks.map(b => b.text));
  // Where each entry of the contents begins.
  const cuts = new Map<number, string>();
  for (const m of marks) {
    const at = places.get(`${m.path}#${m.fragment}`) ?? places.get(m.path)!, before = cuts.get(at);
    if (at < blocks.length) cuts.set(at, before && before !== m.title && !isBackMatter(before) ? `${before} · ${m.title}` : m.title);
  }
  const starts = [...cuts.keys()].sort((a, b) => a - b);
  const listed: RawChapter[] = [];
  if (starts.length) {
    if (starts[0] > 0) listed.push({ title: '', paragraphs: loose(0, starts[0]) });
    starts.forEach((from, i) => listed.push({ title: cuts.get(from)!, paragraphs: loose(from, starts[i + 1] ?? blocks.length) }));
  }
  // A good table of contents covers the book with chapters of a normal size.
  const largest = Math.max(0, ...listed.map(c => wordsIn(c.paragraphs)));
  if (listed.length > 1 && (largest < 16000 || largest < total * 0.4)) {
    // What comes before the first entry is the cover and the legal text, unless it is long.
    return { list: listed.filter((c, i) => i > 0 || starts[0] === 0 || wordsIn(c.paragraphs) > 900), index: 'contents' };
  }
  if (blocks.some(b => b.level > 0)) { const headed = byHeadings(blocks); if (headed.filter(c => wordsIn(c.paragraphs) > 100).length > 1) return { list: headed, index: 'headings' }; }
  const files = spine.filter(p => places.has(p) && !/\b(?:cover|titlepage|copyright-page|toc)\b/.test(kinds.get(p) ?? '')).map((path, i, list) => {
    const from = places.get(path)!, to = i + 1 < list.length ? places.get(list[i + 1])! : blocks.length, first = blocks[from];
    return { title: first?.level ? bare(first.text) : '', paragraphs: loose(from, to) };
  });
  return { list: files, index: 'none' };
}

function findCover(manifest: Manifest, file: (path: string) => Uint8Array | undefined, pack: HTMLElement): RawBook['cover'] {
  const items = [...manifest.entries()], id = all(pack, 'meta').find(e => attr(e, 'name') === 'cover');
  const found = items.find(([, i]) => /cover-image/.test(i.properties)) ?? (id && items.find(([k, i]) => k === attr(id, 'content') && i.type.startsWith('image/'))) ?? items.find(([k, i]) => i.type.startsWith('image/') && /cover|portada|cubierta/i.test(`${k} ${i.path}`));
  const bytes = found && file(found[1].path);
  return found && bytes && /jpe?g|png|webp|gif/.test(found[1].type) ? { type: found[1].type.replace('image/jpg', 'image/jpeg'), bytes } : undefined;
}
