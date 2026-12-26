import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/buoyancy/text';
import { isWithinTolerance } from '@/lib/format';
import { evaluateConditions } from '@/lib/sim/conditions';
import { parseBuoyancyParams, type BuoyancyParams } from '@/lib/sim/buoyancy.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, incomingCards, readingCore, simOf, squash } from '../support/page';
import { symbolsIn } from '../support/symbols';

/**
 * Kaldırma Kuvveti sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, formüller, quiz, tekrar
 * kartları, çözümlü örnek ve Derinleş'in sayıları. Beklenen değerler burada elle yazılmış bağıntılardan gelir. Bütün
 * sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.fluid-mechanics.fluid-statics.buoyancy');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u).filter(Boolean);

type State = BuoyancyParams;
const G = 9.81;
const [FRESH, SEA, ICE] = [1000, 1025, 917];
/** Kabın tabanı [m²] */
const BASE = 0.4 * 0.4;
const fluidOf = ({ water }: State) => (water === 'sea' ? SEA : FRESH);
/** Elle: kütle [kg], ağırlık [N]; cismin sandaldayken ve bırakılınca yerini aldığı su [L]; suyun alçalması [mm] */
const hand = (s: State) => {
  const mass = (s.v * s.rho) / 1000;
  const inBoat = (mass / fluidOf(s)) * 1000;
  const inWater = Math.min(s.v, inBoat);
  return { mass, weight: mass * G, inBoat, inWater, drop: (inBoat - inWater) / BASE };
};

