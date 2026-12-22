import { describe, expect, it } from 'vitest';
import { formatById } from '@/lib/sim/display';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { loadMisconceptions, stringsIn } from '../support/content';
import { bodyProse, conceptOf, gridOf, presetStates, simOf, squash } from '../support/page';

const EULER = 'me.mechanics-of-materials.buckling.euler-buckling';

describe('Euler burkulması', () => {
  const concept = conceptOf(EULER);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults);
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
  const controls = new Set<string>([...config.primary, ...config.secondary]);
  const valuesOf = (id: string): Array<string | number> => {
    const param = sim.params.find((entry) => entry.id === id)!;
    if (!controls.has(id)) return [defaults[id] as string | number];
    return param.kind === 'choice' ? param.options.map((option) => option.value) : gridOf(sim.range(id, defaults));
  };
  const columns = valuesOf('length').flatMap((length) =>
    valuesOf('ends').flatMap((ends) => valuesOf('section').flatMap((section) => valuesOf('material').map((material) => ({ length, ends, section, material })))),
  ) as SimParams[];
  const states = columns.flatMap((column) => valuesOf('load').map((load) => ({ ...column, load }) as SimParams));
  type Solved = Record<'load' | 'length' | 'effective' | 'slenderness' | 'limit' | 'critical' | 'ratio' | 'criticalStress' | 'crush' | 'growth' | 'yield' | 'modulus', number> &
    Record<'stocky' | 'buckled' | 'crushed' | 'stands', boolean>;
  const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
  type Challenge = (typeof config.challenges)[number];
  const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
  const [carry, long] = config.challenges as [Challenge, Challenge];
  const near = (a: number, b: number, slack = 1e-9) => Math.abs(a - b) <= slack * Math.max(1, Math.abs(b));
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
  const choice = (id: string) => {
    const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
    if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
    return entry;
  };
  /** Ürünün fiziğinden bağımsız ikinci yol: kesit ve malzeme burada elle yazılır. */
  const K: Record<string, number> = { pinned: 1, cantilever: 2, fixedPinned: 0.7, fixed: 0.5 };
  const euler = (p: SimParams, change: { length?: number; ends?: string } = {}) => {
    const inertia = p.section === 'round' ? (Math.PI * 20 ** 4) / 64 : (40 * 8 ** 3) / 12;
    const e = p.material === 'aluminium' ? 70_000 : 200_000;
    return (Math.PI ** 2 * e * inertia) / (K[change.ends ?? String(p.ends)]! * (change.length ?? Number(p.length)) * 1000) ** 2 / 1000;
  };

  it('çekirdek süresi en çok 420 s; kapının cevabı modelden: dayanım iki kat olunca kritik yük aynı', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    const before = n({ ...defaults, material: 'steel' });
    const after = n(defaults);
    expect([before.yield, after.yield]).toEqual([250, 500]);
    expect(after.critical).toBe(before.critical);
    expect(after.critical).toBeCloseTo(15.5, 2);
    const { options } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id, label }) => [id, label])).toEqual([['ayni', 'Aynı kalır']]);
    expect(options.map(({ label }) => label)).toEqual(['İki katına çıkar', 'Artar, ama iki katından az', 'Aynı kalır', 'Dört katına çıkar']);
    for (const option of options) expect(squash(option.feedback), option.id).toMatch(/yine 15,5 kN/u);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, p: SimParams) => boolean;
    const sabit: Check = () => true;
    const formula: Check = (q, p) => (q.stocky ? Number.isNaN(q.critical) : near(q.critical, euler(p)));
    const square: Check = (q, p) => formula(q, p) && near(euler(p, { length: 2 * q.length }), euler(p) / 4);
    const elastic: Check = (q) => q.stocky || q.criticalStress <= q.yield;
    const kl: Check = (q, p) => near(q.effective, K[String(p.ends)]! * q.length);
    const ends: Check = (_q, p) => near(euler(p, { ends: 'cantilever' }), euler(p, { ends: 'pinned' }) / 4) && near(euler(p, { ends: 'fixed' }), 4 * euler(p, { ends: 'pinned' }));
    const weak: Check = (q, p) => p.section !== 'flat' || q.stocky || q.critical < (euler(p) * (8 * 40 ** 3)) / (40 * 8 ** 3);
    const stocky: Check = (q) => q.stocky === q.slenderness < q.limit && (!q.stocky || Number.isNaN(q.critical));
    const grows: Check = (q) => q.stocky || (q.buckled ? Number.isNaN(q.growth) : near(q.growth, 1 / (1 - q.load / q.critical)));
    const strength: Check = (_q, p) => p.material === 'aluminium' || near(euler({ ...p, material: 'steel' }), euler({ ...p, material: 'strong' }));
    const early: Check = () => n(defaults).crush > 5 * n(defaults).critical && n({ ...defaults, material: 'steel' }).crush > 5 * n(defaults).critical;
    const table: ReadonlyArray<[string, Check]> = [
      ['Plastik bir cetveli masaya dik koy, tepesinden bastır.', sabit],
      ['Kırılmadan yana kaçar ve yay gibi eğilir.', sabit],
      ['Bir kolonun da böyle bir yükü vardır; o yükü ne belirler?', sabit],
      ["Narin bir çelik kolon 15,5 kN'da burkuldu.", sabit],
      ['Yerine aynı ölçülerde, akma dayanımı iki kat yüksek (500 MPa) çelikten bir kolon kondu.', sabit],
      ['Burkulduğu yük ne olur?', sabit],
      ['Dayanım, çeliğin ne zaman akacağını söyler.', sabit],
      ["Bu kolon akmadan çok önce yana kaçar: yine 15,5 kN'da.", early],
      ['Hiç artmaz.', strength],
      ['Kolonu düz tutan rijitliktir ve E iki çelikte aynıdır: yine 15,5 kN.', strength],
      ['E, ölçüler ve uçlar aynı: kritik yük yine 15,5 kN.', strength],
      ["Yeni kolon 14 kN'da belirgin biçimde eğildi.", () => n(shown).load === 14 && n(shown).growth > 10 && !n(shown).buckled],
      ['Boyu yarıya indirseydin dört katına çıkardı.', () => !n({ ...defaults, length: 0.5 }).stocky && near(n({ ...defaults, length: 0.5 }).critical, 4 * n(defaults).critical)],
      ['Dayanım ise kritik yükü değiştirmez: yine 15,5 kN.', strength],
      ['Basılan narin kolon, yük kritik değere ulaşınca düz duramaz ve yana kaçar: buna burkulma denir.', (q) => q.stocky || q.buckled === q.load / q.critical >= 0.995],
      ['Bu bir kararlılık kaybıdır; ortalama gerilme o anda akma dayanımının altındadır.', elastic],
      ["Kritik yük, etkin boy KL'nin karesiyle ters orantılıdır.", square],
      ['KL, yarım dalga gibi eğilen parçanın boyudur; şu an {effective}.', kl],
      ['Mafsallı uç dönebilir, ankastre uç dönemez.', sabit],
      ['Bu yüzden etkin boy iki ucu mafsallı kolonda boyun kendisi, bir ucu serbest kolonda iki katı, iki ucu ankastre kolonda yarısıdır.', kl],
      ['Kolon, atalet momentinin en küçük olduğu eksen etrafında eğilir.', weak],
      ['Bir cetveli yassı yönünde bükmek de bu yüzden kolaydır.', sabit],
      ['Kolon kısa ve kalınsa, yani narinlik oranı sınırın altındaysa, önce akma gelir.', stocky],
      ['Bu bodur kolonda Euler formülü kullanılmaz.', stocky],
      ['Modelimizde kolon baştan çok az eğridir.', sabit],
      ['Yük (şu an {load}) kritik değere yaklaştıkça bu eğrilik büyür; burkulduktan sonrasını model hesaplamaz.', grows],
      ['E elastisite modülü, I kesitin en küçük atalet momenti, KL etkin boydur.', formula],
      ['Kritik yük boyun karesiyle düşer: boy iki katına çıkınca dörtte bire iner.', square],
      ['İki ucu mafsallı kolona göre: ucu serbest kolon yükün dörtte birini, iki ucu ankastre kolon dört katını taşır.', ends],
      ['Narin kolonu düz tutan rijitliktir: E ve en küçük I.', formula],
      ['Bodur kolonda ise önce akma gelir.', stocky],
      ['Bir kolonu ortasından yana bağlamak kritik yükünü neden artırır?', square],
      ['Kendi kelimelerinle yaz.', sabit],
      ['Kolona en az 30 kN yükle, ama ayakta kalsın.', sabit],
      ['P ≥ 30 kN, ayakta', sabit],
      ['Önce kritik yükü yükselt: etkin boyu kısaltan iki yol var, boy ve uç bağlantıları.', kl],
      // Bütün ızgarada: 30 kN'u taşıyan her kolonun etkin boyu açılıştaki 1 m'den kısadır.
      ['Etkin boy kısaldı, kolon bu yükte ayakta kalıyor.', (q, p) => !holds(p, carry) || (q.effective < n(defaults).effective && !q.buckled && !q.crushed)],
      ['Boyu 2,0 m yap.', sabit],
      ['Kolon yine en az 14 kN taşısın.', sabit],
      ['L = 2,0 m, P ≥ 14 kN', sabit],
      ['Boy iki katına çıkınca kritik yük dörtte bire iner.', square],
      ['Dört katını geri veren uç bağlantısını ara.', ends],
      ['Etkin boy yine 1,00 m: kritik yük, 1 m boyundaki iki ucu mafsallı kolonunkiyle aynı.', (q, p) => !holds(p, long) || (near(q.effective, 1) && near(q.critical, n(defaults).critical))],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...concept.body.trim().split(/\n\s*\n/u).flatMap((paragraph) => sentencesOf(paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'))),
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const active = [...checks].filter(([, check]) => check !== sabit);
    const wrong: string[] = [];
    for (const params of states) {
      const q = n(params);
      for (const [sentence, check] of active) if (!check(q, params)) wrong.push(`${JSON.stringify(params)}: ${sentence}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    // Kilitli kapının altında dayanım ile kritik yükün ilişkisi ve 15,5 kN yazmaz.
    const locked = [bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((entry) => entry.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/15,5|daha dayanıklı|dayanım[^.]*(?:değiştir|etkile|girmez|yoktur)/u);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['effective', 'load']);
    const gate = new Set(predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['strength-prevents-buckling']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    const card = loadMisconceptions().find((entry) => entry.file.includes('strength-prevents-buckling'))!;
    for (const { text } of stringsIn(card.data)) expect(text).not.toMatch(/aynı kal|değişmez|değiştirmez/u);
  });

  it('görevler: birden çok çözüm, tablonun yazdığıyla aynı sonuç; açılış, gösteri sonu, hazır ayar ve tek dokunuş tamamlamaz', () => {
    const failures: string[] = [];
    const solvedBy = { carry: new Set<string>(), long: new Set<string>() };
    for (const params of states) {
      const q = n(params);
      // Tablonun oranı 1,00 ya da üstünü yazıyorsa kolon ayakta sayılmaz.
      const printed = Number(formatById(sim, q as never, 'ratio').replace(',', '.'));
      if (!q.stocky && q.stands !== printed < 1) failures.push(`tablo ${JSON.stringify(params)}`);
      if (holds(params, carry)) solvedBy.carry.add(`${String(params.length)} ${String(params.ends)}`);
      if (holds(params, long)) solvedBy.long.add(`${String(params.ends)} ${String(params.section)} ${String(params.load)}`);
    }
    expect(failures.slice(0, 5)).toEqual([]);
    expect(solvedBy.carry.size).toBeGreaterThan(15);
    expect([...solvedBy.long]).toEqual(['fixed round 14', 'fixed round 14.5', 'fixed round 15']);
    const starts = [defaults, shown, ...config.presets.flatMap((preset) => presetStates(sim, defaults, preset))];
    expect(starts).toHaveLength(2 + config.presets.length);
    for (const params of starts) for (const challenge of config.challenges) expect(holds(params, challenge), `${JSON.stringify(params)} ${challenge.id}`).toBe(false);
    for (const id of controls) for (const value of valuesOf(id)) for (const challenge of config.challenges) expect(holds(sim.normalize({ [id]: value }, shown), challenge), `${id} ${value}`).toBe(false);
  });

  it('quiz, çözümlü örnek, kartlar ve Derinleş sayıları modelden; doğru seçenek uzunluğuyla ayrılmaz', () => {
    const right = (id: string) => squash(choice(id).options.find((option) => option.id === choice(id).correct)!.label);
    expect(60 / 250).toBeLessThan(1 / 4);
    expect(squash(choice('q1').explanation)).toContain('60 MPa, akma dayanımının dörtte birinden azdır');
    expect(right('q1')).toBe('Çelik henüz akmamıştı; düz duruş kararsızlaştı');
    // q2: kritik yük E ile orantılı.
    const byModulus = (10 * n({ ...defaults, material: 'steel' }).critical) / n({ ...defaults, material: 'aluminium' }).critical;
    expect(right('q2')).toBe(`Yaklaşık ${Math.round(byModulus)} kN'da`);
    expect(squash(choice('q2').explanation)).toContain(`10 × 200/70 ≈ ${byModulus.toFixed(1).replace('.', ',')} kN`);
    // q3: I oranı (30/10)² = 9; ince kenar yönünde.
    expect((30 * 10 ** 3) / (10 * 30 ** 3)).toBeCloseTo(1 / 9, 12);
    expect(right('q3')).toBe("10 mm'lik kenarı yönünde");
    expect(squash(choice('q3').explanation)).toContain('dokuzda biridir; kritik yük de o yönde dokuzda birdir');
    for (const { id } of concept.cards.quiz) {
      const { options, correct } = choice(id);
      const length = options.find((option) => option.id === correct)!.label.length;
      expect(length, id).toBeLessThanOrEqual(1.25 * Math.max(...options.filter((option) => option.id !== correct).map((option) => option.label.length)));
    }
    // Çözümlü örnek: 50 × 100 mm ahşap, 3 m, E = 10 GPa.
    const inertia = (100 * 50 ** 3) / 12;
    const critical = (Math.PI ** 2 * 10_000 * inertia) / 3000 ** 2;
    const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe('50 mm × 100 mm kesitli, 3 m boyunda, iki ucu mafsallı bir ahşap dikme. E = 10 GPa.');
    expect(worked.steps[0]!.latex).toContain(comma(inertia / 1e6, 2).replace(',', '{,}'));
    expect(squash(worked.steps[1]!.text)).toContain(`= ${comma(critical / 1000, 1)} kN`);
    expect(worked.steps[2]!.latex).toContain(comma(critical / 5000, 1).replace(',', '{,}'));
    const faded = n(worked.faded.given);
    expect(faded.slenderness).toBeCloseTo(320, 9);
    expect(faded.critical).toBeCloseTo((Math.PI ** 2 * 200_000 * 7854) / 1600 ** 2 / 1000, 3);
    expect(squash(concept.data.breaks[0]!.why)).toContain(`yaklaşık ${Math.round(Math.PI * Math.sqrt(200_000 / 250))}'dur`);
    // Lama ile çubuğun alanları yakındır (ezilme yükleri 80,0 ve 78,5 kN).
    expect(n({ ...defaults, section: 'flat' }).crush / n(defaults).crush).toBeCloseTo(1, 1);
    // Gösteri sonunda çeliğin en büyük gerilmesi akmanın altında: P/A + P·w·c/I, w = L/500 × büyüme.
    const end = n(shown);
    const bow = (1000 / 500) * end.growth;
    expect((14_000 / (Math.PI * 100)) + (14_000 * bow * 10) / ((Math.PI * 20 ** 4) / 64)).toBeLessThan(end.yield);
  });

  it('hazır ayarlar: durum, açıklamadaki sayılar ve akmanın altında kalan en büyük gerilme modelden', () => {
    const kn = (value: number) => `${value.toFixed(1).replace('.', ',')} kN`;
    const m = (value: number) => `${value.toFixed(2).replace('.', ',')} m`;
    // Beklenen durum ve açıklamanın sırasıyla yazdığı bütün kN ve m değerleri.
    const expected: Record<string, { stocky: boolean; says: (q: Solved) => string[] }> = {
      celik: { stocky: false, says: (q) => [kn(q.crush), kn(q.critical)] },
      konsol: { stocky: false, says: (q) => [m(q.effective), kn(q.critical)] },
      lama: { stocky: false, says: (q) => [kn(q.critical)] },
      bodur: { stocky: true, says: (q) => [m(q.effective), kn(q.crush)] },
    };
    expect(config.presets.map(({ id }) => id)).toEqual(Object.keys(expected));
    for (const preset of config.presets) {
      const params = sim.normalize(preset.values, defaults);
      const q = n(params);
      const { stocky, says } = expected[preset.id]!;
      expect([q.stocky, q.buckled, q.crushed, q.stands], preset.id).toEqual([stocky, false, false, true]);
      expect(squash(preset.description ?? '').match(/\d+(?:,\d+)? (?:kN|m)(?!\p{L})/gu), preset.id).toEqual(says(q));
      // P/A + P·w·c/I; w = L/500 × büyüme. Kesit ölçüleri elle: Ø20 mm ya da 40 × 8 mm.
      const [area, inertia, c] = params.section === 'round' ? [Math.PI * 100, (Math.PI * 20 ** 4) / 64, 10] : [320, (40 * 8 ** 3) / 12, 4];
      const bow = ((1000 * q.length) / 500) / (1 - q.load / euler(params));
      expect((1000 * q.load) / area + (1000 * q.load * bow * c) / inertia, preset.id).toBeLessThan(q.yield);
    }
  });
});
