/**
 * Reads JSON the way a patient person would.
 *
 * Models without structured output wrap JSON in prose, forget commas, leave
 * comments, quote with the wrong quotes or run out of room halfway. All of that
 * still contains the direction we asked for, so this reader keeps whatever it
 * can understand instead of failing.
 */
export interface Reading {
  value: unknown;
  /** False when the text ended before the JSON did. */
  complete: boolean;
}

export function readJson(source: string): Reading | null {
  const text = source.replace(/<think(?:ing)?>[\s\S]*?(?:<\/think(?:ing)?>|$)/gi, '');
  const fenced = /```[a-z]*\s*([{[][\s\S]*?)(?:```|$)/i.exec(text)?.[1];
  const body = fenced ?? text;
  const start = body.search(/[{[]/);
  if (start === -1) return null;
  try {
    return { value: JSON.parse(body.slice(start, Math.max(body.lastIndexOf('}'), body.lastIndexOf(']')) + 1)), complete: true };
  } catch {
    const reader = new Reader(body, start);
    return { value: reader.value(), complete: reader.complete };
  }
}

const CLOSERS: Record<string, string> = { '"': '"', "'": "'", '“': '”', '`': '`' };

class Reader {
  complete = true;
  private readonly text: string;
  private at: number;

  constructor(text: string, at: number) {
    this.text = text;
    this.at = at;
  }

  value(): unknown {
    this.skip();
    const c = this.text[this.at];
    if (c === undefined) return this.cut();
    if (c === '{') return this.object();
    if (c === '[') return this.array();
    if (CLOSERS[c]) return this.string(c);
    return this.bare();
  }

  private cut(): undefined {
    this.complete = false;
    return undefined;
  }

  /** Spaces, comments and, when asked, stray commas. */
  private skip(commas = false): void {
    for (;;) {
      const rest = this.text.slice(this.at, this.at + 2);
      if (rest === '//') {
        const end = this.text.indexOf('\n', this.at);
        this.at = end === -1 ? this.text.length : end;
      } else if (rest === '/*') {
        const end = this.text.indexOf('*/', this.at + 2);
        this.at = end === -1 ? this.text.length : end + 2;
      } else if (rest[0] !== undefined && (/\s/.test(rest[0]) || (commas && rest[0] === ','))) {
        this.at++;
      } else return;
    }
  }

  private object(): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    this.at++;
    for (;;) {
      this.skip(true);
      const c = this.text[this.at];
      if (c === undefined) {
        this.cut();
        return result;
      }
      if (c === '}') {
        this.at++;
        return result;
      }
      if (c === ']') return result;
      const key = CLOSERS[c] ? this.string(c) : this.word();
      this.skip();
      if (this.text[this.at] === ':' || this.text[this.at] === '=') this.at++;
      else if (this.text[this.at] === undefined) {
        this.cut();
        return result;
      } else continue;
      const value = this.value();
      if (value !== undefined && key) result[key] = value;
    }
  }

  private array(): unknown[] {
    const result: unknown[] = [];
    this.at++;
    for (;;) {
      this.skip(true);
      const c = this.text[this.at];
      if (c === undefined) {
        this.cut();
        return result;
      }
      if (c === ']') {
        this.at++;
        return result;
      }
      if (c === '}' || c === ':') return result;
      const value = this.value();
      if (value !== undefined) result.push(value);
    }
  }

  private string(open: string): string {
    const close = CLOSERS[open];
    let result = '';
    this.at++;
    for (; this.at < this.text.length; this.at++) {
      const c = this.text[this.at];
      if (c === '\\') {
        const next = this.text[++this.at];
        if (next === 'u') {
          const code = parseInt(this.text.slice(this.at + 1, this.at + 5), 16);
          if (Number.isFinite(code)) result += String.fromCharCode(code);
          this.at += 4;
        } else result += { n: '\n', t: '\t', r: '', b: '', f: '' }[next] ?? next ?? '';
      } else if (c === close && this.closes()) {
        this.at++;
        return result;
      } else result += c;
    }
    this.cut();
    return result;
  }

  /** A quote only ends the string when what follows makes sense after a string. */
  private closes(): boolean {
    const rest = /^\s*(.?)/s.exec(this.text.slice(this.at + 1, this.at + 40))?.[1] ?? '';
    return rest === '' || ',:}]=/'.includes(rest);
  }

  private word(): string {
    const match = /^[^\s:=,{}[\]"']+/.exec(this.text.slice(this.at, this.at + 80));
    if (!match) {
      this.at++;
      return '';
    }
    this.at += match[0].length;
    return match[0];
  }

  private bare(): unknown {
    const match = /^[^,}\]\n]*/.exec(this.text.slice(this.at, this.at + 400));
    const word = (match?.[0] ?? '').replace(/\/\/.*$/, '').trim();
    this.at += Math.max(1, match?.[0].length ?? 0);
    if (this.at >= this.text.length) this.complete = false;
    if (word === 'true' || word === 'True') return true;
    if (word === 'false' || word === 'False') return false;
    if (word === '' || word === 'null' || word === 'None' || word === 'undefined') return undefined;
    const number = Number(word);
    return Number.isFinite(number) ? number : word;
  }
}
