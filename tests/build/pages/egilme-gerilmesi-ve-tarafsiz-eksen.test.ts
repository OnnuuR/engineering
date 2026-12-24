import { describe, expect, it } from 'vitest';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, comma, conceptOf, gridOf, quantityOf, simOf, squash } from '../support/page';

/**
 * Eğilme Gerilmesi ve Tarafsız Eksen sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar,
 * quiz ve çözümlü örnek, ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const EGILME = 'me.mechanics-of-materials.bending.flexure-neutral-axis';

type Beam = { h: number; b: number; moment: number };
type Solved = Beam & Record<'tension' | 'compression' | 'centroid' | 'middle' | 'offset' | 'c' | 'inertia' | 'modulus' | 'area' | 'depth', number>;

/** Ürünün fiziğinden bağımsız ikinci yol: üst kenara göre alınan toplamlar; ölçüler burada elle yazılır. */
function byHand({ h, b, moment }: Beam) {
  const depth = 20 + h;
  const area = 2000 + b * h;
  const y = ((100 * 20 ** 2) / 2 + (b * (depth ** 2 - 20 ** 2)) / 2) / area;
  const inertia = (100 * 20 ** 3) / 3 + (b * (depth ** 3 - 20 ** 3)) / 3 - area * y ** 2;
  const c = depth - y;
  return { area, y, inertia, c, tension: (moment * 1000 * c) / inertia, compression: (moment * 1000 * y) / inertia };
}
/** En büyük gerilme, N·m ve mm ile: dikdörtgen kesit */
const rectangle = (moment: number, width: number, height: number) => (6000 * moment) / (width * height ** 2);

