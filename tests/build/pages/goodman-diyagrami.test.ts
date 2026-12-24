import { describe, expect, it } from 'vitest';
import { formatById } from '@/lib/sim/display';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { comma, conceptOf, gridOf, presetStates, quantityOf, simOf, squash } from '../support/page';

/**
 * Goodman sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, kartlar ve çözümlü örnek,
 * ulaşılabilen bütün durumların modeline ve elle yazılmış hesaba karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = conceptOf('me.machine-design.fatigue.goodman-diagram');
const sim = simOf(concept);
const config = concept.data.sim!;
type State = Record<'mean' | 'amplitude' | 'endurance', number>;
type Solved = Record<'mean' | 'amplitude' | 'endurance' | 'peak' | 'trough' | 'ceiling' | 'yield' | 'ultimate' | 'fatigueSafety' | 'yieldSafety' | 'safety', number> &
  Record<'fatigues' | 'yields', boolean>;
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;
const at = (mean: number, amplitude: number, endurance = 200) => solve({ mean, amplitude, endurance });
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;

/** Ulaşılabilen bütün durumlar: üç kaydırıcının her adımı; kontrol olmayan parametre açılış değerinde kalır. */
const controls = new Set([...config.primary, ...config.secondary]);
const values = (id: keyof State) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const grid: State[] = values('mean').flatMap((mean) => values('amplitude').flatMap((amplitude) => values('endurance').map((endurance) => ({ mean, amplitude, endurance }))));
const solved = grid.map((state) => ({ state, q: solve(state) }));

/** Ürünün fiziğinden bağımsız ikinci yol: sayfadaki çeliğin iki sayısı ve bağıntılar burada elle yazılır. */
const hand = (mean: number, amplitude: number, endurance = 200, ultimate = 600, limit = 400) => ({
  ceiling: (endurance * (ultimate - mean)) / ultimate,
  fatigue: 1 / (amplitude / endurance + mean / ultimate),
  first: limit / (mean + amplitude),
});
/** Kapının iki parçası: en büyük ve en küçük gerilme */
const GATE = { A: [180, -180], B: [300, 200] } as const;
const [A, B] = [GATE.A, GATE.B].map(([high, low]) => ({ mean: (high + low) / 2, amplitude: (high - low) / 2 })) as [Record<'mean' | 'amplitude', number>, Record<'mean' | 'amplitude', number>];
const [safeA, safeB] = [hand(A.mean, A.amplitude).fatigue, hand(B.mean, B.amplitude).fatigue];
const VERDICT = `yorulma emniyeti A'da ${comma(safeA, 2)}, B'de ${comma(safeB, 2)} (σ_D = ${defaults.endurance} MPa).`;

