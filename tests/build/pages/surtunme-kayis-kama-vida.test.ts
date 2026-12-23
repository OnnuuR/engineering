import { describe, expect, it } from 'vitest';
import { readoutRows, stageTexts } from '@/components/sims/capstan/text';
import { thingOf } from '@/components/sims/capstan/things';
import { parseCapstanParams, type CapstanParams } from '@/lib/sim/capstan.sim';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, CARD_KEY, comma, conceptOf, gridOf, PROSE_KEY, simOf, squash } from '../support/page';

const FRICTION = 'me.statics.friction.belt-wedge-screw';

describe('Sürtünme: kayış, kama, vida', () => {
  const concept = conceptOf(FRICTION);
  const config = concept.data.sim!;
  const sim = simOf(concept);
  const controls = new Set([...config.primary, ...config.secondary]);
  const open = sim.normalize(config.defaults) as CapstanParams;
  const demoEnd = sim.normalize({ [config.demo!.param]: config.demo!.to }, open) as CapstanParams;
  const values = (id: keyof CapstanParams): number[] => (controls.has(id) ? gridOf(sim.range(id, open)) : [open[id]]);
  /** Sayfadaki kontrollerin ulaşabildiği bütün durumlar */
  const grid: CapstanParams[] = values('turns').flatMap((turns) => values('mu').flatMap((mu) => values('d').map((d) => ({ turns, mu, d }))));
  const solve = (params: SimParams) => sim.solve(params) as Record<string, number>;
  const met = (id: string, params: SimParams): boolean =>
    evaluateConditions(config.challenges.find((task) => task.id === id)!.conditions, { ...params, ...sim.solve(params) });
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
  /** Elle: kaymanın eşiğinde iki çekmenin oranı; ürünün işlevi kullanılmaz. */
  const ratio = (mu: number, turns: number) => Math.exp(mu * 2 * Math.PI * turns);
  const near = (a: number, b: number, share = 1e-9) => Math.abs(a / b - 1) < share;
  const degrees = (radians: number) => (radians * 180) / Math.PI;

  it('kapının tek doğru seçeneği iki turun modeldeki yüküdür; çeldiriciler toplama ve ekleme hesabıdır; açıklamalar modelin sayılarını yazar', () => {
    const { options, prompt } = concept.data.predict;
    const [before, after] = [solve(open), solve(demoEnd)];
    expect([open, demoEnd.turns]).toEqual([{ turns: 1, mu: 0.3, d: 40 }, 2]);
    const amount = (label: string) => Number(/^Yaklaşık (\d+) N$/.exec(squash(label))![1]);
    // Yüzlüğe yuvarlanmış yük; çeldiriciler: 659 + 100 ve 2 × 659.
    const right = Math.round(after.load! / 100) * 100;
    expect(options.map((option) => amount(option.label))).toEqual([Math.round((before.load! + 100) / 10) * 10, Math.round((2 * before.load!) / 100) * 100, right]);
    expect(options.filter((option) => option.correct).map((option) => amount(option.label))).toEqual([right]);
    expect(options.filter((option) => option.correct).map((option) => option.id)).toEqual(['carp']);
    expect([before.load, after.load].map((load) => Math.round(load!))).toEqual([659, 4338]);
    expect([Math.round(100 * ratio(0.3, 1)), Math.round(100 * ratio(0.3, 2)), comma(ratio(0.3, 1), 1)]).toEqual([659, 4338, '6,6']);
    expect(squash(prompt)).toBe(
      "Halatı babaya bir tur sardın. Boştaki ucu 100 N ile çekerek öbür uçta en çok 659 N'luk yükü kaydırmadan tutabiliyorsun. " +
        'Aynı babaya iki tur sararsan, yine 100 N ile en çok ne kadarını tutarsın?',
    );
    const [adds, doubles, multiplies] = options.map((option) => squash(option.feedback));
    const again = "659 N'dan başlar ve onu yeniden yaklaşık 6,6 katına çıkarır: 4338 N.";
    expect(adds).toBe(`İkinci tur yalnızca 100 N daha eklemez. İlk turun ulaştığı ${again}`);
    expect(doubles).toBe(`Turlar eşit parçalar eklemez. İkinci tur, ilk turun ulaştığı ${again}`);
    expect(multiplies).toBe("İlk tur 100 N'luk çekmeyi yaklaşık 6,6 katına, 659 N'a çıkardı. İkinci tur oradan başlar ve aynı çarpanla büyütür: 4338 N, bir at kadar.");
    expect([thingOf(before.mass!).id, thingOf(after.mass!).id]).toEqual(['insan', 'at']);
  });

  it('hazır ayarlar: her biri yalnızca adını taşıdığı kontrolü oynatır; hiçbiri hiçbir durumda bitmemiş bir görevi bitirmez', () => {
    const presets = Object.fromEntries(config.presets.map((preset) => [preset.id, preset]));
    expect(config.presets.map((preset) => preset.label)).toEqual(['Tek tur', 'Kalın baba', 'Kaygan halat']);
    for (const start of grid) {
      const after = (id: string) => sim.normalize(presets[id]!.values, start);
      expect(after('tek-tur')).toEqual({ ...start, turns: 1 });
      expect(after('kalin-baba')).toEqual({ ...start, d: 60 });
      expect(after('kaygan-halat')).toEqual({ ...start, mu: 0.1 });
      // "Kalın baba" sabit kaldığını göstereceği yükü oynatmaz.
      expect(solve(after('kalin-baba')).load).toBe(solve(start).load);
      for (const task of config.challenges) for (const id of Object.keys(presets)) expect(met(task.id, after(id)) && !met(task.id, start), `${id} ${task.id} ${JSON.stringify(start)}`).toBe(false);
    }
    // "en küçük değerine", "60 cm": aralığın uçları.
    expect([sim.range('mu', open).min, sim.range('d', open).max]).toEqual([0.1, 60]);
    expect(squash(presets['tek-tur']!.description!)).toBe('Halatı bir tura getirir; sürtünmeyi ve çapı oynatmaz.');
    expect(squash(presets['kalin-baba']!.description!)).toBe('Babanın çapını 60 cm yapar; başka hiçbir şeyi oynatmaz.');
    expect(squash(presets['kaygan-halat']!.description!)).toBe('Sürtünme katsayısını en küçük değerine indirir; turu ve çapı oynatmaz.');
  });

  it('görevler: tamamlayan durumlar sayılır; ikisi de açılıştan ve gösteri sonundan tek adımla bitmez; tablo aynı kararı verir', () => {
    expect(grid).toHaveLength(126);
    const done = (id: string) => grid.filter((state) => met(id, state));
    const pairs = (id: string) => [...new Set(done(id).map(({ turns, mu }) => `${turns} tur, ${comma(mu, 2)}`))];
    // Kaygan halat: üç birleşim, her çapta.
    expect(pairs('kaygan')).toEqual(['2.5 tur, 0,25', '3 tur, 0,20', '3 tur, 0,25']);
    expect(done('kaygan')).toHaveLength(9);
    // Kısa halat: yalnızca ince babada bir buçuk tur.
    expect(pairs('kisa')).toEqual(['1.5 tur, 0,30', '1.5 tur, 0,35', '1.5 tur, 0,40']);
    expect(done('kisa').map(({ d }) => d)).toEqual([20, 20, 20]);
    for (const state of [open, demoEnd]) {
      for (const task of config.challenges) {
        expect(met(task.id, state), task.id).toBe(false);
        for (const id of ['turns', 'mu', 'd'] as const) for (const value of values(id)) expect(met(task.id, sim.normalize({ [id]: value }, state)), `${task.id} ${id} ${value}`).toBe(false);
        // İki kontrolle ikisinden de varılır.
        const two = values('turns').some((turns) => values('mu').some((mu) => met(task.id, { ...state, turns, mu })) || values('d').some((d) => met(task.id, { ...state, turns, d })));
        expect(two, task.id).toBe(true);
      }
    }
    for (const state of grid) {
      // Tablonun ve çizimin yazdığı (yuvarlanmış) sayılar da aynı kararı verir.
      const shown = (id: string) => Number(readoutRows(sim.solve(state), false).find((row) => row.id === id)!.value.replace(/\s?(?:N|m)$/u, '').replace('.', '').replace(',', '.'));
      expect(met('kaygan', state), JSON.stringify(state)).toBe(state.mu <= 0.25 && shown('load') >= 4000);
      expect(met('kisa', state), JSON.stringify(state)).toBe(shown('contact') <= 1 && shown('load') >= 1500);
      expect(squash(stageTexts(parseCapstanParams(state), sim.solve(state)).load[1]!)).toBe(squash(readoutRows(sim.solve(state), false).at(-1)!.value));
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; kilitli metin kapının cevabını söylemez', () => {
    type Check = () => boolean;
    const sabit: Check = () => true;
    const every = (test: (state: CapstanParams, q: Record<string, number>) => boolean): Check => () => grid.every((state) => test(state, solve(state)));
    /** Aynı sarımda çap değişince */
    const acrossDiameters = (test: (thin: Record<string, number>, thick: Record<string, number>) => boolean): Check => every((state, q) => state.d === 20 || test(solve({ ...state, d: 20 }), q));
    // Eşit açılar, eşit çarpan: eklenen her yarım tur, nereden başlarsa başlasın çekmeyi aynı sayıyla çarpar.
    const equalAngles = every((state, q) => state.turns < 1 || near(q.load! / 100 / ratio(state.mu, state.turns - 0.5), ratio(state.mu, 0.5)));
    const formula = every((state, q) => near(q.load!, 100 * ratio(state.mu, state.turns)) && q.hand === 100);
    const noDiameter = acrossDiameters((thin, thick) => thin.load === thick.load && thin.ratio === thick.ratio);
    /** Duran halatta sürtünme iki çekmenin farkıdır: tutulabilen en küçük yükten eşiktekine dek her yükte eşiktekinden küçük, oranı da e^(μβ)'dan küçük */
    const onlyAsNeeded = every((state, q) => {
      const least = 100 / ratio(state.mu, state.turns);
      return [0, 0.3, 0.6, 0.99].every((share) => {
        const load = least + share * (q.load! - least);
        return Math.abs(load - 100) < q.friction! && Math.max(load, 100) / Math.min(load, 100) < ratio(state.mu, state.turns) * (1 + 1e-9);
      });
    });
    /** Eğik düzlemde W ağırlığı: kaydıran bileşen W sin λ, en büyük sürtünme μ W cos λ */
    const slides = (slope: number, mu: number) => Math.sin(slope) > mu * Math.cos(slope);
    const locks: Check = () => [0.05, 0.12, 0.2, 0.4].every((mu) => !slides(Math.atan(mu) * 0.98, mu) && slides(Math.atan(mu) * 1.02, mu));
    const inclined: Check = () => near(Math.tan(Math.atan(8 / (Math.PI * 36))) * Math.PI * 36, 8);
    const gate: Check = () => Math.round(solve(open).load!) === 659 && Math.round(solve(demoEnd).load!) === 4338 && comma(solve(open).perTurn!, 1) === '6,6';
    const slippery: Check = () => grid.filter((state) => met('kaygan', state)).every((state) => state.mu <= 0.25 && solve(state).load! >= 4000 && state.turns > demoEnd.turns && state.mu < demoEnd.mu);
    /** İpucunun sorusunun tek cevabı tur sayısıdır: açı turla büyür, μ ve çapla değişmez. */
    const onlyTurnsWiden = every((state, q) => solve({ ...open, turns: state.turns }).beta === q.beta && (state.turns < 1 || solve({ ...state, turns: state.turns - 0.5 }).beta! < q.beta!));
    /** En çok üç tur sarılır; üç turda görev μ 0,20 ve 0,25 iken biter, 0,10 ("Kaygan halat") ve 0,15 iken bitmez. */
    const tooSlippery: Check = () => Math.max(...values('turns')) === 3 && values('mu').filter((mu) => met('kaygan', { ...open, turns: 3, mu })).join() === '0.2,0.25' && [0.1, 0.15].every((mu) => 100 * ratio(mu, 3) < 4000);
    const short: Check = () => grid.filter((state) => met('kisa', state)).every((state) => solve(state).contact! <= 1 && solve(state).load! >= 1500 && state.d === 20);
    const thinWraps = acrossDiameters((thin, thick) => thin.contact! < thick.contact!);

    const table: Array<[string, Check]> = [
      ['Rıhtımda tek görevli, tonlarca çeken geminin halatını kısa bir direğe (babaya) dolar ve elinde tutar.', () => solve({ turns: 3, mu: 0.3 }).mass! > 2000],
      ['Kolları buna yetmez; peki geri kalanını tutan ne?', every((_state, q) => near(q.friction!, q.load! - 100))],
      // Kapı
      ['Halatı babaya bir tur sardın.', sabit],
      ["Boştaki ucu 100 N ile çekerek öbür uçta en çok 659 N'luk yükü kaydırmadan tutabiliyorsun.", gate],
      ['Aynı babaya iki tur sararsan, yine 100 N ile en çok ne kadarını tutarsın?', sabit],
      ['İkinci tur yalnızca 100 N daha eklemez.', gate],
      ["İlk turun ulaştığı 659 N'dan başlar ve onu yeniden yaklaşık 6,6 katına çıkarır: 4338 N.", gate],
      ['Turlar eşit parçalar eklemez.', every((state, q) => state.turns < 1.5 || q.load! - 100 * ratio(state.mu, state.turns - 1) > 1.5 * 100 * (ratio(state.mu, state.turns - 1) - ratio(state.mu, state.turns - 1.5)))],
      ["İkinci tur, ilk turun ulaştığı 659 N'dan başlar ve onu yeniden yaklaşık 6,6 katına çıkarır: 4338 N.", gate],
      ["İlk tur 100 N'luk çekmeyi yaklaşık 6,6 katına, 659 N'a çıkardı.", gate],
      ['İkinci tur oradan başlar ve aynı çarpanla büyütür: 4338 N, bir at kadar.', () => gate() && thingOf(solve(demoEnd).mass!).id === 'at'],
      // "Ne oluyor?"
      ['Halat değdiği her yerde babaya bastırır.', every((state, q) => near(((2 * q.load!) / (state.d / 100)) * (state.d / 200), q.load!))],
      ['Çekme büyüdükçe baskı ve sürtünme de büyür, sürtünme de çekmeyi büyütür.', equalAngles],
      ['Bu yüzden halat kaymak üzereyken eşit açılar çekmeyi aynı çarpanla büyütür.', equalAngles],
      ['Halatın babayı sardığı açı, sarım açısı β, şu an .', every((state, q) => near(q.beta!, 2 * Math.PI * state.turns))],
      ['Kasnağa sarılan kayış da böyle tutunur.', sabit],
      ['Çarpanda çap yoktur.', noDiameter],
      ['Aynı turda kalın babaya halat daha uzun değer (şu an ), ama birim boya daha az bastırır; ikisi birbirini götürür.', () => thinWraps() && noDiameter() && every((state, q) => near(q.contact!, (q.beta! * state.d) / 200))()],
      ['Formül kaymanın eşiğini, yani tutabileceğin en büyük yükü verir.', () => formula() && onlyAsNeeded()],
      ['Yük daha küçükse sürtünme de küçülür: yalnızca dengenin istediği kadardır.', onlyAsNeeded],
      ['Kama ve vida da sürtünmeyle tutunur: yük onları geri kaydırmak ister, sürtünme bırakmaz.', locks],
      ['Eğim açısı sürtünme açısından φ (tan φ = μ) küçükse yük kaydıramaz; buna kendinden kilitlenme denir.', locks],
      ['Vida, silindire sarılmış bir eğik düzlemdir.', inclined],
      // Formülün notu
      ['T₂ büyük, T₁ küçük çekme; μ sürtünme katsayısı; β radyandır, bir tur 2π.', every((state, q) => q.load! > q.hand! && near(q.beta!, 2 * Math.PI * state.turns))],
      ['Halat duruyorsa oran en çok bu kadardır.', () => formula() && onlyAsNeeded()],
      // "Akılda kalsın"
      ['Kaymanın eşiğinde T₂ = T₁·e^(μβ): eşit sarım açıları çekmeyi aynı çarpanla büyütür.', () => formula() && equalAngles()],
      ['Bu oranı yalnızca μ ve sarım açısı belirler, çap değil.', noDiameter],
      ['Halat duruyorsa oran bundan küçük de olabilir.', onlyAsNeeded],
      ['Eğim açısı sürtünme açısından küçükse kama ve vida yükün altında geri kaymaz: kendinden kilitlenir.', locks],
      ['Kalın bir babanın neden daha çok yük tutmadığını kendi kelimelerinle anlat.', noDiameter],
      // Görevler
      ['Daha kaygan bir halat kullan: μ en çok 0,25 olsun.', slippery],
      ['Yine en az 4000 N tut.', () => slippery() && solve(demoEnd).load! >= 4000],
      ['μ ≤ 0,25, T₂ ≥ 4000 N', slippery],
      ['Oranı μ ile sarım açısı birlikte belirler.', formula],
      ['Açıyı ne büyütür?', onlyTurnsWiden],
      ['μ çok küçülürse üç tur da yetmez.', tooSlippery],
      ["Sürtünmeden kaybettiğini sarımla geri aldın: yükü μ ile β'nın çarpımı belirler.", () => slippery() && formula()],
      ["Halatın kısa: babaya en çok 1 m'si değebilir.", short],
      ['Yine de en az 1500 N tut.', short],
      ['1 m halat, T₂ ≥ 1500 N', short],
      ['Değen boy hem tur sayısına hem çapa bağlıdır.', () => thinWraps() && every((state, q) => near(q.contact!, (Math.PI * state.turns * state.d) / 100))()],
      ['Yük bunlardan hangisine bağlı değil?', noDiameter],
      ['İnce babada aynı boy halat daha çok tur atar.', () => 1 / (Math.PI * 0.2) > 1 / (Math.PI * 0.4)],
      ['Yükü çap değil, sarım açısı ve μ belirledi.', () => noDiameter() && formula()],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...sentencesOf(bodyProse(concept.body).replaceAll('**', '')),
      ...concept.data.formulas.filter((formula_) => !formula_.depth).flatMap((formula_) => sentencesOf(formula_.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((task) => [task.goal, task.short ?? '', task.hint ?? '', task.success].flatMap(sentencesOf)),
    ].map(squash);
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect([...checks].filter(([, check]) => !check()).map(([sentence]) => sentence)).toEqual([]);

    // Kapının cevabı yüktür: canlı yazılmaz; kilidin altındaki metin iki turu, yükünü ve turların katını söylemez.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['beta', 'contact']);
    const lockedText = [squash(bodyProse(concept.body)), ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].join(' ');
    expect(lockedText).not.toMatch(/iki tur|ikinci tur|her tur|her bir tur|6,6|43|4338|4300|\d kat|\d N\b/iu);
    // Kapıya bağlı yanılgı ilk sırada (kapalı kapının özetinde) durmaz ve kartı cevabı yazmaz.
    const own = predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(own).toEqual(['turns-add-up']);
    expect(concept.data.misconceptions.map((ref) => ref.id)).toEqual(['thick-bollard-holds-better', 'capstan-ratio-always', own[0]]);
    const card = concept.misconceptions.find((entry) => entry.id === own[0])!.data;
    expect(`${card.whyWrong} ${card.correct}`).not.toMatch(/çarp|kat(?:ı|sayı)|kare|\d/iu);
    expect(concept.time.core.seconds, 'çekirdek süresi en çok 420 s').toBeLessThanOrEqual(420);
  });

  it('quiz: doğru seçenekler modelden çıkar, yerleri değişir, biçimleriyle ayrılmaz; yanılgının cevabı seçeneklerdedir', () => {
    type Item = { id: string; prompt: string; options: Array<{ id: string; label: string }>; correct: string; explanation: string; misconception?: { id: string } };
    const items = concept.cards.quiz as Item[];
    const [tree, pulley, still] = items as [Item, Item, Item];
    expect(items.map((item) => item.correct)).toEqual(['b', 'c', 'a']);
    expect(items.map((item) => item.misconception!.id)).toEqual(['turns-add-up', 'thick-bollard-holds-better', 'capstan-ratio-always']);
    const labels = (item: Item) => item.options.map((option) => squash(option.label));
    const right = (item: Item) => squash(item.options.find((option) => option.id === item.correct)!.label);

    // Ağaç: her tur 3 kat, üç tur 27 kat. Bir tur çözülünce 9 kat; toplayan üçte ikisini, 100 N çıkaran 2600 N'u seçer.
    expect(squash(tree.prompt)).toBe('Bir halat ağaca üç tur sarılı; her tur çekmeyi 3 katına çıkarıyor. 100 N ile en çok 2700 N tutuyorsun. Bir tur çözersen yine 100 N ile en çok ne kadar tutarsın?');
    expect(100 * 3 ** 3).toBe(2700);
    expect(labels(tree)).toEqual([`${(2700 * 2) / 3} N`, `${100 * 3 ** 2} N`, `${2700 - 100} N`]);
    expect(right(tree)).toBe('900 N');
    expect(squash(tree.explanation)).toBe("Eksilen tur bir çarpandı: 2700 N'u 3'e bölersin. 1800 N, turların eşit pay eklediğini varsayar.");

    // Kasnaklar: aynı μ, yarım tur, çap iki katı: oranın sınırı aynı, iletilen moment iki katı.
    const [small, large] = [20, 40].map((d) => solve({ turns: 0.5, mu: 0.3, d })) as [Record<string, number>, Record<string, number>];
    const sides = Math.sign(Number((large.ratio! - small.ratio!).toFixed(9)));
    expect(labels(pulley)).toEqual(['Büyük kasnakta', 'Küçük kasnakta', 'İkisinde aynı']);
    expect(right(pulley)).toBe(sides > 0 ? 'Büyük kasnakta' : sides < 0 ? 'Küçük kasnakta' : 'İkisinde aynı');
    expect(squash(pulley.explanation)).toBe('Sınırı sürtünme katsayısı ve sarım açısı koyar; ikisi de aynı. Büyük kasnak daha büyük moment iletir, ama kolu uzun olduğu için.');
    expect((large.friction! * 0.2) / (small.friction! * 0.1)).toBeCloseTo(2, 9);

    // Duran halat: baba çevresinde moment dengesi, sürtünme = 300 − 100; yanılgı eşikteki sürtünmeyi yazar.
    const limit = Math.round(solve(open).load!);
    expect(squash(still.prompt)).toContain(`Halat kaymadan en çok ${limit} N tutabiliyor; elin boştaki ucu 100 N ile çekiyor. Öbür uca yalnızca 300 N asıyorsun ve halat duruyor.`);
    expect(labels(still)).toEqual([`${300 - 100} N`, `${Math.round(solve(open).friction!)} N`, `${limit} N`]);
    expect(right(still)).toBe('200 N');
    expect(squash(still.explanation)).toBe('Duran halatta sürtünme yalnızca aradaki farkı karşılar: 300 N − 100 N = 200 N. 559 N ancak kaymanın eşiğinde çıkar.');

    // Doğru seçenek çekirdekte yazmaz; seçenek bir hazır ayar düğmesinin adını taşımaz.
    const coreText = squash([bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text)].join(' ')).toLocaleLowerCase('tr');
    for (const item of items) expect(coreText).not.toContain(right(item).toLocaleLowerCase('tr'));
    const names = config.presets.map((preset) => preset.label);
    for (const option of items.flatMap((item) => item.options)) expect(names).not.toContain(option.label);
  });

  it('ana formül, öbür formüller, tekrar kartları ve türetim tam metinle; bağıntılar elle hesapla doğrulanır', () => {
    const formulas = Object.fromEntries(concept.data.formulas.map((entry) => [entry.id, entry]));
    expect(concept.data.formulas[0]!.id).toBe('halat');
    expect(formulas.halat!.latex).toBe('T_2 = T_1\\,e^{\\mu\\beta}');
    expect(solve({ turns: 2, mu: 0.3 }).load).toBeCloseTo(100 * Math.E ** (0.3 * 4 * Math.PI), 6);
    expect(formulas.kilit!.latex).toBe('\\tan\\varphi = \\mu, \\qquad \\lambda < \\varphi');
    expect(formulas.vida!.latex).toBe('\\begin{gathered} M_{\\text{kaldırma}} = W r \\tan(\\varphi + \\lambda) \\\\ M_{\\text{indirme}} = W r \\tan(\\varphi - \\lambda) \\end{gathered}');
    expect(squash(formulas.kilit!.note!)).toBe('λ eğim açısıdır; tek ağızlı vidada tanjantı, adımın ortalama çevreye oranıdır. Koşul sağlanınca yük vidayı geri çeviremez.');
    // "tek ağızlı" neden yazılır: iki ağızlı vida bir turda iki adım ilerler. Çözümlü örnekteki sayılarla (8 mm, 36 mm,
    // μ = 0,12) tek ağızlı vida kilitlenir, iki ağızlı olanı yük geri çevirir (indirme momenti eksi).
    const byStarts = [1, 2].map((starts) => Math.atan((starts * 8) / (Math.PI * 36)));
    expect([...byStarts, Math.atan(0.12)].map((angle) => comma(degrees(angle), 2))).toEqual(['4,05', '8,05', '6,84']);
    expect(byStarts.map((lead) => Math.sign(screwTorque(10_000, 0.018, lead, 0.12, -1)))).toEqual([1, -1]);
    expect(squash(formulas.vida!.note!)).toBe('W taşınan yük, r dişin ortalama yarıçapıdır. Kare diş içindir; üçgen dişte sürtünme daha büyüktür.');
    // Üçgen dişte normal kuvvet 1/cos(yarım açı) katıdır (metrik diş, 30°).
    expect(1 / Math.cos(Math.PI / 6)).toBeGreaterThan(1);

    const backs = Object.fromEntries(concept.cards.flashcards.map((entry) => [entry.id, squash(entry.back)]));
    expect(backs).toEqual({
      f1: 'T₂ = T₁·e^(μβ). μ sürtünme katsayısı, β radyan cinsinden sarım açısıdır; bir tur 2π.',
      f2: `Bir tur yaklaşık ${comma(ratio(0.3, 1), 1)} katına, iki tur yaklaşık ${ratio(0.3, 2).toFixed(0)} katına: turlar toplanmaz, çarpılır.`,
      f3: 'Halat daha uzun değer, ama birim boya aynı oranda daha az bastırır. İkisi birbirini götürür.',
      f4: "Eğim açısı sürtünme açısından küçükse. Sürtünme açısının tanjantı μ'dür.",
    });
    expect(squash(concept.cards.flashcards[1]!.front)).toBe('μ = 0,3 iken bir tur çekmeyi en çok kaç katına çıkarır? İki tur?');

    const { derivation } = concept.data;
    expect(derivation.map((step) => step.latex)).toEqual([
      'dN = T\\,d\\beta',
      'dT = \\mu\\,dN = \\mu\\,T\\,d\\beta',
      '\\int_{T_1}^{T_2} \\frac{dT}{T} = \\mu\\beta \\quad\\Rightarrow\\quad \\ln\\frac{T_2}{T_1} = \\mu\\beta',
      '\\frac{2T}{D} \\cdot \\frac{D}{2}\\,d\\beta = T\\,d\\beta',
    ]);
    // Dilimin dengesi: iki ucundaki T, aralarında dβ açı varken babaya 2T·sin(dβ/2) bastırır; küçük açıda T·dβ.
    const slice = 1e-3;
    expect((2 * 700 * Math.sin(slice / 2)) / (700 * slice)).toBeCloseTo(1, 6);
    expect(Math.log(solve({ turns: 3, mu: 0.4 }).ratio!)).toBeCloseTo(0.4 * 6 * Math.PI, 9);
    expect(squash(derivation[1]!.text)).toContain('Artış, oradaki çekmeyle orantılıdır.');
    expect(squash(derivation[2]!.text)).toBe('Eşit açılar çekmenin kendisine değil logaritmasına eşit pay ekler. Çekme bu yüzden her turda aynı çarpanla büyür.');
    expect(squash(derivation[3]!.text)).toBe('2T/D halatın birim boya uyguladığı baskı, (D/2)·dβ dilimin boyudur. Kalın babada baskı azalır, boy uzar; çarpımda D kalmaz.');
  });

  /** Kare dişte kuvvet dengesi: yükü yukarı iten (sign +1) ya da indiren (−1) yatay kuvvet çarpı yarıçap */
  const screwTorque = (load: number, radius: number, lead: number, mu: number, sign: 1 | -1) => {
    const normal = load / (Math.cos(lead) - sign * mu * Math.sin(lead));
    return normal * (mu * Math.cos(lead) + sign * Math.sin(lead)) * radius;
  };

  it('çözümlü örnek (vidalı kriko) ve "Sıra sende" elle hesapla aynıdır', () => {
    const { worked } = concept.data;
    const lead = Math.atan(8 / (Math.PI * 36));
    const [dry, oiled] = [Math.atan(0.12), Math.atan(0.05)];
    expect([comma(Math.tan(lead), 4), comma(degrees(lead), 2), comma(degrees(dry), 2), comma(degrees(oiled), 2), comma(degrees(dry + lead), 2)]).toEqual(['0,0707', '4,05', '6,84', '2,86', '10,89']);
    const [raise, lower, frictionless] = [screwTorque(10_000, 0.018, lead, 0.12, 1), screwTorque(10_000, 0.018, lead, 0.12, -1), screwTorque(10_000, 0.018, lead, 0, 1)];
    expect([comma(raise, 1), comma(lower, 1), comma(frictionless, 1), ((100 * frictionless) / raise).toFixed(0)]).toEqual(['34,6', '8,8', '12,7', '37']);
    // İkinci yol: açı biçimi; yağlı vidada indirme momenti eksidir, yük vidayı çevirir.
    expect(raise).toBeCloseTo(10_000 * 0.018 * Math.tan(dry + lead), 9);
    expect(lower).toBeCloseTo(10_000 * 0.018 * Math.tan(dry - lead), 9);
    expect(screwTorque(10_000, 0.018, lead, 0.05, -1)).toBeLessThan(0);
    expect(squash(worked.intro)).toBe(
      'Tek ağızlı, kare dişli bir kriko vidası 10 kN taşıyor. Dişin ortalama çapı 36 mm, adımı 8 mm, μ = 0,12. Kolu bırakınca yük vidayı geri çevirir mi? Kaldırmak için ne kadar moment gerekir?',
    );
    expect(worked.steps.map((step) => step.latex)).toEqual([
      '\\tan\\lambda = \\frac{8}{\\pi \\cdot 36} = 0{,}0707, \\quad \\lambda = 4{,}05^\\circ',
      '\\tan\\varphi = 0{,}12, \\quad \\varphi = 6{,}84^\\circ > \\lambda',
      '\\begin{aligned} M &= W r \\tan(\\varphi + \\lambda) \\\\ &= 10^4 \\cdot 0{,}018 \\cdot \\tan 10{,}89^\\circ \\\\ &= 34{,}6\\ \\text{N·m} \\end{aligned}',
    ]);
    // Telefonun iki satırlık yazımı aynı formüldür: satır sonu ile aralığın dışında aynı parçalar, aynı sırada.
    const parts = (latex: string) => latex.replace(/\\(?:begin|end)\{gathered\}|\\\\|\\quad|\\Rightarrow|[,\s]/gu, '');
    for (const step of [...worked.steps, ...concept.data.derivation]) if (step.latexNarrow) expect(parts(step.latexNarrow), step.title).toBe(parts(step.latex!));
    expect([...worked.steps, ...concept.data.derivation].filter((step) => step.latexNarrow).map((step) => step.title)).toEqual(['Dişi düzleme aç', 'Dilimleri topla']);
    expect(squash(worked.steps[1]!.text)).toBe("Vida kendinden kilitlenir. Yağ μ'yü 0,05'e indirseydi φ = 2,86° olurdu ve yük vidayı geri çevirirdi.");
    expect(squash(worked.steps[2]!.text)).toBe("W yük, r ortalama çapın yarısıdır. İndirirken φ − λ yazılır: 8,8 N·m. Sürtünme olmasaydı kaldırmaya 12,7 N·m yeterdi; verim bu yüzden yaklaşık yüzde 37'dir.");

    // Sıra sende: 2,5 tur = 5π = 15,71 rad; μβ = π; 100·e^π = 2314 N. Çap hesaba girmez.
    const { faded } = worked;
    expect(faded.given).toEqual({ turns: 2.5, mu: 0.2, d: 60 });
    expect(squash(faded.prompt)).toBe('60 cm çaplı babaya halatı 2,5 tur sardın; μ = 0,20. Boştaki ucu 100 N ile çekiyorsun. Sarım açısını ve kaymadan tutabileceğin en büyük yükü bul.');
    const answers = solve(faded.given);
    expect(faded.fields.map((field) => [squash(field.label), field.unit, Number(answers[field.quantity!]!.toFixed(2))])).toEqual([
      ['Sarım açısı β', 'rad', 15.71],
      ['En büyük yük T₂', 'N', 2314.07],
    ]);
    expect([5 * Math.PI, 100 * Math.exp(Math.PI)].map((value) => Number(value.toFixed(2)))).toEqual([15.71, 2314.07]);
    expect(solve({ ...faded.given, d: 20 }).load).toBe(answers.load);
    expect(faded.fields.map((field) => squash(field.hint))).toEqual(['Bir tur 2π radyandır.', "Önce μβ çarpımını bul; oran, e'nin bu kuvvetidir. Çap bu hesapta geçiyor mu?"]);
  });

  it('gerçek dünya kartları ve sınırlar elle hesapla aynıdır; sayfadaki her sayının kaynağı vardır; "katsayı" yalnızca μ için yazılır', () => {
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    // Kayış: yarım tur, μ = 0,3; gergin kol 1000 N.
    const slack = Math.ceil(1000 / ratio(0.3, 0.5));
    expect([slack, (1000 - slack) * 0.1, (1000 - slack) * 0.2]).toEqual([390, 61, 122]);
    expect(card('kayis')).toBe(
      'Kayış kasnağa yarım tur sarılıysa ve μ = 0,3 ise, gergin kolu 1000 N ile çekerken gevşek kol en az 390 N taşımalıdır; yoksa kayış kayar. ' +
        'Bu fark 10 cm yarıçaplı kasnağa 61 N·m, 20 cm yarıçaplıya 122 N·m verir: moment kolu uzar, oran değişmez.',
    );
    // Kapı takozu: iki yüz de sürtünür. Yatay taban ve α eğimli üst yüz: iki tepki aynı doğrultuya α = 2φ iken gelir.
    const angle = Math.atan(0.2);
    expect([comma(degrees(angle), 1), comma(2 * degrees(angle), 1)]).toEqual(['11,3', '22,6']);
    expect(card('takoz')).toBe('Takoz bir kamadır. İki yüzü de sürtündüğü için sınır tek bir sürtünme açısı değil, iki katıdır. μ = 0,2 iken sürtünme açısı 11,3°, sınır 22,6°\'dir; bundan dar bir takozu kapı dışarı itemez.');
    // Kriko: kendinden kilitlenen her vidada verim yarıdan küçüktür.
    for (const mu of [0.05, 0.12, 0.2]) {
      for (const share of [0.2, 0.6, 1]) {
        const lead = share * Math.atan(mu);
        expect(screwTorque(1, 1, lead, 0, 1) / screwTorque(1, 1, lead, mu, 1)).toBeLessThan(0.5);
      }
    }
    expect(card('kriko')).toContain('kendinden kilitlenen bir vida, yükü kaldırırken harcadığın işin yarısından çoğunu sürtünmeye verir.');
    // "Kalın halat babası" kartı hazır ayarıyla: çap büyür, yük aynı kalır.
    const thick = concept.data.applications.find((entry) => entry.id === 'kalin')!;
    expect([thick.verdict, thick.preset]).toEqual(['misattributed', 'kalin-baba']);
    expect(solve(sim.normalize(config.presets.find((entry) => entry.id === thick.preset)!.values, demoEnd)).load).toBe(solve(demoEnd).load);
    expect(card('kalin')).toContain('aynı turda çap tutulan yükü değiştirmez');
    expect(solve({ turns: 3, mu: 0.3 }).friction! / solve({ turns: 3, mu: 0.3 }).load!, 'neredeyse hepsi').toBeGreaterThan(0.95);
    expect(card('gemi')).toContain('Geminin çekişinin neredeyse hepsini babanın sürtünmesi karşılar.');

    const { breaks } = concept.data;
    expect([comma(100 / ratio(0.3, 2), 1), (100 * ratio(0.3, 2)).toFixed(0)]).toEqual(['2,3', '4338']);
    expect(squash(breaks[0]!.why)).toBe("Sürtünme yalnızca dengenin istediği kadardır ve oran e^(μβ)'dan küçüktür. İki tur ve μ = 0,3 iken 100 N'luk çekiş, 2,3 N ile 4338 N arasındaki her yükü kaydırmadan dengeler.");
    expect(squash(breaks[1]!.why)).toContain('Kayarken sürtünme katsayısı çoğunlukla daha küçüktür');
    expect(squash(breaks[2]!.why)).toContain('Kayış kasnağa daha az bastırır ve daha küçük moment iletir.');

    const known = new Map([
      ['1', 'görev 2: halatın boyu [m]'],
      ['3', 'q1: bir turun çarpanı'],
      ['8', 'örnek: adım [mm]'],
      ['10', 'örnek: yük [kN]; küçük kasnağın yarıçapı [cm]'],
      ['20', 'büyük kasnağın yarıçapı [cm]'],
      ['36', 'örnek: ortalama çap [mm]'],
      ['37', 'örnek: verim [%]'],
      ['43', 'f2: iki turun katı'],
      ['60', '"Kalın baba" ve "Sıra sende": çap [cm]'],
      ['61', 'küçük kasnağın momenti [N·m]'],
      ['100', 'elin çekmesi [N]'],
      ['122', 'büyük kasnağın momenti [N·m]'],
      ['200', 'q3: denge sürtünmesi [N]'],
      ['300', 'q3: asılan yük [N]'],
      ['390', 'gevşek kol [N]'],
      ['559', 'bir turda en büyük sürtünme [N]'],
      ['659', 'bir turun yükü [N]'],
      ['760', 'kapı çeldiricisi [N]'],
      ['900', 'q1: doğru cevap [N]'],
      ['1000', 'gergin kol [N]'],
      ['1300', 'kapı çeldiricisi [N]'],
      ['1500', 'görev 2: yük [N]'],
      ['1800', 'q1 çeldiricisi [N]'],
      ['2600', 'q1 çeldiricisi [N]'],
      ['2700', 'q1: üç turun yükü [N]'],
      ['4000', 'görev 1: yük [N]'],
      ['4300', 'kapının doğru seçeneği [N]'],
      ['4338', 'iki turun yükü [N]'],
      ['0,05', 'örnek: yağlı vidada μ'],
      ['0,12', 'örnek: μ'],
      ['0,2', 'kapı takozu: μ'],
      ['0,20', '"Sıra sende": μ'],
      ['0,25', 'görev 1: μ sınırı'],
      ['0,3', 'μ: kayış, tutma aralığı, f2'],
      ['2,3', 'tutma aralığının altı [N]'],
      ['2,5', '"Sıra sende": tur'],
      ['2,86', 'örnek: yağlı vidada φ [°]'],
      ['6,6', 'bir turun katı'],
      ['8,8', 'örnek: indirme momenti [N·m]'],
      ['11,3', 'kapı takozu: φ [°]'],
      ['12,7', 'örnek: sürtünmesiz kaldırma momenti [N·m]'],
      ['22,6', 'kapı takozu: 2φ [°]'],
      ['2', '2π'],
    ]);
    const texts = [
      ...stringsIn(concept.data).filter((entry) => PROSE_KEY.test(entry.at)),
      ...stringsIn(concept.cards).filter((entry) => !CARD_KEY.test(entry.at)),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)),
      { at: 'gövde', text: bodyProse(concept.body) },
    ];
    const seen = texts.flatMap(({ at, text }) => [...squash(text).matchAll(/\d+(?:,\d+)?/gu)].map((match) => ({ at, number: match[0] })));
    expect(seen.filter(({ number }) => !known.has(number)).map(({ at, number }) => `${at}: ${number}`)).toEqual([]);
    expect([...known.keys()].filter((number) => !seen.some((entry) => entry.number === number))).toEqual([]);

    // e^(μβ)'nın adı metinde de tablodaki gibi "çarpan"dır; "katsayı" sürtünme katsayısından başka bir şeyi anmaz.
    expect(texts.filter(({ text }) => /(?<!sürtünme )katsayı/iu.test(squash(text))).map(({ at }) => at)).toEqual([]);
  });

  it('yanılgı kartlarının yön sözcükleri modelden çıkar', () => {
    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    const thick = card('thick-bollard-holds-better');
    expect(squash(thick.whyWrong)).toContain('Değen boy gerçekten uzar, ama halat onun her santimetresine daha az bastırır');
    expect(squash(thick.whyWrong)).toContain('birim boya düşen baskı çapla ters orantılıdır');
    expect(squash(thick.correct)).toContain('çap, tutabildiğin en büyük yükü değiştirmez');
    const [thin, wide] = [20, 60].map((d) => solve({ ...demoEnd, d })) as [Record<string, number>, Record<string, number>];
    expect([wide.contact! > thin.contact!, (2 * 100) / 0.6 < (2 * 100) / 0.2, wide.load === thin.load]).toEqual([true, true, true]);
    const always = card('capstan-ratio-always');
    expect(squash(always.whyWrong)).toContain('yük o andakinden küçükse sürtünme de daha küçüktür');
    expect(squash(always.correct)).toBe('Duran halatta sürtünmeyi denge belirler: iki çekmenin farkı kadardır. e^(μβ), oranın kaymadan çıkabileceği en büyük değerdir.');
  });
});
