import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/dislocation/text';
import { bowRadius } from '@/lib/physics/dislocation';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';

/**
 * Dislokasyon ve Pekleşme sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, kartlar ve
 * çözümlü örneğin sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir. Bütün sayfaların ortak kuralları
 * `content.test.ts`tedir.
 */
const concepts = loadConcepts();
const concept = concepts.find((entry) => entry.data.canonical_id === 'me.materials.dislocations.strain-hardening')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d“])/u).filter(Boolean);

interface State { density: number; stress: number }
/** Fiziğin bağımsız karşılığı: σ₀ = 25 MPa, M = 3,06, G = 46 GPa, b = 0,256 nm; yoğunluk km/mm³ (= µm⁻²), uzunluk µm. */
const [S0, M, G, B] = [25, 3.06, 46_000, 0.256e-3];
const strengthOf = (density: number) => S0 + 0.3 * M * G * B * Math.sqrt(density);
const densityFor = (strength: number) => ((strength - S0) / (0.3 * M * G * B)) ** 2;
const PERFECT = G / 30;

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: keyof State): number[] => {
  if (!controls.includes(id)) return [defaults[id]];
  const { min, max, step } = sim.range(id, { ...defaults });
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
};
const states: State[] = grid('density').flatMap((density) => grid('stress').map((stress): State => ({ density, stress })));
const near = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) < tolerance;
const solve = (params: SimParams | State) => sim.solve({ ...params }) as Record<string, number> & { passes: boolean };
const row = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((entry) => entry.id === id)!.value);
const shownNumber = (params: SimParams | State, id: string) => Number(row(params, id).replace(/[^\d,]/g, '').replace(',', '.'));

