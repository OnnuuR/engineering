import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import remarkMath from 'remark-math';
import { parse as parseSvelte } from 'svelte/compiler';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { countWords } from '@/lib/content/reading-time';
import { remarkSubscripts } from '@/lib/content/remark-subscripts';
import { remarkTieUnits } from '@/lib/content/remark-tie-units';
import { symbolHtml, symbolParts, symbolPlain, symbolText } from '@/lib/symbols';
import { stringsIn, yaml } from '../build/support/content';
import { ROOT } from '../build/support/dist';

/** Sitenin MDX derleyicisi (`@astrojs/mdx`in bağımlılığı): gövde gerçek ayrıştırıcıdan geçer. */
const { compile, createProcessor } = (await import(
  pathToFileURL(createRequire(createRequire(import.meta.url).resolve('@astrojs/mdx')).resolve('@mdx-js/mdx')).href
)) as {
  compile(source: string, options: object): Promise<{ toString(): string }>;
  createProcessor(options: object): { parse(source: string): object };
};

describe('alt simgenin yazımı', () => {
  it.each<[source: string, ...parts: string[]]>([
    // Alt çizgi: harf, sözcük, harfle rakam, sonsuz ve dik
    ['T_H', 'T', 'H'],
    ['σ_akma', 'σ', 'akma'],
    ['h_2s', 'h', '2s'],
    ['r_b1', 'r', 'b1'],
    ['V_∞', 'V', '∞'],
    ['d_⊥', 'd', '⊥'],
    ['NPSH_a', 'NPSH', 'a'],
    // Üstü noktalı ya da üslü taban
    ['Q̇_L', 'Q̇', 'L'],
    ['v′₂', 'v′', '2'],
    // Süslü parantez: virgül, boşluk ve üssü alt simgenin içindedir
    ['σ_{x′}', 'σ', 'x′'],
    ['τ_{x′y′}', 'τ', 'x′y′'],
    ['p_{2,mutlak}', 'p', '2,mutlak'],
    ['T_{en çok}', 'T', 'en çok'],
    // Unicode yazım, eğik çizgili ve virgüllü olanı ve karışığı da
    ['L₁₀', 'L', '10'],
    ['ωₙ', 'ω', 'n'],
    ['Fe₃C', 'Fe', '3', 'C'],
    ['t₈/₅', 't', '8/5'],
    ['p₀,₃', 'p', '0,3'],
    ['r_b₁', 'r', 'b1'],
    // Alt simgeyi kesme, üs, üssü, işleç ve boşluk bitirir
    ["T_H'yi", 'T', 'H', "'yi"],
    ["σ_akma'dan", 'σ', 'akma', "'dan"],
    ['V_∞²', 'V', '∞', '²'],
    ['v_A′', 'v', 'A', '′'],
    ['P/P_kr', 'P/P', 'kr'],
    ['A₁/A₂', 'A', '1', '/A', '2'],
    ['v₁, v₂', 'v', '1', ', v', '2'],
    ['A₁v₁', 'A', '1', 'v', '1'],
    ['F_c = 5', 'F', 'c', ' = 5'],
    ['(p_atm − p_v)/(ρg)', '(p', 'atm', ' − p', 'v', ')/(ρg)'],
  ])('%s', (source, ...parts) => {
    expect(symbolParts(source)).toEqual(parts);
  });

  it('harften sonra gelmeyen ya da ardında alt simge olmayan alt çizgi ve yerleşik bitişik adlar olduğu gibi kalır', () => {
    for (const text of ['', '_başta', 'a _ b', '5_2', 'x_', 'σ_{x′', '10²', 'TH', 'Re', 'Ma', 'Bi', 'COP', 'NTU', 'KL', 'CG', 'ρg', 'ωv', 'mv', 'ΔT', '₁']) {
      expect(symbolParts(text), text).toEqual([text]);
    }
  });
});

