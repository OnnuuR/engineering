import { describe, expect, it } from 'vitest';
import { formatById } from '@/lib/sim/display';
import { G } from '@/lib/physics/constants';
import { evaluateConditions } from '@/lib/sim/conditions';
import { modelState } from '@/lib/sim/validity';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, conceptOf, quantityOf, simOf, squash } from '../support/page';

const BERNOULLI = 'me.fluid-mechanics.bernoulli.bernoulli-equation';
const HIDROSTATIK = 'me.fluid-mechanics.fluid-statics.hydrostatic-pressure';
const SUREKLILIK = 'me.fluid-mechanics.kinematics.continuity';
const UC_BASINC = 'me.fluid-mechanics.bernoulli.three-pressures';

describe('sayfaya özgü iddialar', () => {
  it('Üç basınç: çekirdekte gaz ve hava yoktur; çeper deliği tek biçimde anlatılır; kontroller yalnızca A₂ ve v₁', () => {
    const concept = conceptOf(UC_BASINC);
    const { data, cards } = concept;
    const core = [
      data.hook,
      ...stringsIn(data.predict).map((entry) => entry.text),
      ...stringsIn(data.sim!.challenges).map((entry) => entry.text),
      ...stringsIn(data.sim!.presets).map((entry) => entry.text),
      data.formulas[0]!.label,
      data.formulas[0]!.note ?? '',
      bodyProse(concept.body),
      ...stringsIn(cards.quiz).map((entry) => entry.text),
      ...stringsIn(cards.sticky).map((entry) => entry.text),
      cards.selfExplainPrompt,
    ].join('\n');
    // Sayfa yalnızca suyu gösterir; sıkıştırılabilirlik derinleşte, "Nerede bozulur?" altında anılır.
    const gas = /(?<!\p{L})(?:gaz|hava)/iu;
    expect(core).not.toMatch(gas);
    expect(data.formulas.filter((formula) => !formula.depth).map((formula) => formula.id)).toEqual(['stagnation']);
    const outside = stringsIn(data).filter((entry) => gas.test(entry.text) && !entry.at.startsWith('breaks['));
    expect(outside).toEqual([]);
    expect(data.breaks.some((entry) => /Ma > 0,3/u.test(squash(entry.condition)))).toBe(true);
    // Sayfanın bütün metni: ön bilgi, gövde, kartlar ve iki yanılgı.
    const all = [
      ...stringsIn(data).map((entry) => entry.text),
      bodyProse(concept.body),
      ...stringsIn(cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)).map((entry) => entry.text),
    ];
    // Çeper deliği "paralel" ya da "dik" diye anlatılmaz; "su önünden akıp geçer" biçimi çekirdekte durur.
    expect(all.filter((text) => /(?<!\p{L})(?:paralel|dik)(?!\p{L})/iu.test(text))).toEqual([]);
    expect(squash(bodyProse(concept.body))).toContain('borunun çeperine (duvarına) açılan küçük bir deliğe bağlı: su deliğin önünden akıp geçer');
    // "Bağlı" yönelme durumu ister: "delikten bağlı" yazılmaz.
    expect(all.filter((text) => /delikten bağlı/u.test(text))).toEqual([]);
    // "Sıra sende" çizimin adlarını kullanır (sol tüp); sayfada geçmeyen "çeper tüpü" terimi yoktur.
    expect(all.filter((text) => /çeper tüp/iu.test(text))).toEqual([]);
    // "Piyezometre" yalnızca "üstü açık tüp" ile birlikte geçer; dinamik basıncı okuyan ölçer yok denmez.
    const piezometer = all.filter((text) => /piyezometre/iu.test(text));
    expect(piezometer.length).toBeGreaterThan(0);
    for (const text of piezometer) expect(squash(text)).toContain('üstü açık tüp');
    expect(all.join('\n')).not.toMatch(/tek başına okuyan/u);
    // Formülde p₀ renksizdir: durma basıncı statik ya da dinamik dilimin rengini taşımaz.
    for (const formula of data.formulas) expect(formula.latex, formula.id).not.toMatch(/\\(?:st|dy|el)\{p_0/);
    // Yalnızca su, p₁ = 50 kPa ve kayıp kapalı: akışkan, p₁ ve kayıp kontrol değildir.
    const config = data.sim!;
    expect([...config.primary, ...config.secondary]).toEqual(['a2', 'v1']);
    expect(config.view?.probes).toBe(true);
    for (const values of [config.defaults, ...config.presets.map((preset) => preset.values)]) {
      expect(values).toMatchObject({ fluid: 'water', p1: 50000, loss: false });
    }
    const others = [BERNOULLI, SUREKLILIK, HIDROSTATIK].flatMap((id) => conceptOf(id).data.sim!.presets);
    for (const preset of config.presets) {
      expect(others.map((other) => other.label), preset.label).not.toContain(preset.label);
      expect(others.map((other) => other.id), preset.id).not.toContain(preset.id);
    }
  });

  /** Üç basınç sayfasında ulaşılabilen bütün durumlar: kaydırıcıların her adımı (59 × 97). */
  const threePressureStates = () => {
    const concept = conceptOf(UC_BASINC);
    const sim = simOf(concept);
    const defaults = sim.normalize(concept.data.sim!.defaults);
    const sweep = (id: string) => {
      const { min, max, step } = sim.range(id, defaults);
      return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
    };
    const states = sweep('v1').flatMap((v1) => sweep('a2').map((a2) => ({ ...defaults, v1, a2 })));
    return { concept, sim, defaults, states, solve: (params: SimParams) => sim.solve(params) as Record<string, number> };
  };

  it('Üç basınç: hazır ayarlar vakumsuz ve kavitasyonsuz; görevler kaydırıcıyla ulaşılır, onay cümleleri her çözümde doğrudur', () => {
    const { concept, sim, defaults, states, solve } = threePressureStates();
    const config = concept.data.sim!;
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    const presets = config.presets.map((preset) => sim.normalize(preset.values, defaults));
    for (const params of [defaults, shown, ...presets]) {
      const solved = sim.solve(params);
      expect([solved.belowAtmosphere, solved.cavitating], JSON.stringify(params)).toEqual([false, false]);
    }
    const holds = (params: SimParams, challenge: (typeof config.challenges)[number]) =>
      evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    for (const challenge of config.challenges) {
      for (const params of [defaults, shown, ...presets]) {
        expect(holds(params, challenge), `${challenge.id} ${JSON.stringify(params)}`).toBe(false);
      }
    }
    const [speed, empty] = config.challenges;
    // "Fark 18 kPa, hız 6 m/s": görevi tamamlayan her durumda tablo tam bu değerleri gösterir (17,7 kPa değil).
    const measured = states.filter((params) => holds(params, speed!));
    expect(measured.length).toBeGreaterThan(0);
    for (const params of measured) {
      const solved = sim.solve(params);
      expect(['dyn2', 'v2'].map((id) => squash(formatById(sim, solved, id))), JSON.stringify(params)).toEqual(['18,0 kPa', '6,00 m/s']);
    }
    expect(squash(speed!.success)).toContain('Fark 18 kPa, hız 6 m/s.');
    // İpucundaki örnek görevi tamamlar: sayılar ipucu metninden okunur.
    const hinted = (challenge: (typeof config.challenges)[number]) => {
      const match = /giriş(?:te| hızı) (\d+(?:,\d+)?) m\/s.*boğaz(?:ı)? (\d+(?:,\d+)?) cm²/iu.exec(squash(challenge.hint ?? ''));
      if (!match) throw new Error(`${challenge.id}: ipucunda giriş hızı ve boğaz kesiti yok`);
      const number = (text: string) => Number(text.replace(',', '.'));
      return { ...defaults, v1: number(match[1]!), a2: number(match[2]!) };
    };
    expect(hinted(speed!)).toMatchObject({ v1: 3, a2: 25 });
    expect(holds(hinted(speed!), speed!)).toBe(true);
    // "p₂ ≈ 0 … durma basıncının neredeyse hepsi artık dinamik basınç": görevi tamamlayan her durumda boğazda
    // dinamik basınç durma basıncının %95-105'idir (p₂ < 0 iken %100'ü aşar); model kavitasyon ya da geçersiz
    // durum bildirmez, çünkü sol tüpün boş göründüğü vakum dışında çizimde bir uyarı yoktur.
    const emptied = states.filter((params) => holds(params, empty!));
    expect(emptied.length).toBeGreaterThan(0);
    for (const params of emptied) {
      const solved = sim.solve(params);
      const n = solved as Record<string, number>;
      const ratio = n.dyn2! / (n.p2! + n.dyn2!);
      expect(ratio, JSON.stringify(params)).toBeGreaterThanOrEqual(0.95);
      expect(ratio, JSON.stringify(params)).toBeLessThanOrEqual(1.05);
      expect([solved.cavitating, modelState(sim, solved)], JSON.stringify(params)).toEqual([false, 'ok']);
    }
    expect(squash(empty!.success)).toContain('durma basıncının neredeyse hepsi artık dinamik basınç');
    // İpucundaki örnek: giriş hızı 2 m/s, boğaz 10 cm² (p₂ = 2,0 kPa); gösteri 12,5 cm²'de biter.
    expect(hinted(empty!)).toMatchObject({ v1: 2, a2: 10 });
    expect(holds(hinted(empty!), empty!)).toBe(true);
    expect(squash(formatById(sim, sim.solve(hinted(empty!)), 'p2'))).toBe('2,0 kPa');
    // Hedef yalnızca boğazı anar: p₂'nin A₂ ızgarasında işaret değiştirdiği her giriş hızında görevi
    // tamamlayan bir A₂ vardır (yalnızca A₂'yi oynatan öğrenci de bitirir, varsayılan 2 m/s dahil).
    const speeds = [...new Set(states.map((params) => params.v1))];
    const crossing = speeds.filter((v1) => {
      const throat = states.filter((params) => params.v1 === v1).map((params) => solve(params).p2!);
      return Math.min(...throat) < 0 && Math.max(...throat) > 0;
    });
    expect(crossing).toContain(defaults.v1);
    for (const v1 of crossing) {
      expect(emptied.some((params) => params.v1 === v1), `v₁ = ${v1}`).toBe(true);
    }
  });

  it('Üç basınç: çekirdek cümleleri ulaşılabilen her durumda doğrudur (düz boru, vakum ve kavitasyon dahil)', () => {
    const { concept, sim, defaults, states, solve } = threePressureStates();
    const body = squash(bodyProse(concept.body));
    // Cümleler koşullarıyla yazılır; aşağıdaki denetimler bu koşulları sınar.
    for (const phrase of ['Boğaz daraldıkça su orada hızlanır', 'Uyarı çıkmadıkça ikisinin toplamı değişmez: sağdaki üç tüpte su aynı yüksekliktedir', 'Sol tüpte su varken iki tüpün düzey farkı hızı verir']) {
      expect(body).toContain(phrase);
    }
    // Sol tüpün boş kaldığı durumu "Nerede bozulur?" anlatır: gövde onu yalnızca "sol tüpte su varken" diye ayırır.
    const vacuumWhy = squash(concept.data.breaks.find((entry) => /atmosferin altına inerse/u.test(squash(entry.condition)))!.why);
    expect(vacuumWhy).toContain('atmosferin altındaki basıncı okuyamaz: tüp boşalır');
    let vacuum = 0;
    let cavitation = 0;
    for (const v1 of new Set(states.map((params) => params.v1))) {
      // A₂ küçülürken (boğaz daralırken) boğazdaki statik basınç her adımda düşer; düz boruda girişinkine eşittir.
      const row = states.filter((params) => params.v1 === v1).sort((a, b) => Number(b.a2) - Number(a.a2));
      const throat = row.map((params) => solve(params).p2!);
      expect(throat[0], `v₁ = ${v1}`).toBe(solve(row[0]!).p1);
      for (let i = 1; i < throat.length; i++) expect(throat[i]!, `v₁ = ${v1}, A₂ = ${row[i]!.a2}`).toBeLessThan(throat[i - 1]!);
    }
    for (const params of states) {
      const solved = sim.solve(params);
      const n = solved as Record<string, number>;
      const where = JSON.stringify(params);
      if (solved.belowAtmosphere) vacuum++;
      if (solved.cavitating) cavitation++;
      // Girişte ve çıkışta sol tüpte hep su vardır: yalnızca boğaz atmosferin altına inebilir.
      expect(n.p1! > 0 && n.p3! > 0, where).toBe(true);
      expect(n.p2! < 0, where).toBe(solved.belowAtmosphere);
      // Durma basıncı her kesitte p + ½ρv²; kavitasyon yokken (vakumda da) üç kesitte aynı, hep atmosferin üstünde.
      const totals = [n.p1! + n.dyn1!, n.p2! + n.dyn2!, n.p3! + n.dyn3!];
      if (!solved.cavitating) for (const total of totals) expect(total, where).toBeCloseTo(n.total!, 6);
      expect(n.total, where).toBeGreaterThan(0);
      expect(n.total3, where).toBe(n.total);
      // Kendi kelimelerinle sorusu: boğazda iki tüpün düzeyi her durumda farklıdır.
      expect(n.dyn2, where).toBeGreaterThan(0);
    }
    // Koşullar boş değildir: ızgarada vakum da kavitasyon da var.
    expect(vacuum).toBeGreaterThan(cavitation);
    expect(cavitation).toBeGreaterThan(0);
    // "Suda 2 kPa fark 2 m/s, 32 kPa fark 8 m/s eder": varsayılan durumun girişi ve gösteri sonunun boğazı.
    const shown = sim.solve(sim.normalize({ a2: concept.data.sim!.demo!.to }, defaults));
    const start = sim.solve(defaults);
    expect([formatById(sim, start, 'dyn1'), formatById(sim, start, 'v1')].map(squash)).toEqual(['2,0 kPa', '2,00 m/s']);
    expect([formatById(sim, shown, 'dyn2'), formatById(sim, shown, 'v2')].map(squash)).toEqual(['32,0 kPa', '8,00 m/s']);
    expect(body).toContain('suda 2 kPa fark 2 m/s, 32 kPa fark 8 m/s eder');
    expect(squash(concept.cards.sticky.find((entry) => entry.kind === 'magnitude')!.text)).toContain(
      'Suda 2 kPa fark 2 m/s, 32 kPa fark 8 m/s eder.',
    );
  });

  it('Üç basınç: quizin, kartların ve "Sıra sende"nin sayıları modelden gelir', () => {
    const { concept, sim, defaults } = threePressureStates();
    const { cards } = concept;
    const label = (item: string, option: string) => {
      const entry = cards.quiz.find((quiz) => quiz.id === item);
      if (entry?.type !== 'choice') throw new Error(`${item} seçmeli madde olmalı`);
      return squash(entry.options.find((choice) => choice.id === option)!.label);
    };
    const correctOf = (item: string) => {
      const entry = cards.quiz.find((quiz) => quiz.id === item);
      if (entry?.type !== 'choice') throw new Error(`${item} seçmeli madde olmalı`);
      return entry.correct;
    };
    const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
    // q1: delik 20 kPa, tüp 24,5 kPa → 4,5 kPa (girişte 3 m/s, p₁ = 20 kPa). Çeldiriciler: deliğin okuması, toplam.
    const q1 = { ...defaults, v1: 3, p1: 20000 };
    expect([show(q1, 'p1'), show(q1, 'total'), show(q1, 'dyn1')]).toEqual(['20,0 kPa', '24,5 kPa', '4,5 kPa']);
    expect([label('q1', 'a'), label('q1', 'b'), label('q1', 'c'), correctOf('q1')]).toEqual(['4,5 kPa', '20 kPa', '44,5 kPa', 'a']);
    // q2: 2 kPa fark → 2 m/s; 1,4 m/s ½'deki 2 unutulunca (√2), 4 m/s karekök unutulunca.
    expect(show({ ...defaults, v1: 2 }, 'dyn1')).toBe('2,0 kPa');
    expect(Math.sqrt(2000 / 1000).toFixed(1)).toBe('1.4');
    expect([label('q2', 'a'), label('q2', 'b'), label('q2', 'c'), correctOf('q2')]).toEqual(['1,4 m/s', '2 m/s', '4 m/s', 'b']);
    // q3: boğazda 44 kPa ve 4 m/s → akışa bakan tüp 52 kPa (girişte 2 m/s, boğaz 25 cm²); 8 kPa dinamik basınçtır.
    const q3 = { ...defaults, a2: 25 };
    expect(['p2', 'v2', 'dyn2', 'total'].map((id) => show(q3, id))).toEqual(['44,0 kPa', '4,00 m/s', '8,0 kPa', '52,0 kPa']);
    expect([label('q3', 'a'), label('q3', 'b'), label('q3', 'c'), correctOf('q3')]).toEqual(['44 kPa', '52 kPa', '8 kPa', 'b']);
    // q4: hız 4 kat → dinamik basınç 16 kat, durma basıncı aynı.
    const q4 = sim.solve({ ...defaults, a2: 12.5 });
    expect([q4.velRatio, q4.dynRatio]).toEqual([4, 16]);
    expect((q4.p2 as number) + (q4.dyn2 as number)).toBeCloseTo(q4.total as number, 9);
    expect(correctOf('q4')).toBe('a');
    // f4: suda 8 kPa fark → 4 m/s.
    expect(show(q3, 'dyn2')).toBe('8,0 kPa');
    expect(squash(cards.flashcards.find((card) => card.id === 'f4')!.back)).toBe('v = √(2 × 8000 / 1000) = 4 m/s.');
    // "Sıra sende": soru modelin çözdüğü boruyu anlatır; cevap ekranda görünen basamakla 0,61 m.
    const { faded } = concept.data.worked;
    const solved = sim.solve(faded.given);
    expect([solved.a1, solved.a2, solved.v1, solved.p1]).toEqual([50, 25, 2, 50000]);
    const prompt = squash(faded.prompt);
    for (const text of ['giriş kesiti 50 cm²', 'boğazı 25 cm²', '2 m/s', 'statik basınç 50 kPa']) expect(prompt).toContain(text);
    expect(faded.fields.map((field) => squash(formatById(sim, solved, quantityOf(field))))).toEqual(['4,00 m/s', '0,61 m']);
    // Quiz açıklamalarının aritmetiği: açıklamadaki her sayı yukarıda modelle sınanan değerdir.
    const explanation = (item: string) => squash(cards.quiz.find((quiz) => quiz.id === item)!.explanation ?? '');
    const kpa = (params: SimParams, id: string) => show(params, id).replace(/\s?kPa$/u, '');
    expect(explanation('q1')).toContain(`${kpa(q1, 'total')} − ${kpa(q1, 'p1').replace(/,0$/u, '')} = ${show(q1, 'dyn1')}.`);
    expect(explanation('q2')).toContain('v = √(2 × 2000 / 1000) = 2 m/s.');
    expect(explanation('q3')).toContain(
      `½ × 1000 × 4² = ${show(q3, 'dyn2').replace(',0', '')}, ${kpa(q3, 'p2').replace(/,0$/u, '')} + ${kpa(q3, 'dyn2').replace(/,0$/u, '')} = ${show(q3, 'total').replace(',0', '')}.`,
    );
    // "Sıra sende"nin ipucundaki g sitenin tek değeridir (`G`).
    const gText = String(G).replace('.', ',');
    expect(squash(faded.fields.find((field) => field.id === 'dh')!.hint ?? '')).toContain(`g = ${gText} m/s²`);
    // Akarsu kartı: akıntı hızı cümleden okunur; v²/2g hem santimetre hem metre olarak tutar.
    const river = squash(concept.data.applications.find((entry) => entry.id === 'akarsu')!.description);
    const current = Number(/Akıntı (\d+(?:,\d+)?) m\/s ise/u.exec(river)?.[1]?.replace(',', '.'));
    const rise = current ** 2 / (2 * G);
    const decimal = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
    expect(river).toContain(`fark yaklaşık ${decimal(rise * 100, 1)} cm'dir`);
    expect(river).toContain(`(${decimal(current, 0)}² / (2 × ${gText}) ≈ ${decimal(rise, 3)} m)`);
  });
});
