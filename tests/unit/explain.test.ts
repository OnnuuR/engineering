import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { createExplainer, type SymbolBook } from '@/lib/explain/explain';
import { KATEX_OPTIONS } from '@/lib/math/katex-options';

const entry = (id: string, latex: string) => ({ id, latex, name: id, plain: `${id} açıklaması` });
const BOOK: SymbolBook = {
  symbols: [entry('basinc', 'p'), entry('durma', 'p_0'), entry('fark', '\\Delta p'), entry('yogunluk', '\\rho'), entry('hiz', 'v'), entry('alan', 'A'), entry('re', '\\mathrm{Re}'), entry('kucuk', 'd'), entry('sabit', '\\text{sabit}'), entry('yildiz', 'u^*'), entry('aralik', '\\Delta x_\\infty')],
  subscripts: [
    { latex: '1', plain: 'giriş' },
    { latex: '2', plain: 'boğaz' },
    { latex: '\\text{kr}', plain: 'kritik' },
  ],
  signs: [{ latex: '\\int', name: 'Topla', plain: 'Küçük parçaların toplamı.' }],
};
const explainer = () => createExplainer(BOOK, 'deneme');
const ids = (latex: string) => explainer().listOf([latex]).map(({ entry: { id }, subs }) => [id, ...subs.map(({ latex: sub }) => sub)]);

describe('formüldeki semboller', () => {
  it('sayı, işleç, metin ve komut adları sembol sayılmaz; her sembol bir kez listelenir', () => {
    expect(ids('\\st{p} + \\dy{\\tfrac{1}{2}\\rho v^2} = \\text{toplam}')).toEqual([['basinc'], ['yogunluk'], ['hiz']]);
  });

  it('aynı harfin alt simgeleri tek satırda toplanır; kendi adı olan alt simgeli sembol ayrı satırdır', () => {
    expect(ids('A_1 v_1 = A_2 v_2')).toEqual([['alan', '1', '2'], ['hiz', '1', '2']]);
    expect(ids('p_0 = p + v_{\\text{kr}}')).toEqual([['durma'], ['basinc'], ['hiz', '\\text{kr}']]);
  });

  it('bileşik adlar bütün olarak tanınır', () => {
    expect(ids('\\Delta x_\\infty = u^* + \\text{sabit}')).toEqual([['aralik'], ['yildiz'], ['sabit']]);
    expect(ids('\\mathrm{Re} = \\Delta p\\, \\frac{dv}{\\rho}')).toEqual([['re'], ['fark'], ['kucuk'], ['hiz'], ['yogunluk']]);
  });

  it('işaret dokununca açıklanır ama listede yer almaz; sınırlarındaki semboller de işaretlenir', () => {
    expect(ids('\\int_{v_1}^{A} p\\,dv')).toEqual([['hiz', '1'], ['alan'], ['basinc'], ['kucuk']]);
    expect(explainer().annotate('\\int_{v_1}^{A} p')).toBe('\\htmlData{sym=0}{\\int_{\\htmlData{sym=1}{v_1}}^{\\htmlData{sym=2}{A}}} \\htmlData{sym=3}{p}');
    expect(ids('\\partial p')).toEqual([['basinc']]);
  });

  it('sözlükte olmayan sembol ve alt simge derlemeyi durdurur', () => {
    expect(() => ids('p + z')).toThrow('z sembolünün açıklaması yok');
    expect(() => ids('v_9')).toThrow('"9" alt simgesinin açıklaması yok');
  });

  it('parantezsiz bağımsız değişken ve satır aralığı bozulmaz', () => {
    for (const latex of ['\\int_0^A p\\,dv', '\\sqrt v', '\\frac p{\\rho}', '\\begin{aligned} p &= \\rho \\\\[4pt] v &= A \\end{aligned}']) {
      const html = katex.renderToString(explainer().annotate(latex), KATEX_OPTIONS);
      expect(html, latex).not.toContain('katex-error');
    }
    expect(ids('p \\\\[4pt] v')).toEqual([['basinc'], ['hiz']]);
  });

  it('işaretlenen formül aynı çizilir ve her sembol numarasını taşır', () => {
    const { annotate, page } = explainer();
    const html = katex.renderToString(annotate('\\st{p_0} = p + \\dy{\\tfrac{1}{2}\\rho v_1^2}'), KATEX_OPTIONS);
    expect([...html.matchAll(/data-sym="(\d+)"/g)].map(([, index]) => page[Number(index)]!.latex)).toEqual(['p_{0}', 'p', '\\rho', 'v_{1}']);
    const plain = (source: string) => katex.renderToString(source, { ...KATEX_OPTIONS, output: 'html' }).replace(/<[^>]+>/g, '');
    expect(plain(annotate('v_1^2 + \\frac{p}{\\rho}'))).toBe(plain('v_1^2 + \\frac{p}{\\rho}'));
  });
});
