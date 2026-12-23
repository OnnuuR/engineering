import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/fin/text';
import { isWithinTolerance, parseUserNumber } from '@/lib/format';
import { decayLength, finHeat } from '@/lib/physics/fin';
import { evaluateConditions } from '@/lib/sim/conditions';
import { finOf, type FinParams, type Material } from '@/lib/sim/fin.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Kanatçıklar sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, tekrar kartları, çözümlü
 * örnek ve Derinleş kartlarının sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir; ürünün çözümü
 * onlarla karşılaştırılır. Bütün sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.heat-transfer.steady-conduction.fins');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d]|h = )/u).filter(Boolean);

/** Fiziğin elle yazılmış karşılığı: 1 mm kalın, 10 cm geniş kanatçık; kök 80, hava 20 °C. cm, W, °C */
const K: Record<Material, number> = { bakir: 400, aluminyum: 200, celik: 15 };
const byHand = ({ pieces, length, material, h }: FinParams) => {
  const decay = 100 * Math.sqrt((K[material] * 0.001) / (2 * h));
  const u = length / pieces / decay;
  const heat = pieces * 0.1 * 60 * Math.sqrt(2 * h * K[material] * 0.001) * Math.tanh(u);
  const ideal = 2 * h * 0.1 * (length / 100) * 60;
  return { piece: length / pieces, decay, heat, ideal, efficiency: heat / ideal, tip: 20 + 60 / Math.cosh(u) };
};

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as FinParams;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as FinParams;
const MATERIALS = Object.keys(K) as Material[];
const valuesOf = (id: keyof FinParams): Array<number | string> =>
  !controls.includes(id) ? [defaults[id]] : id === 'material' ? MATERIALS : gridOf(sim.range(id, { ...defaults }));
const states: FinParams[] = (valuesOf('pieces') as number[]).flatMap((pieces) =>
  (valuesOf('length') as number[]).flatMap((length) => (valuesOf('material') as Material[]).flatMap((material) => (valuesOf('h') as number[]).map((h) => ({ pieces, length, material, h })))),
);
const solve = (params: SimParams | FinParams) => sim.solve({ ...params }) as Record<string, number>;
const cell = (params: SimParams | FinParams, id: string) => squash(readoutRows(sim.solve({ ...params }), false).find((row) => row.id === id)!.value);
const written = (params: SimParams | FinParams) => Number(cell(params, 'heat').split(' ')[0]!.replace(',', '.'));
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

type Challenge = (typeof config.challenges)[number];
const [lessMetal, steel] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | FinParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve({ ...params }) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const cardText = (id: string) => stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map(({ text }) => squash(text)).join(' ');

