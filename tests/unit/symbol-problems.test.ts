import { describe, expect, it } from 'vitest';
import { joinedSymbols, symbolProblems, symbolsIn } from '../build/support/symbols';

describe('alt simge yargısı', () => {
  const LATEX = String.raw`\eta = 1 - \frac{T_L}{T_H}, \; \dot{Q}_H, \; \sigma_{\text{akma}}, \; \tau_{x'y'}, \; \mathrm{NPSH}_a, \; r^2_{b1}, \; \int_{V_1}^{V_2}, \; \dy{v}_A', \; t_{8/5}, \; a_n, \; \log_{10} x, \; \sum_{n=1}`;

  it('sayfanın LaTeX\'inden alt simgeli büyüklükleri okur: üst işaretli, renkli, çok harfli tabanlı, üslü olanı da', () => {
    expect(Object.fromEntries(symbolsIn(LATEX).map(({ joined, written }) => [joined, written]))).toEqual({
      TL: 'T_L', TH: 'T_H', QH: 'Q_H', σakma: 'σ_akma', 'τx′y′': 'τ_{x′y′}', NPSHa: 'NPSH_a', rb1: 'r_b1', V1: 'V₁', V2: 'V₂', vA: 'v_A',
      't8/5': 't₈/₅', an: 'a_n', log10: 'log₁₀',
    });
  });

  it('görünen metinde bitişik yazımı ve önerisini söyler', () => {
    const joined = ['Isı TH kaynağından gelir; ΔTL büyür.', "Akma σakma'dır, NPSHa yeter.", 'rb₁ ile rb1; v₁ değil V1; vA′ sonradır.'];
    expect(joinedSymbols(joined, LATEX).map((problem) => problem.split(':')[0])).toEqual([
      'TH → T_H', 'TL → T_L', 'σakma → σ_akma', 'NPSHa → NPSH_a', 'rb₁ → r_b1', 'rb1 → r_b1', 'V1 → V₁', 'vA → v_A',
    ]);
    expect(joinedSymbols(['Isı TH kaynağından gelir.'], LATEX)).toEqual(['TH → T_H: Isı TH kaynağından gelir.']);
  });

  it('doğru yazımı, eki, başka sözcüğün içini, canlı değerin kimliğini ve bağışlanan sözcüğü sorun saymaz', () => {
    const clean = ["T_H'yi, σ_akma ve L₁₀", 'V₁/V₂ ve log₁₀', 'THY, ATL ve STH', "V_A'an", 'şu an {{TH}} kJ'];
    expect(joinedSymbols(clean, LATEX, ['an'])).toEqual([]);
    expect(joinedSymbols(clean, LATEX)).toEqual(['an → a_n: şu an # kJ']);
    expect(joinedSymbols(['Hiç formülü olmayan sayfada TH'], 'F = ma')).toEqual([]);
  });

  it('ham alt çizgi her yerde sorundur; bitişik yazım yalnızca görünen metinde', () => {
    const problems = symbolProblems({ seen: ['Sıcak kaynak ', 'TH', 'Kaynak T_L'], unseen: ['Sıcak kaynak TH', 'M_s çizgisi'] }, LATEX);
    expect(problems).toEqual(['ham alt çizgi: Kaynak T_L', 'ham alt çizgi: M_s çizgisi', 'TH → T_H: TH']);
    expect(symbolProblems({ seen: ['Sıcak kaynak ', 'T', 'H'], unseen: ['Sıcak kaynak TH'] }, LATEX)).toEqual([]);
  });
});