const controls = [...config.primary, ...config.secondary];
const defaults = parseBuoyancyParams(sim.normalize(config.defaults));
const shown = parseBuoyancyParams(sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }));
const grid = (id: 'path' | 'rho' | 'v'): number[] => (controls.includes(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
const waters = controls.includes('water') ? (['fresh', 'sea'] as const) : ([defaults.water] as const);
const states: State[] = waters.flatMap((water) => grid('v').flatMap((v) => grid('rho').flatMap((rho) => grid('path').map((path) => ({ path, rho, v, water })))));
const solve = (params: SimParams | State) => sim.solve({ ...params });
const near = (a: number, b: number, slack = 1e-6) => Math.abs(a - b) < slack;
const rowsOf = (state: State) => Object.fromEntries(readoutRows(state, solve(state), false).map((row) => [row.id, squash(row.value)])) as Record<string, string>;
/** Tablodaki ilk sayı */
const read = (text: string) => Number(text.match(/\d+(?:,\d+)?/)![0].replace(',', '.'));

type Challenge = (typeof config.challenges)[number];
const [heavyTask, ropeTask] = config.challenges as [Challenge, Challenge];
const holds = (state: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...state, ...solve(state) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
/** Canlı anlatımın altyazıları */
const says = (concept.data.story ?? []).map(({ say }) => squash(say));
const cardText = (id: string) => stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map(({ text }) => squash(text)).join(' ');

describe('Kaldırma Kuvveti', () => {
  it('çekirdek süresi, canlı anlatım dışında en çok 420 s', () => {
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
  });

  it('canlı anlatımın sayıları elle hesapla tutar: taş, bilye ve gemi 8 kg', () => {
    expect(says).toHaveLength(6);
    // 3 litrelik taş suda 3 kg suyun yerini alır; kantar o kadar eksilir, ölçü kabına o kadar su taşar.
    const lifted = (3 * FRESH) / 1000;
    expect(says[3]).toBe(`Kantar havada 8 kiloyu, suda ${8 - lifted} kiloyu gösterir. Aradaki ${lifted} kiloyu su kaldırır; ölçü kabına taşan su da tam ${lifted} kilodur.`);
    // 8 kg çelik (7850 kg/m³) 1,02 litredir. Yüzen gemi ağırlığı kadar suyun yerini alır.
    const ball = comma((8 / 7850) * FRESH, 0);
    expect(says[4]).toBe(`8 kiloluk çelik bilye ${ball} kilo suyun yerini alır; bu itiş yetmez, batar. 8 kiloluk geminin içi boştur: 8 kilo suyun yerini alır, yüzer.`);
  });

  it('kapının tek doğru seçeneği modelden: kaya sandaldan suya bırakılınca su alçalır', () => {
    expect([defaults, shown]).toEqual([{ path: 0, rho: 2700, v: 3, water: 'fresh' }, { path: 100, rho: 2700, v: 3, water: 'fresh' }]);
    expect(squash(concept.data.predict.prompt)).toBe('Havuzdaki sandalında büyük bir kaya var; kayayı suya bırakıyorsun, dibe çöküyor. Havuzun su düzeyi ne olur?');
    const { options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['yukselir', 'Yükselir: kaya suda yer kaplar'],
      ['degismez', 'Değişmez: kaya zaten havuzdaydı'],
      ['alcalir', 'Alçalır: sandal artık daha hafif'],
    ]);
    // Sorunun düzeneği açılış ile gösterinin sonudur; su, cismin yerini aldığı hacmin azaldığı kadar alçalır.
    const { inBoat, inWater, drop } = hand(shown);
    const [before, after] = [solve(defaults), solve(shown)];
    expect([before.submerged, after.submerged, after.drop].map((value) => value as number)).toEqual([inBoat, inWater, drop].map((value) => expect.closeTo(value, 9)));
    expect(after.sunk).toBe(true);
    const verdict = drop > 0 ? 'alcalir' : drop < 0 ? 'yukselir' : 'degismez';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([verdict]);
    expect([comma(inBoat, 1), comma(inWater, 0), comma(drop, 0)]).toEqual(['8,1', '3', '32']);
    const sum = `Simülasyondaki kayada ${comma(inBoat, 1)} L yerine ${comma(inWater, 0)} L: su ${comma(drop, 0)} mm alçalır.`;
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      yukselir: `Kaya suda yer kaplar, ama sandaldayken daha çok suyun yerini alıyordu: su onun bütün ağırlığını taşıyordu. ${sum}`,
      degismez: `Kaya havuzdan çıkmadı, ama ağırlığının bir kısmını artık taban taşıyor: daha az suyun yerini alıyor. ${sum}`,
      alcalir: `Sandaldayken su, kayanın bütün ağırlığını taşıyordu; dipteki kaya yalnızca hacmi kadar suyun yerini alır. ${sum}`,
    });
    expect(options.map((option) => option.misconception?.id)).toEqual(['object-in-water-always-raises-level', undefined, undefined]);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [
      concept.data.hook,
      ...says,
      ...body,
      ...concept.cards.sticky.map((entry) => entry.text),
      ...concept.data.formulas.flatMap((formula) => [formula.says ?? '', formula.note ?? '']),
      concept.cards.selfExplainPrompt,
      ...sim.params.map((param) => param.hint ?? ''),
    ];
    // Suyun düzeyine ne olduğu çekirdekte hiç geçmez; kaya da geçmez.
    for (const text of locked) expect(squash(text)).not.toMatch(/alçal|yüksel|düzey|seviye|kaya|havuz/iu);
    // Canlı yazılan tek değer kaldırmadır; suyun düzeyi ve batan hacim canlı yazılmaz.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['buoyancy']);
    // Kapıya bağlı yanılgının kartı listenin başında değildir ve suyun ne yapacağını söylemez.
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(concept.data.misconceptions.map(({ id }) => id)).toEqual(['buoyancy-grows-with-depth', 'heavy-sinks-light-floats', 'object-in-water-always-raises-level']);
    for (const id of gated) expect(cardText(id), id).not.toMatch(/alçal|sandal|kaya|azalır/iu);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(2 * 7 * 29 * 101);
    type Quantities = Record<string, number>;
    type Check = (s: State, q: Quantities) => boolean;
    /** Tanım, soru, istek ya da duruma bağlı olmayan olgu */
    const always: Check = () => true;
    const archimedes: Check = (s, q) => near(q.buoyancy!, (fluidOf(s) * G * q.submerged!) / 1000) && q.buoyancy! >= 0;
    /** Suyun altındaki cisim: iki yatay yüzün basınç farkı, kesitin kenarı √(V/0,4 m) ile */
    const pressure: Check = (s, q) => {
      if (!q.hanging) return true;
      const side = Math.sqrt(s.v / 1000 / 0.4);
      const push = (top: number) => fluidOf(s) * G * (top + side - top) * side * 0.4;
      return near(q.buoyancy!, push(0.01)) && near(push(0.01), push(5));
    };
    /** Tamamen batmış cisimde kaldırma ne yola ne cismin yoğunluğuna bakar. */
    const depthless: Check = (s, q) => !q.hanging || near(q.buoyancy!, (fluidOf(s) * G * s.v) / 1000);
    const sinks: Check = (s, q) => !q.released || (s.rho > fluidOf(s)) === Boolean(q.sunk);
    const sunk: Check = (s, q) => !q.sunk || (hand(s).weight > q.buoyancy! && near(q.rest!, hand(s).weight - q.buoyancy!));
    const floats: Check = (s, q) => !q.released || Boolean(q.sunk) || (near(q.buoyancy!, hand(s).weight) && q.rest === 0);
    const displaced: Check = (s, q) => near(q.inBoat!, hand(s).inBoat) && near(q.inWater!, hand(s).inWater) && (!q.released || near(q.submerged!, s.rho > fluidOf(s) ? s.v : hand(s).inBoat));
    const loaded: Check = (s, q) => s.path > 0 || (near(q.buoyancy!, hand(s).weight) && near(q.submerged!, hand(s).inBoat));
    const share: Check = (s, q) => !q.released || near(q.ratio!, Math.min(1, s.rho / fluidOf(s)), 1e-8);
    const gate: Check = () => {
      const [a, b] = [solve(defaults) as Quantities, solve(shown) as Quantities];
      return a.rest === 0 && near(a.submerged!, 8.1) && near(b.submerged!, 3) && b.rest! > 0 && Math.round(a.drop! + b.drop!) === 32;
    };
    const heavyDone: Check = (s, q) => !holds(s, heavyTask) || (hand(s).weight >= 30 && !q.sunk && near(q.inBoat!, q.inWater!) && near(q.submerged!, hand(s).inBoat));
    const heavyHint: Check = (s, q) => !q.released || (q.drop === 0) === near(q.inBoat!, q.inWater!);
    const ropeDone: Check = (s, q) => !holds(s, ropeTask) || (near(q.buoyancy! / q.weight!, fluidOf(s) / s.rho) && !q.released);
    const ropeHint: Check = (s, q) => !q.hanging || (s.path < 100 && near(q.liftRatio!, fluidOf(s) / s.rho, 1e-8));
    const table: ReadonlyArray<[string, Check]> = [
      ['Su, içindeki her cismi yukarı iter; buna kaldırma kuvveti denir.', (_s, q) => !(q.submerged! > 0) || q.buoyancy! > 0],
      ['Cisim ne kadar çok suyun yerini alırsa su onu o kadar güçlü iter.', archimedes],
      ['Havuzdaki sandalında büyük bir kaya var; kayayı suya bırakıyorsun, dibe çöküyor.', () => solve(shown).sunk === true],
      ['Havuzun su düzeyi ne olur?', always],
      ['Kaya suda yer kaplar, ama sandaldayken daha çok suyun yerini alıyordu: su onun bütün ağırlığını taşıyordu.', gate],
      ['Simülasyondaki kayada 8,1 L yerine 3 L: su 32 mm alçalır.', gate],
      ['Kaya havuzdan çıkmadı, ama ağırlığının bir kısmını artık taban taşıyor: daha az suyun yerini alıyor.', gate],
      ['Sandaldayken su, kayanın bütün ağırlığını taşıyordu; dipteki kaya yalnızca hacmi kadar suyun yerini alır.', gate],
      ['Suyun içinde bir taşı kaldırmak, dışarıda kaldırmaktan kolaydır: ağırlığın bir kısmını su taşır.', (s, q) => !q.hanging || (q.rest! < hand(s).weight && q.buoyancy! > 0)],
      ['Çünkü basınç derinlikle artar ve su, cismin altını üstünden daha güçlü iter.', pressure],
      ['Aradaki farka kaldırma kuvveti denir: $F_k$, şu an {buoyancy}.', pressure],
      ['Bu kuvvet, cismin yerini aldığı suyun ağırlığı kadardır.', archimedes],
      ['İki şeye bakar: suyun yoğunluğuna ve cismin suyun altında kalan hacmine, batan hacme $V_b$.', archimedes],
      ['Cismin neden yapıldığı hesaba girmez.', depthless],
      ['Tamamen battıktan sonra derinliği de girmez.', (s, q) => depthless(s, q) && pressure(s, q)],
      ['Cisim, kaldırma ağırlığına eşit olana kadar batar ve yüzer.', floats],
      ['Tamamen batınca bile kaldırma yetmiyorsa dibe çöker.', (s, q) => sunk(s, q) && sinks(s, q)],
      ['Böylece yüzen cisim ağırlığı kadar, dibe çöken yalnızca hacmi kadar suyun yerini alır.', displaced],
      ['Yüklü bir sandal da yüzen bir cisimdir.', loaded],
      ['Su bir cismi, cismin yerini aldığı suyun ağırlığı kadar yukarı iter.', archimedes],
      ['Su durgunsa ve cismin altına girebiliyorsa geçerlidir.', always],
      ['Yüzen cismin ne kadarının battığını yoğunluk belirler: cisim suyun yarısı kadar yoğunsa yarısı batar.', share],
      ['Geminin içindeki hava da hacmine sayılır.', always],
      ["Oran 1'i aşarsa cisim dibe çöker.", (s, q) => share(s, q) && sinks(s, q)],
      ['F_k = ρ·g·V_b: su cismi, yerini aldığı suyun ağırlığı kadar kaldırır. ρ suyun yoğunluğudur.', archimedes],
      ['Kaldırmayı basınç farkı verir: alt yüzdeki basınç üst yüzdekinden büyüktür.', pressure],
      ['Derinde ikisi de büyür, farkları büyümez.', pressure],
      ['Yüzen cisim ağırlığı kadar, dibe çöken cisim hacmi kadar suyun yerini alır.', displaced],
      ['Hangisi olacağını ortalama yoğunluk belirler.', sinks],
      ['Çelikten yapılmış bir gemi neden yüzer, delinince neden batar?', always],
      ['Kendi kelimelerinle yaz.', always],
      ['Ağırlığı en az 30 N olan öyle bir cisim yap ki suya bırakılınca su düzeyi değişmesin.', always],
      ['W ≥ 30 N, su aynı düzeyde', always],
      ['Çizimde "sandalda" ve "suda" adlı iki kaba bak: su düzeyi ancak ikisi eşitse değişmez.', heavyHint],
      ['Önce yoğunluğu ayarla, ağırlık yetmezse hacmi büyüt.', always],
      ['Ağır, ama batmıyor: sandalda da suda da ağırlığı kadar suyun yerini alıyor.', heavyDone],
      ['Cisim ipte ve tamamen suda dururken kaldırma, ağırlığının yarısını geçsin.', always],
      ['İpte, suda, F_k > W/2', always],
      ['Cismi suya indir, ama yolun sonuna varmadan dur.', (s, q) => !q.hanging || s.path < 100],
      ['Derinliği, hacmi ve yoğunluğu sırayla değiştir: oranı yalnızca biri değiştirir.', ropeHint],
      ['Tamamen batmış cisimde F_k/W = ρ/ρ_c: oranı yalnızca yoğunluklar belirler, derinlik ve hacim girmez.', ropeDone],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => [...sentencesOf(formula.says ?? ''), ...sentencesOf(formula.note ?? '')]),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.hint, c.success].flatMap(sentencesOf)),
      ...config.challenges.map((c) => squash(c.short ?? '')),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong: string[] = [];
    // Duruma bağlı olmayan cümleler bir kez sınanır.
    const varying = [...checks].filter(([, check]) => check !== always && check !== gate);
    expect(gate(defaults, {})).toBe(true);
    for (const state of states) {
      const q = solve(state) as unknown as Quantities;
      for (const [sentence, check] of varying) if (!check(state, q)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: tamamlayan durumlar sayılır; koşul tablonun yazdığıyla aynıdır, tek kontrol gösteri sonundan yetmez', () => {
    const done = (challenge: Challenge) => states.filter((state) => holds(state, challenge));
    // Ağır ve yüzen: yalnızca yolun sonunda, iki suda da aynı beş cisim.
    const heavy = done(heavyTask);
    expect(new Set(heavy.map(({ path }) => path))).toEqual(new Set([100]));
    for (const water of ['fresh', 'sea'] as const) {
      expect(heavy.filter((state) => state.water === water).map(({ v, rho }) => [v, rho])).toEqual([[3.5, 900], [3.5, 1000], [4, 800], [4, 900], [4, 1000]]);
    }
    // İpte, tamamen suda: yoğunluğu 1100-1900 olan her cisim, dibe değmeden önceki yolun her yerinde; 2000 tam yarısıdır, yetmez.
    const rope = done(ropeTask);
    expect([...new Set(rope.filter(({ water }) => water === 'fresh').map(({ rho }) => rho))]).toEqual([1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900]);
    const reach = (v: number) => rope.filter((state) => state.water === 'fresh' && state.rho === 1500 && state.v === v).map(({ path }) => path);
    expect([reach(1)[0], reach(3)[0], reach(4)[0], reach(3).at(-1)]).toEqual([74, 81, 84, 99]);
    // Gösteri sonundan hiçbir tek kaydırıcı bitirmez; ikisi birlikte bol çözüm verir.
    for (const start of [defaults, shown]) for (const challenge of [heavyTask, ropeTask]) {
      for (const id of ['path', 'rho', 'v'] as const) {
        expect(grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge)), `${challenge.id} ${id}`).toEqual([]);
      }
      expect(holds(sim.normalize({ water: 'sea' }, { ...start }), challenge)).toBe(false);
    }
    // Ham koşul ile tablodaki yazılar aynı sonucu verir.
    const mismatched: string[] = [];
    for (const state of states) {
      if (state.path % 9 && state.path !== 100) continue;
      const row = rowsOf(state);
      const heavyByTable = state.path === 100 && read(row.weight!) >= 30 && row.level === 'başladığı yerde';
      const ropeByTable = row.state === 'Cisim ipte, tamamen suda' && 2 * read(row.buoyancy!) > read(row.weight!);
      if (holds(state, heavyTask) !== heavyByTable) mismatched.push(`ağır ${JSON.stringify(state)}`);
      if (holds(state, ropeTask) !== ropeByTable) mismatched.push(`ip ${JSON.stringify(state)}`);
    }
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: durum ve sayılar elle; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['kaya', 'Kaya, ipte', { path: 90, rho: 2700, v: 3, water: 'fresh' }],
      ['buzdagi', 'Buzdağı', { path: 100, rho: 900, v: 3, water: 'sea' }],
      ['kopuk', 'Köpük', { path: 100, rho: 200, v: 3, water: 'fresh' }],
    ]);
    const lift = (FRESH * G * 3) / 1000;
    const weight = 8.1 * G;
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `3 L kaya ipte, tamamen suda: ağırlığı ${comma(weight, 1)} N, kaldırma ${comma(lift, 1)} N. Kalan ${comma(weight - lift, 1)} N'u ip taşır.`,
      `Deniz suyunda yüzen 3 L buz, 900 kg/m³: ${comma((3 * 900) / SEA, 2)} L'si suyun altında.`,
      `Tatlı suda yüzen 3 L köpük, 200 kg/m³: yalnızca ${comma((3 * 200) / FRESH, 1)} L'si suyun altında.`,
    ]);
    expect(config.presets.map(({ values }) => rowsOf(values as unknown as State).state)).toEqual(['Cisim ipte, tamamen suda', 'Cisim yüzüyor', 'Cisim yüzüyor']);
    for (const preset of config.presets) {
      // Dört parametreyi de verir: başlangıç durumu sonucu değiştirmez.
      expect(Object.keys(preset.values).sort()).toEqual(['path', 'rho', 'v', 'water']);
      for (const challenge of config.challenges) expect(holds(preset.values, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('formüller, türetim ve tekrar kartları tam metniyle; bağıntılar modelle aynı sayıyı verir', () => {
    expect(concept.data.formulas.map(({ id, label, latex, depth }) => [id, label, latex, depth])).toEqual([
      ['arsimet', 'Arşimet ilkesi', 'F_k = \\rho\\, g\\, V_b', false],
      ['batan-oran', 'Yüzen cismin batan oranı', '\\frac{V_b}{V} = \\frac{\\rho_c}{\\rho}', false],
      ['ip', 'Suda asılı cismin ipe yükü', 'T = W - F_k = (\\rho_c - \\rho)\\, g\\, V', true],
    ]);
    expect(squash(concept.data.formulas[2]!.says!)).toBe('Suda asılı cisim ipi bütün ağırlığıyla çekmez; suyun kaldırdığı kadarı eksilir.');
    expect(squash(concept.data.formulas[2]!.note!)).toBe('Cisim tamamen suda, dibe değmiyorken geçerlidir. Dibe oturunca aynı yükü taban taşır.');
    for (const state of states) {
      const q = solve(state) as Record<string, number>;
      const pull = ((state.rho - fluidOf(state)) * G * state.v) / 1000;
      if ((q.hanging || q.sunk) && !near(q.rest!, pull)) throw new Error(JSON.stringify(state));
    }
    expect(concept.data.derivation.map(({ title, latex }) => [title, latex])).toEqual([
      ['Alt yüz ile üst yüz', 'p_{\\text{alt}} - p_{\\text{üst}} = \\rho g h'],
      ['Basınç farkından kuvvete', 'F_k = (p_{\\text{alt}} - p_{\\text{üst}})\\, A = \\rho g\\, h A = \\rho g V'],
      ['Herhangi bir biçim', undefined],
      ['Yüzen cismin dengesi', '\\rho g V_b = \\rho_c\\, g V'],
    ]);
    // Dar ekranın yazımı aynı eşitliklerdir.
    for (const { latex, latexNarrow } of [...concept.data.derivation, ...concept.data.worked.steps]) {
      if (latexNarrow) expect(latexNarrow.replace(/\\begin\{aligned\} | \\end\{aligned\}| \\\\\[4pt\]|&/g, '').replace(/ +/g, ' ')).toBe(latex);
    }
    const sunkShare = comma((100 * ICE) / SEA, 0);
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Arşimet ilkesi ne söyler?', 'Su bir cismi, cismin yerini aldığı suyun ağırlığı kadar yukarı iter: F_k = ρ·g·V_b.'],
      ['Kaldırma kuvveti nereden doğar?', 'Basınç derinlikle arttığı için cismin altını iten kuvvet, üstünü bastırandan büyüktür. Kaldırma bu farktır.'],
      ['Yüzen cisim ne kadar suyun yerini alır? Dibe çöken?', 'Yüzen cisim ağırlığı kadar, dibe çöken cisim hacmi kadar suyun yerini alır.'],
      ['Yüzen cismin ne kadarı suyun altında kalır?', `V_b/V = ρ_c/ρ. Buzun (${ICE} kg/m³) deniz suyunda (${SEA} kg/m³) %${sunkShare}'u batar.`],
      ['Tamamen batmış bir cisim daha derine inince kaldırma neden artmaz?', 'Basınç cismin altında da üstünde de aynı kadar artar; kaldırma bu ikisinin farkıdır.'],
    ]);
  });

  it('kontroller formüldeki simgeleri taşır: ρ_c cismin, yalın ρ suyun yoğunluğudur', () => {
    const [submerged, own] = symbolsIn(concept.data.formulas.find(({ id }) => id === 'batan-oran')!.latex);
    expect([submerged!.written, own!.written]).toEqual(['V_b', 'ρ_c']);
    expect(sim.params.map(({ id, label, symbol }) => [id, label, symbol])).toEqual([
      ['path', 'Cismi sandaldan suya indir', ''],
      ['rho', 'Cismin yoğunluğu', own!.written],
      ['v', 'Cismin hacmi', 'V'],
      ['water', 'Suyun yoğunluğu ρ', ''],
    ]);
    const { rho, v, fluid } = sim.quantities;
    expect([rho!.symbol, v!.symbol, fluid!.symbol]).toEqual([own!.written, 'V', 'ρ']);
  });

  it('quiz: doğru seçenekler elle hesapla; yerleri farklı, uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [ice, block, dough] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'b', 'a']);

    expect(ice.ask).toBe('Ağzına kadar musluk suyu dolu bir bardakta bir parça buz yüzüyor. Buz eriyip bitince su düzeyi ne olur?');
    expect(ice.labels).toEqual(['Yükselir, su taşar', 'Alçalır, yer açılır', 'Aynı kalır, su taşmaz']);
    // 20 g buz: yüzerken yerini aldığı su ile eriyince oluşan su aynı hacimdedir.
    const mass = 0.02;
    const change = mass / FRESH - ((mass / ICE) * ICE) / FRESH;
    expect(ice.right).toBe(ice.labels[Math.abs(change) < 1e-12 ? 2 : change > 0 ? 0 : 1]);
    expect(ice.why).toBe('Yüzen buz ağırlığı kadar suyun yerini alıyordu. Eriyince ağırlığı değişmez: oluşan su tam o yeri doldurur.');

    expect(block.ask).toBe('Gölde beton bir blok ipte asılı, tamamen suda. 5 m derinden 20 m derine indirilirse ipin yükü ne olur? İpin ağırlığını sayma.');
    expect(block.labels).toEqual(['Azalır: derinde su daha çok kaldırır', 'Değişmez: su onu yine aynı kaldırır', 'Artar: üstteki su bloğu bastırır']);
    /** 1 m³'lük, 1 m yüksekliğindeki beton blok: ipin yükü, iki yüzün basıncından */
    const pull = (depth: number) => 2400 * G - (FRESH * G * (depth + 1) - FRESH * G * depth);
    expect(block.right).toBe(block.labels[Math.abs(pull(20) - pull(5)) < 1e-6 ? 1 : pull(20) < pull(5) ? 0 : 2]);
    expect(block.why).toBe(`Bloğun altındaki basınç da üstündeki de ${comma((FRESH * G * 15) / 1000, 0)} kPa artar. Farkları, onunla kaldırma aynı kalır.`);

    expect(dough.ask).toBe("1 kg'lık oyun hamuru top biçimindeyken batıyor, kâse biçimi verilince yüzüyor. Kâseyi yüzdüren nedir?");
    // Kâsenin ortalama yoğunluğu gerçekten azalır: "hamurun yoğunluğunun azalması" yarı doğru okunurdu, çeldirici olamaz.
    expect(dough.labels).toEqual(['Yerini alabildiği suyun artması', 'Hamurun ağırlığının azalması', 'Suyun yoğunluğunun yükselmesi']);
    // Soruda aynı hamur 1 kg kalır; değişen yalnızca su altında kalabilecek hacimdir. 1 kg'ı taşımak için 1 L su gerekir.
    expect(dough.why).toBe(`Hamurun ağırlığı ve yoğunluğu değişmez. Kâse, boşluğuyla birlikte ${comma((1 / FRESH) * 1000, 0)} L suyun yerini alınca yüzer: azalan, ortalama yoğunluğudur.`);

    const core = [...says, ...body, ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of core) expect(text, item.id).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe('Kütlesi 8,1 kg, yoğunluğu 2700 kg/m³ olan bir kaya tatlı suda ipte asılı: tamamen suda, dibe değmiyor. İp kaç N çeker?');
    const [weight, volume] = [8.1 * G, 8.1 / 2700];
    const lift = FRESH * G * volume;
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `W = m·g = 8,1 kg × 9,81 m/s² = ${comma(weight, 2)} N`,
      `Kaya tamamen suda: batan hacim kendi hacmidir, ${comma(volume * 1000, 0)} L. Burada kayanın yoğunluğu kullanılır.`,
      `F_k = ρ·g·V_b = 1000 kg/m³ × 9,81 m/s² × ${comma(volume, 4)} m³ = ${comma(lift, 2)} N. Burada suyun yoğunluğu kullanılır.`,
      `T = W − F_k = ${comma(weight, 2)} N − ${comma(lift, 2)} N = ${comma(weight - lift, 2)} N. Kaya suda hafiflemiş gibi gelir; ağırlığı değişmemiştir, ${comma(lift, 2)} N'unu su taşır.`,
    ]);
    const tex = (value: number, digits: number) => comma(value, digits).replace(',', '{,}');
    expect(worked.steps[1]!.latex).toBe(`V_b = V = \\frac{m}{\\rho_c} = \\frac{8{,}1}{2700} = ${tex(volume, 4)}\\ \\text{m}^3`);

    const { faded } = worked;
    expect(squash(faded.prompt)).toBe(
      'Bir araştırma teknesi, hacmi 2,5 L ve ortalama yoğunluğu 1500 kg/m³ olan bir ölçü aletini gölün tatlı suyunda (1000 kg/m³) ipte tutuyor. Alet tamamen suda, dibe değmiyor. Kaldırma kuvvetini ve ipin çektiği kuvveti bul.',
    );
    expect(faded.given).toEqual({ path: 90, rho: 1500, v: 2.5, water: 'fresh' });
    expect(solve(faded.given).hanging).toBe(true);
    const answers = Object.fromEntries(faded.fields.map((field) => [field.id, solve(faded.given)[field.quantity!] as number]));
    const own = FRESH * G * 0.0025;
    expect(answers.kaldirma).toBeCloseTo(own, 9); // 24,525 N
    expect(answers.ip).toBeCloseTo(1500 * G * 0.0025 - own, 9); // 12,2625 N
    expect([comma(answers.kaldirma!, 1), comma(answers.ip!, 1)]).toEqual(['24,5', '12,3']);
    // İki cevap da artıdır: ondalık tuş takımında eksi yoktur. g = 10 alan iki alanda da doğru sayılır.
    const toleranceOf = (id: string) => faded.fields.find((field) => field.id === id)!.tolerance;
    for (const id of ['kaldirma', 'ip']) expect(isWithinTolerance((answers[id]! * 10) / G, answers[id]!, toleranceOf(id)), id).toBe(true);
    expect(faded.fields.map(({ hint }) => squash(hint))).toEqual([
      'F_k = ρ·g·V_b. Alet tamamen suda; batan hacim kendi hacmidir: 2,5 L = 0,0025 m³. ρ hangi maddenin yoğunluğu?',
      'Önce ağırlığı bul: W = ρ_c·g·V. İp, ağırlığın suyun taşımadığı kısmını çeker.',
    ]);
  });

  it('Derinleş’teki sayılar, varsayımlar ve hükümler elle hesapla tutar', () => {
    const { assumptions, applications, breaks } = concept.data;
    expect(assumptions.map(squash)).toEqual([
      'Su durgundur; su da cisim de sıkışmaz',
      'Dipteki cismin altına su girer',
      "Kabın tabanı 40 cm × 40 cm'dir. Boş sandal 1,5 kg'dır; onun payı iki yerde de aynıdır ve su düzeyinin farkına girmez",
      'İpin ağırlığı ve hacmi yok sayılır',
      'Çizimdeki her parçanın derinliği aynıdır: alanlar hacimle orantılıdır. Cisim düz yüzer çizilir; gerçek bir blok yana yatabilir, batan hacmi yine aynıdır',
    ]);
    expect([solve(defaults).side, solve(defaults).boat]).toEqual([40, 1.5]);

    expect(applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['celik-gemi', 'genuine', undefined, undefined],
      ['denizalti', 'genuine', undefined, undefined],
      ['buzdagi', 'genuine', 'buzdagi', undefined],
      ['balon', 'genuine', undefined, undefined],
      ['kanat', 'misattributed', undefined, 'me.fluid-mechanics.bernoulli.airfoil-lift'],
    ]);
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(Math.round(7850 / FRESH)).toBe(8);
    expect(card('celik-gemi')).toContain('Çelik suyun yaklaşık 8 katı yoğundur, ama geminin hacminin çoğu havadır: ortalama yoğunluğu suyunkinden küçüktür.');
    expect(card('denizalti')).toContain('Tanka su alınınca denizaltının hacmi değişmez, ağırlığı artar; kaldırmayı aşınca dalar. Derinde kaldırma büyümediği için kendiliğinden durmaz');
    const simIce = config.presets.find(({ id }) => id === 'buzdagi')!.values as unknown as State;
    expect(card('buzdagi')).toBe(
      `Buzun yoğunluğu ${ICE} kg/m³, deniz suyununki ${SEA} kg/m³: buzdağının hacminin %${comma((100 * ICE) / SEA, 0)}'u suyun altındadır. Simülasyonda yoğunluk 100'er artar; oradaki buz ${simIce.rho} kg/m³'tür ve %${comma((100 * simIce.rho) / SEA, 0)}'i batar.`,
    );
    expect(sim.range('rho', { ...defaults }).step).toBe(100);
    // Balonun metreküpü: 1 atm'de kuru havanın yoğunluğu p/(R·T), 15 °C ile 100 °C arasındaki fark
    const air = (celsius: number) => 101325 / (287.05 * (celsius + 273.15));
    expect(card('balon')).toContain(`Dışarısı 15 °C, içi 100 °C iken balonun her metreküpü, içindeki sıcak havadan başka ${comma(air(15) - air(100), 2)} kg taşıyabilir.`);
    expect(card('kanat')).toBe('Uçağı havada tutan kuvvete taşıma denir; günlük dilde ona da "kaldırma" dendiği olur. Uçağın yerini aldığı havanın ağırlığı onu tutmaya yetmez. Taşıma, kanat havada ilerlerken doğar.');
    // Görevler kendi olaylarının kartını işaretler: ağır ama yüzen gemi, suyun içinde duran denizaltı.
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['agir-yuzen', 'celik-gemi'], ['ipte', 'denizalti']]);

    expect(breaks.map(({ condition }) => squash(condition))).toEqual(['Cismin altına su giremiyorsa', 'Cisim derinde sıkışıyorsa', 'Cisim çok küçükse', 'Yüzen cismin dik durup durmayacağı soruluyorsa']);
    expect(squash(breaks[1]!.why)).toBe('Balonun ve dalgıç elbisesinin hacmi derinde küçülür: daha az suyun yerini alırlar, kaldırma azalır.');
    expect(concept.misconceptions.map((entry) => squash(entry.data.title))).toEqual(['Derine indikçe kaldırma artar', 'Ağır cisim batar, hafif cisim yüzer', 'Suya giren her şey su düzeyini yükseltir']);
    expect(cardText('buoyancy-grows-with-depth')).toContain('Balon gibi sıkışan cisim derinde küçülür: onda kaldırma artmaz, azalır.');
    expect(cardText('heavy-sinks-light-floats')).toContain('Suyunkinden küçükse cisim yüzer.');
    expect(cardText('object-in-water-always-raises-level')).toContain('Düzeyi, suyun yerini alan toplam hacim belirler.');
  });

  it('Hidrostatik Basınç bu sayfaya boş depo kartıyla bağlanır; bağlanan kart kaldırmanın nedenini söyler, kapıyı cevaplamaz', () => {
    const { applications } = conceptOf('me.fluid-mechanics.fluid-statics.hydrostatic-pressure').data;
    const tank = applications.find(({ see }) => see === concept.data.canonical_id)!;
    expect(squash(tank.description)).toBe(
      'Yeraltı suyu yükselince, gömülü boş bir depo topraktan yukarı çıkabilir. Suyun basıncı deponun altında üstündekinden büyüktür; bu fark depoyu yukarı iter, boş depo ise hafiftir. Bu yüzden depolar beton tabana bağlanır.',
    );
    for (const text of incomingCards(concept.data.canonical_id)) expect(text).not.toMatch(/sandal|alçal|düzey|hacmi kadar/iu);
  });
});