describe('Kanatçıklar', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('modelin çözümü elle hesapla bütün ızgarada aynıdır', () => {
    expect(states).toHaveLength(4 * 17 * 3 * 10);
    const wrong = states.filter((state) => {
      const [m, hand] = [solve(state), byHand(state)];
      return Object.entries(hand).some(([id, value]) => !near(m[id]!, value));
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: ortadan kesip iki parçayı da duvara takınca atılan ısı artar, her durumda', () => {
    expect([defaults, shown]).toEqual([{ pieces: 1, length: 10, material: 'aluminyum', h: 50 }, { pieces: 2, length: 10, material: 'aluminyum', h: 50 }]);
    expect(squash(concept.data.predict.prompt)).toBe(
      "Sıcak duvardan 10 cm uzanan tek bir alüminyum kanatçık var. Onu ortadan kesip iki 5 cm'lik parçayı da aralıklı olarak duvara takıyorsun. Duvarın sıcaklığı ve çevredeki hava akışı aynı kalıyor. Kanatçıkların havaya verdiği toplam ısı ne olur?",
    );
    const [before, after] = [byHand(defaults), byHand(shown)];
    const ratio = after.heat / before.heat;
    const answer = ratio > 1.01 ? 'artar' : ratio < 0.99 ? 'azalir' : 'ayni';
    const { options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, label])).toEqual([['ayni', 'Değişmez'], ['artar', 'Artar'], ['azalir', 'Azalır']]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([answer]);
    // Cevap 10 cm'ye, alüminyuma ya da h'ye özgü değildir.
    const cut = states.filter(({ pieces }) => pieces === 1).map((state) => solve({ ...state, pieces: 2 }).heat! / solve(state).heat!);
    expect(Math.min(...cut)).toBeGreaterThan(1.01);

    const tips = `${comma(before.tip, 1)} °C'den ${comma(after.tip, 1)} °C'ye`;
    const heats = `${comma(before.heat, 1)} W'tan ${comma(after.heat, 1)} W'a`;
    expect([tips, heats]).toEqual(["32,7 °C'den 55,4 °C'ye", "26,2 W'tan 43,3 W'a"]);
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      ayni: `Yüzey alanı aynıdır, ama sıcaklığı aynı değildir: uç ${tips} çıkar. Atılan ısı ${heats} yükselir.`,
      artar: `Soğuk duran uzak yarı duvara taşınır ve ısınır: uç ${tips} çıkar. Atılan ısı ${heats} yükselir.`,
      azalir: `İş, ısıyı uzağa taşımak değil havaya vermektir. Uç ${tips} çıkar, atılan ısı ${heats} yükselir.`,
    });
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((formula) => !formula.depth).map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/kes(?!in)|böl|ikiye|iki parça|yan yana|parça sayısı|kısa kanatçık|43|55,4/iu);
    // Canlı değerler cetveli ve parçanın boyunu söyler; atılan ısıyı, verimi ve ucun sıcaklığını söylemez.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['decay', 'piece']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['same-area-same-heat']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const id of gated) expect(cardText(id)).not.toMatch(/kes(?!in)|ikiye|iki parça|artar|yan yana/iu);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    type Check = (state: FinParams, m: Record<string, number>) => boolean;
    /** Tanım, soru ya da modelin varsayımı: `tests/unit/fin.test.ts` sınar. */
    const always: Check = () => true;
    const gate: Check = () => [cell(defaults, 'tip'), cell(shown, 'tip'), cell(defaults, 'heat'), cell(shown, 'heat')].join() === '32,7 °C,55,4 °C,26,2 W,43,3 W';
    const share = (s: FinParams, x: number) => Math.cosh((s.length / s.pieces) * (1 - x) / byHand(s).decay) / Math.cosh(s.length / s.pieces / byHand(s).decay);
    const fades: Check = (s, m) => share(s, 0) === 1 && share(s, 0.5) < 1 && share(s, 1) < share(s, 0.5) && near(m.tip!, 20 + 60 * share(s, 1)) && m.tip! > 20;
    /** Boyu ℓ ve 2ℓ olan tek kanatçık, sonsuz uzun sayılan 40ℓ'ye göre */
    const ruler: Check = (s, m) => {
      const at = (times: number) => solve({ ...s, pieces: 1, length: times * m.decay! }).heat!;
      return Math.round((100 * at(1)) / at(40)) === 76 && Math.round((100 * at(2)) / at(40)) === 96;
    };
    const asleep: Check = (s, m) => {
      const tip = (times: number) => solve({ ...s, pieces: 1, length: times * m.decay! }).tip! - 20;
      return tip(3) < tip(2) && tip(4) < tip(3) && tip(4) < 0.04 * 60;
    };
    const decay = (s: FinParams, patch: Partial<ReturnType<typeof finOf>>) => decayLength({ ...finOf(s), ...patch });
    const grows: Check = (s, m) => {
      const fin = finOf(s);
      return near(100 * decay(s, {}), m.decay!) && decay(s, { k: 1.1 * fin.k }) > decay(s, {}) && decay(s, { thickness: 1.1 * fin.thickness }) > decay(s, {});
    };
    const shrinks: Check = (s) => decay(s, { h: 1.1 * s.h }) < decay(s, {});
    const fourfold: Check = (s) => near(decay(s, { k: 4 * finOf(s).k }) / decay(s, {}), 2) && near(decay(s, { h: 4 * s.h }) / decay(s, {}), 0.5);
    /** Uzadıkça artar ve n parçanın sonsuz uzunkenki ısısını aşmaz; uzun çelikte artış yazılan basamağın altındadır. */
    const longer: Check = (s, m) => {
      const next = solve({ ...s, length: s.length + 1 });
      const limit = s.pieces * 0.1 * 60 * Math.sqrt(2 * s.h * K[s.material] * 0.001);
      return next.heat! >= m.heat! && next.heat! <= limit * (1 + 1e-12) && limit - next.heat! <= limit - m.heat! && next.efficiency! < m.efficiency!;
    };
    const oneSteel = byHand({ pieces: 1, length: 400, material: 'celik', h: 50 }).heat;
    const table: ReadonlyArray<[string, Check]> = [
      ['Motosiklet silindirinden ve işlemci soğutucusundan ince metal şeritler uzanır: kanatçıklar.', always],
      ['Kökü sıcak bir kanatçığın ucu da sıcak mıdır?', always],
      ['Sıcak duvardan 10 cm uzanan tek bir alüminyum kanatçık var.', () => defaults.pieces === 1 && defaults.length === 10 && defaults.material === 'aluminyum'],
      ["Onu ortadan kesip iki 5 cm'lik parçayı da aralıklı olarak duvara takıyorsun.", () => shown.pieces === 2 && solve(shown).piece === 5],
      ['Duvarın sıcaklığı ve çevredeki hava akışı aynı kalıyor.', () => shown.h === defaults.h && solve(shown).root === solve(defaults).root],
      ['Kanatçıkların havaya verdiği toplam ısı ne olur?', always],
      ["Yüzey alanı aynıdır, ama sıcaklığı aynı değildir: uç 32,7 °C'den 55,4 °C'ye çıkar.", (s, m) => gate(s, m) && solve(shown).ideal === solve(defaults).ideal],
      ["Atılan ısı 26,2 W'tan 43,3 W'a yükselir.", gate],
      ["Soğuk duran uzak yarı duvara taşınır ve ısınır: uç 32,7 °C'den 55,4 °C'ye çıkar.", gate],
      ['İş, ısıyı uzağa taşımak değil havaya vermektir.', always],
      ["Uç 32,7 °C'den 55,4 °C'ye çıkar, atılan ısı 26,2 W'tan 43,3 W'a yükselir.", gate],
      ['Kanatçık yüzeyi büyütür, ama her yeri eşit çalışmaz.', fades],
      ['Isı kökten girer, uca yürürken iki yüzden havaya kaçar.', always],
      ['Bu yüzden uca doğru hem sıcaklık hem de yüzeyin attığı ısı azalır.', fades],
      ['Ne kadar çabuk azaldığını sönme boyu (ℓ) söyler: şu an {decay}.', (s, m) => near(m.decay!, byHand(s).decay)],
      ['Bir parçanın boyunu ({piece}) onunla ölç.', (s, m) => near(m.piece!, s.length / s.pieces)],
      ["Boyu ℓ olan kanatçık, sonsuz uzun olanın attığı ısının %76'sını, 2ℓ olan %96'sını atar.", ruler],
      ['Boy bunu geçtikçe eklenen uç havanın sıcaklığına yaklaşır ve uyur: yüzeyi vardır, işi yoktur.', asleep],
      ['Isıyı iyi ileten (k büyük) ve kalın kanatçıkta ℓ uzar.', grows],
      ['Isı taşınım katsayısı (h) büyüdükçe ℓ kısalır: hava ısıyı yolda daha çabuk alır.', shrinks],
      ['Kanatçık verimi (η), atılan ısının, kanatçığın her yeri kök sıcaklığında olsaydı atacağı ısıya oranıdır.', (s, m) => near(m.efficiency!, m.heat! / (2 * s.h * 0.1 * (s.length / 100) * 60))],
      ['Boy uzadıkça atılan ısı bir sınıra yaklaşır, verim hep düşer.', longer],
      ["Kanatçık, ısının en zor geçtiği yüzeye takılır: h'nin küçük olduğu yana.", always],
      ['Suyu havadan ayıran duvarda bu, hava yanıdır.', always],
      ['Sürekli rejimde, ince ve ucu yalıtılmış sayılan n eş kanatçık için.', always],
      ['L bir kanatçığın boyu, w genişlik, t kalınlıktır.', always],
      ['Isı uca yürürken havaya kaçar: kanatçık kökünde sıcak, ucunda soğuktur.', fades],
      ['Soğuk uç az ısı atar.', fades],
      ["Boyu ℓ olan kanatçık sonsuz uzun olanın attığı ısının %76'sını, 2ℓ olan %96'sını atar.", ruler],
      ['ℓ = √(kt/2h): öbürleri aynıyken k dört katına çıkarsa iki katına çıkar, h dört katına çıkarsa yarıya iner.', fourfold],
      ['Kanatçığı uzatmak neden bir yerden sonra neredeyse hiç ısı kazandırmaz?', asleep],
      ['Kendi kelimelerinle yaz.', always],
      ["10 cm'lik tek parçanın attığı 26,2 W'ı toplam en çok 8 cm boyla at.", () => cell(defaults, 'heat') === '26,2 W'],
      ['toplam ≤ 8 cm, Q ≥ 26,2 W', always],
      ["Toplam boyu 8 cm'ye indir ve uca bak.", always],
      // Aynı toplam boyda parça sayısı artınca uç duvara yaklaşır ve ısınır.
      ['Soğuk kalan yeri duvara yaklaştırmanın yolu parça sayısıdır.', (s, m) => s.pieces === 4 || (solve({ ...s, pieces: s.pieces + 1 }).tip! > m.tip! && solve({ ...s, pieces: s.pieces + 1 }).piece! < m.piece!)],
      ['Aynı ısı, daha az metal.', (s) => !holds(s, lessMetal) || (s.length < defaults.length && byHand(s).heat > byHand(defaults).heat - 0.1)],
      ['h = 50 iken iki alüminyum parçaya toplam 5 cm bile yeter: 27,2 W.', () => cell({ pieces: 2, length: 5, material: 'aluminyum', h: 50 }, 'heat') === '27,2 W' && holds({ pieces: 2, length: 5, material: 'aluminyum', h: 50 }, lessMetal)],
      ['h = 50 iken paslanmaz çelikle en az 20,0 W at.', always],
      ['çelik, h = 50: Q ≥ 20,0 W', always],
      ['Cetvele bak: çelikte ℓ çok kısadır, uzayan uç hemen soğur.', (s, m) => s.material !== 'celik' || (m.decay! < 3 && byHand({ ...s, pieces: 1, length: 10 }).tip < 24)],
      ['Isı kökten girer; kaç kök var?', always],
      ['Tek parça çelik, boyu ne olursa olsun, burada en çok 7,3 W atar.', () => comma(Math.floor(oneSteel * 10) / 10, 1) === '7,3' && states.filter((s) => s.material === 'celik' && s.h === 50 && s.pieces === 1).every((s) => written(s) <= 7.3)],
      ['Isıyı yeni kökler artırdı.', (s) => !holds(s, steel) || (s.pieces > 1 && byHand(s).heat > 2 * oneSteel)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.hint, c.success].flatMap(sentencesOf)),
      ...config.challenges.map((c) => squash(c.short ?? '')),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const active = new Map([...checks].filter(([, check]) => check !== always).map(([sentence, check]) => [check, sentence]));
    const wrong: string[] = [];
    for (const state of states) {
      const m = solve(state);
      for (const [check, sentence] of active) if (!check(state, m)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı, tek dokunuşla biten yok', () => {
    const along = (id: keyof FinParams, start: SimParams | FinParams, challenge: Challenge) => valuesOf(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    // Az metal: gösteri sonundan yalnızca kısaltmak yeter, açılıştan yetmez.
    expect(along('length', shown, lessMetal)).toEqual([5, 6, 7, 8]);
    for (const id of ['pieces', 'material', 'h'] as const) expect(along(id, shown, lessMetal), id).toEqual([]);
    for (const id of ['pieces', 'length', 'material'] as const) expect(along(id, defaults, lessMetal), id).toEqual([]);
    expect(along('length', { ...defaults, pieces: 3 }, lessMetal)).toEqual([5, 6, 7, 8]);
    expect(along('pieces', { ...defaults, length: 8 }, lessMetal)).toEqual([2, 3, 4]);
    // Çelik: malzemeyi seçmek yetmez, parça sayısı da gerekir.
    for (const start of [defaults, shown]) {
      for (const id of ['pieces', 'length', 'material', 'h'] as const) expect(along(id, start, steel), id).toEqual([]);
      const picked = { ...start, material: 'celik' as const };
      expect(along('pieces', picked, steel)).toEqual([3, 4]);
      expect(along('length', { ...picked, pieces: 3 }, steel)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    }
    for (const material of MATERIALS) expect(states.some((s) => s.material === material && s.h === 50 && holds(s, lessMetal)), material).toBe(true);
    for (const length of (valuesOf('length') as number[]).filter((value) => value >= 5)) expect(along('pieces', { ...defaults, material: 'celik', length }, steel).length, String(length)).toBeGreaterThan(0);
    const mismatched = states.filter(
      (s) => holds(s, lessMetal) !== (s.length <= 8 && written(s) >= 26.2) || holds(s, steel) !== (s.material === 'celik' && s.h === 50 && written(s) >= 20),
    );
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: durum ve sayılar elle; hiçbiri görev tamamlamaz ve hepsi modelin geçerli olduğu yerdedir', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['tek-celik', 'Tek çelik kanatçık', { pieces: 1, length: 10, material: 'celik', h: 50 }],
      ['kisa-aluminyum', 'Dört kısa alüminyum', { pieces: 4, length: 10, material: 'aluminyum', h: 50 }],
      ['uzun-aluminyum', 'Tek uzun alüminyum', { pieces: 1, length: 20, material: 'aluminyum', h: 50 }],
    ]);
    const [long, short, twice] = config.presets.map(({ values }) => byHand(values as unknown as FinParams)) as [ReturnType<typeof byHand>, ReturnType<typeof byHand>, ReturnType<typeof byHand>];
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `Sönme boyu ${comma(long.decay, 1)} cm: uç ${comma(long.tip, 1)} °C, hava kadar soğuk. Atılan ısı yalnızca ${comma(long.heat, 1)} W.`,
      `Her parça ${comma(short.piece, 1)} cm: uçlar ${comma(short.tip, 1)} °C, atılan ısı ${comma(short.heat, 1)} W.`,
      `Boyu ${twice.piece} cm: uç ${comma(twice.tip, 1)} °C, atılan ısı ${comma(twice.heat, 1)} W.`,
    ]);
    expect([long, short, twice].map(({ heat }) => comma(heat, 1))).toEqual(['7,3', '54,4', '26,8']);
    for (const preset of config.presets) {
      // Dört parametreyi de verir: başlangıç durumu sonucu değiştirmez.
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      for (const challenge of config.challenges) expect(holds(preset.values, challenge), `${preset.id} ${challenge.id}`).toBe(false);
      const { material, h } = preset.values as unknown as FinParams;
      expect((h * 0.001) / (2 * K[material])).toBeLessThan(0.1);
    }
    expect(squash(concept.data.breaks.find(({ condition }) => condition === 'Kalın ya da kötü ileten kanatçık')!.why)).toContain("ht/(2k) yaklaşık 0,1'i geçerse");
  });

  it('ana formül, tekrar kartları ve "Akılda kalsın" tam metniyle; formül modelle aynı sayıyı verir', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['isi', '\\begin{aligned} \\ell &= \\sqrt{\\frac{k\\,t}{2h}} \\\\ Q &= n\\,w\\,(T_\\text{kök} - T_\\text{hava}) \\\\ &\\quad\\cdot \\sqrt{2hkt}\\;\\tanh\\frac{L}{\\ell} \\end{aligned}', false],
      ['verim', '\\begin{aligned} \\eta &= \\frac{Q}{2nhwL\\,(T_\\text{kök} - T_\\text{hava})} \\\\ &= \\frac{\\tanh(L/\\ell)}{L/\\ell} \\end{aligned}', true],
      ['sicaklik', '\\frac{T(x) - T_\\text{hava}}{T_\\text{kök} - T_\\text{hava}} = \\frac{\\cosh\\frac{L-x}{\\ell}}{\\cosh\\frac{L}{\\ell}}', true],
    ]);
    // Formül elle, gösteri sonunda: iki parça, L = 5 cm.
    const [n, w, k, t, h, L] = [2, 0.1, 200, 0.001, 50, 0.05];
    const l = Math.sqrt((k * t) / (2 * h));
    const Q = n * w * (80 - 20) * Math.sqrt(2 * h * k * t) * Math.tanh(L / l);
    expect(solve(shown)).toMatchObject({ heat: expect.closeTo(Q, 9), decay: expect.closeTo(100 * l, 9) });
    expect(solve(shown).efficiency).toBeCloseTo(Q / (2 * n * h * w * L * 60), 9);
    expect(solve(shown).efficiency).toBeCloseTo(Math.tanh(L / l) / (L / l), 9);
    expect(squash(concept.data.formulas[1]!.note!)).toContain(`Boyu ℓ olan kanatçıkta η = ${comma(Math.tanh(1), 2)}, 2ℓ olanda η = ${comma(Math.tanh(2) / 2, 2)}.`);
    // Uçta (x = L) cosh 0 = 1: gösteri sonunda 55,4 °C.
    expect((solve(shown).tip! - 20) / 60).toBeCloseTo(1 / Math.cosh(L / l), 9);
    expect(concept.data.derivation.at(-1)!.latex).toBe('\\begin{aligned} Q &= -k\\,w\\,t\\,\\frac{dT}{dx}\\Big|_{x=0} \\\\ &= w\\,\\theta_\\text{kök}\\,\\sqrt{2hkt}\\;\\tanh\\frac{L}{\\ell} \\end{aligned}');

    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Sönme boyu (ℓ) neyi söyler, neye bağlıdır?', 'Kanatçığın kökten uca ne kadar çabuk soğuduğunu. ℓ = √(kt/2h): iyi ileten ve kalın kanatçıkta uzar, h büyüdükçe kısalır.'],
      ['Kanatçık verimi (η) nedir?', 'Atılan ısının, kanatçığın her yeri kök sıcaklığında olsaydı atacağı ısıya oranı: η = tanh(L/ℓ)/(L/ℓ).'],
      ['Boyu 2ℓ olan kanatçığı daha da uzatmak ne kazandırır?', `En çok %${Math.round(100 * (1 / Math.tanh(2) - 1))} dolayında ısı: 2ℓ boyundaki kanatçık, sonsuz uzun olanın attığının %${Math.round(100 * Math.tanh(2))}'sını zaten atar.`],
      ['Kanatçık duvarın hangi yanına takılır?', "Isı taşınım katsayısı h'nin küçük olduğu yana, çoğunlukla havaya. Isının geçişini orası sınırlar."],
    ]);
    // Modelin sabitleri öğrencinin gördüğü yerde yazar.
    const assumed = concept.data.assumptions.map(squash).join(' ');
    expect(assumed).toContain('Her kanatçık 1 mm kalın ve 10 cm geniştir; kökü hep 80 °C, hava 20 °C');
    expect(assumed).toContain(`bakır ${K.bakir}, alüminyum ${K.aluminyum}, paslanmaz çelik ${K.celik} W/(m·K)`);
    expect(MATERIALS.map((material) => solve({ material }).k)).toEqual(Object.values(K));
    // Ucun dar yüzü: en kısa parçada (1 cm) t/(2L) = %5; kesin çözümle karşılaştırma `fin.test.ts`te.
    expect(assumed).toContain("Q'yu buradaki hiçbir durumda %5'ten çok küçültmez");
  });

  it('quiz: doğru seçenekler elle hesapla; yerleri farklı, uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    type Item = (typeof quiz)[number];
    const [plate, stretch, pipe] = quiz as [Item, Item, Item];
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'c', 'a']);

    // 20 cm × 5 cm levha, 1 mm alüminyum, h = 50: kök hangi kenarsa genişlik odur, öbürü boydur.
    const edge = (root: number, reach: number) => (root / 100) * Math.sqrt(2 * 50 * 200 * 0.001) * Math.tanh(reach / 100 / Math.sqrt(0.002));
    expect(plate.ask).toBe("20 cm × 5 cm'lik ince alüminyum levhayı kanatçık yapacaksın. Hangi kenarını sıcak duvara bağlarsan daha çok ısı atar?");
    expect(plate.labels).toEqual(['Fark etmez, yüzey aynı', "20 cm'lik kenarını", "5 cm'lik kenarını"]);
    expect(plate.right).toBe(`${edge(20, 5) > edge(5, 20) ? 20 : 5} cm'lik kenarını`);
    expect(plate.why).toBe(`Uzun kenar kök olunca her nokta duvara en çok 5 cm uzaktır; öbür türlü uç 20 cm ötede uyur. 1 mm kalınlıkta, h = 50 W/(m²·K) iken oran ${comma(edge(20, 5) / edge(5, 20), 1)}'dir.`);

    // Boy 2ℓ'den 4ℓ'ye çıkar.
    const gain = 100 * (Math.tanh(12 / 3) / Math.tanh(6 / 3) - 1);
    expect(stretch.ask).toBe('Bir kanatçığın sönme boyu 3 cm, boyu 6 cm. Boyunu 12 cm yaparsan attığı ısı ne kadar artar?');
    expect(stretch.labels).toEqual([`Yaklaşık %${100 * (12 / 6 - 1)}`, 'Yaklaşık %50', `Yaklaşık %${Math.round(gain)}`]);
    expect(stretch.right).toBe(`Yaklaşık %${Math.round(gain)}`);
    expect(stretch.why).toBe(`6 cm zaten 2ℓ'dir: atılabilecek ısının %${Math.round(100 * Math.tanh(2))}'sı atılıyor. Ne kadar uzatırsan uzat, yalnızca geri kalanı kazanırsın.`);

    // İki film art arda: birim yüzeyde 1/h; kanatçık bir yanın yüzeyini 5 katına çıkarır.
    const through = (steam: number, air: number) => 1 / (1 / (5000 * steam) + 1 / (50 * air));
    expect(pipe.ask).toBe('İnce borunun içinde yoğuşan buhar (h = 5000 W/(m²·K)), dışında hava (h = 50 W/(m²·K)) var. Yüzeyi 5 katına çıkaran verimli kanatçıkları içeri yerine dışarı takmak geçen ısıyı nasıl değiştirir?');
    expect(pipe.labels).toEqual(['Yaklaşık 5 katına çıkarır', 'Değiştirmez, yüzey aynı', 'Yaklaşık yüzde 1 artırır']);
    expect(pipe.right).toBe(`Yaklaşık ${Math.round(through(1, 5) / through(5, 1))} katına çıkarır`);
    expect(pipe.why).toBe(`Geçişi hava yanı sınırlar: direnci buhar yanınınkinin ${5000 / 50} katıdır. Dışarıdaki kanatçık büyük direnci beşte bire indirir, içerideki zaten küçük olanı.`);

    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    // İkinci maddenin cevabı (kalan pay) çekirdekte sayıyla yazmaz; öğrenci %96'dan çıkarır.
    for (const text of core) expect(text).not.toMatch(/%4(?!\d)/u);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe('Alüminyum (k = 200 W/(m·K)) bir kanatçık 2 mm kalın, 4 cm boyunda ve 15 cm geniş. Kökü 120 °C, hava 30 °C, h = 40 W/(m²·K). Kaç watt atar, verimi nedir?');
    const [k, t, L, w, h, excess] = [200, 0.002, 0.04, 0.15, 40, 120 - 30];
    const l = Math.sqrt((k * t) / (2 * h));
    const root = Math.sqrt(2 * h * k * t);
    const heat = w * excess * root * Math.tanh(L / l);
    const ideal = 2 * h * w * L * excess;
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `√(200 W/(m·K) × 0,002 m / (2 × 40 W/(m²·K))) = ${comma(l, 4)} m = ${comma(100 * l, 1)} cm. Kanatçık bundan kısa: ucu uyumuyor.`,
      `L/ℓ = 4 cm / ${comma(100 * l, 2)} cm = ${comma(L / l, 2)} ve tanh(L/ℓ) = ${comma(Math.tanh(L / l), 2)}`,
      `√(2hkt) = √(2 × 40 W/(m²·K) × 200 W/(m·K) × 0,002 m) = ${comma(root, 2)} W/(m·K). Q = 0,15 m × 90 °C × ${comma(root, 2)} W/(m·K) × ${comma(Math.tanh(L / l), 3)} = ${comma(heat, 1)} W`,
      `Her yeri 120 °C olsa 2 × 40 W/(m²·K) × 0,15 m × 0,04 m × 90 °C = ${comma(ideal, 1)} W atardı. η = ${comma(heat, 1)}/${comma(ideal, 1)} = ${comma(heat / ideal, 2)}: metalin neredeyse tamamı iş görüyor.`,
    ]);
    const { faded } = worked;
    expect(squash(faded.prompt)).toBe("1 mm kalın, 10 cm geniş ve 12 cm boyunda tek bir bakır kanatçık (k = 400 W/(m·K)) 80 °C'lik duvara takılı. Hava 20 °C, h = 10 W/(m²·K). Sönme boyunu ve atılan ısıyı bul.");
    expect(faded.given).toEqual({ pieces: 1, length: 12, material: 'bakir', h: 10 });
    const answers = Object.fromEntries(faded.fields.map((field) => [field.id, solve(faded.given)[field.quantity!]!]));
    // ℓ = √(0,4/20) = 0,1414 m; Q = 0,1 × 60 × 2,828 × tanh(0,849)
    expect([comma(answers.sonme!, 2), comma(answers.isi!, 1)]).toEqual(['14,14', '11,7']);
    const hint = squash(faded.fields[1]!.hint);
    expect(hint).toBe(`√(2hkt) = ${comma(Math.sqrt(2 * 10 * 400 * 0.001), 2)} W/(m·K) ve tanh(${comma(12 / answers.sonme!, 2)}) = ${comma(Math.tanh(0.85), 2)}. Genişlik 0,1 m, kök ile hava farkı 60 °C.`);
    const accepted = (id: string, value: number) => isWithinTolerance(value, answers[id]!, faded.fields.find((field) => field.id === id)!.tolerance);
    expect(accepted('isi', 0.1 * 60 * 2.83 * 0.69)).toBe(true);
    // Üstteki örnekte yazan hiçbir sayı cevap diye kabul edilmez; √(2hkt) de oradakinden ayrıdır.
    const example = [worked.intro, ...worked.steps.map((step) => step.text)].flatMap((text) => (text.match(/\d+(?:,\d+)?/gu) ?? []).map((raw) => parseUserNumber(raw)!));
    expect(example).toEqual(expect.arrayContaining([7.1, 7.07, 5.66, 39.1]));
    for (const { id } of faded.fields) expect(example.filter((value) => accepted(id, value)), id).toEqual([]);
    expect(accepted('isi', 0.1 * 60 * root * Math.tanh(12 / answers.sonme!))).toBe(false);
    // Kanatçığın iki yüzünü ya da tanh'ı unutan hesap da kabul edilmez.
    expect(accepted('sonme', 100 * Math.sqrt((400 * 0.001) / 10))).toBe(false);
    expect(accepted('isi', 0.1 * 60 * Math.sqrt(2 * 10 * 400 * 0.001))).toBe(false);
  });

  it('gerçek dünya ve yanılgı kartlarının sayıları elle hesapla tutar', () => {
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    expect(Math.sqrt(K.bakir / K.celik)).toBeCloseTo(5.16, 2);
    expect(card('sap')).toContain('Aynı sap bakırdan yapılsa sönme boyu yaklaşık beş kat uzar');
    // Kök sabitse (simülasyon) fan ısıyı artırır, ısı sabitse (işlemci) kökü soğutur; "Nerede bozulur?" da böyle söyler.
    expect(card('islemci')).toBe(
      "Tabandan çok sayıda ince ve kısa kanatçık çıkar: metalin her yeri köke yakın, yani sıcak kalır. Fan h'yi büyütür. İşlemci belli bir ısı üretir ve sürekli rejimde hepsi atılır: fan bu ısıyı artırmaz, kökü soğutur. Kökü hep 80 °C olan simülasyonda ise atılan ısı artar. İkisinde de sönme boyu kısalır ve uzun kanatçığın ucu daha erken uyur.",
    );
    expect(squash(concept.data.breaks.find(({ condition }) => condition === 'Duvarın sıcaklığı değil, ürettiği ısı sabit')!.why)).toContain('Kanatçık o zaman ısıyı artırmaz, duvarı soğutur.');
    const opened = config.presets.find(({ id }) => id === concept.data.applications.find((entry) => entry.id === 'islemci')!.preset)!.values as unknown as FinParams;
    const [calm, fan] = [byHand(opened), byHand({ ...opened, h: 100 })];
    // Atılan ısı kökün havadan farkıyla orantılıdır: 54,4 W, h iki katına çıkınca 80 yerine 52,7 °C'lik kökten atılır.
    const cooled = 20 + (60 * calm.heat) / fan.heat;
    expect([calm.heat, fan.heat, cooled].map((value) => comma(value, 1))).toEqual(['54,4', '100,0', '52,7']);
    expect(opened.pieces * finHeat(finOf({ ...opened, h: 100 }), cooled - 20)).toBeCloseTo(calm.heat, 9);
    const windier = states.filter(({ h }) => h < 100).map((state) => [solve(state), solve({ ...state, h: state.h + 10 })] as const);
    expect(windier.filter(([before, after]) => !(after.heat! > before.heat! && after.decay! < before.decay!))).toEqual([]);
    expect(card('radyator')).toContain('Isı en zor havaya geçer, bu yüzden yüzey orada büyütülür.');
    const twice = byHand({ ...defaults, length: 20 }).heat / byHand(defaults).heat;
    expect(cardText('longer-fin-proportional-heat')).toContain(`1 mm kalın alüminyumda (h = 50 W/(m²·K)) 10 cm'yi 20 cm yapmak ısıyı yalnızca %${Math.round(100 * (twice - 1))} artırır.`);
    // Su 1000, hava 50 W/(m²·K): kanatçık bir yanın direncini beşte bire indirir.
    const through = (water: number, air: number) => 1 / (1 / (1000 * water) + 1 / (50 * air));
    expect(cardText('fin-side-does-not-matter')).toContain(
      `su yanında ısıyı %${Math.round(100 * (through(5, 1) / through(1, 1) - 1))} artırır, hava yanında ${comma(through(1, 5) / through(1, 1), 1)} katına çıkarır.`,
    );
    // Öncülü doğru, sonucu yanlış bir yanılgıdır: "Yanılgı" yanlış sonucu da yazar, "Neden yanlış?" önce öncülü onaylar.
    const side = concept.misconceptions.find((entry) => entry.id === 'fin-side-does-not-matter')!.data;
    expect(squash(side.claim)).toBe('Isı duvarın iki yanından da aynı miktarda geçer ve kanatçık iki yanda da yüzeyi aynı ölçüde büyütür; öyleyse hangi yana takarsam takayım geçen ısı da aynı ölçüde artar.');
    expect(squash(side.whyWrong)).toMatch(/^İki yandan aynı ısının geçtiği de yüzeyin aynı ölçüde büyüdüğü de doğrudur\. Ama ısı iki yüzey filminden art arda geçer ve geçişi büyük olan direnç sınırlar\. /u);
    expect(cardText('same-area-same-heat')).toContain('Alanı değil, sıcak alanı say.');
  });
});
