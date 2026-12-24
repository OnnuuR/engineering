import { describe, expect, it } from 'vitest';
import { formatById } from '@/lib/sim/display';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { loadMisconceptions, stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, presetStates, simOf, squash } from '../support/page';

/**
 * Gerilme-Şekil Değiştirme Eğrisi sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz ve
 * çözümlü örnek, ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = conceptOf('me.mechanics-of-materials.stress-and-strain.stress-strain-curve');
const sim = simOf(concept);
const config = concept.data.sim!;
type State = { view: 'near' | 'whole'; pull: number; release: number; material: 'aluminium' | 'steel' | 'strong' };
type Solved = Record<'stress' | 'strain' | 'elastic' | 'permanent' | 'recovered' | 'yield' | 'reyield' | 'ultimate' | 'trueStress' | 'modulus', number> &
  Record<'yielded' | 'necked' | 'broken', boolean>;
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;
const at = (material: State['material'], pull: number, release = 0) => solve({ ...defaults, material, pull, release });

/** Ulaşılabilen bütün durumlar: iki bakış, üç malzeme, her çekme ve her bırakma adımı. */
const MATERIALS = ['aluminium', 'steel', 'strong'] as const;
const states: State[] = MATERIALS.flatMap((material) =>
  (['near', 'whole'] as const).flatMap((view) =>
    gridOf(sim.range('pull', { view })).flatMap((pull) => gridOf(sim.range('release', { view })).map((release): State => ({ view, material, pull, release }))),
  ),
);
const solved = states.map((state) => ({ state, q: solve(state) }));

/** Ürünün fiziğinden bağımsız ikinci yol: sabitler ve bağıntılar burada elle yazılır. */
const HAND = { aluminium: [70_000, 280, 0.15], steel: [200_000, 280, 0.15], strong: [200_000, 560, 0.1] } as const;
const hand = (material: State['material'], percent: number) => {
  const [e, limit, n] = HAND[material];
  const first = limit / e;
  const strength = (limit * (1 + first)) / Math.log(1 + first) ** n;
  const strain = percent / 100;
  const stress = strain <= first ? e * strain : (strength * Math.log(1 + strain) ** n) / (1 + strain);
  return { stress, permanent: 100 * Math.max(0, strain - stress / e), peak: 100 * (Math.exp(n) - 1), ultimate: strength * n ** n * Math.exp(-n), strength, n, e };
};