type Challenge = (typeof config.challenges)[number];
const [thinTask, hardTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const coreFormulas = concept.data.formulas.filter((formula) => !formula.depth);

describe('Dislokasyon ve Pekleşme', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: yoğunluk 1000 kilometreden 1 kilometreye inince dayanım onda bire düşer', () => {
    // Isıtmanın dislokasyonları azaltması verilmiş olgudur; dayanıma ne olduğunu model söyler.
    expect([defaults, shown]).toEqual([{ density: 1000, stress: 150 }, { density: 1, stress: 150 }]);
    const [before, after] = [solve(defaults), solve(shown)];
    const ratio = after.strength! / before.strength!;
    const verdict = ratio > 1.05 ? 'sert' : ratio < 0.5 && after.passes && !before.passes ? 'yumusak' : 'ayni';
    const { prompt, options } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([verdict]);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([['sert', 'Daha da sertleşir, bükülmez'], ['yumusak', 'Yumuşar, elle bükülür'], ['ayni', 'Sertliği değişmez, bükülmez']]);
    expect(squash(prompt)).toBe(
      'Saf bakır bir çubuk soğukken dövüle dövüle sertleşti; artık elle bükülmüyor. Çubuğu kızarana kadar ısıtıp birkaç dakika öyle tutuyor, sonra hemen soğuk suya daldırıyorsun. Soğuyan çubuk nasıl olur?',
    );
    const [hard, soft] = [strengthOf(1000), strengthOf(1)].map((value) => `${Math.round(value)} MPa`);
    expect([hard, soft]).toEqual(['367 MPa', '36 MPa']);
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      sert: `Kızgın çelik hızlı soğuyunca sertleşir: kristal yapısı değişirken içindeki karbon hapsolur; saf bakırda böyle bir değişim yoktur. Isıtma dislokasyonları azalttı: akma dayanımı ${hard}'dan ${soft}'ya indi.`,
      yumusak: `Kızgın bakırda dislokasyonu az yeni taneler büyüdü: 1 mm³'te ${defaults.density} km yerine ${shown.density} km. Akma dayanımı ${hard}'dan ${soft}'ya indi. Saf bakırda soğutmanın hızı bunu değiştirmez.`,
      ayni: `Su, ısıtmanın yaptığını geri alamaz. Kızgın bakırda dislokasyonu az yeni taneler büyüdü: akma dayanımı ${hard}'dan ${soft}'ya indi.`,
    });
    // Üç seçenek de aynı kalıptadır; doğru olan en uzun değildir.
    expect(options.every(({ label }) => /^[^,]+, (?:elle )?bük/u.test(label))).toBe(true);
  });

  it('kilitli kapının altındaki çekirdek ve bu sayfaya bağlanan kartlar kapının cevabını vermez: ısıtma, tav ve su geçmez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...coreFormulas.map((formula) => formula.note ?? ''), ...config.challenges.flatMap((c) => [c.goal, c.hint])];
    // "Ayrıntısı" bağı öğrenciyi karttan doğrudan kapıya getirir: yasak, hangi sayfada durursa dursun ona bağlanan her kartta koşar.
    const incoming = concepts.flatMap((page) => page.data.applications.filter(({ see }) => see === concept.data.canonical_id).map(({ description }) => description));
    expect(incoming.length).toBeGreaterThan(0);
    // Küçük harfe Türkçe çevrilir: /ısıt/i, cümle başındaki "Isıtılan"ı görmez.
    for (const sentence of [...locked, ...incoming].flatMap(sentencesOf)) expect(sentence.toLocaleLowerCase('tr')).not.toMatch(/ısıt|ısın|kız(?:dır|gın|ar)|tav(?:la|ı)|\bsu(?:ya|yu|da)?\b|yumuşa(?!k)|elle bük|kristalleş/u);
    // Kapı kilitliyken canlı değer gösteri sonunu yazar: gövdede yalnızca ağaç aralığı canlıdır, kapının sorduğu dayanım değil.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['spacing']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['quenching-hardens-every-metal']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/yumuşa|bükül|azal|\d/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(112 * 41);
    type Check = (s: State) => boolean;
    /** Tanım, soru ya da modelin hesaplamadığı bir malzeme bilgisi */
    const always: Check = () => true;
    const denser = (s: State): State => ({ ...s, density: s.density + 9 });
    const [soft, hard] = [{ density: 1, stress: 0 }, { density: 1000, stress: 0 }];
    const gate: Check = () => Math.round(solve(defaults).strength!) === 367 && Math.round(solve(shown).strength!) === 36;
    const tenfold: Check = () => Math.min(...grid('density')) === 1 && Math.max(...grid('density')) === 1000 && Math.round(solve(hard).strength! / solve(soft).strength!) === 10;
    // Cümle, çubuğun tabloda yazan dayanımıyla sınanır.
    const flows: Check = (s) => solve(s).passes === s.stress > shownNumber(s, 'strength') && row(s, 'passes') === (s.stress > shownNumber(s, 'strength') ? 'geçer' : 'durur');
    const root: Check = (s) => near(solve({ ...s, density: 4 * s.density }).strength! - S0, 2 * (solve(s).strength! - S0), 0.16);
    const table: ReadonlyArray<[string, Check]> = [
      ['Bir bakır teli büküp düzeltmeye çalış: büktüğün yer tam düzelmez, hemen yanı kıvrılır.', always],
      ['O bir parmaklık yere ne oldu?', always],
      ['Saf bakır bir çubuk soğukken dövüle dövüle sertleşti; artık elle bükülmüyor.', () => !solve(defaults).passes],
      ['Çubuğu kızarana kadar ısıtıp birkaç dakika öyle tutuyor, sonra hemen soğuk suya daldırıyorsun.', always],
      ['Soğuyan çubuk nasıl olur?', always],
      ['Kızgın çelik hızlı soğuyunca sertleşir: kristal yapısı değişirken içindeki karbon hapsolur; saf bakırda böyle bir değişim yoktur.', always],
      ["Isıtma dislokasyonları azalttı: akma dayanımı 367 MPa'dan 36 MPa'ya indi.", gate],
      ["Kızgın bakırda dislokasyonu az yeni taneler büyüdü: 1 mm³'te 1000 km yerine 1 km.", () => defaults.density === 1000 && shown.density === 1],
      ["Akma dayanımı 367 MPa'dan 36 MPa'ya indi.", gate],
      ['Saf bakırda soğutmanın hızı bunu değiştirmez.', always],
      ['Su, ısıtmanın yaptığını geri alamaz.', always],
      ["Kızgın bakırda dislokasyonu az yeni taneler büyüdü: akma dayanımı 367 MPa'dan 36 MPa'ya indi.", gate],
      ['Metal akarken atom katları birbirinin üstünde kayar, ama bir bütün hâlinde değil.', always],
      ['Katın bir bölümü bir atom adımı kaymıştır, gerisi hâlâ yerindedir; ikisini ayıran çizgi dislokasyondur.', always],
      ['Bir halıyı bütünüyle çekmek yerine kırışığını itmeye benzer.', always],
      ['Yumuşak bakır bu yüzden, kusursuz kristal için hesaplanan gerilmenin yüzde birinden azında akar.', () => solve(soft).share! < 1 && near(solve(soft).share!, (100 * strengthOf(1)) / M / PERFECT, 1e-3)],
      ['Çizimde kayma düzlemine, yani bir sıkı kata tepeden bakıyorsun.', always],
      ['İp yürüyen dislokasyondur, geçtiği yer boyanır.', always],
      ['Ağaçlar, düzlemi delip geçen öbür dislokasyonlardır; ortalama aralıkları şu an {spacing}.', (s) => near(solve(s).spacing!, 1000 / Math.sqrt(s.density))],
      ['Uygulanan gerilme (σ) büyüdükçe ip ağaçların arasında yay gibi şişer.', (s) => bowRadius(s.stress + 100) < bowRadius(s.stress)],
      ['Gerilme akma dayanımını (σ_akma) aşınca ip ağaçlardan kopar, düzlemi baştan başa geçer: metal akar.', flows],
      // Aralığın üst ucu ve 10 kat, ağır soğuk şekil vermededir: iki cümle de koşulunu ("ilerledikçe ... kadar", "ağır") taşır.
      ["Soğuk şekil verme, yani oda sıcaklığında dövmek, çekmek ya da bükmek, ilerledikçe dislokasyonları çoğaltır: 1 mm³ bakırdaki toplam boyları yaklaşık 1 km'den 1000 km'ye kadar çıkar.", tenfold],
      ['Orman sıklaştıkça ip daha zor geçer; saf bakırın akma dayanımı yaklaşık 10 katına kadar yükselir.', (s) => tenfold(s) && solve(denser(s)).strength! > solve(s).strength! && solve(denser(s)).spacing! < solve(s).spacing!],
      ['Buna pekleşme denir.', always],
      ['Dayanımı artırmanın yolu dislokasyonu durdurmaktır: öbür dislokasyonlarla, tane sınırlarıyla ya da yabancı atomlarla.', always],
      ["ρ_d dislokasyon yoğunluğu: 1 mm³'teki toplam boy. σ₀ orman olmasa da gereken gerilme, M Taylor çarpanı, G kayma modülü, b bir atom adımı (Burgers vektörü).", always],
      ['Oda sıcaklığındaki saf metal içindir.', always],
      ['Metal akarken atom katı bir bütün hâlinde kaymaz; bir kırışık, yani dislokasyon yürür.', always],
      ["Ağır soğuk şekil verme 1 mm³ bakırdaki dislokasyonu 1 km'den 1000 km'ye, akma dayanımını yaklaşık 10 katına çıkarır.", tenfold],
      ['Dislokasyonun azı yol açar, çoğu yol keser.', () => solve(soft).share! < 1 && solve(hard).strength! > solve(soft).strength!],
      ['Dislokasyonun azı bakırı yumuşatırken çoğu neden sertleştirir?', always],
      ['Kendi kelimelerinle yaz.', always],
      ["Gerilme en az 200 MPa iken ipi durdur; dislokasyon yoğunluğu 350 km/mm³'ü geçmesin.", always],
      ['σ ≥ 200, ρ_d ≤ 350, ip durur', always],
      ['Önce gerilmeyi ayarla.', always],
      ['Sonra ormanı, akma dayanımı çubuğu gerilme çubuğundan kısa kalmayacak kadar sıklaştır.', (s) => !solve(s).passes === solve(s).strength! >= s.stress],
      [
        'Ağaç sayısı en sık ormandakinin yarısından az, dayanım ise yarısından çok: ormanın katkısı ağaç sayısının kareköküyle artar.',
        (s) => root(s) && (!holds(s, thinTask) || (s.density < 1000 / 2 && solve(s).strength! > solve(hard).strength! / 2)),
      ],
      ['Akma dayanımı en az 250 MPa olan bakırda ipi yine de geçir.', always],
      ['σ_akma ≥ 250 MPa, ip geçer', always],
      ["Önce ormanı sıklaştır: akma dayanımı 250 MPa'yı bulsun.", (s) => solve(denser(s)).strength! > solve(s).strength!],
      ['Sonra gerilmeyi onun üstüne çıkar.', always],
      ['Sert bakır da akar, yalnızca daha büyük gerilme ister.', (s) => !holds(s, hardTask) || s.stress > 7 * strengthOf(1)],
      ['Pekleşme akmayı önlemez, eşiğini yükseltir.', (s) => solve({ ...s, stress: 400 }).passes && solve(denser(s)).strength! > solve(s).strength!],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...coreFormulas.flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.hint, c.success].flatMap(sentencesOf)),
      ...config.challenges.map((c) => squash(c.short ?? '')),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const active = [...checks].filter(([, check]) => check !== always);
    const wrong: string[] = [];
    for (const state of states) for (const [sentence, check] of active) if (!check(state)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    expect(wrong.slice(0, 10)).toEqual([]);
  }, 30_000);

  it('formüller: sayfanın yazdığı her bağıntı beklenen metindir ve modelin değerleri ona her durumda uyar', () => {
    type Values = { strength: number; spacing: number; radius: number; tau: number; density: number };
    /** Yazılan formül ve onun elle yazılmış karşılığı: eşitliğin iki yanı [MPa, µm] */
    const table: ReadonlyArray<readonly [latex: string, sides: (q: Values) => readonly [number, number]]> = [
      [String.raw`\sigma_{\text{akma}} = \sigma_0 + 0{,}3\,M G b\,\sqrt{\rho_d}`, ({ strength, density }) => [strength, S0 + 0.3 * M * G * B * Math.sqrt(density)]],
      [String.raw`\tau_{\text{kusursuz}} \approx \frac{G}{30}`, () => [1533, Math.round(PERFECT)]],
      [String.raw`\sigma_{\text{akma}} = \sigma_0 + \frac{k}{\sqrt{d}}`, () => [25 + 110, S0 + 0.11 / Math.sqrt(1e-6)]],
      // Türetim
      [String.raw`\ell = \frac{1}{\sqrt{\rho_d}}`, ({ spacing, density }) => [spacing, 1 / Math.sqrt(density)]],
      [String.raw`r = \frac{G b}{2\tau}`, ({ radius, tau }) => [radius, (G * B) / (2 * tau)]],
      [String.raw`\tau_{\text{orman}} = 0{,}3\,\frac{G b}{\ell} = 0{,}3\,G b \sqrt{\rho_d}`, ({ spacing, strength }) => [(0.3 * G * B) / spacing, (strength - S0) / M]],
      [String.raw`\sigma_{\text{akma}} = \sigma_0 + M\,\tau_{\text{orman}}`, ({ strength, spacing }) => [strength, S0 + (M * 0.3 * G * B) / spacing]],
      // Çözümlü örnek
      [String.raw`0{,}3\,M G b`, () => [10.8, Number((0.3 * M * G * B).toFixed(1))]],
      [String.raw`\sqrt{\rho_d} = \frac{135\ \text{MPa}}{10{,}8\ \text{N/m}}`, () => [160 - 25, 10.8 * 12.5]],
      [String.raw`\ell = \frac{1}{\sqrt{\rho_d}}`, () => [0.08, 1 / 12.5]],
    ];
    const { formulas, derivation, worked } = concept.data;
    expect([...formulas, ...derivation, ...worked.steps].flatMap((entry) => ('latex' in entry && entry.latex ? [entry.latex] : []))).toEqual(table.map(([latex]) => latex));
    const wrong = states.flatMap((s) => {
      const q = solve(s);
      const tau = Math.max(0, s.stress - S0) / M;
      const values: Values = { strength: q.strength!, spacing: q.spacing! / 1000, radius: tau > 0 ? bowRadius(s.stress) : 1, tau: tau > 0 ? tau : (G * B) / 2, density: s.density };
      // Tablodaki dayanım 0,1 MPa'ya yuvarlıdır.
      return table.filter(([, sides]) => !near(...sides(values), 0.0501)).map(([latex]) => `${JSON.stringify(s)}: ${latex}`);
    });
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: keyof State, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    // Gösteri sonundan tek kaydırıcıyla hiçbir görev bitmez.
    for (const id of ['density', 'stress'] as const) for (const task of [thinTask, hardTask]) expect(along(id, shown, task), `${id} ${task.id}`).toEqual([]);
    for (const start of [defaults, shown]) {
      expect(along('density', { ...start, stress: 200 }, thinTask)).toEqual([262, 271, 280, 289, 298, 307, 316, 325, 334, 343]);
      expect(along('density', { ...start, stress: 210 }, thinTask)).toEqual([298, 307, 316, 325, 334, 343]);
      expect(along('stress', { ...start, density: 343 }, thinTask)).toEqual([200, 210, 220]);
      expect(along('stress', { ...start, density: 451 }, hardTask)).toEqual(grid('stress').filter((stress) => stress >= 260));
    }
    // Açılıştan ikinci görev yalnızca gerilmeyle de biter.
    expect([along('stress', defaults, thinTask), along('stress', defaults, hardTask)]).toEqual([[], [370, 380, 390, 400]]);
    const mismatched = states.filter((s) => {
      const [strength, stops] = [shownNumber(s, 'strength'), row(s, 'passes') === 'durur'];
      return holds(s, thinTask) !== (s.stress >= 200 && s.density <= 350 && stops) || holds(s, hardTask) !== (strength >= 250 && !stops);
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
    expect([states.filter((s) => holds(s, thinTask)).length, states.filter((s) => holds(s, hardTask)).length > 400]).toEqual([18, true]);
    expect(config.challenges.map((c) => c.unlocks)).toEqual(['kangal', 'ara-tavlama']);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar elle; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['yumusak', 'Yumuşak bakır, ip geçer', { density: 1, stress: 100 }],
      ['az-dovulmus', 'Az dövülmüş bakır, ip durur', { density: 100, stress: 100 }],
      ['sert', 'Sert bakır, ip durur', { density: 1000, stress: 300 }],
    ]);
    for (const preset of config.presets) {
      const { density, stress } = preset.values as unknown as State;
      const strength = strengthOf(density);
      expect(preset.label).toMatch(stress > strength ? /, ip geçer$/ : /, ip durur$/);
      expect(squash(preset.description!)).toBe(`1 mm³'te ${density} km dislokasyon: akma dayanımı ${comma(strength, 1)} MPa, uygulanan gerilme ${stress} MPa.`);
    }
    const solved = config.presets.flatMap((preset) => {
      const after = sim.normalize(preset.values, { ...defaults });
      return config.challenges.filter((c) => holds(after, c)).map((c) => `${preset.id} ${c.id}`);
    });
    expect(solved).toEqual([]);
  });

  it('quiz: doğru seçenekler elle hesapla; uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [order, edge, harden] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    // Sıra modelden: 1 km, 1000 km ve kusursuz kristalin çekme karşılığı M·G/30
    const wires = [['hiç', M * PERFECT], ['az', strengthOf(1)], ['çok', strengthOf(1000)]] as const;
    const ranked = [...wires].sort((a, b) => a[1] - b[1]).map(([name]) => name).join(', ');
    expect(order.ask).toBe('Eş kalınlıkta üç saf bakır tel: birinde hiç dislokasyon yok, birinde az, birinde çok. En kolay akandan en zor akana sırala.');
    expect(order.labels).toEqual(['Çok, az, hiç', 'Hiç, az, çok', 'Az, çok, hiç']);
    expect(order.right.toLocaleLowerCase('tr')).toBe(ranked);
    expect(order.why).toBe('Az dislokasyonun önü açıktır, çoğu birbirini durdurur. Hiç yoksa yürüyecek çizgi de yoktur: atom katının bir bütün hâlinde kayması gerekir, en zoru budur.');
    expect(edge.ask).toBe('Bir kristalin üst parçası, kayma düzleminin yalnızca sol yarısında bir atom adımı kaydı ve durdu. Üstteki atomlar alttakilere nerede tam oturmaz?');
    expect(edge.labels).toEqual(['Kaymış yarı boyunca', 'İki yarının sınırında', 'Kaymamış yarı boyunca']);
    expect(edge.right).toBe('İki yarının sınırında');
    expect(edge.why).toBe('Tam bir adım kayan atom yeni yerine oturur, kaymayan zaten yerindedir. Uyumsuzluk yalnızca sınırdadır: dislokasyon orasıdır.');
    expect(harden.ask).toBe('Yumuşak, saf bakır bir çubuğu sertleştirmek istiyorsun. Hangisi işe yarar?');
    expect(harden.labels).toEqual(['Soğukken dövmek', 'Kızdırıp suya atmak', 'Kızgınken dövmek']);
    expect(harden.right).toBe('Soğukken dövmek');
    expect(harden.why).toBe('Soğukken dövmek dislokasyonları çoğaltır. Kızgın bakırda dislokasyonu az yeni taneler büyür: orada dövmek de suya atmak da sertleştirmez.');
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const others = item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length);
      expect([...item.right].length, item.id).toBeLessThanOrEqual(Math.max(...others) + 1);
      expect([...item.right].length, item.id).toBeGreaterThanOrEqual(Math.min(...others) - 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'b', 'a']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['defects-always-weaken', 'atom-planes-slip-as-a-block', 'quenching-hardens-every-metal']);
  });

  it('tekrar kartları aynen beklenen metindir; sayıları elle', () => {
    const forest = (density: number) => comma(strengthOf(density) - S0, density < 100 ? 1 : 0);
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Dislokasyon nedir?', 'Kayma düzleminde, kaymış bölgeyi kaymamış bölgeden ayıran çizgi. Metal akarken yürüyen odur.'],
      ['Pekleşme nedir, nedeni nedir?', 'Soğuk şekil verilen metalin akma dayanımının yükselmesi. Çoğalan dislokasyonlar birbirinin yolunu keser.'],
      [
        'Dislokasyon yoğunluğu 100 katına çıkarsa ormanın dayanıma katkısı kaç katına çıkar?',
        `${Math.sqrt(100)} katına: katkı √ρ_d ile artar. Saf bakırda yoğunluk 1'den 100 km/mm³'e çıkınca ${forest(1)} MPa'dan ${forest(100)} MPa'ya.`,
      ],
      ['Bir metalin dayanımı hangi üç engelle artırılır, ortak yanları nedir?', 'Öbür dislokasyonlar (pekleşme), tane sınırları (ince tane) ve yabancı atomlar (alaşım). Üçü de dislokasyonu durdurur.'],
    ]);
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe('Soğuk çekilmiş saf bakır bir telin akma dayanımı 160 MPa ölçüldü. Dislokasyon yoğunluğunu ve ağaç aralığını bul. (σ₀ = 25 MPa, M = 3,06, G = 46 GPa, b = 0,256 nm)');
    // GPa·nm = N/m; MPa / (N/m) = 10⁶ m⁻¹
    const factor = Number((0.3 * 3.06 * 46 * 0.256).toFixed(1));
    const root = (160 - 25) / factor;
    const density = (root * 1e6) ** 2;
    const spacing = 1e9 / (root * 1e6);
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `160 MPa − 25 MPa = ${160 - 25} MPa. Kalan 25 MPa orman olmasa da gerekirdi.`,
      `0,3 × 3,06 × 46 GPa × 0,256 nm = ${comma(factor, 1)} N/m`,
      `${comma(root / 10, 2)} × 10⁷ m⁻¹ çıkar. Karesi ${comma(density / 1e14, 2)} × 10¹⁴ m⁻², yani ${Math.round(density / 1e12)} km/mm³'tür: 1 mm³ telde ${Math.round(density / 1e12)} km dislokasyon.`,
      `1 / (${comma(root / 10, 2)} × 10⁷ m⁻¹) = ${spacing.toFixed(0)} nm. Bu, yaklaşık ${10 * Math.round(spacing / 0.256 / 10)} atom adımıdır.`,
    ]);
    // Yuvarlanmamış çarpan aynı sonucu verir.
    expect(Math.round(densityFor(160))).toBe(156);

    expect(squash(worked.faded.prompt)).toBe('Aynı tel çekilmeyi sürdürdü ve dislokasyon yoğunluğu 400 km/mm³ oldu. Ağaç aralığını ve akma dayanımını bul.');
    expect(worked.faded.given).toEqual({ density: 400, stress: 0 });
    expect(worked.faded.fields.map(({ id, unit, quantity }) => [id, unit, quantity])).toEqual([['aralik', 'nm', 'spacing'], ['dayanim', 'MPa', 'strength']]);
    const given = solve(worked.faded.given);
    // 1000/√400 = 50 nm; 25 + 10,81 × 20 = 241,2 MPa
    expect([given.spacing, given.strength]).toEqual([expect.closeTo(50, 9), expect.closeTo(241.2, 9)]);
    expect(squash(worked.faded.fields[0]!.hint)).toBe("1 µm²'ye 400 ağaç düşer: 1 µm'lik kenarda 20 ağaç sıralanır.");
    expect(squash(worked.faded.fields[1]!.hint)).toBe("√ρ_d = 2 × 10⁷ m⁻¹. 10,8 N/m ile çarp, σ₀'ı ekle.");
    expect(Math.sqrt(400e12)).toBeCloseTo(2e7, 6);
    // İpucunun yuvarlak çarpanıyla bulunan cevap da kabul edilir.
    expect(Math.abs(25 + 10.8 * 20 - given.strength!) / given.strength!).toBeLessThan(worked.faded.fields[1]!.tolerance);
  });

  it('Derinleş: formül notları, türetim, varsayımlar, yanılgı ve gerçek dünya kartlarının sayıları ve yönleri elle hesapla tutar', () => {
    const { formulas, derivation, assumptions, breaks, applications, misconceptions } = concept.data;
    const note = (id: string) => squash(formulas.find((entry) => entry.id === id)!.note!);
    const soft = comma(strengthOf(1) / M, 1);
    expect(note('kusursuz')).toBe(`Bakırda yaklaşık ${Math.round(PERFECT)} MPa. Yumuşak bakır aynı düzlemde ${soft} MPa ile akar: ${comma(strengthOf(1), 1)} MPa'nın Taylor çarpanına bölümü.`);
    const petch = (micron: number) => Math.round(0.11 / Math.sqrt(micron * 1e-6));
    expect(note('hall-petch')).toBe(`d tane çapıdır; dislokasyonu az, ince taneli metal içindir. Bakırda k = 0,11 MPa·√m: tane 50 µm'den 1 µm'ye inince katkı ${petch(50)} MPa'dan ${petch(1)} MPa'ya çıkar.`);

    const step = (title: string) => squash(derivation.find((entry) => entry.title === title)!.text);
    // Kopuşta r/ℓ = 1/(2·0,3); aşılmaz engelde yarım çember, r = ℓ/2, çarpan 1.
    expect(step('Ağaçtan kopuş')).toBe(`Ağaçlar aşılmaz çivi olsaydı ip yarım çember olana dek dururdu (r = ℓ/2) ve çarpan 1 çıkardı. Ölçümlerden bulunan 0,3, ipin daha sığ bir yayda, r = ${comma(1 / (2 * 0.3), 1)}·ℓ iken koptuğunu söyler.`);
    expect(step('Yoğunluktan aralığa')).toBe("Dislokasyonlar düzleme dikse 1 m³'teki toplam boy (m), 1 m²'lik düzlemi delip geçenlerin sayısıyla aynıdır. Her ağaca 1/ρ_d kadar alan düşer; aralık bu alanın kareköküdür.");
    expect(step('Şişen ipin yarıçapı')).toContain("Gerilmenin σ₀'ı aşan bölümü kayma düzleminde τ kadardır ve ipi birim boyda τ·b kuvvetiyle iter. İkisi bu yarıçapta dengelenir: gerilme büyüdükçe ip daha çok şişer.");
    expect(step('Düzlemden çubuğa')).toContain(`σ_akma = 25 + ${comma(0.3 * M * G * B, 1)}·√ρ_d MPa olur.`);
    expect(squash(assumptions[0]!)).toBe('Bakır saf ve iri tanelidir, sıcaklık oda sıcaklığıdır: σ₀ = 25 MPa, M = 3,06, G = 46 GPa, b = 0,256 nm');
    expect(squash(assumptions[1]!)).toContain("1 km/mm³, 1 µm²'ye bir ağaç düşürür");
    expect(breaks.map(({ condition, why }) => [condition, squash(why)])).toEqual([
      ['Metal sıcaksa', 'Dislokasyonlar engelin çevresinden dolaşır ve birbirini siler. Yeterince sıcakta yeni taneler büyür; sıcak dövülen metal bu yüzden pekleşmez.'],
      ['Metal alaşımsa', 'Yabancı atomlar ve ince çökeltiler de ipi tutar. Onların payı bu formülde yoktur.'],
      ['Taneler inceyse', 'Tane sınırı da dislokasyonu durdurur; katkısı Hall-Petch bağıntısıyla hesaplanır.'],
      ['Soğuk şekil verme çok ilerlerse', 'Sıklaşan dislokasyonlar birbirini de siler ve yoğunluk bir yerde doyar. Metalin uzama payı daha önce tükenip parça çatlayabilir.'],
    ]);

    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    expect(misconceptions.map(({ id }) => id)).toEqual(['defects-always-weaken', 'atom-planes-slip-as-a-block', 'quenching-hardens-every-metal']);
    expect(squash(card('defects-always-weaken').correct)).toContain(`1 km'den 1000 km'ye çıkınca akma dayanımı ${Math.round(strengthOf(1))} MPa'dan ${Math.round(strengthOf(1000))} MPa'ya yükselir. Hiç dislokasyonu olmayan kristal ise ikisinden de dayanıklıdır`);
    expect(M * PERFECT).toBeGreaterThan(10 * strengthOf(1000));
    expect(squash(card('atom-planes-slip-as-a-block').whyWrong)).toContain(`yaklaşık ${100 * Math.round(PERFECT / 100)} MPa ister; yumuşak bakır ise aynı düzlemde yaklaşık ${Math.round(strengthOf(1) / M)} MPa ile akar.`);

    expect(applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['kangal', 'genuine', 'yumusak', undefined],
      ['ara-tavlama', 'genuine', undefined, 'me.mechanics-of-materials.stress-and-strain.stress-strain-curve'],
      ['kilcal', 'genuine', undefined, 'me.materials.crystal-structure.bcc-fcc-hcp'],
      ['kursun', 'partial', undefined, undefined],
    ]);
    // Kartların yönü: soğuk işlenen sert, tavlanan yumuşaktır; dislokasyonsuz kristal güçlü, kurşun oda sıcaklığında yumuşak kalır.
    const says = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(says('kangal')).toContain('Sert boru soğuk çekildiği gibi bırakılmış, kangal ise sonradan tavlanmıştır: ısıtılıp yumuşatılmıştır.');
    expect(says('ara-tavlama')).toContain('ısınan telde dislokasyonu az yeni taneler büyür (yeniden kristalleşme), tel yumuşar ve inceltme sürer.');
    expect(says('kilcal')).toContain('sıradan bakır telin on katını aşan gerilmeye dayanır. Kristal kalınlaştıkça içinde dislokasyon bulunur ve bu üstünlük kaybolur.');
    expect(says('kursun')).toContain('belirgin biçimde sertleşmez. Dislokasyonları yine çoğalır, ama kurşun için oda sıcaklığı bile sıcaktır');
    expect(squash(card('quenching-hardens-every-metal').correct)).toBe(
      'Soğuma hızı ancak soğurken içinde değişecek bir şey olan alaşımda iş görür. Saf bakır erime noktasına dek aynı kristal yapıda kalır: suyun hapsedeceği bir şey yoktur.',
    );
  });
});