type Challenge = (typeof config.challenges)[number];
const [fit, trap] = config.challenges as [Challenge, Challenge];
const holds = (state: State, challenge: Challenge, q = solve(state)) => evaluateConditions(challenge.conditions, { ...state, ...q });
const printed = (q: Solved, id: string) => Number(formatById(sim, q as never, id).replace(/[^\d,]/g, '').replace(',', '.'));
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}σ])/u).filter(Boolean);
const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Goodman Diyagramı', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: tavana yakın olan, dayanma sınırının bütün aralığında A’dır', () => {
    const { prompt, options } = concept.data.predict;
    const sign = (value: number) => (value < 0 ? `−${-value}` : `+${value}`);
    const range = ([high, low]: readonly [number, number]) => `${sign(low)} ile ${sign(high)} MPa arasında`;
    expect(squash(prompt)).toBe(
      `Aynı çelikten, aynı biçimde iki parça. A'da gerilme ${range(GATE.A)}, B'de ${range(GATE.B)} gidip geliyor. Akma dayanımı ${at(0, 50).yield} MPa. Hangisi yorulup kırılmaya daha yakın?`,
    );
    // Gösteri B parçasında biter: kapının sorduğu durum ekrandadır.
    expect(shown).toEqual({ ...B, endurance: defaults.endurance });
    const nearer = (endurance: number) => {
      const [a, b] = [at(A.mean, A.amplitude, endurance).fatigueSafety, at(B.mean, B.amplitude, endurance).fatigueSafety];
      return Math.abs(a - b) < 0.005 ? 'esit' : a < b ? 'a' : 'b';
    };
    expect(new Set(values('endurance').map(nearer))).toEqual(new Set(['a']));
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([nearer(defaults.endurance)]);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['a', 'A: daha geniş salınıyor'], ['b', 'B: daha yükseğe çıkıyor'], ['esit', 'Eşit: ikisi de akmanın altında'],
    ]);
    // Çeldiricilerin gerekçesi doğru gözlemdir, sonucu yanlıştır.
    expect([GATE.B[0] > GATE.A[0], A.amplitude > B.amplitude, GATE.A[0] < 400 && GATE.B[0] < 400]).toEqual([true, true, true]);
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      a: `A'nın genliği ${A.amplitude} MPa, B'ninki ${B.amplitude} MPa. B'nin tavanı ${comma(hand(B.mean, 0).ceiling, 0)} MPa'ya iner, yine de yeter: ${VERDICT}`,
      b: `B'nin tepesi yüksek, ama salınımı küçük: genliği ${B.amplitude} MPa, A'nınki ${A.amplitude} MPa. Y${VERDICT.slice(1)}`,
      esit: `Akmanın altında kalmak yorulmayı önlemez. Tavana yakın olan A'dır: ${VERDICT}`,
    });
    expect([formatById(sim, solve(shown) as never, 'fatigueSafety'), formatById(sim, at(A.mean, A.amplitude) as never, 'fatigueSafety')]).toEqual(['1,50', '1,11']);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => `${entry.label} ${entry.note ?? ''}`), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const text of locked) expect(text).not.toMatch(/\b(?:180|250|300|117)\b|1,11|1,50|daha yakın|geniş|\b[AB]'/u);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['mean', 'peak']);
    const gate = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).toEqual(['peak-stress-sets-fatigue', 'below-yield-never-breaks']);
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    for (const { data } of concept.misconceptions.filter(({ id }) => gate.includes(id)))
      for (const text of [data.title, data.claim, data.whyWrong, data.correct]) expect(text).not.toMatch(/\d|genliği büyük olan|geniş salın|daha yakın|önce yorulan/u);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, p: State) => boolean;
    const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
    const sabit: Check = () => true;
    const once = (check: () => boolean): Check => {
      const result = check();
      return () => result;
    };
    const split: Check = (q, p) => q.peak - q.mean === p.amplitude && q.mean - q.trough === p.amplitude;
    const amplitudes = once(() => A.amplitude === 180 && B.amplitude === 50);
    const verdict = once(() => comma(safeA, 2) === '1,11' && comma(safeB, 2) === '1,50');
    const smaller: Check = (q, p) => near(q.safety, Math.min(hand(p.mean, p.amplitude, p.endurance).fatigue, hand(p.mean, p.amplitude).first));
    const falls: Check = (_, p) => at(p.mean + 10, p.amplitude, p.endurance).ceiling < at(p.mean, p.amplitude, p.endurance).ceiling;
    // Akmanın altında yorulan ve tavanın altında akan durumlar gerçekten vardır.
    const belowYield = once(() => solved.some(({ q }) => q.fatigues && q.peak < q.yield));
    const onlyFatigue = once(() => solved.some(({ q }) => q.yields && !q.fatigues));
    const ray: Check = (q, p) => near(q.fatigueSafety * p.amplitude, p.endurance * (1 - (q.fatigueSafety * p.mean) / 600));
    const table: ReadonlyArray<[string, Check]> = [
      ['Çatı katında kenara yürüdükçe tavan alçalır; zıplarsan başını çarparsın.', sabit],
      ['Yükü durmadan değişen çelik parçanın da böyle bir tavanı vardır.', (q) => q.ceiling > 0],
      ['O tavanı ne alçaltır?', sabit],
      ['Aynı çelikten, aynı biçimde iki parça.', sabit],
      ["A'da gerilme −180 ile +180 MPa arasında, B'de +200 ile +300 MPa arasında gidip geliyor.", amplitudes],
      ['Akma dayanımı 400 MPa.', (q) => q.yield === 400],
      ['Hangisi yorulup kırılmaya daha yakın?', sabit],
      ["B'nin tepesi yüksek, ama salınımı küçük: genliği 50 MPa, A'nınki 180 MPa.", amplitudes],
      ["Yorulma emniyeti A'da 1,11, B'de 1,50 (σ_D = 200 MPa).", verdict],
      ["A'nın genliği 180 MPa, B'ninki 50 MPa.", amplitudes],
      ["B'nin tavanı 117 MPa'ya iner, yine de yeter: yorulma emniyeti A'da 1,11, B'de 1,50 (σ_D = 200 MPa).", verdict],
      ['Akmanın altında kalmak yorulmayı önlemez.', belowYield],
      ["Tavana yakın olan A'dır: yorulma emniyeti A'da 1,11, B'de 1,50 (σ_D = 200 MPa).", verdict],
      ['Gidip gelen gerilmeyi iki sayı anlatır: salınımın ortası ortalama gerilme (σ_m, şu an {mean}), ortadan uca uzaklığı gerilme genliği (σ_a).', split],
      ['Gerilme akma dayanımının altında kalsa bile her çevrim küçük bir çatlağı büyütüp parçayı sonunda kırabilir.', belowYield],
      ['Buna yorulma denir.', sabit],
      ['Ortalama sıfırken çeliğin sonsuza dek taşıyabildiği en büyük genlik dayanma sınırıdır (σ_D).', (q, p) => p.mean > 0 || q.fatigues === p.amplitude > p.endurance],
      ['Pürüzlü yüzey ve çentik onu küçültür.', sabit],
      ['Ortalama büyüdükçe taşınabilen genlik azalır.', falls],
      ["Goodman doğrusu bunu alçalan bir tavan gibi çizer: ortalama sıfırken yüksekliği σ_D'dir, ortalama çekme dayanımına (σ_ç) varınca sıfırdır.", (q, p) => near(q.ceiling, hand(p.mean, 0, p.endurance).ceiling) && at(0, 50, p.endurance).ceiling === p.endurance && at(q.ultimate, 50, p.endurance).ceiling === 0],
      ['Figür ortalamanın üstünde durur, genlik kadar zıplar.', sabit],
      ['Başı tavanı delmiyorsa parça yorulmaz.', (q, p) => p.amplitude > q.ceiling + 1e-9 || !q.fatigues],
      ['Yükün bütünü büyürse ortalama ile genlik aynı oranda büyür: figürün başı ışın boyunca köşeden uzaklaşır.', (q, p) => near(at(2 * p.mean, 2 * p.amplitude, p.endurance).fatigueSafety, q.fatigueSafety / 2)],
      ['Yorulma emniyeti (S_yorulma), yük kaç katına çıkınca başın tavana değeceğini söyler.', ray],
      ['Tavan yalnızca yorulmayı denetler.', onlyFatigue],
      ['En büyük gerilme, σ_m + σ_a (şu an {peak}), akma dayanımını (σ_akma) aşarsa parça ilk çevrimde akar: akma duvarı budur.', (q, p) => q.peak === p.mean + p.amplitude && q.yields === q.peak > q.yield],
      ['Işın önce hangisine çarparsa geçerli emniyet katsayısı (S) odur.', smaller],
      ['Sonsuz ömür için, ortalama sıfır ya da çekmeyken geçerlidir.', (_, p) => p.mean >= 0],
      ["σ_D, σ_ç'den küçük olduğu için genlik, aynı büyüklükteki ortalamadan ağır basar.", (q, p) => p.endurance < q.ultimate],
      ['Yorulma bir çatı katıdır: ortalama gerilme arttıkça tavan alçalır, aynı salınım sığmaz olur.', once(() => grid.filter((_, i) => i % 97 === 0).every((p) => at(599, p.amplitude, p.endurance).fatigues))],
      ["σ_D = 200 MPa, σ_ç = 600 MPa olan çelikte 120 MPa'lık ortalama, tavanı 160 MPa'ya indirir.", once(() => at(120, 50, 200).ceiling === 160 && at(120, 50).ultimate === 600)],
      ['Yorulma ve akma ayrı denetlenir; küçük emniyet geçerlidir.', smaller],
      ['Ortalama gerilme artınca aynı salınım neden sığmaz olur?', falls],
      ['Kendi kelimelerinle yaz.', sabit],
      ['Dayanma sınırı en çok 200 MPa iken genliği en az 130 MPa, geçerli emniyeti en az 1,30 yap.', sabit],
      ['σ_D≤200; σ_a≥130; S≥1,30', sabit],
      ['Tavan, figürün durduğu yerde ne kadar yüksekse o kadar yer var.', sabit],
      ['Figürü yürüten kaydırıcı ortalamadır.', sabit],
      ['Ortalama küçükken tavan yüksektir: bu kadar büyük salınım ancak orada sığar.', (q, p) => !holds(p, fit, q) || (p.mean <= 70 && q.ceiling >= 0.88 * p.endurance)],
      ['Genlik en az 60 MPa, yorulma emniyeti en az 1,00 olsun; ama parça ilk çevrimde aksın.', sabit],
      ['yorulmaz, akar; σ_a ≥ 60', sabit],
      ['Tavanı delmeden akma duvarını geçmek gerek: figürü sağa yürüt.', (q, p) => !holds(p, trap, q) || p.mean > shown.mean - 40],
      ['Goodman yalnızca yorulmayı denetler; ışın burada önce akma duvarına çarptı.', (q, p) => !holds(p, trap, q) || (q.yieldSafety < q.fatigueSafety && !q.fatigues)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(solved).toHaveLength(41 * 25 * 21);
    const active = table.filter(([, check]) => check !== sabit);
    const wrong: string[] = [];
    for (const { state, q } of solved) for (const [sentence, check] of active) if (!check(q, state)) wrong.push(`${sentence} ${JSON.stringify(state)}`);
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: koşul tabloyla aynı, birden çok çözüm; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const mismatched = solved.filter(({ state: { mean, amplitude, endurance }, q }) => {
      const first = printed(q, 'safety') >= 1.3 && amplitude >= 130 && endurance <= 200;
      const second = printed(q, 'fatigueSafety') >= 1 && amplitude >= 60 && mean + amplitude > 400;
      return holds(q, fit, q) !== first || holds(q, trap, q) !== second;
    });
    expect(mismatched).toEqual([]);
    // Telefonda kaydırıcının yanında görünen tek hedef kısa satırdır: onu sağlayan her durum görevi tamamlar, başkası tamamlamaz.
    const bounds = [...fit.short!.matchAll(/(σ_D|σ_a|S)([≤≥])([\d,]+)/gu)].map(([, name, sign, value]) => ({ name: name!, sign, value: Number(value!.replace(',', '.')) }));
    expect(bounds.map(({ name }) => name)).toEqual(['σ_D', 'σ_a', 'S']);
    const misread = solved.filter(({ state, q }) => {
      const now: Record<string, number> = { σ_D: state.endurance, σ_a: state.amplitude, S: printed(q, 'safety') };
      const [first, second] = [bounds.every(({ name, sign, value }) => (sign === '≤' ? now[name]! <= value : now[name]! >= value)), !q.fatigues && q.yields && state.amplitude >= 60];
      return holds(state, fit, q) !== first || holds(state, trap, q) !== second;
    });
    expect(misread).toEqual([]);
    const done = (challenge: Challenge, state: State) => solved.filter(({ state: s, q }) => s.endurance === state.endurance && s.amplitude === state.amplitude && holds(s, challenge, q)).map(({ state: s }) => s.mean);
    // Genlik ayarlandıktan sonra ortalamanın tamamlayan değerleri, açılıştaki dayanma sınırında.
    expect(done(fit, { ...shown, amplitude: 130 })).toEqual([0, 10, 20, 30, 40, 50, 60, 70]);
    expect(done(fit, { ...shown, amplitude: 150 })).toEqual([0, 10]);
    expect(done(trap, { ...shown, amplitude: 60 })).toEqual([350, 360, 370, 380, 390, 400]);
    // Elle: 130 MPa genlikte 130/170 + 0 = 1/1,31; 60 MPa genlikte 60/150 + 350/600 = 1/1,02. Bir adım aşağısı yetmez.
    const limits = (challenge: Challenge) => [...new Set(solved.filter(({ state, q }) => holds(state, challenge, q)).map(({ state }) => state.endurance))].sort((a, b) => a - b);
    expect([limits(fit)[0], limits(fit).at(-1), limits(trap)[0], limits(trap).at(-1)]).toEqual([170, 200, 150, 300]);
    for (const challenge of config.challenges) {
      expect(holds(defaults, challenge) || holds(shown, challenge), challenge.id).toBe(false);
      for (const id of ['mean', 'amplitude', 'endurance'] as const) for (const value of values(id)) expect(holds({ ...shown, [id]: value }, challenge), `${challenge.id} ${id} ${value}`).toBe(false);
      for (const preset of config.presets) for (const { state } of solved.filter((_, i) => i % 499 === 0)) expect(holds(sim.normalize(preset.values, state) as State, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('hazır ayarların durumu ve açıklaması modelden; üçünde de genlik aynıdır ve hiçbiri akmaz', () => {
    expect(config.presets.map(({ id, label, values: v }) => [id, label, v])).toEqual([
      ['tam-degisken', 'Tam değişken', { mean: 0, amplitude: 160, endurance: 200 }],
      ['puruzlu', 'Pürüzlü yüzey', { mean: 0, amplitude: 160, endurance: 150 }],
      ['yuksek-ortalama', 'Yüksek ortalama', { mean: 200, amplitude: 160, endurance: 200 }],
    ]);
    const [full, rough, high] = config.presets.map((preset) => {
      const [state, ...others] = presetStates(sim, defaults, preset) as State[];
      expect(others).toEqual([]);
      return { ...state!, ...hand(state!.mean, state!.amplitude, state!.endurance), text: squash(preset.description!), q: solve(state!) };
    });
    expect(full!.text).toBe(`Ortalama sıfır, genlik ${full!.amplitude} MPa: figür sol duvarın dibinde, yorulma emniyeti ${comma(full!.fatigue, 2)}.`);
    expect(rough!.text).toBe(`Genlik yine ${rough!.amplitude} MPa, dayanma sınırı ${rough!.endurance} MPa: tavan ${rough!.ceiling < full!.ceiling ? 'alçaldı' : 'yükseldi'}, yorulma emniyeti ${comma(rough!.fatigue, 2)}.`);
    expect(high!.text).toBe(
      `Genlik yine ${high!.amplitude} MPa, ortalama ${high!.mean} MPa: tavan ${comma(high!.ceiling, 0)} MPa, yorulma emniyeti ${comma(high!.fatigue, 2)}. En büyük gerilme akmanın ${high!.mean + high!.amplitude < 400 ? 'altında' : 'üstünde'}.`,
    );
    // Geçerlilik: ortalama sıfır ya da çekme, parça akmıyor.
    expect([full!, rough!, high!].map(({ q }) => [q.fatigues, q.yields])).toEqual([[false, false], [true, false], [true, false]]);
  });

  it('formüller ve türetim modelin bağıntılarıdır', () => {
    const goodman = '\\frac{1}{S_{\\text{yorulma}}} = \\frac{\\sigma_a}{\\sigma_D} + \\frac{\\sigma_m}{\\sigma_{\\text{ç}}}';
    const first = 'S_{\\text{akma}} = \\frac{\\sigma_{\\text{akma}}}{\\sigma_m + \\sigma_a}';
    const [high, low] = ['\\sigma_{\\text{en büyük}}', '\\sigma_{\\text{en küçük}}'];
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['goodman', goodman, false],
      ['akma', first, false],
      ['ayirma', `\\begin{aligned} \\sigma_m &= \\frac{${high} + ${low}}{2} \\\\[4pt] \\sigma_a &= \\frac{${high} - ${low}}{2} \\end{aligned}`, true],
      ['gerber', '\\frac{\\sigma_a}{\\sigma_D} + \\left(\\frac{\\sigma_m}{\\sigma_{\\text{ç}}}\\right)^{2} = 1', true],
    ]);
    // Yazılan bağıntılar modelin her durumunda tutar.
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    const broken = solved.filter(
      ({ state: p, q }) =>
        !near(1 / q.fatigueSafety, p.amplitude / p.endurance + p.mean / q.ultimate) || !near(q.yieldSafety, q.yield / (p.mean + p.amplitude)) ||
        q.mean !== (q.peak + q.trough) / 2 || q.amplitude !== (q.peak - q.trough) / 2,
    );
    expect(broken).toEqual([]);
    expect(concept.data.derivation.map(({ title, latex }) => [title, latex])).toEqual([
      ['Tavanın iki ucu', '\\frac{\\sigma_a}{\\sigma_D} + \\frac{\\sigma_m}{\\sigma_{\\text{ç}}} = 1'],
      ['Tavanın yüksekliği', '\\sigma_a = \\sigma_D\\left(1 - \\frac{\\sigma_m}{\\sigma_{\\text{ç}}}\\right)'],
      ['Yükün bütünü büyürse', 'S_{\\text{yorulma}}\\,\\frac{\\sigma_a}{\\sigma_D} + S_{\\text{yorulma}}\\,\\frac{\\sigma_m}{\\sigma_{\\text{ç}}} = 1'],
      ['Akma duvarı', 'S_{\\text{akma}}\\,(\\sigma_m + \\sigma_a) = \\sigma_{\\text{akma}}'],
    ]);
    expect(concept.data.derivation.slice(2).map(({ text }) => squash(text))).toEqual([
      "Yükün bütünü S_yorulma katına çıkınca ortalama da genlik de aynı oranda büyür ve baş tavana değer. İki yanı S_yorulma'ya böl.",
      'En büyük gerilme, ortalama ile genliğin toplamıdır. S_akma katına çıkıp akma dayanımına varınca parça akar.',
    ]);
    // Yalın S sayfanın her yerinde geçerli, yani küçük emniyettir: kısa görev satırı, çözümlü örneğin kararı, gövdedeki tanım.
    const all = JSON.stringify([concept.data, concept.cards, concept.body]);
    expect([...all.matchAll(/(?<![\p{L}_])S(?![\p{L}_])/gu)].map(({ index }) => all.slice(index - 9, index + 1))).toEqual(['σ_a≥130; S', 'ınkidir: S', 'ayısı** (S']);
    // Gerber parabolü iki uçta doğruyla buluşur, arada üstündedir: doğru güvenli taraftadır.
    const gerber = (mean: number, endurance: number) => endurance * (1 - (mean / 600) ** 2);
    for (const endurance of values('endurance')) {
      expect([gerber(0, endurance), gerber(600, endurance)]).toEqual([at(0, 50, endurance).ceiling, at(600, 50, endurance).ceiling]);
      for (const mean of values('mean').slice(1)) expect(gerber(mean, endurance)).toBeGreaterThan(at(mean, 50, endurance).ceiling);
    }
    expect(squash(concept.data.formulas[3]!.note!)).toBe('Aynı iki uçtan geçen parabol. Sünek çeliklerin deney noktaları çoğunlukla onun yakınında, Goodman doğrusunun üstündedir; doğru bu yüzden güvenli taraftadır.');
    expect(concept.data.assumptions.map(squash)).toContain(`σ_ç = ${at(0, 50).ultimate} MPa ve σ_akma = ${at(0, 50).yield} MPa örnek değerlerdir`);
  });

  it('quiz: doğru seçenek, yön sözcükleri ve sayılar modelden; seçenekler benzer uzunlukta ve çekirdekte yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      const labels = Object.fromEntries(item.options.map((option) => [option.id, squash(option.label)]));
      return { ...item, labels, right: labels[item.correct]!, why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Çekme dayanımının dörtte birinde tavan, σ_D'nin dörtte üçüdür.
    const share = at(at(0, 50).ultimate / 4, 50).ceiling / 200;
    expect(q1.ask).toBe("Ortalama gerilme, çekme dayanımının dörtte biri. Goodman'a göre sonsuz ömür için en büyük genlik nedir?");
    expect(q1.labels).toEqual({ a: "σ_D'nin tamamı", b: "σ_D'nin dörtte üçü", c: "σ_D'nin dörtte biri" });
    expect(q1.right).toBe({ 1: q1.labels.a, 0.75: q1.labels.b, 0.25: q1.labels.c }[share]);
    expect(q1.why).toBe("Tavan σ_D'den başlar, σ_ç'de sıfıra iner: yolun dörtte birinde yüksekliğin dörtte biri gitmiştir.");
    // Tepe sabitken en küçük gerilme yükselince genlik azalır, ortalama aynı kadar büyür; emniyet her durumda artar.
    const raised = solved.filter(({ state }) => state.amplitude > 10).map(({ state, q }) => [q, at(state.mean + 5, state.amplitude - 5, state.endurance)] as const);
    expect(raised.every(([before, after]) => after.peak === before.peak && after.trough === before.trough + 10 && after.amplitude < before.amplitude)).toBe(true);
    const trend = raised.every(([before, after]) => after.fatigueSafety > before.fatigueSafety) ? 'Artar, genlik küçülür' : 'Azalır, ortalama büyür';
    expect(q2.ask).toBe('Bir parçanın en büyük gerilmesi aynı kalacak. En küçük gerilmesi yükseltilirse yorulma emniyeti ne olur?');
    expect(q2.labels).toEqual({ a: 'Değişmez, tepe aynıdır', b: 'Azalır, ortalama büyür', c: 'Artar, genlik küçülür' });
    expect(q2.right).toBe(trend);
    expect(q2.why).toBe("Genlik ne kadar küçülürse ortalama o kadar büyür. σ_D, σ_ç'den küçük olduğu için genliğin payı ağır basar.");
    // Akma emniyeti 1,8 olan ve yorulan durumlar vardır; akma emniyeti 1,8 iken akan durum yoktur.
    expect(q3.ask).toBe('Akma emniyeti 1,80 olan bir aks üç yıl sonra kırıldı; yükü hiç artmamıştı. En olası neden?');
    expect(solved.some(({ q }) => q.yieldSafety >= 1.8 && q.fatigues)).toBe(true);
    expect(solved.some(({ q }) => q.yieldSafety >= 1.8 && q.yields)).toBe(false);
    expect(q3.labels).toEqual({ a: "Yorulma emniyeti 1'in altındaydı", b: 'Gerilme bir an akmayı aşmıştı', c: 'Akma dayanımı zamanla azalmıştı' });
    expect(q3.right).toBe(q3.labels.a);
    expect(q3.why).toBe(`Aks akmadı: en büyük gerilme akma dayanımının ${comma(1 / 1.8, 2)} katıydı. Ama çatlak her çevrimde biraz büyüyebilir.`);
    const core = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const item of quiz) {
      const lengths = item.options.map((option) => option.label.length);
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 1);
      expect(Math.max(...lengths) - Math.min(...lengths), item.id).toBeLessThanOrEqual(5);
      for (const text of core) expect(text).not.toContain(item.right);
      for (const { label } of config.presets) expect(Object.values(item.labels)).not.toContain(label);
    }
    expect(quiz.map(({ correct }) => correct)).toEqual(['b', 'c', 'a']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['mean-stress-is-harmless', 'peak-stress-sets-fatigue', 'below-yield-never-breaks']);
    expect(concept.data.misconceptions.map((entry) => entry.id)).toEqual(['mean-stress-is-harmless', 'peak-stress-sets-fatigue', 'below-yield-never-breaks']);
  });

  it('tekrar kartlarının cevapları tam metniyle; bağıntıları modelle tutar', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Goodman doğrusu hangi iki noktayı birleştirir?', 'Ortalama sıfırken dayanma sınırını (σ_D), genlik sıfırken çekme dayanımını (σ_ç).'],
      ['En büyük ve en küçük gerilmeden ortalama ile genlik nasıl bulunur?', 'Ortalama, toplamlarının yarısıdır; genlik, farklarının yarısıdır.'],
      ["Goodman'a göre yorulma emniyeti nasıl hesaplanır?", '1/S_yorulma = σ_a/σ_D + σ_m/σ_ç. Sonsuz ömür için, ortalama sıfır ya da çekmeyken geçerlidir.'],
      ['Yorulma emniyeti yetiyorsa parça güvenli midir?', 'Hemen değil: akma da denetlenir, S_akma = σ_akma/(σ_m + σ_a). İki emniyetten küçük olanı geçerlidir.'],
    ]);
    expect([at(0, 50, 170).ceiling, at(600, 50, 170).ceiling]).toEqual([170, 0]);
    const q = at(150, 100);
    expect([q.fatigueSafety, q.yieldSafety, q.safety]).toEqual([expect.closeTo(1 / (100 / 200 + 150 / 600), 9), 400 / 250, expect.closeTo(4 / 3, 9)]);
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar; ikisinde geçerli olan emniyet ayrıdır', () => {
    const { worked } = concept.data;
    // 40 ile 200 MPa arası; σ_D = 160, σ_ç = 560, σ_akma = 350 MPa.
    const [mean, amplitude] = [(200 + 40) / 2, (200 - 40) / 2];
    const { fatigue, first } = hand(mean, amplitude, 160, 560, 350);
    expect([mean, amplitude, comma(fatigue, 2), comma(first, 2)]).toEqual([120, 80, '1,40', '1,75']);
    expect(squash(worked.intro)).toBe('Çubukta gerilme 40 MPa ile 200 MPa arasında gidip geliyor. Dayanma sınırı 160 MPa, çekme dayanımı 560 MPa, akma dayanımı 350 MPa. Geçerli emniyet kaçtır?');
    // Tek satır 456 px'tir ve 390-430 px'lik telefonda kesilirdi: iki satırlık yazım her genişlikte görünür.
    expect(worked.steps[0]!.latex).toBe('\\begin{aligned} \\sigma_m &= \\frac{200\\ \\text{MPa} + 40\\ \\text{MPa}}{2} \\\\[4pt] \\sigma_a &= \\frac{200\\ \\text{MPa} - 40\\ \\text{MPa}}{2} \\end{aligned}');
    expect(worked.steps[0]!.latexNarrow).toBeUndefined();
    const sum = [amplitude / 160, mean / 560].map((part) => comma(part, 3)) as [string, string];
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `Ortalama ${mean} MPa, genlik ${amplitude} MPa.`,
      `80/160 + 120/560 = ${sum[0]} + ${sum[1]} = ${comma(1 / fatigue, 3)}; S_yorulma = 1/${comma(1 / fatigue, 3)} = ${comma(fatigue, 2)}`,
      `350 MPa / 200 MPa = ${comma(first, 2)}`,
      `Küçük olan ${fatigue < first ? 'yorulmanınkidir' : 'akmanınkidir'}: S = ${comma(Math.min(fatigue, first), 2)}. Çubuk sonsuz ömürlüdür; yük ${comma(Math.min(fatigue, first), 2)} katına çıkarsa sınıra gelir.`,
    ]);
    expect([worked.steps[1]!.latex, worked.steps[2]!.latex]).toEqual([concept.data.formulas[0]!.latex, concept.data.formulas[1]!.latex]);
    // 220 ile 320 MPa arası, σ_D = 250 MPa; sayfadaki çelik.
    const { faded } = worked;
    const own = hand((320 + 220) / 2, (320 - 220) / 2, 250);
    expect(squash(faded.prompt)).toBe('Bir parçada gerilme 220 MPa ile 320 MPa arasında gidip geliyor. σ_D = 250 MPa, σ_ç = 600 MPa, σ_akma = 400 MPa. İki emniyeti bul; geçerli olan hangisi?');
    expect(faded.given).toEqual({ mean: 270, amplitude: 50, endurance: 250 });
    // Akma emniyeti burada geçerli emniyetle aynı sayıdır: hangi büyüklüğün sorulduğu ayrıca sınanır.
    expect(faded.fields.map((field) => [squash(field.label), quantityOf(field)])).toEqual([['Yorulma emniyeti', 'fatigueSafety'], ['Akma emniyeti', 'yieldSafety']]);
    const answers = faded.fields.map((field) => [field.id, solve(faded.given)[quantityOf(field) as keyof Solved]]);
    expect(answers).toEqual([['yorulma', expect.closeTo(own.fatigue, 9)], ['akma', expect.closeTo(own.first, 9)]]);
    expect([comma(own.fatigue, 2), comma(own.first, 2)]).toEqual(['1,54', '1,25']);
    // Örnekte yorulma, "Sıra sende"de akma geçerlidir; iki cevap kabul payıyla karışmaz.
    expect([fatigue < first, own.fatigue < own.first]).toEqual([true, false]);
    for (const field of faded.fields) expect(field.tolerance).toBeLessThan((own.fatigue - own.first) / own.fatigue / 2);
  });

  it('Derinleş’in yön bildiren cümleleri: cıvata, bilyalı dövme, basma ve sabit yük', () => {
    const { applications, breaks } = concept.data;
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([
      ['mil', 'genuine', 'tam-degisken'], ['civata', 'genuine', undefined], ['dovme', 'partial', undefined], ['raf', 'misattributed', undefined],
    ]);
    // Dönen milin yüzeyi: gerilme cos ile gider gelir, ortalaması sıfırdır.
    const turn = Array.from({ length: 360 }, (_, i) => 160 * Math.cos((i * Math.PI) / 180));
    expect([Math.max(...turn) + Math.min(...turn), config.presets[0]!.values.mean]).toEqual([0, 0]);
    expect(card('mil')).toContain('Ortalama sıfırdır, gerilme tam değişkendir: figür sol duvarın dibinde, tavanın en yüksek yerinde zıplar.');
    // Cıvata: 0-10 kN dış yük; ön yüksüz bütün yük cıvatada, 20 kN ön yükle payı 0,20 (kesit 84,3 mm²).
    const bolt = (preload: number, share: number) => ({ mean: (1000 * (preload + (share * 10) / 2)) / 84.3, amplitude: (1000 * ((share * 10) / 2)) / 84.3 });
    const [loose, tight] = [bolt(0, 1), bolt(20, 0.2)];
    const walk = tight.mean > loose.mean ? 'sağa' : 'sola';
    const jump = tight.amplitude < loose.amplitude ? 'daha az' : 'daha çok';
    const than = (a: number, b: number) => (a > b ? 'daha büyük' : 'daha küçük');
    // "Sıktıkça küçülür" demez: parçalar ayrılmadıkça genlik ön yüke bağlı değildir, karşılaştırma gevşek cıvatayladır (bağlandığı sayfa: Cıvata Ön Yükü).
    expect(card('civata')).toBe(
      `Ön yüksüz cıvataya göre ön yüklü cıvatada ortalama gerilme ${than(tight.mean, loose.mean)}, dış yükün yarattığı genlik ${than(tight.amplitude, loose.amplitude)}tür. Figür ${walk} yürür ve ${jump} zıplar. Akma duvarı orada yakındır; sıkmanın sınırını o koyar. Dış yük artınca ön yük büyümez: cıvatanın emniyeti bu sayfanın formülleriyle bulunmaz.`,
    );
    // Ön yük 250, dış yükün payı 0-40, σ_D = 100 MPa: formüller 1,54 ve 1,38 der; dış yük tavana 2,50, duvara 3,75 katında varır.
    const grown = (times: number) => hand(250 + 20 * times, 20 * times, 100);
    expect([comma(grown(1).fatigue, 2), comma(grown(1).first, 2)]).toEqual(['1,54', '1,38']);
    expect([grown(2.5).fatigue, grown(3.75).first]).toEqual([expect.closeTo(1, 9), expect.closeTo(1, 9)]);
    expect(card('dovme')).toContain(`Yüzeydeki ortalama küçülür, tavan ${at(100, 50).ceiling > at(200, 50).ceiling ? 'yükselir' : 'alçalır'};`);
    expect(card('raf')).toContain('genlik sıfırdır, yorulma yoktur. Rafı sarkıtan sürünmedir;');
    expect(breaks.map(({ condition }) => squash(condition))).toEqual(['Ortalama gerilme basma', 'Akma dayanımı aşıldı', 'Genlik zamanla değişiyor', 'Alüminyum parça']);
    // Doğru eksi ortalamaya uzatılsaydı tavan σ_D'nin üstüne çıkardı.
    expect(at(0, 50).ceiling < hand(-100, 50).ceiling).toBe(true);
    expect(squash(breaks[0]!.why)).toContain("parça σ_D'den büyük genliği de taşıyabilir. Tasarımda bu paya güvenilmez, tavan çoğunlukla σ_D'de bırakılır.");
  });
});