type Challenge = (typeof config.challenges)[number];
const [harden, neck] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge, q = solve(params)) => evaluateConditions(challenge.conditions, { ...params, ...q });
const printed = (q: Solved, id: string) => Number(formatById(sim, q as never, id).replace(/[^\d,]/g, '').replace(',', '.'));
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);
const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Gerilme-Şekil Değiştirme Eğrisi', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: çubuk yeniden çekilince bırakıldığı gerilmede akar', () => {
    const { prompt, options } = concept.data.predict;
    const [loaded, free] = [solve(defaults), solve(shown)];
    const [first, held] = [loaded.yield.toFixed(0), loaded.stress.toFixed(0)];
    expect([first, held]).toEqual(['280', hand('aluminium', 1.5).stress.toFixed(0)]);
    expect(squash(prompt)).toContain(`Akması ${first} MPa'da başlayan alüminyum çubuk %${comma(defaults.pull, 1)} uzatıldı; gerilme ${held} MPa'ya çıktı ve yük kaldırıldı.`);
    expect([shown.release, free.stress]).toEqual([100, 0]);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['ilk', `Yine ${first} MPa'da`], ['zayif', `${first} MPa'nın altında: çubuk zayıfladı`], ['biraktigi', `${held} MPa'da`], ['hemen', 'Hemen: çubuk zaten bir kez aktı'],
    ]);
    const again = free.reyield;
    const right = again < 1 ? 'hemen' : again < free.yield - 1 ? 'zayif' : again < free.yield + 1 ? 'ilk' : 'biraktigi';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    for (const { id, feedback } of options) expect(squash(feedback), id).toContain(`${again.toFixed(0)} MPa'`);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => `${entry.label} ${entry.note ?? ''}`), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const text of locked) expect(text).not.toMatch(/337|280|pekleş|yüksel|yeniden|tekrar|indiği yol/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['strain', 'permanent']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['yielded-metal-is-weaker']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    for (const { data } of loadMisconceptions().filter(({ file }) => concept.data.misconceptions.some(({ id }) => file.endsWith(`${id}.yaml`))))
      for (const { text } of stringsIn(data)) expect(text).not.toMatch(/337|280|pekleş|yüksel|yeniden çek|bıraktığı/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, p: State) => boolean;
    const near = (a: number, b: number, slack = 1e-6) => Math.abs(a - b) <= slack * Math.max(1, Math.abs(b));
    const sabit: Check = () => true;
    const once = (check: () => boolean): Check => {
      const result = check();
      return () => result;
    };
    // Yeniden çekme: %1,5'e çekilip bırakılan çubukta nokta, bırakma geri alındıkça E eğimli doğrudan 337 MPa'ya çıkar; sonra eğri sürer.
    const rejoin = once(() => {
      const back = [100, 60, 20, 0].map((release) => at('aluminium', 1.5, release));
      const line = back.every((q) => near(q.stress, 700 * (q.strain - q.permanent)) && q.reyield.toFixed(0) === '337');
      return line && back[0]!.stress === 0 && back.at(-1)!.stress.toFixed(0) === '337' && near(at('aluminium', 1.52).stress, hand('aluminium', 1.52).stress);
    });
    const elastic: Check = (q, p) => near(q.strain, q.permanent + q.elastic) && near(q.elastic, (100 * q.stress) / HAND[p.material][0]);
    // İniş doğrusu E eğimlidir ve çekerken izlenen eğrinin altında kalır.
    const parallel: Check = (q, p) =>
      !q.yielded || p.release === 0 || q.broken || (near(100 * q.stress, HAND[p.material][0] * (q.strain - q.permanent)) && (q.strain > hand(p.material, 0).peak || q.stress < hand(p.material, q.strain).stress));
    const reversible: Check = (q, p) => q.yielded || (q.permanent === 0 && near(q.strain + q.recovered, p.pull));
    const top: Check = (q, p) => near(q.ultimate, hand(p.material, 0).ultimate) && q.stress <= q.ultimate + 1e-9;
    const falls = once(() => MATERIALS.every((material) => {
      const peak = Math.ceil(hand(material, 0).peak * 2) / 2;
      const pulls = [0, 0.5, 1, 1.5, 2, 2.5].map((step) => solve({ ...defaults, view: 'whole', material, pull: peak + step }));
      return pulls.every((q, i) => q.necked && (i === 0 || (q.stress < pulls[i - 1]!.stress && q.trueStress > pulls[i - 1]!.trueStress)));
    }));
    const thick: Check = (q) => q.trueStress >= q.stress;
    const steels = once(() => at('steel', 1).modulus === at('strong', 1).modulus && at('steel', 1).yield !== at('strong', 1).yield && near(at('steel', 0.1).stress, at('strong', 0.1).stress));
    const table: ReadonlyArray<[string, Check]> = [
      ['Bir ataşı az esnetirsen eski biçimine döner, çok bükersen yeni biçiminde kalır.', sabit],
      ['Bir kez kalıcı olarak uzamış metal, yeniden yüklenince nasıl davranır?', sabit],
      ["Akması 280 MPa'da başlayan alüminyum çubuk %1,5 uzatıldı; gerilme 337 MPa'ya çıktı ve yük kaldırıldı.", once(() => at('aluminium', 1.5).stress.toFixed(0) === '337')],
      ['Çubuk şimdi oda sıcaklığında, aynı yönde yeniden çekiliyor.', sabit],
      ['Akma bu kez yaklaşık hangi gerilmede başlar?', sabit],
      ['Akma noktası yerinde kalmadı.', once(() => at('aluminium', 1.5, 100).reyield > at('aluminium', 1.5, 100).yield)],
      ["Çubuk indiği yoldan geri çıkar ve eğriye bıraktığı yerde, 337 MPa'da katılır.", rejoin],
      ['Akan metal zayıflamaz.', (q) => q.broken || q.reyield >= q.yield],
      ["Çubuk indiği yoldan geri çıkar; 337 MPa'ya dek elastik kalır.", rejoin],
      ["Çubuk indiği yoldan geri çıkar ve 337 MPa'da eğriye katılır.", rejoin],
      ['Akmanın önceki çekmeyle böyle yükselmesine pekleşme denir.', rejoin],
      ['Akmak elastikliği bitirmez.', rejoin],
      ["Çubuk önce indiği yoldan geri çıkar; 337 MPa'ya dek elastiktir.", rejoin],
      ['Yatay eksen birim uzamadır (ε): uzamanın ilk boya oranı.', sabit],
      ['Düşey eksen gerilmedir (σ): kuvvetin ilk kesit alanına bölümü.', (q) => thick(q, defaults)],
      ['Çubuk şu an {strain} uzamış durumda.', (q, p) => q.strain >= 0 && q.strain <= p.pull + 1e-9],
      ['İlk rampada metal elastiktir: yük kalkınca eski boyuna döner.', reversible],
      ['Rampanın eğimi rijitliktir, adı elastisite modülü (E).', (q, p) => q.modulus * 1000 === HAND[p.material][0]],
      ['Rampanın bittiği yükseklik akma dayanımıdır (σ_akma).', (q, p) => q.yield === HAND[p.material][1] && (q.yielded || q.stress <= q.yield + 1e-9)],
      ["İkisi ayrı özelliktir: simülasyondaki iki çeliğin akma dayanımı farklı, E'si aynıdır.", steels],
      ['Akmadan sonra yükü bırakırsan nokta geldiği eğriden dönmez, ilk rampaya paralel bir yoldan iner.', parallel],
      ['Geri dönen yalnızca elastik paydır: σ/E.', elastic],
      ['Kalanı kalıcı uzamadır, şu an {permanent}.', (q, p) => q.permanent >= 0 && (q.necked || q.broken || near(q.permanent, hand(p.material, p.pull).permanent))],
      ['Eğrinin tepesi çekme dayanımını (σ_ç) gösterir.', top],
      ['Tepeden sonra çubuğun bir yeri hızla incelir: boyun verir.', (q, p) => q.broken || q.necked === p.pull > hand(p.material, 0).peak],
      ['Kuvvet, metal zayıfladığı için değil, boynun kesiti küçüldüğü için düşer.', falls],
      ['Boyundaki gerçek gerilme, yani kuvvetin o anki kesite bölümü, artmayı sürdürür.', falls],
      ['Çubuk oradan kopar.', sabit],
      ['Eğriler temsilîdir; gerçek alaşımların sayıları farklıdır.', sabit],
      ['İlk terim elastik paydır, yükle birlikte gider.', (q, p) => p.release < 100 || q.elastic === 0],
      ['Akmadan önce ikinci terim sıfırdır: σ = E·ε.', (q, p) => q.yielded || (q.permanent === 0 && near(q.stress, (HAND[p.material][0] * q.strain) / 100))],
      ['Rampanın bittiği yükseklik akma dayanımı, eğimi rijitliktir (E).', steels],
      ['Biri öbürünü belirlemez.', once(() => at('aluminium', 1).yield === at('steel', 1).yield && at('aluminium', 1).modulus !== at('steel', 1).modulus)],
      ['Yük kalkınca yalnızca elastik pay (σ/E) geri döner; gerisi kalıcı uzamadır.', elastic],
      ["E çelikte yaklaşık 200 GPa, alüminyumda 70 GPa: aynı gerilmede alüminyumun elastik payı çeliğinkinin yaklaşık üç katıdır.", once(() => near(at('aluminium', 0.4).elastic / at('steel', 0.14).elastic, 200 / 70) && Math.round(200 / 70) === 3)],
      ['Akmış bir çubuk, yükü bırakılınca neden eski boyuna dönmez?', (q) => !q.yielded || q.permanent > 0],
      ['Kendi kelimelerinle yaz.', sabit],
      ["Alüminyum yeniden çekilince en az 310 MPa'da aksın.", sabit],
      ['Yükü bütünüyle bıraktığında kalıcı uzama en çok %0,60 olsun.', sabit],
      ['akma ≥ 310, kalıcı ≤ %0,60', sabit],
      ['Tablodaki "Yeniden çekilirse akma" ile "Kalıcı uzama" çekmeyle birlikte artar.', once(() => [0.5, 0.8, 1.1, 1.4].every((pull) => at('aluminium', pull + 0.1).reyield > at('aluminium', pull).reyield && at('aluminium', pull + 0.1).permanent > at('aluminium', pull).permanent))],
      ['İkisinin de tuttuğu aralığı ara.', sabit],
      ['Akma artık daha yüksek gerilmede başlıyor.', (q, p) => !holds(p, harden, q) || q.reyield > q.yield],
      ['Bedeli, çubuğun kopana dek uzayabileceği payın bir bölümüdür.', (q, p) => !holds(p, harden, q) || q.permanent > 0],
      ['Bütün eğriye geç.', sabit],
      ["Alüminyum çubuğu koparmadan, boyundaki gerçek gerilmeyi en az 540 MPa'ya çıkar.", (q, p) => !holds(p, neck, q) || (!q.broken && p.view === 'whole')],
      ['boyunda gerçek σ ≥ 540 MPa', sabit],
      ['Boyun, eğrinin tepesinden önce yoktur.', (q, p) => !q.necked || p.pull > hand(p.material, 0).peak],
      ['Tabloda en ince kesitteki gerilmeyi izleyerek tepeyi geç.', sabit],
      ["Eğri tepeden aşağı indi, boyundaki gerilme ise çizilen σ'dan büyük: metal zayıflamadı, kesit inceldi.", (q, p) => !holds(p, neck, q) || (q.stress < q.ultimate && q.trueStress > q.stress * 1.1)],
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
    expect(solved).toHaveLength(3 * 101 * (101 + 53));
    const active = table.filter(([, check]) => check !== sabit);
    const wrong: string[] = [];
    for (const { state, q } of solved) for (const [sentence, check] of active) if (!check(q, state)) wrong.push(`${sentence} ${JSON.stringify(state)}`);
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: birden çok çözüm, koşul tabloyla aynı; açılış, gösteri sonu, hazır ayar, bakış ve malzeme değişimi tamamlamaz', () => {
    const mismatched = solved.filter(({ state, q }) => {
      const first = state.material === 'aluminium' && state.release === 100 && !q.broken && printed(q, 'reyield') >= 310 && printed(q, 'permanent') <= 0.6;
      const second = state.material === 'aluminium' && q.necked && printed(q, 'trueStress') >= 540;
      return holds(state, harden, q) !== first || holds(state, neck, q) !== second;
    });
    expect(mismatched).toEqual([]);
    const pulls = (challenge: Challenge, fixed: Partial<State>) =>
      gridOf(sim.range('pull', { ...shown, ...fixed })).filter((pull) => holds(sim.normalize({ pull }, { ...shown, ...fixed }), challenge));
    // Gösteri sonundan (yük bırakılmış) yalnızca çekme, açılıştan ayrıca bırakma ayarlanır.
    const window = pulls(harden, {});
    expect([window.length, window[0], window.at(-1)]).toEqual([13, 0.82, 1.06]);
    expect(pulls(neck, { view: 'whole', release: 0 })).toEqual([20.5, 21, 21.5, 22, 22.5, 23, 23.5, 24, 24.5, 25, 25.5]);
    // Kopan çubuk ikisini de tamamlamaz.
    for (const { state, q } of solved) if (q.broken) for (const challenge of config.challenges) expect(holds(state, challenge, q)).toBe(false);
    const starts = [defaults, shown, ...config.presets.flatMap((preset) => presetStates(sim, defaults, preset))];
    expect(starts).toHaveLength(2 + config.presets.length);
    for (const start of starts)
      for (const patch of [{}, { view: 'near' }, { view: 'whole' }, ...MATERIALS.map((material) => ({ material }))] as SimParams[])
        for (const challenge of config.challenges) expect(holds(sim.normalize(patch, start), challenge), `${challenge.id} ${JSON.stringify({ ...start, ...patch })}`).toBe(false);
    // Hazır ayar bütün kontrolleri verir: nereden gelinirse gelinsin aynı duruma varır.
    for (const preset of config.presets) for (const { state } of solved.filter((_, i) => i % 997 === 0)) expect(sim.normalize(preset.values, state)).toEqual(preset.values);
  });

  it('hazır ayarların durumu ve açıklaması modelden; hiçbiri kopmuş ya da yükü bırakılmış değildir', () => {
    const [steel, strong, peak] = config.presets.map((preset) => ({ text: squash(preset.description!), values: preset.values as State, q: solve(preset.values) }));
    expect(config.presets.map(({ id }) => id)).toEqual(['celik', 'dayanimli', 'tepe']);
    expect(steel!.text).toBe(`Akma dayanımı alüminyumunkiyle aynı, rampası daha dik: %${steel!.values.pull} uzamada ${steel!.q.stress.toFixed(0)} MPa.`);
    expect([steel!.q.yield, steel!.q.modulus > at('aluminium', 1).modulus]).toEqual([at('aluminium', 1).yield, true]);
    expect(strong!.text).toBe(`İlk rampası öbür çeliğinkiyle aynı çizgi; akma ${strong!.q.yield.toFixed(0)} MPa'da başlar.`);
    expect([strong!.values.material, strong!.q.modulus]).toEqual(['strong', steel!.q.modulus]);
    // İki çelik aynı uzamaya çekilir: aralarında yalnızca dayanım değişir.
    expect({ ...strong!.values, material: 'steel' }).toEqual(steel!.values);
    expect(peak!.text).toBe(`Çekme dayanımı ${peak!.q.ultimate.toFixed(0)} MPa: çubuk burada boyun vermeye başlar.`);
    expect(peak!.q.stress.toFixed(0)).toBe(peak!.q.ultimate.toFixed(0));
    expect(peak!.values.pull).toBe(Math.floor(hand('aluminium', 0).peak * 2) / 2);
    for (const { q, values } of [steel!, strong!, peak!]) expect([q.yielded, q.broken, q.necked, values.release]).toEqual([true, false, false, 0]);
  });

  it('quiz: doğru seçenek, yön sözcükleri ve sayılar modelden; seçenekler benzer uzunlukta ve çekirdekte yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Aynı küçük gerilmede iki çeliğin uzaması.
    const stretch = (material: 'steel' | 'strong') => (100 * 100) / at(material, 0).modulus / 1000;
    expect(q1.ask).toContain(`biri ${at('steel', 0).yield} MPa'da, öbürü ${at('strong', 0).yield} MPa'da akıyor. İkisi de 100 MPa ile çekiliyor.`);
    expect(stretch('steel')).toBe(stretch('strong'));
    expect(q1.right).toBe('İkisi eşit uzar');
    expect(q1.why).toContain(`ikisi de %${comma(stretch('steel'), 2)} uzar`);
    // 310 MPa ilk akmanın üstünde, önceki çekmenin altındadır.
    const [first, again] = [at('aluminium', 1.5).yield, at('aluminium', 1.5, 100).reyield];
    expect([first < 310, 310 < again]).toEqual([true, true]);
    expect(q2.ask).toContain(`öbürü ${again.toFixed(0)} MPa'ya çekilip bırakılmış. İkisi de şimdi 310 MPa'ya`);
    expect(q2.right).toBe('Yalnızca hiç çekilmemişte');
    expect(q2.why).toContain(`hiç çekilmemiş çubuğun akmasının (${first} MPa) üstündedir. Öbürü ${again.toFixed(0)} MPa'ya dek elastiktir`);
    // Tepeden kopmaya: kuvvet ilk kesite göre gerilmeyle, alan boyundaki gerçek uzamayla değişir.
    const { strength, n, ultimate } = hand('aluminium', 0);
    const [force, area] = [(strength * 0.5 ** n * Math.exp(-0.5)) / ultimate, Math.exp(n - 0.5)];
    expect(q3.ask).toContain(`%${Math.round(100 * (1 - force))} düştü. Aynı sürede boynun kesit alanı %${Math.round(100 * (1 - area))} küçüldü`);
    expect(q3.right).toBe(force / area > 1.01 ? 'Arttı, çünkü alan daha çok azaldı' : '');
    expect(q3.why).toContain(`${comma(force, 2)}/${comma(area, 2)} = ${comma(Number(force.toFixed(2)) / Number(area.toFixed(2)), 2)}`);
    expect(force / area).toBeCloseTo(1.2, 2);
    const core = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text).not.toContain(item.right);
      for (const { label } of config.presets) expect(item.options.map((option) => option.label)).not.toContain(label);
    }
    expect(quiz.map(({ correct }) => correct)).toEqual(['c', 'a', 'b']);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek, "Sıra sende" ve Derinleş sayıları elle hesapla ve modelle tutar', () => {
    const { worked, derivation, breaks, formulas } = concept.data;
    // 200 mm'lik çubuk, 250 MPa, 2,0 mm; E = 110 GPa.
    const [strain, back] = [2 / 200, 250 / 110_000];
    expect(squash(worked.intro)).toBe('200 mm boyundaki çubuk 250 MPa gerilmeyle çekildi ve 2,0 mm uzadı. E = 110 GPa. Yük kalkınca boyu ne olur?');
    expect(worked.steps[0]!.latex).toContain(comma(strain, 4).replace(',', '{,}'));
    expect(worked.steps[1]!.latex).toContain(comma(back, 4).replace(',', '{,}'));
    expect(squash(worked.steps[1]!.text)).toBe(`%${comma(100 * back, 2)} geri döner; bu, çubukta yaklaşık ${comma(200 * back, 2)} mm eder.`);
    const left = 200 * (strain - back);
    expect(squash(worked.steps[2]!.text)).toBe(`%${comma(100 * strain, 2)} − %${comma(100 * back, 2)} = %${comma(100 * (strain - back), 2)}. Çubuk yaklaşık ${comma(left, 1)} mm uzun kalır: boyu ${comma(200 + left, 1)} mm.`);
    const faded = solve(worked.faded.given);
    const own = hand('strong', 1);
    expect(squash(worked.faded.prompt)).toContain(`%1,0 uzatıldığında gerilme ${own.stress.toFixed(0)} MPa'dır; E = ${faded.modulus} GPa`);
    expect([faded.recovered, faded.permanent]).toEqual([expect.closeTo((100 * own.stress) / own.e, 9), expect.closeTo(own.permanent, 9)]);
    // %0,2 sınırı: rampaya paralel, 0,002 kaydırılmış doğrunun eğriyi kestiği gerilme.
    let [low, high] = [0.4, 2];
    for (let i = 0; i < 60; i++) {
      const mid = (low + high) / 2;
      if (hand('aluminium', mid).permanent < 0.2) low = mid;
      else high = mid;
    }
    // İki sayı ayrı şeydir: %0,2 sınırı eğrinin üstünde, rampanın bittiği yerden yukarıdadır.
    const [offset, first] = [hand('aluminium', low).stress, HAND.aluminium[1]];
    expect(offset).toBeGreaterThan(first + 1);
    expect(squash(breaks[0]!.why)).toContain(
      `akma dayanımı yerine %0,2 kalıcı uzama bırakan gerilme alınır (%0,2 sınırı). Modelin alüminyumunda bu ${offset.toFixed(0)} MPa'dır; ${first} MPa ise rampanın bittiği yüksekliktir.`,
    );
    expect(squash(derivation[2]!.text)).toContain(`n = 0,15 için birim uzama yaklaşık %${Math.round(hand('aluminium', 0).peak)}'dır`);
    expect(squash(formulas[2]!.note!)).toContain(`alüminyumda ve sıradan çelikte ${comma(HAND.steel[2], 2)}; yüksek dayanımlı çelikte ${comma(HAND.strong[2], 2)}.`);
    expect([HAND.aluminium[2], hand('steel', 0).peak]).toEqual([HAND.steel[2], hand('aluminium', 0).peak]);
    // Üç kat ilişkisini "Akılda kalsın" söyler; sac kartı söylemez (aşağıdaki test).
    expect(Math.round(HAND.steel[0] / HAND.aluminium[0])).toBe(3);
  });

  it('sac ve tel kartları, bağlandıkları sayfaların kapılarının cevabını söylemez', () => {
    const card = (id: string) => concept.data.applications.find((entry) => entry.id === id)!;
    // Geri Yaylanma: akma dayanımları eşit iki sacdan hangisi daha çok geri açılır? Cevap metalin adıdır.
    expect(card('sac').see).toBe('me.manufacturing.metal-forming.springback');
    const right = conceptOf(card('sac').see!).data.predict.options.find((option) => option.correct)!.label.toLocaleLowerCase('tr');
    expect(right).toBe('alüminyum');
    const sheet = squash(card('sac').description);
    expect(sheet).toBe('Sac kalıptan çıkınca elastik payı kadar geri açılır; kalıp bu yüzden sacı biraz fazla büker.');
    expect(sheet.toLocaleLowerCase('tr')).not.toContain(right);
    // Dislokasyon ve Pekleşme: soğuk dövülmüş çubuk kızdırılınca ne olur? Kart tavlamayı anmaz.
    expect(card('tel').see).toBe('me.materials.dislocations.strain-hardening');
    expect(squash(card('tel').description)).toContain('akma dayanımı yükselir; kopana dek uzayabileceği pay azalır.');
    expect(squash(card('tel').description)).not.toMatch(/tavla|ısıt|kızdır|yumuşa/iu);
  });
});