describe('alt simgenin çıktıları', () => {
  it('HTML: alt simge işaretlenir, metnin geri kalanı kaçışlanır', () => {
    expect(symbolHtml("T_H'yi 5 < σ_{x′} & \"r_b1\"")).toBe("T<sub>H</sub>'yi 5 &lt; σ<sub>x′</sub> &amp; &quot;r<sub>b1</sub>&quot;");
    expect(symbolHtml('σ_{a<b}')).toBe('σ<sub>a&lt;b</sub>');
    expect(symbolHtml('Alt simgesiz metin')).toBe('Alt simgesiz metin');
  });

  it('ekran okuyucuya verilen metin, görünen yazının metnidir', () => {
    for (const text of ['Soğuk kaynak T_L', 'L₁₀ ömrü', "σ_{x′}'nin yeri", 't₈/₅ = 11,5 s']) {
      expect(symbolText(text), text).toBe(symbolHtml(text).replace(/<\/?sub>/g, ''));
      expect(symbolText(text), text).not.toMatch(/[_{}₀-₉]/u);
    }
  });

  it.each([
    // Unicode alt simge olduğu gibi kalır, alt çizgili olan ona çevrilir
    ['Rulman ömrü: L₁₀', 'Rulman ömrü: L₁₀'],
    ['Soğuma süresi (t₈/₅)', 'Soğuma süresi (t₈/₅)'],
    ['v_2 ve h_2s', 'v₂ ve h₂ₛ'],
    ["M_s'nin altı", "Mₛ'nin altı"],
    // Bir karakterinin bile karşılığı yoksa bitişik yazılır
    ['Verim neden 1 − T_L/T_H?', 'Verim neden 1 − TL/TH?'],
    ['r_b₁, F_ön, V_∞, σ_{x′}', 'rb1, Fön, V∞, σx′'],
  ])('düz yazı (`<title>`, meta, fare ipucu): %s', (source, plain) => {
    expect(symbolPlain(source)).toBe(plain);
  });

  it('okuma süresi yazımdan etkilenmez: alt simgeli büyüklük tek sözcüktür', () => {
    expect(countWords("T_H, σ_akma ve K_i'nin")).toBe(countWords("TH, σakma ve Ki'nin"));
    expect(countWords('σ_{x′} ile L₁₀')).toBe(3);
  });

  it('MDX gövdesinde gerçek alt simge olur; formüle, koda, bağlantının adresine ve vurguya dokunulmaz', async () => {
    const source = "T_H'den A₂ = 5 kPa ve **M_s**; $T_H$, `T_H`, [K_p](/a_b/), σ_\\{x′\\}, _vurgu_ ve σ_m ile σ_a.";
    const code = (await compile(source, { jsx: true, remarkPlugins: [remarkMath, remarkTieUnits, remarkSubscripts] })).toString();
    const html = /return (<_components[\s\S]*>);/.exec(code)![1]!.replaceAll('_components.', '').replace(/\{"((?:[^"\\]|\\.)*)"\}/g, '$1');
    expect(html).toBe(
      "<p>T<sub>H</sub>'den A<sub>2</sub>\u00a0=\u00a05\u202fkPa ve <strong>M<sub>s</sub></strong>; " +
        '<code className="language-math math-inline">T_H</code>, <code>T_H</code>, <a href="/a_b/">K<sub>p</sub></a>, σ<sub>x′</sub>, ' +
        '<em>vurgu</em> ve σ<sub>m</sub> ile σ<sub>a</sub>.</p>',
    );
  });
});

