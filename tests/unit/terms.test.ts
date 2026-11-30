import { readFile } from 'node:fs/promises';
import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { KATEX_MACROS, KATEX_OPTIONS } from '@/lib/math/katex-options';
import { TERM_MACROS, isTermKind, termKindsIn, unbracedTermsIn, type TermKind } from '@/lib/sim/terms';

const KINDS = Object.keys(TERM_MACROS) as TermKind[];

describe('terim sözlüğü', () => {
  it('her türün kendi makrosu vardır', () => {
    const macros = Object.values(TERM_MACROS);
    expect(KINDS.length).toBeGreaterThan(0);
    expect(new Set(macros).size).toBe(macros.length);
    for (const macro of macros) expect(macro).toMatch(/^\\[a-z]+$/);
  });

  it('tür adını tanır; başka her şeyi reddeder', () => {
    for (const kind of KINDS) expect(isTermKind(kind), kind).toBe(true);
    for (const value of ['', 'Static', 'toString', 'constructor', null, undefined, 1]) {
      expect(isTermKind(value), String(value)).toBe(false);
    }
  });

  it('LaTeX kaynağındaki terim türlerini sözlük sırasıyla ve yinelemeden verir', () => {
    expect(termKindsIn('\\el{\\rho g z} + \\st{p} + \\st{p_0}')).toEqual(['static', 'elevation']);
    expect(termKindsIn('p + \\tfrac{1}{2}\\rho v^2')).toEqual([]);
    // Makro yalnızca bağımsız değişkeniyle birlikte sayılır: aynı harflerle başlayan komut terim değildir.
    expect(termKindsIn('\\stackrel{a}{b} + \\ell + \\dying{x}')).toEqual([]);
  });
});

describe('parantezsiz terim makroları', () => {
  // KaTeX makronun bağımsız değişkenini parantezsiz de alır ve terimi renklendirir.
  const FORMS = (macro: string) => [`${macro} v`, `${macro}\\rho`, `${macro} {v}`];

  it('KaTeX parantezsiz biçimi de terim olarak işaretler; termKindsIn bunları da bulur', () => {
    for (const kind of KINDS) {
      for (const form of FORMS(TERM_MACROS[kind])) {
        expect(katex.renderToString(form, KATEX_OPTIONS), form).toContain(`data-hl="${kind}"`);
        expect(termKindsIn(form), form).toEqual([kind]);
      }
    }
  });

  it('unbracedTermsIn yalnızca `\\makro{…}` dışındaki yazımları bildirir', () => {
    for (const kind of KINDS) {
      for (const form of FORMS(TERM_MACROS[kind])) expect(unbracedTermsIn(form), form).toEqual([kind]);
      expect(unbracedTermsIn(`${TERM_MACROS[kind]}{v}`)).toEqual([]);
    }
    // Aynı harflerle başlayan başka komut terim sayılmaz.
    expect(unbracedTermsIn('\\stackrel{a}{b} + \\dying x')).toEqual([]);
  });
});

describe('KaTeX makroları', () => {
  it('sözlükten türer: her makro terimi türüyle işaretler', () => {
    expect(Object.keys(KATEX_MACROS)).toEqual(Object.values(TERM_MACROS));
    for (const kind of KINDS) {
      expect(KATEX_MACROS[TERM_MACROS[kind]], kind).toBe(`\\htmlData{hl=${kind}}{#1}`);
      const html = katex.renderToString(`${TERM_MACROS[kind]}{x}`, KATEX_OPTIONS);
      expect(html, kind).toContain(`data-hl="${kind}"`);
    }
  });
});

describe('terim renkleri', () => {
  it('her türün formülde ve vurgu düğmesinde bir renk kuralı vardır', async () => {
    // Kuralı olmayan tür formülde renksiz kalır ve düğmesi vurguladığı terimle eşleşmez.
    const css = await readFile(new URL('../../src/styles/global.css', import.meta.url), 'utf8');
    for (const kind of KINDS) {
      expect(css, kind).toContain(`.katex [data-hl='${kind}']`);
      expect(css, kind).toContain(`[data-hl-toggle='${kind}']`);
    }
  });
});
