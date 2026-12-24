import { describe, expect, it } from 'vitest';
import { joinedSymbols, symbolProblems, symbolsIn } from '../build/support/symbols';

describe('alt simge yargısı', () => {
  const LATEX = String.raw`\eta = 1 - \frac{T_L}{T_H}, \; \dot{Q}_H, \; \sigma_{\text{akma}}, \; \tau_{x'y'}, \; \mathrm{NPSH}_a, \; r^2_{b1}, \; \int_{V_1}^{V_2}, \; \dy{v}_A', \; t_{8/5}, \; a_n, \; \log_{10} x, \; d_\perp \ge 0, \; \sum_{n=1}`;

  it('sayfanın LaTeX\'inden alt simgeli büyüklükleri okur: üst işaretli, renkli, çok harfli tabanlı, üslü olanı da', () => {
    expect(Object.fromEntries(symbolsIn(LATEX).map(({ joined, written }) => [joined, written]))).toEqual({
      TL: 'T_L', TH: 'T_H', QH: 'Q_H', σakma: 'σ_akma', 'τx′y′': 'τ_{x′y′}', NPSHa: 'NPSH_a', rb1: 'r_b1', V1: 'V₁', V2: 'V₂', vA: 'v_A',
      't8/5': 't₈/₅', an: 'a_n', log10: 'log₁₀', 'd⊥': 'd_⊥',
    });
  });

  it('görünen metinde bitişik yazımı ve önerisini söyler', () => {
    const joined = ['Isı TH kaynağından gelir; ΔTL büyür.', "Akma σakma'dır, NPSHa yeter.", 'rb₁ ile rb1; v₁ değil V1; vA′ sonradır.'];
    expect(joinedSymbols(joined, LATEX).map((problem) => problem.split(':')[0])).toEqual([
      'TH → T_H', 'TL → T_L', 'σakma → σ_akma', 'NPSHa → NPSH_a', 'rb₁ → r_b1', 'rb1 → r_b1', 'V1 → V₁', 'vA → v_A',
    ]);
    expect(joinedSymbols(['Isı TH kaynağından gelir.'], LATEX)).toEqual(['TH → T_H: Isı TH kaynağından gelir.']);
  });

  it('formülde geçmeyen büyüklüğü metnin kendisinden bilir: bir yerde alt simgeli yazılan, öbür yerde bitişik kalmaz', () => {
    const texts = ['Net iş W_net, düşü h_fg.', 'Wnet ile hfg', 'ρgh_L, NPSH_a, v₁', 'hL, NPSHa ve v1 (V1 değil)'];
    expect(joinedSymbols(texts, '').map((problem) => problem.split(':')[0])).toEqual(['Wnet → W_net', 'hfg → h_fg', 'hL → h_L', 'NPSHa → NPSH_a', 'v1 → v₁']);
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

  it('görünen metinde işaretlenmemiş Unicode alt simge sorundur; kavramın adı düz metin basılır', () => {
    const titles = ['Rulman Ömrü: L₁₀', 'Carnot Çevrimi'];
    const texts = { seen: ['Boğaz hızı v₂', 'Rulman Ömrü: L₁₀', 'Ayrıntısı: rulman ömrü: L₁₀', 'L₁₀ ömrü'], unseen: ['Rulman Ömrü Hesabı: L₁₀'] };
    expect(symbolProblems(texts, '', { titles })).toEqual(['işaretlenmemiş alt simge: Boğaz hızı v₂', 'işaretlenmemiş alt simge: L₁₀ ömrü']);
  });

  it('gerçekten çizilmiş alt simge sorun değildir, ama hangi büyüklüğün alt simgeli olduğunu gösterir', () => {
    // Tabloda `W<sub>net</sub>` yazan sayfanın notunda ya da çiziminde "Wnet" kalmaz.
    expect(symbolProblems({ seen: ['Net iş ', 'W', 'net'], drawn: ['W_{net}', 'W_net = 5 kJ'] }, '')).toEqual([]);
    expect(symbolProblems({ seen: ['Wnet büyür'], drawn: ['W_{net}', 'Wnet = 5 kJ'] }, '')).toEqual(['Wnet → W_net: Wnet büyür', 'Wnet → W_net: Wnet = 5 kJ']);
    expect(symbolProblems({ seen: ['Şu an'], drawn: ['a_{n}'] }, '', { words: ['an'] })).toEqual([]);
  });
});