describe('depodaki bütün gerçek metinler', () => {
  interface Source {
    where: string;
    text: string;
  }
  const filesUnder = (directory: string, extension: RegExp): string[] =>
    readdirSync(path.join(ROOT, directory), { recursive: true, encoding: 'utf8' })
      .filter((file) => extension.test(file))
      .map((file) => path.join(directory, file))
      .sort();
  const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');

  /** Öğrencinin okumadığı alanlar: formüller, adresler, kimlikler. */
  const NOT_TEXT = /latex(?:Narrow)?$|(?:^|\.)(?:url|canonical_id|short_id|id|component|topic|see|preset|unlocks|quantity|param|misconception|after|course|discipline)$|(?:requires|misconceptions|primary|secondary|stops|laterNo)\[/;
  const fields = (file: string, source: string): Source[] =>
    stringsIn(yaml.parse(source)).flatMap(({ at, text }) => (NOT_TEXT.test(at) ? [] : [{ where: `${file} ${at}`, text }]));

  /** MDX gövdesinin düz metin düğümleri, eklentinin gördüğü gibi. */
  const mdx = createProcessor({ remarkPlugins: [remarkMath] });
  const textNodes = (node: { type?: string; value?: string; children?: object[] }): string[] =>
    node.type === 'text' ? [node.value ?? ''] : (node.children ?? []).flatMap(textNodes);

  const content: Source[] = [
    ...filesUnder('src/content', /\.yaml$/).flatMap((file) => fields(file, read(file))),
    ...filesUnder('src/content', /\.mdx$/).flatMap((file) => {
      const [, front = '', body = ''] = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(read(file)) ?? [];
      return [...fields(file, front), ...textNodes(mdx.parse(body)).map((text) => ({ where: `${file} gövde`, text }))];
    }),
  ];

  /** Simülasyonların, görünümlerin ve adaların dizgeleri: tırnaklı ve şablonlu dizgeler, işaretlemedeki metin. */
  const code: Source[] = ['src/lib/sim', 'src/components'].flatMap((directory) =>
    filesUnder(directory, /\.(?:ts|svelte)$/).flatMap((file) => {
      const found: string[] = [];
      if (file.endsWith('.ts')) {
        const visit = (node: ts.Node): void => {
          if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) found.push(node.text);
          ts.forEachChild(node, visit);
        };
        visit(ts.createSourceFile(file, read(file), ts.ScriptTarget.ESNext));
      } else {
        const { instance, module, fragment } = parseSvelte(read(file), { modern: true });
        const visit = (node: unknown): void => {
          if (!node || typeof node !== 'object') return;
          const { type, data, value } = node as { type?: string; data?: unknown; value?: unknown };
          if (type === 'Text') found.push(data as string);
          if (type === 'Literal' && typeof value === 'string') found.push(value);
          if (type === 'TemplateElement') found.push((value as { cooked: string }).cooked);
          Object.values(node).forEach(visit);
        };
        [instance, module, fragment].forEach(visit);
      }
      return found.map((text) => ({ where: file, text }));
    }),
  );

  /**
   * Yanlış eşleşmenin izleri. Taban bir simgedir, sözcüğün son harfi değil (`canonical_id`): önünde en çok iki harf daha
   * durur ("ρgh_L", "Fe₃C", "log₁₀") ya da büyük harfli bir kısaltmadır ("NPSH_a"). Ek kesmeyle ayrılır: alt simge
   * büyük harften küçük harfe geçmez ("T_Hden"), ardına en çok bir harf, sıradaki çarpan yapışır ("A₁v₁"; "v₁in" değil).
   */
  function wrongMatches({ where, text }: Source): string[] {
    const parts = symbolParts(text);
    return parts.flatMap((sub, i) => {
      if (i % 2 === 0) return [];
      const taken = /[\p{L}\p{M}]*$/u.exec(parts[i - 1]!)![0];
      const next = /^\p{L}*/u.exec(parts[i + 1] ?? '')![0];
      const wrong = (taken.length > 3 && !/^\p{Lu}+$/u.test(taken)) || /\p{Lu}\p{Ll}/u.test(sub) || next.length > 1;
      return wrong ? [`${where}: ${parts[i - 1]!.slice(-20)}«${sub}»${(parts[i + 1] ?? '').slice(0, 12)}`] : [];
    });
  }
  const matches = (sources: Source[]): number => sources.reduce((sum, { text }) => sum + Math.floor(symbolParts(text).length / 2), 0);

  it('taramanın kendisi yanlış eşleşmeyi tanır', () => {
    const wrong = (text: string) => wrongMatches({ where: '', text }).length;
    for (const text of ['canonical_id', 'back_forward', 'T_Hden', 'v₁in']) expect(wrong(text), text).toBe(1);
    for (const text of ["T_H'den", "v₁'in", 'Δp = ρgh_L', 'Fe₃C', 'log₁₀ω', 'NPSH_a', 'A₁v₁', '½mv₁²']) expect(wrong(text), text).toBe(0);
  });

  it('içerikte her alt simge bir büyüklüğündür; alt çizgi de Unicode alt simge de artakalmaz', () => {
    expect(matches(content)).toBeGreaterThan(300);
    expect(content.flatMap(wrongMatches)).toEqual([]);
    expect(content.filter(({ text }) => /[_₀-₉ₐ-ₜᵢ-ᵥ]/u.test(symbolText(text))).map(({ where, text }) => `${where}: ${text}`)).toEqual([]);
  });

  it('simülasyonların, görünümlerin ve adaların yazılarında her alt simge bir büyüklüğündür', () => {
    expect(matches(code)).toBeGreaterThan(100);
    expect(code.flatMap(wrongMatches)).toEqual([]);
  });
});
