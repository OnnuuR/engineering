/**
 * Formüldeki her sembolün düz açıklaması. Sözlük ders başınadır (`src/content/glossary/`); sayfada başka anlam taşıyan harf
 * sayfanın kendi kaydıyla ezilir. Formülde geçip sözlükte olmayan sembol derlemeyi durdurur: açıklamasız sembol kalamaz.
 */
export interface SymbolEntry {
  id: string;
  latex: string;
  name: string;
  plain: string;
  unit?: string | undefined;
  unitName?: string | undefined;
  feel?: string | undefined;
}
export interface SubscriptEntry {
  latex: string;
  plain: string;
}
/** Harf olmayan işaret: `\int`, `\partial`, `\approx`. Dokununca açıklanır, formülün altındaki listede yer almaz. */
export type SignEntry = Pick<SymbolEntry, 'latex' | 'name' | 'plain'>;
export interface SymbolBook {
  symbols: SymbolEntry[];
  subscripts: SubscriptEntry[];
  signs?: SignEntry[];
}

/** Formülde bulunan bir sembol: kaynaktaki yeri, tabanı ve alt simgesi. İşaretin sınırları (`\int_0^x`) kendi içinde taranır. */
interface Token {
  start: number;
  end: number;
  base: string;
  sub: string;
  sign?: boolean;
}

/** Sembol olmayan komutlar: yapı, işleç ve biçim. Bağımsız değişkenlerinin içi yine taranır. */
const STRUCTURE = new Set(
  ('frac tfrac dfrac sqrt left right big Big bigl bigr Bigl Bigr cdot times div pm mp approx simeq sim equiv neq ne le leq ge geq ll gg to rightarrow Rightarrow ' +
    'Longrightarrow longrightarrow Leftrightarrow quad qquad int oint sum prod partial nabla sin cos tan arcsin arctan ln log exp min max displaystyle textstyle begin end ' +
    'underbrace overbrace underline overline ldots cdots dots propto circ prime degree htmlData st dy el lvert rvert langle rangle hspace mkern kern text textbf mathrm operatorname infty pi').split(' '),
);

const groupEnd = (latex: string, open: number): number => {
  let depth = 0;
  for (let i = open; i < latex.length; i++) {
    if (latex[i] === '{') depth++;
    else if (latex[i] === '}' && --depth === 0) return i + 1;
  }
  return latex.length;
};

/** `x`, `{…}` ya da `\komut`: bir bağımsız değişkenin sonu. */
const argumentEnd = (latex: string, at: number): number => {
  if (latex[at] === '{') return groupEnd(latex, at);
  const command = /^\\[a-zA-Z]+/.exec(latex.slice(at));
  if (!command) return at + 1;
  const end = at + command[0].length;
  return latex[end] === '{' ? groupEnd(latex, end) : end;
};

/** Süslü parantezsiz bağımsız değişken (`\int_0^x`, `\sqrt f`): işaretlenince tek harf olmaktan çıkar, öbeğe alınmalıdır. */
const takesOneToken = (before: string): boolean => /(?:[_^]|\\(?:sqrt|[td]?frac))\s*$/.test(before);

const bare = (group: string): string => group.replace(/^\{([\s\S]*)\}$/, '$1').trim();

/** Formüldeki semboller, sırasıyla. `known`: bütün olarak aranacak bileşik adlar (`\Delta p`, `\mathrm{Re}`). */
function tokensOf(latex: string, known: ReadonlySet<string>): Token[] {
  const found: Token[] = [];
  let i = 0;
  while (i < latex.length) {
    const rest = latex.slice(i);
    let base = '';
    let end = i;
    const command = /^\\([a-zA-Z]+)\s*/.exec(rest);
    if (command) {
      const name = command[1]!;
      const after = i + command[0].length;
      if (['text', 'textbf', 'hspace', 'mkern', 'begin', 'end'].includes(name)) {
        const stop = argumentEnd(latex, after);
        // Açıklaması olan sözcük (`\text{sabit}`) semboldür.
        if (known.has(latex.slice(i, stop))) found.push({ start: i, end: stop, base: latex.slice(i, stop), sub: '' });
        i = stop;
        continue;
      }
      if (name === 'mathrm' || name === 'operatorname') {
        end = argumentEnd(latex, after);
        base = `\\mathrm{${bare(latex.slice(after, end))}}`;
        if (!known.has(base)) {
          i = end;
          continue;
        }
      } else if (['dot', 'vec', 'bar', 'hat'].includes(name)) {
        end = argumentEnd(latex, after);
        base = `\\${name}{${bare(latex.slice(after, end))}}`;
      } else if (name === 'Delta') {
        const target = /^(\\[a-zA-Z]+|[A-Za-z])/.exec(latex.slice(after));
        const joined = target && `\\Delta ${target[0]}`;
        const whole = joined && [...known].some((latex) => latex === joined || latex.startsWith(`${joined}_`));
        [base, end] = whole ? [joined, after + target![0].length] : ['\\Delta', i + 6];
      } else if (STRUCTURE.has(name)) {
        if (known.has(`\\${name}`)) {
          let stop = i + 1 + name.length;
          while (latex[stop] === '_' || latex[stop] === '^') stop = argumentEnd(latex, stop + 1);
          found.push({ start: i, end: stop, base: `\\${name}`, sub: '', sign: true });
          i = stop;
        } else {
          i = after;
        }
        continue;
      } else {
        base = `\\${name}`;
        end = i + 1 + name.length;
      }
    } else if (/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(latex[i]!)) {
      base = latex[i]!;
      end = i + 1;
      if (latex.startsWith('^*', end) && known.has(`${base}^*`)) {
        base += '^*';
        end += 2;
      }
    } else {
      i += latex[i] === '\\' ? 2 : 1;
      // Satır sonunun aralığı sembol taşımaz: `\\[6pt]`.
      if (rest.startsWith('\\\\[')) i = latex.indexOf(']', i) + 1;
      continue;
    }
    while (latex[end] === "'") {
      base += "'";
      end++;
    }
    let sub = '';
    if (latex[end] === '_') {
      const stop = argumentEnd(latex, end + 1);
      sub = bare(latex.slice(end + 1, stop));
      end = stop;
      // Üs, alt simgeyle üst üste durmalı: `v_1^2` tek parça işaretlenir.
      if (latex[end] === '^') end = argumentEnd(latex, end + 1);
    }
    found.push({ start: i, end, base, sub });
    i = end;
  }
  return found;
}

