import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/fourbar/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';

/**
 * Dört Çubuk sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz ve çözümlü örneğin
 * sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir. Bütün sayfaların ortak kuralları
 * `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.theory-of-machines.planar-mechanisms.four-bar-grashof')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d“])/u).filter(Boolean);

interface State { a: number; b: number; c: number; d: number }
const DEG = 180 / Math.PI;
const EPS = 1e-9;
/** Fiziğin bağımsız karşılığı: dönebilirlik Grashof'tan değil, köşegenin iki uç değerinden */
const turns = (crank: number, x: number, y: number, ground: number) => crank + ground <= x + y + EPS && Math.abs(crank - ground) >= Math.abs(x - y) - EPS;
function bars({ a, b, c, d }: State) {
  const [s, p, q, l] = [a, b, c, d].sort((x, y) => x - y) as [number, number, number, number];
  const input = turns(a, b, c, d);
  const output = turns(c, b, a, d);
  /** Biyel girişe ve çıkışa göre döner mi */
  const coupler = turns(b, c, d, a) || turns(b, a, d, c);
  const acute = (e: number) => {
    const angle = Math.acos(Math.max(-1, Math.min(1, (b * b + c * c - e * e) / (2 * b * c)))) * DEG;
    return Math.min(angle, 180 - angle);
  };
  const [near, far] = [acute(Math.abs(a - d)), acute(a + d)];
  return { s, l, extremes: s + l, middles: p + q, equal: Math.abs(s + l - p - q) < EPS, input, output, coupler, near, far, worst: input ? Math.min(near, far) : 0 };
}

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
type Id = keyof State;
const grid = (id: Id): number[] => {
  if (!controls.includes(id)) return [defaults[id]];
  const { min, max, step } = sim.range(id, { ...defaults });
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
};
/** Biyel "Gelişmiş" altındadır; cümleler onun beş boyunda, öbür üçünün bütün boylarında sınanır. */
const COUPLERS = controls.includes('b') ? [3, 4.2, 6, 6.8, 7.6] : [defaults.b];
const states: State[] = COUPLERS.flatMap((b) => grid('a').flatMap((a) => grid('c').flatMap((c) => grid('d').map((d): State => ({ a, b, c, d })))));
const solve = (params: SimParams | State) => sim.solve({ ...params });
const row = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((entry) => entry.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [pedalTask, angleTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Dört Çubuk Mekanizması ve Grashof Koşulu', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: çıkış kısalınca giriş tam dönemez, ikisi de salınır', () => {
    expect([defaults, shown]).toEqual([{ a: 3, b: 6, c: 5, d: 7 }, { a: 3, b: 6, c: 3, d: 7 }]);
    expect(squash(concept.data.predict.prompt)).toBe(
      "Giriş 3 cm, biyel 6 cm, çıkış 5 cm, sabit çubuk 7 cm: motor girişi tam tur döndürüyor. Yalnızca çıkış çubuğunu 3 cm'ye kısaltıyoruz. Giriş çubuğu ne yapar?",
    );
    expect([bars(defaults).input, solve(defaults).inputSweep]).toEqual([true, 360]);
    const [q, hand] = [solve(shown), bars(shown)];
    expect([q.inputSweep === 360, q.outputSweep === 360]).toEqual([hand.input, hand.output]);
    const right = hand.input ? (hand.output ? 'ikisi' : 'doner') : 'salinir';
    const { options } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    expect(options.map(({ id, label }) => [id, label])).toEqual([
      ['doner', 'Yine tam döner'],
      ['salinir', 'Tam dönemez, salınır'],
      ['ikisi', 'Döner, çıkış da onunla döner'],
    ]);
    // Köşegen en çok b + c = 9 cm olabilir; giriş ve çıkış 3'er cm, iki yay eşittir.
    const swing = Math.round(2 * Math.acos((3 ** 2 + 7 ** 2 - 9 ** 2) / (2 * 3 * 7)) * DEG);
    expect([Math.round(q.inputSweep as number), Math.round(q.outputSweep as number)]).toEqual([swing, swing]);
    const sums = `en kısa ile en uzun ${comma(hand.extremes, 1)} cm, öbür ikisi artık ${comma(hand.middles, 1)} cm`;
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      doner: `Dönemez: ${sums}. Giriş ${swing}°'lik yayda kalır.`,
      salinir: `E${sums.slice(1)}. Giriş ${swing}°'lik yayda kalır.`,
      ikisi: `İkisi de ${swing}°'lik yayda kalır: ${sums}.`,
    });
    // Girişin sınırda geri dönmesi uzunlukların sonucu değildir; sayfa onu varsayım olarak yazar, kart da onunla çelişmez.
    expect(concept.data.assumptions.map(squash)).toContainEqual(expect.stringMatching(/^Salınan girişi, sınırda yön değiştiren bir motorun sürdüğü .* varsayılır/u));
    const driven = concept.misconceptions.find(({ id }) => id === 'driven-link-always-turns')!;
    expect(stringsIn(driven.data).map(({ text }) => squash(text)).join(' ')).toContain('hep aynı yöne dönen bir motor bağlanırsa çubuk sınıra dayanır');
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((formula) => !formula.depth).map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/kısal|çıkış\p{L}* çubuğu\p{L}* kısa|giriş çubuğu (?:salın|dönemez)/iu);
    // Canlı değerler kapının sorusunda yazan boy ile kapıdaki değişiklikte aynı kalan toplamdır (10,0 cm).
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['c', 'extremes']);
    expect(row(defaults, 'extremes')).toBe(row(shown, 'extremes'));
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['driven-link-always-turns']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/salın|kısal/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(5 * 29 * 24 * 24);
    type Hand = ReturnType<typeof bars>;
    type Check = (s: State, g: Hand, q: ReturnType<typeof solve>) => boolean;
    /** Tanım, soru ya da geometri: `tests/unit/fourbar.test.ts` sınar. */
    const always: Check = () => true;
    const met = (g: Hand) => g.extremes <= g.middles + EPS;
    const some = (g: Hand) => g.input || g.output || g.coupler;
    const gate: Check = () => row(shown, 'extremes') === '10,0 cm' && row(shown, 'middles') === '9,0 cm' && row(shown, 'inputSweep') === '246°' && row(shown, 'outputSweep') === '246°';
    /** Koşul sağlanınca en kısa çubuk komşularına göre döner; sağlanmayınca hiçbiri dönmez. */
    const grashof: Check = (s, g) => {
      if (!met(g)) return !some(g);
      if (g.equal) return some(g);
      if (s.d === g.s) return turns(s.a, s.b, s.c, s.d) && turns(s.c, s.b, s.a, s.d);
      if (s.a === g.s) return turns(s.a, s.b, s.c, s.d) && turns(s.a, s.d, s.c, s.b);
      if (s.b === g.s) return turns(s.b, s.c, s.d, s.a) && turns(s.b, s.a, s.d, s.c);
      return turns(s.c, s.b, s.a, s.d) && turns(s.c, s.d, s.a, s.b);
    };
    const kinds: Check = (s, g) => {
      if (!met(g) || g.equal) return true;
      const want = s.d === g.s ? 'Çift krank' : s.b === g.s ? 'Çift sarkaç' : 'Krank-sarkaç';
      const seen = g.input && g.output ? 'Çift krank' : g.input || g.output ? 'Krank-sarkaç' : 'Çift sarkaç';
      return want === seen && row(s, 'kind') === want;
    };
    /** Salınan girişin sınırında köşegen b + c ya da |b − c| olur: biyel ile çıkış düz. */
    const dead: Check = (s, g, q) => g.input || (q.transmission === 0 && (s.a + s.d > s.b + s.c || Math.abs(s.a - s.d) < Math.abs(s.b - s.c)));
    const sum: Check = (_, g, q) => Math.abs((q.extremes as number) - g.extremes) < EPS;
    const crank: Check = (_, g, q) => (q.inputSweep === 360) === g.input && (q.outputSweep === 360) === g.output;
    /** Tam dönen, sabit çubuktan kısa giriş kısalınca köşegenin gezdiği aralık daralır, en küçük açı düşmez. */
    const steadier: Check = (s, g) => s.a >= s.d || !g.input || bars({ ...s, a: s.a - 0.2 }).worst >= g.worst - EPS;
    const pedal: Check = (s, g) => !holds(s, pedalTask) || (g.output && !g.input && s.c === g.s);
    const angled: Check = (s, g) => {
      if (!holds(s, angleTask)) return true;
      if (s.d === g.s) return bars({ ...s, d: s.d - 0.2 }).worst >= g.worst - EPS;
      const less = { ...s, a: s.a - 0.2 };
      return s.a === g.s && bars(less).worst >= g.worst - EPS && (sim.solve({ ...less }).outputSweep as number) < (solve(s).outputSweep as number);
    };
    const table: ReadonlyArray<[string, Check]> = [
      ['Silecek motoru hiç yön değiştirmez, silecek ise bir gider bir gelir.', always],
      ['Arada yalnızca dört çubuk var.', always],
      ['Hangi çubuk tam tur atabilir?', always],
      ['Giriş 3 cm, biyel 6 cm, çıkış 5 cm, sabit çubuk 7 cm: motor girişi tam tur döndürüyor.', () => bars(defaults).input],
      ["Yalnızca çıkış çubuğunu 3 cm'ye kısaltıyoruz.", () => shown.c === 3],
      ['Giriş çubuğu ne yapar?', always],
      ['Dönemez: en kısa ile en uzun 10,0 cm, öbür ikisi artık 9,0 cm.', gate],
      ["Giriş 246°'lik yayda kalır.", gate],
      ['En kısa ile en uzun 10,0 cm, öbür ikisi artık 9,0 cm.', gate],
      ["İkisi de 246°'lik yayda kalır: en kısa ile en uzun 10,0 cm, öbür ikisi artık 9,0 cm.", gate],
      ['Dört çubuğu dört mafsalla halka yap, birini gövdeye bağla: bu sabit uzuvdur.', always],
      ['Motor giriş çubuğunu, o da biyel aracılığıyla çıkış çubuğunu (şu an {c}) sürer.', (s, _, q) => q.c === s.c],
      ["Kurulmuş zincirde tek bir açı bütün çubukların yerini belirler: serbestlik derecesi 1'dir.", () => 3 * (4 - 1) - 2 * 4 === 1],
      ['Gövdeye göre tam tur atan çubuğa krank, iki sınır arasında gidip gelene sarkaç denir.', crank],
      ['Tam tur için zincir hem en gergin hem en katlı konumundan geçebilmelidir.', crank],
      ['Bu iki şart Grashof koşulunu verir: en kısa ile en uzun çubuğun toplamı (şu an {extremes}) öbür ikisinin toplamını geçmiyorsa en kısa çubuk komşularına göre tam dönebilir.', (s, g, q) => grashof(s, g, q) && sum(s, g, q)],
      ['Geçiyorsa hiçbir çubuk tam dönemez: üçlü sarkaç.', (s, g, q) => grashof(s, g, q) && (met(g) || row(s, 'kind') === 'Üçlü sarkaç')],
      ['Koşul eşitliksiz sağlanınca türü, hangi çubuğun sabit olduğu belirler.', kinds],
      ['En kısanın komşusu sabitse krank-sarkaç, kendisi sabitse çift krank, karşısı sabitse çift sarkaç olur.', kinds],
      ['Biyel, çıkışı kendi doğrultusunda iter.', always],
      ['Aralarındaki dar açı aktarma açısıdır: 90° iken itişin tamamı çıkışı döndürür, açı küçüldükçe döndüren parça azalır.', () => Math.sin(Math.PI / 2) === 1],
      ['Biyel ile çıkış aynı doğruya gelince hiçbir parça döndürmez: ölü konum.', () => Math.sin(0) === 0],
      ['Salınan giriş, sınırlarında hep oradadır.', dead],
      ['s en kısa, l en uzun çubuktur; p ile q öbür ikisi.', sum],
      ['Eşitlikte zincir düz dizilir, oradan iki yoldan birine sapabilir.', (_, g, q) => q.changePoint === g.equal],
      ['Teraziyi düşün: en kısa ile en uzun öbür ikisinden ağır basarsa hiçbir çubuk tam tur atamaz.', grashof],
      ['Koşul eşitliksiz sağlanınca türü sabit çubuk belirler: en kısanın komşusu, kendisi ya da karşısı.', kinds],
      ["Aktarma açısı en iyi 90°'dir; tasarımda 40°'nin altı istenmez.", always],
      ['Aynı dört çubuktan neden farklı mekanizmalar çıkar?', always],
      ['Kendi kelimelerinle yaz.', always],
      ['Giriş çubuğu salınsın, çıkış çubuğu tam dönsün.', (s, g) => holds(s, pedalTask) === (!g.input && g.output && !g.equal)],
      ['giriş salınır, çıkış döner', always],
      ['En kısa çubuk çıkışta olmalı.', pedal],
      ['Sonra başka bir çubukla teraziyi öbür ikisinin yanına yatır.', always],
      ['Krank bu kez çıkışta.', pedal],
      ['Motoru bağlamak girişi krank yapmaz; en kısa çubuğun yeri belirler.', pedal],
      ['Aktarma açısı bütün turda en az 45° kalsın.', always],
      ['μ ≥ 45°', always],
      ['Giriş tam dönmeli ve kısa olmalı: krank kısaldıkça açı tur boyunca daha az değişir.', (s, g, q) => steadier(s, g, q) && (!holds(s, angleTask) || g.input)],
      ["En kısa çubuk kısaldıkça açı 90°'den az sapar.", angled],
      ['Bedeli: krank-sarkaçta çıkış daha dar bir yayda salınır.', angled],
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
    const once = new Set([always, gate]);
    expect(gate(shown, bars(shown), solve(shown))).toBe(true);
    // Aynı denetim birkaç cümlede geçer; her durumda bir kez koşar.
    const active = new Map([...checks].filter(([, check]) => !once.has(check)).map(([sentence, check]) => [check, sentence]));
    const wrong: string[] = [];
    for (const state of states) {
      const [hand, q] = [bars(state), solve(state)];
      for (const [check, sentence] of active) if (!check(state, hand, q)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  }, 60_000);

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: Id, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    // Gösteri sonunda kısa çubuk zaten çıkıştadır: girişi uzatmak yeter.
    expect(along('a', shown, pedalTask)).toEqual(grid('a').filter((a) => a >= 4.2));
    expect(along('a', defaults, pedalTask)).toEqual(grid('a').filter((a) => a >= 6.2));
    expect(along('a', defaults, angleTask)).toEqual([2, 2.2, 2.4, 2.6]);
    expect(along('a', { ...shown, c: 4.4 }, angleTask).length).toBeGreaterThanOrEqual(3);
    for (const start of [defaults, shown]) for (const id of ['b', 'd'] as const) for (const c of [pedalTask, angleTask]) expect(along(id, start, c)).toEqual([]);
    const number = (s: State) => Number(row(s, 'transmission').replace(',', '.').replace('°', ''));
    const mismatched = states.filter(
      (s) => holds(s, angleTask) !== number(s) >= 45 || holds(s, pedalTask) !== (row(s, 'kind') === 'Krank-sarkaç' && row(s, 'inputSweep') !== '360°' && row(s, 'outputSweep') === '360°'),
    );
    expect(mismatched.slice(0, 5)).toEqual([]);
  }, 60_000);

  it('hazır ayarlar: ilk üçü aynı halkanın başka çubuğu sabit hâli; sayılar elle, hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['krank', { a: 3, b: 6, c: 5, d: 7 }],
      ['cift-krank', { a: 6, b: 5, c: 7, d: 3 }],
      ['cift-sarkac', { a: 7, b: 3, c: 6, d: 5 }],
      ['uclu', { a: 4, b: 5, c: 6, d: 7.6 }],
    ]);
    const rings = config.presets.slice(0, 3).map(({ values }) => {
      const v = values as unknown as State;
      const ring = [v.a, v.b, v.c, v.d];
      const turned = [...ring.slice(ring.indexOf(3)), ...ring.slice(0, ring.indexOf(3))];
      // Halka iki yönde de okunabilir.
      return turned[1] === 6 ? turned : [turned[0], ...turned.slice(1).reverse()];
    });
    for (const ring of rings) expect(ring).toEqual([3, 6, 5, 7]);
    const swing = (r: number, x: number, y: number, g: number) => {
      const at = (e: number) => Math.acos((r * r + g * g - e * e) / (2 * r * g)) * DEG;
      return Math.round(at(x + y) - at(x - y));
    };
    const text = config.presets.map((preset) => [squash(preset.label), squash(preset.description!)]);
    /** Fikri düğmenin adı taşır (açıklama dokunmatik ekranda görünmez): üçünde de aynı dört boy, sabitlenen başka. */
    const bond = (index: number) => `${rings[index]!.join('-')}, sabit ${(config.presets[index]!.values as unknown as State).d}`;
    expect(text).toEqual([
      [`${bond(0)}: krank-\u2060sarkaç`, `3,0 cm'lik en kısanın komşusu sabit: giriş tam döner, çıkış ${swing(5, 6, 3, 7)}° salınır.`],
      [`${bond(1)}: çift krank`, 'Aynı dört çubuk, en kısası sabit: giriş de çıkış da tam döner.'],
      [`${bond(2)}: çift sarkaç`, `Aynı dört çubuk, 3,0 cm'lik en kısanın karşısı sabit: giriş ${swing(7, 3, 6, 5)}°, çıkış ${swing(6, 3, 7, 5)}° salınır.`],
      ['Üçlü sarkaç', `En kısa ile en uzun ${comma(4 + 7.6, 1)} cm, öbür ikisi ${comma(5 + 6, 1)} cm: hiçbir çubuk tam dönemez.`],
    ]);
    for (const preset of config.presets) {
      const values = preset.values as unknown as State;
      const kind = row(values, 'kind');
      // Adın içindeki sözcük birleştirici (U+2060) yalnızca satır bölünmesini engeller; ad modelin yazdığıdır.
      expect(preset.label.replace('\u2060', '').toLocaleLowerCase('tr')).toContain(kind.toLocaleLowerCase('tr'));
      // Dört boyu da verir: başlangıç durumu sonucu değiştirmez. Değişim noktasında değildir.
      expect(Object.keys(values).sort()).toEqual(['a', 'b', 'c', 'd']);
      expect(bars(values).equal).toBe(false);
      for (const challenge of config.challenges) expect(holds(values, challenge)).toBe(false);
    }
    const kinds = config.presets.map((preset) => {
      const hand = bars(preset.values as unknown as State);
      return [hand.input, hand.output, hand.coupler];
    });
    expect(kinds).toEqual([[true, false, true], [true, true, false], [false, false, true], [false, false, false]].map((want, i) => [want[0], want[1], kinds[i]![2]]));
    expect([kinds[2]![2], kinds[3]![2]]).toEqual([true, false]);
  });

  it('quiz: doğru seçenekler elle hesapla; yerleri farklı, uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [ring, stuck, push] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'b', 'a']);
    // Halka 40, 80, 70, 90: önce 40 sabit, sonra karşısındaki 70.
    expect(ring.ask).toContain('Halkadaki çubuklar sırayla 40, 80, 70 ve 90 mm.');
    const [before, after] = [bars({ a: 80, b: 70, c: 90, d: 40 }), bars({ a: 90, b: 40, c: 80, d: 70 })];
    expect([before.input, before.output]).toEqual([true, true]);
    expect(ring.right).toBe(after.input || after.output ? '' : 'İkisi de salınır');
    expect(after.coupler).toBe(true);
    expect(ring.labels).toEqual(['Yine ikisi de tam döner', 'Biri tam döner, öbürü salınır', 'İkisi de salınır']);
    expect(ring.why).toContain(`Koşul yine sağlanıyor: ${after.extremes} mm, öbür ikisi ${after.middles} mm.`);
    expect(stuck.ask).toContain("Sabit çubuk 100 mm. Motor 50 mm'lik girişe bağlı; öbür çubuklar 60 mm ve 70 mm.");
    for (const [b, c] of [[60, 70], [70, 60]] as const) {
      const now = bars({ a: 50, b, c, d: 100 });
      expect([now.input, now.output, now.coupler]).toEqual([false, false, false]);
      expect(bars({ a: 50, b, c, d: 75 })).toMatchObject({ input: true, extremes: 125, middles: 130 });
    }
    expect(stuck.labels).toEqual(['Daha güçlü bir motor takmak', 'Sabit çubuğu 75 mm yapmak', "Motoru 70 mm'lik çubuğa bağlamak"]);
    expect(stuck.right).toBe('Sabit çubuğu 75 mm yapmak');
    expect(stuck.why).toContain('En kısa ile en uzun 150 mm, öbür ikisi 130 mm');
    expect(stuck.why).toContain("toplam 125 mm'ye iner");
    const [wide, narrow] = [Math.sin(80 / DEG), Math.sin(15 / DEG)];
    expect(push.ask).toContain('Aktarma açısı birinde 80°, öbüründe 15°.');
    expect(push.labels).toEqual(["80°'lik konumda", "15°'lik konumda", 'İkisinde aynıdır']);
    expect(push.right).toBe(wide > narrow ? "80°'lik konumda" : "15°'lik konumda");
    expect(push.why).toContain(`sin 80° = ${comma(wide, 2)}, sin 15° = ${comma(narrow, 2)}. İlk konumda döndürme yaklaşık ${comma(wide / narrow, 1)} kat büyüktür`);
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek, "Sıra sende" ve yanılgı kartının sayıları elle hesapla tutar', () => {
    const { worked, formulas } = concept.data;
    const [a, b, c, d] = [40, 100, 80, 110];
    const cos = (e: number) => (b * b + c * c - e * e) / (2 * b * c);
    const angle = (e: number) => Math.acos(cos(e)) * DEG;
    const signed = (value: number, digits: number) => comma(value, digits).replace('-', '−');
    expect(squash(worked.intro)).toContain(`giriş ${a} mm, biyel ${b} mm, çıkış ${c} mm, sabit çubuk ${d} mm`);
    const hand = bars({ a, b, c, d });
    expect([hand.input, hand.output]).toEqual([true, false]);
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `40 mm + 110 mm = ${hand.extremes} mm; 80 mm + 100 mm = ${hand.middles} mm. Koşul sağlanır.`,
      'En kısa çubuk giriş, komşusu sabit: krank-sarkaç. Motor krankı tam döndürür, elek salınır.',
      `e = 110 mm − 40 mm = ${d - a} mm: cos μ = (10000 + 6400 − ${(d - a) ** 2})/16000 = ${comma(cos(d - a), 3)}; μ = ${comma(angle(d - a), 1)}°`,
      `e = 110 mm + 40 mm = ${d + a} mm: cos μ = (10000 + 6400 − ${(d + a) ** 2})/16000 = ${signed(cos(d + a), 3)}; μ = ${comma(angle(d + a), 1)}°, dar açısı ${comma(180 - angle(d + a), 1)}°`,
      `En küçük aktarma açısı ${comma(hand.worst, 1)}°: alışılmış 40° sınırının üstünde.`,
    ]);
    expect(hand.worst).toBeGreaterThan(40);
    expect(squash(worked.faded.prompt)).toContain('Giriş 2 cm, biyel 6 cm, çıkış 6 cm, sabit çubuk 7 cm.');
    expect(worked.faded.given).toEqual({ a: 2, b: 6, c: 6, d: 7 });
    const given = bars({ a: 2, b: 6, c: 6, d: 7 });
    expect([given.extremes, given.middles]).toEqual([9, 12]);
    expect(squash(worked.faded.fields[0]!.hint)).toContain(`${given.middles} cm ile karşılaştır`);
    expect(solve(worked.faded.given).transmission).toBeCloseTo(given.worst, 9);
    expect(given.worst).toBe(given.near);
    // En kısa köşegen 7 − 2 = 5 cm; 5-6-6 üçgeni ikizkenardır, dik değildir: μ = 49,2°.
    expect(squash(worked.faded.fields[1]!.hint)).toContain("En kısa köşegen 7 cm − 2 cm = 5 cm'dir;");
    expect(comma(given.worst, 1)).toBe(comma(2 * Math.asin(2.5 / 6) * DEG, 1));
    expect(formulas.find(({ id }) => id === 'serbestlik')!.latex.endsWith(`= ${3 * (4 - 1) - 2 * 4}`)).toBe(true);
    const push = concept.misconceptions.find(({ id }) => id === 'linkage-pushes-equally-everywhere')!;
    expect(Math.sin(30 / DEG)).toBeCloseTo(0.5, 12);
    expect(stringsIn(push.data).map(({ text }) => squash(text)).join(' ')).toContain("90°'de tamamı, 30°'de yarısı, ölü konumda hiçbiri");
  });
});