describe('Eğilme gerilmesi ve tarafsız eksen', () => {
  const concept = conceptOf(EGILME);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults) as unknown as Beam;
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as Beam;
  const controls = new Set<string>([...config.primary, ...config.secondary]);
  const valuesOf = (id: keyof Beam): number[] => (controls.has(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
  const states: Beam[] = valuesOf('h').flatMap((h) => valuesOf('b').flatMap((b) => valuesOf('moment').map((moment) => ({ h, b, moment }))));
  const solve = (params: Beam | SimParams) => sim.solve({ ...params }) as unknown as Solved;
  const say = (p: Beam, id: string) => squash(formatById(sim, sim.solve({ ...p }), id));
  type Challenge = (typeof config.challenges)[number];
  const holds = (params: Beam, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve({ ...params }) });
  const [light, axis] = config.challenges as [Challenge, Challenge];
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}0-9])/u).filter(Boolean);
  const body = concept.body.trim().split(/\n\s*\n/u).map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replace(/\$([^$]+)\$/gu, '$1'));
  const choice = (id: string) => {
    const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
    if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
    return { ...entry, right: squash(entry.options.find((option) => option.id === entry.correct)!.label), why: squash(entry.explanation) };
  };

  it('çekirdek süresi en çok 420 s; kontroller ve ızgara', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    expect([...controls].sort()).toEqual(['b', 'h', 'moment']);
    // Dikdörtgen formülünün b'si (genişlik) ve H'si (yükseklik) hiçbir kaydırıcının harfi değildir.
    expect(squash(concept.data.formulas.find(({ id }) => id === 'dikdortgen')!.note!)).toContain('b genişlik, H yükseklik.');
    expect(sim.params.map(({ id, symbol }) => [id, symbol])).toEqual([['h', 'h'], ['b', 't'], ['moment', 'M']]);
    expect(sim.quantities.b!.symbol).toBe('t');
    expect(states).toHaveLength(101 * 10 * 21);
    const wrong = states.filter((p) => {
      const [q, hand] = [solve(p), byHand(p)];
      return !(near(q.tension, hand.tension) && near(q.compression, hand.compression) && near(q.centroid, hand.y) && near(q.inertia, hand.inertia));
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: levhaya 10 × 10 mm çıta eklenince en büyük çekme artar', () => {
    const { prompt, options } = concept.data.predict;
    expect([defaults, shown]).toEqual([{ h: 0, b: 10, moment: 1000 }, { h: 10, b: 10, moment: 1000 }]);
    expect(squash(prompt)).toContain("100 × 20 mm'lik yatık çelik levha, alt yüzü çekilecek biçimde 1000 N·m momentle eğiliyor.");
    expect(squash(prompt)).toContain(`${shown.b} mm kalın, ${shown.h} mm yüksek bir çıta`);
    const [before, after] = [byHand(defaults), byHand(shown)];
    const ratio = after.tension / before.tension;
    const range = { biraz: ['Biraz azalır', 0.65, 0.98], yari: ['Yarıya iner', 0.4, 0.6], artar: ['Artar', 1.02, Infinity], ayni: ['Değişmez', 0.98, 1.02] } as const;
    expect(options.map(({ id, label }) => [id, label])).toEqual(Object.entries(range).map(([id, [label]]) => [id, label]));
    const right = Object.entries(range).filter(([, [, low, high]]) => ratio > low && ratio < high).map(([id]) => id);
    expect(right).toHaveLength(1);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(right);
    // Açıklamalar: 150 MPa'dan 216,9 MPa'ya; c 10 mm'den 19,3 mm'ye, "neredeyse iki katı"; I "üçte bir" büyüdü.
    for (const { id, feedback } of options) {
      expect(squash(feedback), id).toContain(`150 MPa'dan ${comma(after.tension, 1)} MPa'ya çıktı.`);
      expect(squash(feedback), id).toMatch(/üçte bir büyü/u);
    }
    expect([before.tension, before.c]).toEqual([expect.closeTo(150, 9), 10]);
    expect([squash(options[0]!.feedback), squash(options[2]!.feedback)].map((text) => text.includes(`${comma(after.c, 1)} mm`))).toEqual([true, true]);
    expect(after.inertia / before.inertia).toBeCloseTo(4 / 3, 2);
    expect(after.c / before.c).toBeGreaterThan(1.9);
    expect(after.c / before.c).toBeLessThan(2);
  });

  it('kilitli kapının altındaki metin cevabı vermez; canlı değerler eksenin yeridir', () => {
    const locked = [bodyProse(concept.body), ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].map(squash);
    for (const text of locked) expect(text).not.toMatch(/çıta|ekle|artar|artır|yüksel(?:ir|tir)|216,9|217|1,45/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['centroid', 'middle']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['more-material-less-stress']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    const card = concept.misconceptions.find(({ id }) => id === 'more-material-less-stress')!;
    for (const { text } of stringsIn(card.data)) expect(text).not.toMatch(/artar|artır|çıta|216,9|217/u);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved) => boolean;
    const sabit: Check = () => true;
    /** Verilen derinlikteki gerilme, elle: M·(d − ȳ)/I */
    const at = (p: Beam, depth: number) => (p.moment * 1000 * (depth - byHand(p).y)) / byHand(p).inertia;
    const sides: Check = (q) => q.moment === 0 || (at(q, 0) < 0 && at(q, q.depth) > 0 && near(q.tension, at(q, q.depth)) && near(q.compression, -at(q, 0)));
    const zero: Check = (q) => near(at(q, q.centroid), 0);
    const centroid: Check = (q) => near(q.centroid, byHand(q).y);
    const middle: Check = (q) => (q.h === 0 || q.b === 100 ? near(q.centroid, q.middle) : q.centroid < q.middle - 1e-6);
    const linear: Check = (q) => near(at(q, q.centroid + q.c / 2) * 2, q.tension) && q.c >= q.centroid - 1e-9 && q.tension >= q.compression - 1e-9;
    const ratio: Check = (q) => near(q.tension, (q.moment * 1000) / q.modulus) && near(q.modulus, q.inertia / q.c);
    const taller: Check = (q) => q.h === 100 || (solve({ ...q, h: q.h + 1 }).inertia > q.inertia && solve({ ...q, h: q.h + 1 }).c > q.c);
    const scaling: Check = (q) => q.b !== 100 || near(q.modulus, (100 * q.depth ** 2) / 6);
    const quarter: Check = () => near(rectangle(1000, 100, 40), rectangle(1000, 100, 20) / 4) && near(rectangle(1000, 200, 20), rectangle(1000, 100, 20) / 2);
    const jump: Check = () => squash(comma(byHand(shown).tension, 1)) === '216,9' && near(byHand(defaults).tension, 150);
    const table: ReadonlyArray<[string, Check]> = [
      ['Dolu bir kitap rafı bel verir: alt yüzü uzar, üst yüzü kısalır.', sides],
      ['İkisinin arasında hiç zorlanmayan bir çizgi vardır.', zero],
      ['Raf en çok nerede zorlanır ve oradaki gerilmeyi ne belirler?', sabit],
      ["100 × 20 mm'lik yatık çelik levha, alt yüzü çekilecek biçimde 1000 N·m momentle eğiliyor.", sabit],
      ['Altının ortasına boydan boya bir gövde eklendi: 10 mm kalın, 10 mm yüksek bir çıta.', sabit],
      ['İkisi tek parça gibi çalışıyor; moment aynı, her şey elastik.', (q) => q.tension < 250],
      ['En büyük çekme gerilmesi ne olur?', sabit],
      ["Çıta atalet momenti I'yı üçte bir büyüttü, ama alt yüz artık tarafsız eksenden 10 mm değil 19,3 mm uzakta.", jump],
      ["Gerilme 150 MPa'dan 216,9 MPa'ya çıktı.", jump],
      ['Bunun için I/c iki katına çıkmalıydı.', (q) => near((q.moment * 1000) / (2 * q.modulus), q.tension / 2)],
      ['Oysa atalet momenti I üçte bir büyüdü, alt yüzün uzaklığı c neredeyse iki katına çıktı.', jump],
      ["Alt yüzün tarafsız eksene uzaklığı c, 10 mm'den 19,3 mm'ye çıktı; atalet momenti I ise üçte bir büyüdü.", jump],
      ["Gerilme M·c/I olduğundan 150 MPa'dan 216,9 MPa'ya çıktı.", ratio],
      ['Moment aynı, ama kesit değişti: atalet momenti I üçte bir büyüdü, alt yüzün uzaklığı c neredeyse iki katına çıktı.', jump],
      ['Moment kirişi eğer: bir yüz uzar, öbür yüz kısalır.', sides],
      ['Arada boyu değişmeyen yer tarafsız eksendir; orada gerilme sıfırdır.', zero],
      ['Tarafsız eksen kesitin ağırlık merkezinden geçer.', centroid],
      ['Şu an üst yüzden {centroid} aşağıda, yüksekliğin ortası ise {middle} aşağıda.', (q) => near(q.middle, q.depth / 2)],
      ['Dikdörtgende ikisi aynı yerdedir; T kesitte eksen ortadan geniş levhaya doğru kayar.', middle],
      ['Gerilme tarafsız eksenden uzaklıkla doğru orantılı büyür.', linear],
      ['En büyüğü en uzaktaki yüzdedir; o yüzün uzaklığına c denir.', linear],
      // Aynı alan, gövdesi daha yüksek olan kesitte I daha büyük (ızgaradaki eş alanlı kesitler).
      ['Atalet momenti I, alanın tarafsız eksenden ne kadar uzağa yayıldığını ölçer.', (q) => q.b % 20 !== 0 || q.h === 0 || q.h > 50 || solve({ ...q, b: q.b / 2, h: 2 * q.h }).inertia > q.inertia],
      ['Kesitin gücünü alan değil I/c belirler; bu orana mukavemet momenti (W) denir.', ratio],
      ['Kesit yükseldikçe I da c de büyür; gerilmeye ne olacağını oranları belirler.', taller],
      ['Genişliği b, yüksekliği H olan dikdörtgende W = bH^2/6: yükseklik iki katına çıkınca gerilme dörtte bire, genişlik iki katına çıkınca yarıya iner.', (q) => scaling(q) && quarter(q)],
      ['M eğilme momenti, y tarafsız eksenden uzaklık, c en uzak yüzün uzaklığı, W = I/c.', ratio],
      ['Yalnızca elastik malzemede geçerlidir.', sabit],
      ['Tarafsız eksen ağırlık merkezinden geçer ve orada gerilme sıfırdır.', (q) => centroid(q) && zero(q)],
      ['Yüksekliğin ortasında olması şart değildir.', middle],
      ['Gerilme tarafsız eksenden uzaklıkla doğru orantılı büyür; en büyüğü en uzak yüzdedir: σ = M·c/I.', (q) => linear(q) && ratio(q)],
      ['Kesitin gücünü alan değil I/c belirler.', ratio],
      ['Dikdörtgende yükseklik iki katına çıkınca gerilme dörtte bire iner.', quarter],
      ['T kesitte tarafsız eksen neden yüksekliğin ortasında değildir?', middle],
      ['Kendi kelimelerinle yaz.', sabit],
      ["Moment 1000 N·m, kesit alanı en çok 2800 mm² iken alt yüzdeki çekmeyi 75 MPa'nın altına indir.", sabit],
      ['σ < 75 MPa, A ≤ 2800 mm²', sabit],
      ['Eklediğin malzemeyi tarafsız eksenden uzağa yay: aynı alanla daha ince ama daha yüksek bir gövde dene.', sabit],
      // Aynı alanlı dolu levha: yüksekliği A/100 mm.
      ["Aynı alanlı dolu levhada gerilme 75 MPa'nın altına inmezdi.", (q) => !holds(q, light) || rectangle(1000, 100, q.area / 100) >= 75],
      ['Farkı, tarafsız eksenden uzağa yayılan malzeme yaptı.', (q) => !holds(q, light) || q.inertia > (100 * (q.area / 100) ** 3) / 12],
      ['Gövde en az 20 mm kalın olsun; tarafsız ekseni yüksekliğin ortasından en az 15 mm yukarı taşı.', sabit],
      ['t ≥ 20 mm, ortadan ≥ 15 mm', sabit],
      ['Tarafsız eksen, alanın çoğuna yakın durur.', centroid],
      // Cevabı, görevin istediği kalınlıkta: ortası daha hızlı iner.
      ['Gövde yükselince yüksekliğin ortası da eksen de aşağı iner; hangisi daha hızlı?', (q) => {
        if (q.h === 100) return true;
        const next = solve({ ...q, h: q.h + 1 });
        return next.middle > q.middle && next.centroid > q.centroid && (q.b !== 20 || next.offset > q.offset);
      }],
      ['Eksen geniş levhaya yakın kaldı: alt yüz ona, üst yüzün en az iki katı uzakta.', (q) => !holds(q, axis) || q.c >= 2 * q.centroid - 1e-9],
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
    const wrong = new Set<string>();
    const active = table.filter(([, check]) => check !== sabit);
    for (const [i, state] of states.entries()) {
      const q = solve(state);
      // Durumdan bağımsız denetimler (parametresiz) yalnızca ilk durumda koşar.
      for (const [sentence, check] of active) if (check.length > 0 || i === 0) if (!check(q)) wrong.add(`${sentence} ${JSON.stringify(state)}`);
    }
    expect([...wrong].slice(0, 5)).toEqual([]);
  });

  it('görevler: çözümler sayıldı, koşul tabloyla aynı; açılış, gösteri sonu ve hazır ayar tamamlamaz', () => {
    const number = (p: Beam, id: string) => Number(/^[\d.,]+/.exec(say(p, id))![0].replaceAll('.', '').replace(',', '.'));
    const mismatched = states.filter(
      (p) =>
        holds(p, light) !== (p.moment === 1000 && number(p, 'area') <= 2800 && number(p, 'tension') < 75) ||
        holds(p, axis) !== (p.b >= 20 && number(p, 'offset') >= 15),
    );
    expect(mismatched.slice(0, 5)).toEqual([]);
    // Çözümler [b: en küçük h - en büyük h]
    const solutions = (challenge: Challenge) => {
      const found = new Map<number, number[]>();
      for (const p of states) if (p.moment === 1000 && holds(p, challenge)) found.set(p.b, [...(found.get(p.b) ?? []), p.h]);
      return [...found].sort(([a], [b]) => a - b).map(([b, list]) => `${b}: ${Math.min(...list)}-${Math.max(...list)}`);
    };
    expect(solutions(light)).toEqual(['10: 53-80', '20: 34-40', '30: 26-26']);
    expect(solutions(axis)).toEqual(['20: 60-100']);
    expect(states.filter((p) => holds(p, light) && holds(p, axis))).toEqual([]);
    for (const start of [defaults, shown]) {
      for (const challenge of config.challenges) expect(holds(start, challenge)).toBe(false);
      // Birinci görev gövdenin 28 yüksekliğinde tamamlanır; ikincisi iki kontrol ister.
      expect(valuesOf('h').filter((h) => holds({ ...start, h }, light))).toHaveLength(28);
      for (const id of ['h', 'b', 'moment'] as const) for (const value of valuesOf(id)) expect(holds({ ...start, [id]: value }, axis), `${id} ${value}`).toBe(false);
      expect(valuesOf('h').filter((h) => holds({ ...start, b: 20, h }, axis))).toHaveLength(41);
    }
  });

  it('hazır ayarlar: durum, açıklamadaki sayılar ve akmanın altında kalan gerilme modelden; hiçbiri görev tamamlamaz', () => {
    const expected: Record<string, { params: Beam; says: (q: Solved) => string }> = {
      't-kesit': {
        params: { h: 100, b: 10, moment: 1000 },
        says: (q) => `${q.area} mm²: tarafsız eksen üst yüzden ${q.centroid.toFixed(0)} mm, yüksekliğin ortası ${q.middle} mm aşağıda. Alt yüzde ${comma(q.tension, 1)} MPa.`,
      },
      'ayni-alan': { params: { h: 10, b: 100, moment: 1000 }, says: (q) => `Yine ${q.area} mm², ama ${q.depth} mm kalın bir levha: alt yüzde ${comma(q.tension, 1)} MPa.` },
      kalin: { params: { h: 20, b: 100, moment: 1000 }, says: (q) => `${q.depth} mm kalın: alt yüzde ${comma(q.tension, 1)} MPa, 20 mm'lik levhadakinin dörtte biri.` },
    };
    expect(config.presets.map(({ id }) => id)).toEqual(Object.keys(expected));
    for (const preset of config.presets) {
      const { params, says } = expected[preset.id]!;
      expect(sim.normalize(preset.values, { ...shown, moment: 300 }), preset.id).toEqual(params);
      expect(Object.keys(preset.values).sort(), preset.id).toEqual([...controls].sort());
      expect(squash(preset.description!), preset.id).toBe(says(solve(params)));
      expect(byHand(params).tension, preset.id).toBeLessThan(250);
      for (const challenge of config.challenges) expect(holds(params, challenge), preset.id).toBe(false);
    }
    expect(byHand(expected['t-kesit']!.params).area).toBe(byHand(expected['ayni-alan']!.params).area);
    expect(byHand(expected.kalin!.params).tension).toBeCloseTo(byHand(defaults).tension / 4, 9);
  });

  it('quiz maddeleri metinleriyle hesaptan: doğru seçenekler, harfleri ve açıklamaları', () => {
    const [q1, q2, q3] = [choice('q1'), choice('q2'), choice('q3')];
    // 1: üçgenin ağırlık merkezi tabandan yüksekliğin üçte birindedir; ortayı eksen sanan 40 der.
    expect(squash(q1.prompt)).toContain('tabandan 30 mm, tepeden 60 mm uzakta. Tabandaki gerilmenin büyüklüğü 40 MPa.');
    expect(30 / (30 + 60)).toBeCloseTo(1 / 3, 12);
    expect(q1.right).toBe(`${(40 * 60) / 30} MPa`);
    expect(q1.options.map(({ label }) => squash(label))).toEqual(['20 MPa', '40 MPa', '80 MPa']);
    expect(q1.why).toContain('iki kat uzakta: gerilme de iki kat büyük, yönü ters');
    // 2: köşegeni dik duran karede uçlar yarı köşegenin dokuzda biri kadar kesilince I = ∫ y²·2(a − |y|) dy.
    const inertia = (from: number) => 4 * (from ** 3 / 3 - from ** 4 / 4);
    const [left, c] = [inertia(8 / 9) / inertia(1), 8 / 9];
    expect([Math.round(100 * (1 - left)), Math.round(100 * (1 - c)), Math.round(100 * (1 - c / left))]).toEqual([6, 11, 5]);
    expect(squash(q2.prompt)).toContain('I yüzde 6, c yüzde 11 küçüldü');
    expect(q2.right).toBe(c / left < 1 ? 'Küçülür: I/c büyüdü' : '');
    expect(q2.why).toContain(`M·c/I eskisinin ${comma(c, 2)} / ${comma(left, 2)} katı olur: yüzde 5 küçülür.`);
    // 3: W = bH²/6.
    expect(squash(q3.prompt)).toContain('A kesiti 40 × 40 mm kare. B kesiti 20 mm genişliğinde, 80 mm yüksekliğinde dikdörtgen.');
    expect(40 * 40).toBe(20 * 80);
    expect(rectangle(1, 20, 80) / rectangle(1, 40, 40)).toBeCloseTo(1 / 2, 12);
    expect(q3.right).toBe('Yarısı');
    expect(q3.why).toContain('genişlik yarıya iner, yükseklik iki katına çıkar: W iki katı, gerilme yarısıdır');
    expect(new Set([q1, q2, q3].map(({ correct }) => correct)).size).toBe(3);
    for (const item of [q1, q2, q3]) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect([q1, q2, q3].map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek, "Sıra sende" ve sınırlar elle hesapla tutar', () => {
    const { worked, breaks } = concept.data;
    expect(squash(worked.intro)).toBe('50 mm × 150 mm kesitli bir kalas 1,5 kN·m momentle eğiliyor. Önce yatık, sonra dik konuyor.');
    const [flat, upright] = [(150 * 50 ** 2) / 6, (50 * 150 ** 2) / 6];
    expect([flat, upright]).toEqual([62_500, 187_500]);
    expect(worked.steps[0]!.latex).toContain('150 \\cdot 50^2}{6} = 62\\,500');
    expect(worked.steps[1]!.latex).toContain(`= ${1.5e6 / flat}\\ \\text{MPa}`);
    expect(worked.steps[2]!.latex).toContain(`50 \\cdot 150^2}{6} = 187\\,500\\ \\text{mm}^3, \\quad \\sigma = ${1.5e6 / upright}\\ \\text{MPa}`);
    expect(worked.steps[2]!.latexNarrow).toContain(`187\\,500\\ \\text{mm}^3 \\\\ \\sigma &= ${1.5e6 / upright}\\ \\text{MPa}`);
    expect(squash(worked.steps[2]!.text)).toBe(`Alan ikisinde de ${50 * 150} mm². Yükseklik üç katına çıktı, genişlik üçte bire indi: gerilme üçte bire indi.`);
    // Kâğıtta: ȳ = (2000·10 + 2800·40)/4800 = 27,5; c = 32,5; σ = 700 000·32,5/1 490 000 = 15,3.
    const { given, prompt, fields } = worked.faded;
    expect(given).toEqual({ h: 40, b: 70, moment: 700 });
    const hand = byHand(given as unknown as Beam);
    expect([hand.y, hand.inertia, hand.c, hand.tension]).toEqual([27.5, 1_490_000, 32.5, (700_000 * 32.5) / 1_490_000].map((value) => expect.closeTo(value, 6)));
    expect(squash(prompt)).toBe('100 × 20 mm levhanın altında 70 mm kalın, 40 mm yüksek gövde var. Moment 700 N·m, I = 1.490.000 mm⁴. Tarafsız eksenin üst yüzden uzaklığını ve alt yüzdeki çekmeyi bul.');
    expect(fields.map((field) => [field.id, say(given as unknown as Beam, quantityOf(field))])).toEqual([['eksen', '27,5 mm'], ['cekme', '15,3 MPa']]);
    const largest = Math.max(...states.map((p) => byHand(p).tension));
    expect(largest).toBeCloseTo(217.53, 2);
    expect(squash(breaks[0]!.why)).toContain("Simülasyondaki hiçbir kesit 250 MPa'lık çeliği akıtmaz.");
  });
});