/** Bir formülde ya da formül grubunda açıklanan sembol: aynı tabanın alt simgeleri tek satırda toplanır. */
export interface Explained {
  entry: SymbolEntry;
  latexes: string[];
  subs: SubscriptEntry[];
}

/** Sayfanın sembol kaydı: dokunulan sembolün açıklaması bu listeden okunur (`data-sym` = sıra numarası). */
export interface PageSymbol {
  latex: string;
  entry: SymbolEntry;
  sub?: SubscriptEntry | undefined;
}

export function createExplainer(book: SymbolBook, where: string) {
  const symbols = new Map(book.symbols.map((entry) => [entry.latex.replace(/\s+/g, ' '), entry]));
  const subscripts = new Map(book.subscripts.map((entry) => [entry.latex, entry]));
  const signs = new Map((book.signs ?? []).map((entry) => [entry.latex, { id: entry.latex, ...entry }]));
  const known = new Set([...symbols.keys(), ...signs.keys()]);
  const page: PageSymbol[] = [];

  const resolve = ({ base, sub, sign }: Token, latex: string): PageSymbol => {
    if (sign) return { latex: base, entry: signs.get(base)! };
    const variants = sub ? [`${base}_${sub}`, `${base}_{${sub}}`] : [base];
    for (const variant of variants) {
      const entry = symbols.get(variant);
      if (entry) return { latex: sub ? `${base}_{${sub}}` : base, entry };
    }
    const entry = symbols.get(base);
    if (!entry) throw new Error(`${where}: "${latex}" formülündeki ${base}${sub ? `_{${sub}}` : ''} sembolünün açıklaması yok (src/content/glossary/)`);
    const subscript = subscripts.get(sub);
    if (!subscript) throw new Error(`${where}: "${latex}" formülündeki ${base}_{${sub}} sembolünün "${sub}" alt simgesinin açıklaması yok (src/content/glossary/)`);
    return { latex: `${base}_{${sub}}`, entry, sub: subscript };
  };

  return {
    page,
    /** Her sembolü dokunulabilir kılar: `v_1` -> `\htmlData{sym=4}{v_1}`. */
    annotate(latex: string): string {
      let out = '';
      let at = 0;
      for (const token of tokensOf(latex, known)) {
        const symbol = resolve(token, latex);
        let index = page.findIndex((other) => other.latex === symbol.latex);
        if (index < 0) index = page.push(symbol) - 1;
        const own = latex.slice(token.start, token.end);
        const inside = token.sign ? token.base + this.annotate(own.slice(token.base.length)) : own;
        const marked = `\\htmlData{sym=${index}}{${inside}}`;
        out += latex.slice(at, token.start) + (takesOneToken(latex.slice(0, token.start)) ? `{${marked}}` : marked);
        at = token.end;
      }
      return out + latex.slice(at);
    },
    /** Formüllerin sembol listesi, ilk geçtikleri sırayla. */
    listOf(latexes: readonly string[]): Explained[] {
      const rows = new Map<string, Explained>();
      for (const latex of latexes) {
        for (const token of tokensOf(latex, known).flatMap((token) => (token.sign ? tokensOf(latex.slice(token.start + token.base.length, token.end), known) : [token]))) {
          const symbol = resolve(token, latex);
          const row = rows.get(symbol.entry.id) ?? { entry: symbol.entry, latexes: [], subs: [] };
          if (!row.latexes.includes(symbol.latex)) row.latexes.push(symbol.latex);
          if (symbol.sub && !row.subs.includes(symbol.sub)) row.subs.push(symbol.sub);
          rows.set(symbol.entry.id, row);
        }
      }
      return [...rows.values()];
    },
  };
}

export type Explainer = ReturnType<typeof createExplainer>;
