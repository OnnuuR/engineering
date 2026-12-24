import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/involute/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';

/**
 * Evolvent Dişli sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz ve çözümlü
 * örneğin sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir. Bütün sayfaların ortak kuralları
 * `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.machine-design.gears.involute-gears')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
/** Kavrama oranı aşağı yuvarlanarak yazılır. */
const down = (value: number) => comma(Math.floor(value * 100) / 100, 2);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d“])/u).filter(Boolean);

interface State { shift: number; z1: number; z2: number; view: 'teeth' | 'rope'; alpha: '20' | '25' }
const RAD = Math.PI / 180;
/** Fiziğin bağımsız karşılığı */
function gears({ shift, z1, z2, alpha }: { shift: number; z1: number; z2: number; alpha: string | number }, m = 4) {
  const cut = Number(alpha) * RAD;
  const [r1, r2] = [(m * z1) / 2, (m * z2) / 2];
  const [b1, b2] = [r1 * Math.cos(cut), r2 * Math.cos(cut)];
  const center = r1 + r2 + shift;
  const angle = Math.acos((b1 + b2) / center);
  const [reach1, reach2] = [Math.sqrt((r1 + m) ** 2 - b1 ** 2), Math.sqrt((r2 + m) ** 2 - b2 ** 2)];
  const way = reach1 + reach2 - center * Math.sin(angle);
  const pitch = Math.PI * m * Math.cos(cut);
  return { b1, b2, center, angle: angle / RAD, reach1, reach2, way, pitch, contact: way / pitch };
}

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: 'shift' | 'z1' | 'z2'): number[] => {
  if (!controls.includes(id)) return [defaults[id]];
  const { min, max, step } = sim.range(id, { ...defaults });
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
};
const ALPHAS = controls.includes('alpha') ? (['20', '25'] as const) : (['20'] as const);
// Çizim seçimi hiçbir sayıya girmez; ızgarada dişlerde kalır.
const states: State[] = ALPHAS.flatMap((alpha) =>
  grid('z1').flatMap((z1) => grid('z2').flatMap((z2) => grid('shift').map((shift): State => ({ shift, z1, z2, view: 'teeth', alpha })))),
);
const near = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) < tolerance;
const solve = (params: SimParams | State) => sim.solve({ ...params });
const row = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((entry) => entry.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [ratioTask, balanceTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Evolvent Dişli ve Kavrama Hattı', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: miller ayrılırken oran 2,00 kalır, açı büyür, kavrama oranı küçülür', () => {
    expect(shown).toEqual({ shift: 2, z1: 20, z2: 40, view: 'teeth', alpha: '20' });
    expect(squash(concept.data.predict.prompt)).toContain('20 dişli küçük çark, 40 dişli büyük çarkı döndürüyor. Montajda miller 2 mm fazla uzak takıldı; dişler kesintisiz kavrıyor.');
    const steps = grid('shift').filter((shift) => shift <= shown.shift).map((shift) => solve({ ...defaults, shift }));
    expect(steps.every((q) => q.gapped === false)).toBe(true);
    const ratios = steps.map((q) => q.ratio as number);
    const trend = ratios.every((ratio) => near(ratio, ratios[0]!, 1e-12)) ? 'degismez' : ratios.at(-1)! > ratios[0]! ? 'buyur' : 'kuculur';
    const { options } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([trend]);
    expect(options.map(({ id, label }) => [id, label])).toEqual([
      ['buyur', 'Büyür'],
      ['kuculur', 'Küçülür'],
      ['degismez', 'Değişmez'],
      ['dalgalanir', 'Dönerken dalgalanır'],
    ]);
    const [before, after] = [gears(defaults), gears(shown)];
    const feedback = Object.fromEntries(options.map(({ id, feedback: text }) => [id, squash(text)]));
    expect(feedback).toEqual({
      buyur: `Çevrim oranı 2,00'de kalır. Büyüyen kavrama açısıdır: ${comma(before.angle, 1)}°'den ${comma(after.angle, 1)}°'ye çıkar.`,
      kuculur: `Çevrim oranı 2,00'de kalır. Küçülen kavrama oranıdır: ${down(after.contact)}'ya iner.`,
      degismez: `Çevrim oranı 2,00'de kalır, çünkü temel daireler değişmedi: ip daha eğik gerildi. Kavrama açısı ${comma(after.angle, 1)}° oldu.`,
      dalgalanir: "Çevrim oranı 2,00'de kalır. Yeni hat da dönerken yerinden oynamaz.",
    });
    expect(row(shown, 'ratio')).toBe('2,00');
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((formula) => !formula.depth).map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/uzaklaş|eksen aralığı|değişmez|aynı kal|sabit|dalgalan|bozul/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['angle', 'contactRatio']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['center-distance-changes-ratio']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/oran\p{L}* (?:değişmez|aynı kal|sabit)/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(2 * 10 * 18 * 21);
    type Check = (s: State) => boolean;
    /** Tanım, soru ya da geometri teoremi: `tests/unit/involute.test.ts` ızgarada sınar. */
    const always: Check = () => true;
    const meshing = (s: State) => gears(s).contact >= 1;
    const shownRow: Check = () => row(shown, 'ratio') === '2,00' && row(defaults, 'ratio') === '2,00';
    const live = (s: State, id: string, expected: number, digits: number) => near(solve(s)[id] as number, expected, digits);
    const angle: Check = (s) => live(s, 'angle', gears(s).angle, 1e-6) && gears(s).angle > 0 && gears(s).angle < 45;
    const mean: Check = (s) => live(s, 'contactRatio', gears(s).contact - 0.005, 0.005 + 1e-9);
    const ratio: Check = (s) => (meshing(s) ? near(solve(s).ratio as number, gears(s).b2 / gears(s).b1) && near(gears(s).b2 / gears(s).b1, s.z2 / s.z1) : Number.isNaN(solve(s).ratio as number));
    const gap: Check = (s) => solve(s).gapped === !meshing(s);
    const halves: Check = (s) => near(gears({ ...s, z1: s.z1 / 2 }).b2 / gears({ ...s, z1: s.z1 / 2 }).b1, (2 * s.z2) / s.z1);
    const base: Check = (s) => near(solve(s).base1 as number, gears(s).b1) && near((solve(s).base1 as number) / (solve(s).base2 as number), s.z1 / s.z2);
    const wider: Check = (s) => {
      const [a, b] = [gears(s), gears({ ...s, shift: s.shift + 0.2 })];
      return b.angle > a.angle && b.way < a.way && b.contact < a.contact;
    };
    const table: ReadonlyArray<[string, Check]> = [
      ['İki daireye sarılıp aralarında gerilmiş bir ip düşün: dişlilerin dişleri hep o ipin üstünde değer.', always],
      ['Diş bunu hangi biçimiyle başarır?', always],
      ['20 dişli küçük çark, 40 dişli büyük çarkı döndürüyor.', () => defaults.z1 === 20 && defaults.z2 === 40],
      ['Montajda miller 2 mm fazla uzak takıldı; dişler kesintisiz kavrıyor.', () => meshing(shown)],
      ['Çevrim oranı (küçüğün devri bölü büyüğün devri) ne olur?', always],
      ["Çevrim oranı 2,00'de kalır.", shownRow],
      ["Büyüyen kavrama açısıdır: 20,0°'den 22,4°'ye çıkar.", shownRow],
      ["Küçülen kavrama oranıdır: 1,16'ya iner.", shownRow],
      ["Çevrim oranı 2,00'de kalır, çünkü temel daireler değişmedi: ip daha eğik gerildi.", shownRow],
      ['Kavrama açısı 22,4° oldu.', shownRow],
      ['Yeni hat da dönerken yerinden oynamaz.', always],
      ['Temel daireye sarılı bir ipi gergin tutarak çöz: ucu evolvent denen eğriyi çizer.', always],
      ['Dişin yan yüzü bu eğridir, daire yayı değildir.', always],
      ['İpin öbür ucunu ikinci dişlinin temel dairesine sar.', always],
      ['İpteki bir düğüm, dönen her çarkın üstünde birer evolvent çizer; iki eğri hep o düğümde değer.', always],
      ['Bu yüzden dişlerin değdiği nokta, iki temel dairenin ortak teğeti olan kavrama hattında ilerler.', always],
      ['Dişler birbirini de bu hat boyunca iter.', always],
      ['Hattın çarklara teğet yönle yaptığı açı kavrama açısıdır (şu an {angle}).', angle],
      ['İtişin teğet parçası çarkı döndürür; kalanı iki mili birbirinden uzağa iter.', angle],
      ['İp iki temel daireden aynı hızla geçer.', ratio],
      ['Bu yüzden çevrim oranı temel daire yarıçaplarının oranıdır; diş sayılarının oranı da aynıdır.', ratio],
      ['Düğümlerin aralığı temel hatvedir: komşu iki dişin hat üstündeki uzaklığı.', (s) => near(solve(s).basePitch as number, gears(s).pitch)],
      ['Kavrama oranı (şu an {contactRatio}), aynı anda değen çift sayısının ortalamasıdır.', mean],
      ["1'in altına inerse bir çift, sonraki değmeden ayrılır ve dişler arada boşta kalır.", gap],
      ['Sırayla: açısal hızlar, temel daire yarıçapları, diş sayıları.', always],
      ["Kavrama oranı 1'in altına inmedikçe geçerlidir.", ratio],
      ['Değme yolu, hattın dişlerin değdiği parçasıdır; bölen temel hatvedir.', mean],
      ['Dişler, iki temel daireye gerilmiş ipin üstünde değer; birbirini de bu doğru boyunca iter.', always],
      ['Çevrim oranı diş sayılarının oranıdır: küçük çarkın diş sayısı yarıya inerse oran iki katına çıkar.', halves],
      ["20 ve 40 dişli, 20° takımla kesilmiş çiftte kavrama oranı 1,63'tür: çoğu zaman iki çift birden değer.", () => down(gears(defaults).contact) === '1,63' && gears(defaults).contact - 1 > 0.5],
      ['Evolvent dişler neden hep aynı doğru üstünde değer?', always],
      ['İpi kullanarak kendi kelimelerinle yaz.', always],
      ['Çevrim oranını en az 2,10 yap; dişler kesintisiz kavrasın.', always],
      ['i ≥ 2,10', always],
      ['Oran, temel dairelerin oranıdır; onları diş sayıları büyütür.', base],
      ['Temel daire diş sayısıyla orantılıdır.', base],
      ['Oranı değiştirmek için dişlinin kendisini değiştirdin.', (s) => !holds(s, ratioTask) || s.z1 !== defaults.z1 || s.z2 !== defaults.z2],
      ['20° takımla kavrama açısını en az 21,5° yap; kavrama oranı en az 1,20 kalsın.', always],
      ['α′ ≥ 21,5°; ε ≥ 1,20', always],
      ['Milleri ayırdıkça açı büyür, değme yolu kısalır; arada bir yer ara.', wider],
      ['Miller ayrılınca hat eğilir, dişler daha kısa yol boyunca değer.', wider],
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
    const active = [...checks].filter(([, check]) => check !== always);
    const wrong: string[] = [];
    for (const state of states) for (const [sentence, check] of active) if (!check(state)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: 'shift' | 'z1' | 'z2', start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    for (const start of [defaults, shown]) {
      expect(along('z1', start, ratioTask)).toEqual([18, 19]);
      expect(along('z2', start, ratioTask)).toEqual([42, 43, 44, 45]);
      expect(along('shift', start, ratioTask)).toEqual([]);
      expect(along('shift', start, balanceTask)).toEqual([1.2, 1.4, 1.6, 1.8]);
      // Tek dokunuş (takım seçimi) ikinci görevi bitirmez.
      for (const challenge of config.challenges) expect(holds({ ...start, alpha: '25' }, challenge)).toBe(false);
    }
    // İkinci görevin her diş sayısıyla bir çözümü vardır.
    const unsolved = grid('z1').flatMap((z1) => grid('z2').map((z2): State => ({ ...defaults, z1, z2 }))).filter((start) => along('shift', start, balanceTask).length < 3);
    expect(unsolved).toEqual([]);
    const number = (params: State, id: string) => Number(row(params, id).replace(',', '.').replace('°', ''));
    const mismatched = states.filter(
      (s) => holds(s, ratioTask) !== number(s, 'ratio') >= 2.1 || holds(s, balanceTask) !== (s.alpha === '20' && number(s, 'angle') >= 21.5 && number(s, 'contactRatio') >= 1.2),
    );
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar elle; hepsi kesintisiz kavrar, hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['ip', { view: 'rope' }],
      ['anma', { shift: 0, z1: 20, z2: 40, view: 'teeth', alpha: '20' }],
      ['sinir', { shift: 2.6, z1: 20, z2: 40, view: 'teeth', alpha: '20' }],
      ['dik', { shift: 0, z1: 20, z2: 40, view: 'teeth', alpha: '25' }],
    ]);
    const [, nominal, edge, steep] = config.presets.map((preset) => ({ text: squash(preset.description!), g: gears({ ...defaults, ...preset.values } as State) })) as [never, { text: string; g: ReturnType<typeof gears> }, { text: string; g: ReturnType<typeof gears> }, { text: string; g: ReturnType<typeof gears> }];
    expect(nominal.text).toBe(`Eksen aralığı ${comma(nominal.g.center, 1)} mm: kavrama açısı ${comma(nominal.g.angle, 1)}°, kavrama oranı ${down(nominal.g.contact)}.`);
    expect(edge.text).toBe(`Miller 2,6 mm fazla uzak: kavrama oranı ${down(edge.g.contact)}. Örtüşme bitmek üzere.`);
    expect(steep.text).toBe(`Diş 25° takımla kesilmiş: kavrama açısı ${comma(steep.g.angle, 1)}°, kavrama oranı ${down(steep.g.contact)}.`);
    for (const { g } of [nominal, edge, steep]) expect(g.contact).toBeGreaterThanOrEqual(1);
    const solved = config.presets.flatMap((preset) =>
      states.flatMap((state) => {
        const after = sim.normalize(preset.values, { ...state });
        return config.challenges.filter((c) => !holds(state, c) && holds(after, c)).map((c) => `${preset.id} ${c.id} ${JSON.stringify(state)}`);
      }),
    );
    expect(solved.slice(0, 5)).toEqual([]);
  });

  it('quiz: doğru seçenekler elle hesapla; uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [force, share, slow] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    const [tangent, radial] = [Math.round(1000 * Math.cos(20 * RAD)), Math.round(1000 * Math.sin(20 * RAD))];
    expect(force.ask).toContain('Kavrama açısı 20° olan bir çiftte dişler birbirini 1000 N ile itiyor.');
    expect(force.right).toBe(`${tangent} N`);
    expect(force.labels).toEqual(['1000 N', `${tangent} N`, `${radial} N`]);
    expect(force.why).toBe(`Teğet parça 1000 N × cos 20° = ${tangent} N'dur. Kalan dik parça, 1000 N × sin 20° = ${radial} N, milleri birbirinden uzağa iter ve yataklara biner.`);
    // Ortalama 1 + p: iki çiftin değdiği pay p.
    const two = Math.round((1.4 - 1) * 100);
    expect(share.ask).toContain('Kavrama oranı 1,40 olan bir çift');
    expect(share.right).toBe(`Yüzde ${two}'ında`);
    expect(share.labels).toContain('Hiçbirinde');
    expect(share.why).toContain(`Sürenin yüzde ${two}'ında 2, yüzde ${100 - two}'ında 1 olunca ortalama 1,40 çıkar.`);
    // Oran sabitken çıkış, girişle aynı oranda yavaşlar.
    expect(slow.ask).toContain('yüzde 2 yavaş dönüyor');
    expect(slow.right).toBe('Motor yüzde 2 yavaş dönüyor');
    expect(slow.labels).toContain('Miller uzaklaştı, oran büyüdü');
    expect(slow.why).toContain('Oranı temel daireler belirler; aşınan yatak onları değiştirmez.');
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.misconception?.id)).toEqual(concept.data.misconceptions.map((entry) => entry.id));
  });

  it('çözümlü örnek, "Sıra sende", yanılgı kartı ve alt kesme sayısı elle hesapla tutar', () => {
    const { worked, breaks } = concept.data;
    const g = gears({ shift: 1, z1: 18, z2: 54, alpha: 20 }, 3);
    expect(squash(worked.intro)).toBe('Modülü 3 mm olan düz dişlilerde 18 ve 54 diş var; takımın kavrama açısı 20°. Bölüm dairelerinin yarıçapları 27 mm ve 81 mm, anma eksen aralığı 108 mm. Miller 109 mm aralıkla takılmış.');
    expect(g.center).toBe(109);
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `27 mm × cos 20° = ${comma(g.b1, 2)} mm; 81 mm × cos 20° = ${comma(g.b2, 2)} mm`,
      `i = ${comma(g.b2, 2)} mm / ${comma(g.b1, 2)} mm = 54/18 = 3,00`,
      `${comma(g.b1 + g.b2, 2)} mm / 109 mm = ${comma(Math.cos(g.angle * RAD), 4)}; α′ = ${comma(g.angle, 1)}°`,
      `Baş daireleri 30 mm ve 84 mm: ${comma(g.reach1, 2)} mm + ${comma(g.reach2, 2)} mm − ${comma(g.reach1 + g.reach2 - g.way, 2)} mm = ${comma(g.way, 2)} mm`,
      `Temel hatve = π × 3 mm × cos 20° = ${comma(g.pitch, 2)} mm; ε = ${comma(g.way, 2)} mm / ${comma(g.pitch, 2)} mm = ${comma(g.contact, 2)}. Çift hâlâ kesintisiz kavrar.`,
    ]);
    // "Sıra sende": 4 × 18/2 + 4 × 45/2 = 36 + 90 = 126 mm; miller 1,6 mm uzak. Kapının 2 mm'si değildir: 22,4° kopyalanınca tutardı.
    expect(squash(worked.faded.prompt)).toContain('18 ve 45 dişli bir çift, 20° takımla kesilmiş. Anma eksen aralığı 126 mm; miller 127,6 mm aralıkla takılmış.');
    expect(worked.faded.given).toEqual({ shift: 1.6, z1: 18, z2: 45, view: 'teeth', alpha: '20' });
    const given = solve(worked.faded.given);
    expect([given.ratio, given.center]).toEqual([expect.closeTo(2.5, 12), expect.closeTo(127.6, 9)]);
    const cosine = (126 * Math.cos(20 * RAD)) / 127.6;
    expect(given.angle).toBeCloseTo(Math.acos(cosine) / RAD, 9);
    // Dar pay, kosinüsü ipucunun istediği gibi üç ondalıkla yazanı kabul eder; iki ondalıkla (0,93) yazan da elenmez.
    // Kapının ve çözümlü örneğin açısı payın dışındadır.
    const [, field] = worked.faded.fields;
    expect(squash(field!.hint)).toBe("Temel dairelerin toplamı 126 mm × cos 20°'dir; onu 127,6 mm'ye böl. Kosinüsü en az üç ondalıkla yaz.");
    const off = (digits: number) => Math.abs(Math.acos(Number(cosine.toFixed(digits))) / RAD / Number(given.angle) - 1);
    expect(off(3)).toBeLessThan(field!.tolerance);
    expect(off(2)).toBeLessThan(field!.tolerance);
    for (const copied of [gears(shown).angle, g.angle]) expect(Math.abs(Number(comma(copied, 1).replace(',', '.')) / Number(given.angle) - 1)).toBeGreaterThan(field!.tolerance);
    const pairCard = concept.misconceptions.find(({ id }) => id === 'one-tooth-pair-at-a-time')!;
    expect(stringsIn(pairCard.data).map(({ text }) => squash(text)).join(' ')).toContain(`Kavrama oranı 1,6 olan çiftte sürenin yüzde ${Math.round((1.6 - 1) * 100)}'ında iki çift`);
    expect(squash(breaks[0]!.why)).toContain(`yaklaşık ${Math.round(2 / Math.sin(20 * RAD) ** 2)} dişin altında`);
  });
});
