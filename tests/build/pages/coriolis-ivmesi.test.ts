import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/coriolis/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';

/**
 * Coriolis İvmesi sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, çözümlü
 * örnek ve gerçek dünya kartlarının sayıları. Beklenen değerler elle yazılmış formüllerden gelir. Bütün
 * sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.dynamics.relative-motion.coriolis-acceleration')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}“ω2])/u).filter(Boolean);

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults);
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
const grid = (id: string): number[] => {
  if (!controls.includes(id)) return [Number(defaults[id])];
  const { min, max, step } = sim.range(id, defaults);
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
};
interface State { r: number; v: number; omega: number; guide: 'groove' | 'free'; mass: number }
const GUIDES = controls.includes('guide') ? (['groove', 'free'] as const) : (['groove'] as const);
// Kütle ivmelere girmez; ızgarada açılış değerinde kalır.
const states: State[] = GUIDES.flatMap((guide) =>
  grid('omega').flatMap((omega) => grid('v').flatMap((v) => grid('r').map((r) => ({ r, v, omega, guide, mass: 0.2 })))),
);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const cor = ({ omega, v }: { omega: number; v: number }) => 2 * omega * v;
const cen = ({ omega, r }: { omega: number; r: number }) => omega ** 2 * r;
const solve = (params: SimParams | State) => sim.solve({ ...params });
const row = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((entry) => entry.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [reverse, separate] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Coriolis İvmesi', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: blok dışa giderken yan kuvvet aynı, 0,40 N', () => {
    const forces = grid('r').map((r) => solve({ ...defaults, r }).sideForce as number);
    expect(shown).toMatchObject({ r: 0.8, v: 0.5, omega: 2, mass: 0.2, guide: 'groove' });
    for (const force of forces) expect(force).toBeCloseTo(0.2 * 2 * 2 * 0.5, 12);
    const trend = forces.every((f) => near(f, forces[0]!)) && forces[0]! > 0 ? 'degismez' : 'başka';
    const { options } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([trend]);
    expect(options.map(({ id, label }) => [id, label])).toEqual([
      ['artar', 'Artar'],
      ['azalir', 'Azalır'],
      ['degismez', 'Değişmez'],
      ['sifir', 'Sıfırdır, çünkü hız sabit'],
    ]);
    for (const { feedback, id } of options) expect(squash(feedback), id).toContain(`${comma(forces[0]!, 2)} N`);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/uzaklaş|uzaklık|değişmez|aynı kal|etkilemez|0,4/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['centripetal', 'coriolis']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['coriolis-grows-with-radius']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/değişmez|aynı kal|sabit kal/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(2 * 8 * 17 * 81);
    type Check = (s: State) => boolean;
    const always: Check = () => true;
    const inGroove = (s: State): State => ({ ...s, guide: 'groove' });
    const force: Check = (s) => near(solve(inGroove(s)).sideForce as number, 0.2 * Math.abs(cor(s)));
    const gate: Check = () => row(defaults, 'sideForce') === '0,40 N' && row(shown, 'sideForce') === '0,40 N';
    // Canlı değerler ekrandaki cisim içindir: serbest diskin sabit eksenlerde ivmesi yoktur, hepsi 0 yazar.
    const live = (s: State, id: string, expected: number) => near(solve(s)[id] as number, s.guide === 'free' ? 0 : expected);
    const radial: Check = (s) => live(s, 'centripetal', cen(s)) && cen(s) > 0;
    const sideways: Check = (s) => live(s, 'coriolis', Math.abs(cor(s))) && (solve(inGroove(s)).coriolis === 0) === (s.v === 0);
    const halves: Check = (s) => live(s, 'half', Math.abs(s.omega * s.v)) && near(2 * (solve(s).half as number), solve(s).coriolis as number);
    const free: Check = (s) => solve({ ...s, guide: 'free' }).sideForce === 0;
    // Tablaya göre disk, merkez doğrusundaki hızından başka yana da kayar: yolu eğridir.
    const curved: Check = (s) => free(s) && near(solve({ ...s, guide: 'free' }).relativeSpeed as number, Math.hypot(s.v, s.omega * s.r)) && s.omega * s.r > 0;
    const direction: Check = (s) => solve(inGroove(s)).along === cor(s) > 0 && solve(inGroove(s)).against === cor(s) < 0;
    const doubles: Check = (s) => near(cor({ ...s, omega: 2 * s.omega }), 2 * cor(s)) && near(solve({ ...s, v: 2 * s.v }).coriolis as number, 2 * (solve(s).coriolis as number));
    const table: ReadonlyArray<[string, Check]> = [
      ['Dönen bir atlıkarıncada merkezden kenara dümdüz yürümeye çalış: zemin ayaklarını yana iter.', always],
      ['Bu yan itişin büyüklüğünü ne belirler?', always],
      ['Tabla sabit açısal hızla dönüyor.', always],
      ['Blok, tablanın oluğunda sabit hızla merkezden dışa kayıyor.', () => (defaults.v as number) > 0],
      ['Blok merkezden uzaklaştıkça oluğun yan duvarının ona uyguladığı kuvvet nasıl değişir?', always],
      ["Yan kuvvet 0,40 N'da kalır.", gate],
      ['Uzaklıkla büyüyen merkezcil ivmedir; o yana değil, merkeze doğrudur.', radial],
      ["Yan kuvvet 0,40 N'da kalır: 2ωv'nin çarpanları yol boyunca hiç değişmez.", gate],
      ["Yan kuvvet yol boyunca 0,40 N'dur: 2ωv'de uzaklık yoktur.", gate],
      ['Uzaklıkla büyüyen, merkeze doğru olan merkezcil ivmedir.', radial],
      ['Hız yalnızca tablaya göre sabittir.', always],
      ['Sabit gözlemciye göre hem yönü hem büyüklüğü değişir; duvar bu yüzden 0,40 N ile iter.', gate],
      ['Oluk bloğu tablaya göre düz bir yolda tutar; bloğun tablaya göre hızına bağıl hız (v) denir.', always],
      ['Blok kayarken yerde duran, yani sabit gözlemci sarmal bir yol görür.', ({ omega }) => omega > 0],
      ['Eğri yol ivme demektir.', always],
      ['İvmenin merkeze doğru parçası merkezcil ivmedir (ω²r, şu an {centripetal}); blok olukta dursa da vardır.', radial],
      ['Yana doğru parçası Coriolis ivmesidir (2ωv, şu an {coriolis}); yalnızca blok tabla üstünde yer değiştirirken vardır.', sideways],
      ['Buradaki 2, iki eşit yarının toplamıdır.', halves],
      ['Birinci yarı (ωv): bağıl hız vektörü tablayla birlikte döner.', halves],
      ['İkinci yarı (ωv): blok yer değiştirdikçe tablanın onun altındaki çevresel hızı (ωr) değişir; blok bu hıza uymak zorundadır.', halves],
      ['Bu gerçek bir ivmedir ve gerçek bir kuvvet ister: bloğu oluğun yan duvarı iter.', force],
      ['Tablayla dönen gözlemciye göre blok yana ivmelenmez.', always],
      ['O gözlemci, duvarın itişini dengelemek için ters yönde bir “Coriolis kuvveti” ekler; bu kuvveti uygulayan bir cisim yoktur.', always],
      ['Oluğu kaldırınca bu görünür: serbest diske yatay kuvvet etkimez.', free],
      ['Sabit gözlemci kayan diskin yolunu düz, tablayla dönen gözlemci eğri görür.', curved],
      ['ω tablanın açısal hızı, v bloğun tablaya göre hızıdır.', always],
      ['Yönü bulmak için v okunu dönme yönünde 90° çevir.', direction],
      ["2ωv'nin yarısı bağıl hızın dönmesinden, yarısı çevresel hızın (ωr) değişmesinden gelir.", halves],
      ['Açısal hız ya da bağıl hız iki katına çıkarsa Coriolis ivmesi de iki katına çıkar.', doubles],
      ['2 rad/s ile dönen tablada 0,5 m/s ile kayan blok yana 2 m/s² ivmelenir.', () => cor({ omega: 2, v: 0.5 }) === 2],
      ['Olukta dışa kayan bloğu yan duvar neden itmek zorundadır?', (s) => s.v <= 0 || (solve(inGroove(s)).sideForce as number) > 0],
      ['Kendi kelimelerinle yaz.', always],
      ['Oluktaki bloğun Coriolis ivmesini dönmeye ters çevir ve en az 1,00 m/s² yap.', always],
      ['ters yön, 2ωv ≥ 1,00', always],
      ['Yön, bloğun dışa mı içe mi gittiğine bağlıdır.', direction],
      ['İçe giden blokta bağıl hız ters döner; Coriolis ivmesi de onunla birlikte ters döner.', (s) => !holds(s, reverse) || s.v < 0],
      ['Olukta merkezcil ivmeyi en az 3,50, Coriolis ivmesini en çok 1,00 m/s² yap.', always],
      ['ω²r ≥ 3,50; 2ωv ≤ 1,00', always],
      ['Birini uzaklıkla büyüt, öbürünü bağıl hızla küçült.', (s) => cen({ ...s, r: s.r + 0.01 }) > cen(s) && doubles(s)],
      ['İki ivme ayrı şeylere bağlıdır: merkezcil uzaklığa, Coriolis bağıl hıza.', (s) => radial(s) && sideways(s)],
      ['Açısal hız ikisine de girer.', doubles],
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
    const along = (id: string, start: SimParams, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    for (const start of [defaults, shown]) {
      expect(along('v', start, reverse)).toEqual([-0.8, -0.7, -0.6, -0.5, -0.4, -0.3]);
      for (const id of ['r', 'omega']) expect(along(id, start, reverse), id).toEqual([]);
      for (const id of ['r', 'v', 'omega']) expect(along(id, start, separate), id).toEqual([]);
    }
    // İkinci görev: gösteri sonundan hızı 0,2 m/s'ye indirince uzaklıkla da açısal hızla da biter.
    const slow = sim.normalize({ v: 0.2 }, shown);
    expect(along('r', slow, separate)).toEqual([0.88, 0.89, 0.9]);
    expect(along('omega', slow, separate)).toEqual([2.25]);
    expect(new Set(states.filter((s) => holds(s, separate)).map(({ r, v, omega }) => `${r} ${v} ${omega}`)).size).toBeGreaterThan(50);
    const number = (params: State, id: string) => Number(row(params, id).replace(',', '.').split(' ')[0]);
    const mismatched = states.filter((s) => {
      if (s.guide === 'free') return holds(s, reverse) || holds(s, separate);
      const [c, m] = [number(s, 'coriolis'), number(s, 'centripetal')];
      return holds(s, reverse) !== (row(s, 'direction') === 'dönmeye ters' && c >= 1) || holds(s, separate) !== (m >= 3.5 && c <= 1);
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar elle; hiçbiri hiçbir durumdan görev tamamlamaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['esit', { r: 0.5, v: 0.5, omega: 2, guide: 'groove' }],
      ['duran', { r: 0.5, v: 0, omega: 2, guide: 'groove' }],
      ['oluksuz', { r: 0.8, v: 0.5, omega: 2, guide: 'free' }],
    ]);
    const [equal, still, free] = config.presets.map((preset) => squash(preset.description!)) as [string, string, string];
    expect(cor({ omega: 2, v: 0.5 })).toBe(cen({ omega: 2, r: 0.5 }));
    expect(equal).toBe('r = 0,50 m: Coriolis ivmesi de merkezcil ivme de 2,00 m/s².');
    expect(still).toBe(`Blok olukta durur: Coriolis ivmesi 0,00 m/s², merkezcil ivme ${comma(cen({ omega: 2, r: 0.5 }), 2)} m/s².`);
    expect(free).toBe(`Serbest disk: yatay kuvvet 0,00 N; tablaya göre hızı ${comma(Math.hypot(0.5, 1.6), 2)} m/s.`);
    // Ayarın atladığı tek kontrol kütledir; görev koşullarına girmez.
    for (const preset of config.presets) {
      for (const mass of grid('mass')) for (const challenge of config.challenges) {
        expect(holds(sim.normalize(preset.values, { ...shown, mass }), challenge), `${preset.id} ${challenge.id}`).toBe(false);
      }
    }
  });

  it('quiz: doğru seçenekler elle hesapla; uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [sink, push, wheel] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(sink.right).toBe('Dolarken suya verilen küçük dönme');
    expect(push.right).toBe('Hiçbir şey; dönen, bakan kişidir');
    // Dış uçta v 1,5 katı, r üç katı, ω aynı.
    expect(wheel.ask).toContain('dış uçta göbektekinin 1,5 katı');
    expect(wheel.ask).toContain('üç kat uzakta');
    expect(wheel.right).toBe(`${comma(cor({ omega: 3, v: 1.5 }) / cor({ omega: 3, v: 1 }), 1)} katı`);
    expect(cen({ omega: 3, r: 3 }) / cen({ omega: 3, r: 1 })).toBe(3);
    expect(wheel.why).toContain("2ωv de 1,5 katı olur. Uzaklığın üç katı, yalnızca merkezcil ivmeyi üç katına çıkarır.");
    // Uzaklığı da çarpan sayan öğrencinin cevabı seçeneklerdedir.
    expect(wheel.options.map(({ label }) => squash(label))).toContain('4,5 katı');
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.misconception?.id)).toEqual(concept.data.misconceptions.map((entry) => entry.id));
  });

  it('çözümlü örnek, "Sıra sende" ve gerçek dünya kartlarının sayıları elle hesapla tutar', () => {
    const { worked, applications } = concept.data;
    expect(squash(worked.intro)).toContain("Dakikada 120 devirle dönen yatay bir kolun üstünde 0,5 kg'lık kızak, kol boyunca dışa 0,8 m/s ile kayıyor. Kızak merkezden 0,3 m uzakta.");
    const omega = (2 * Math.PI * 120) / 60;
    const [side, inward] = [2 * omega * 0.8, omega ** 2 * 0.3];
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `ω = 2π × 120/60 = ${comma(omega, 2)} rad/s`,
      `2 × ${comma(omega, 2)} rad/s × 0,8 m/s = ${comma(side, 1)} m/s², dönme yönünde`,
      `N = 0,5 kg × ${comma(side, 1)} m/s² = ${comma(0.5 * side, 1)} N`,
      `Merkezcil ivme ${comma(omega, 2)}² × 0,3 = ${comma(inward, 1)} m/s². İkisi birbirine diktir: a = √(${comma(side, 1)}² + ${comma(inward, 1)}²) = ${comma(Math.hypot(side, inward), 1)} m/s²`,
    ]);
    const given = solve(worked.faded.given);
    expect([given.coriolis, given.sideForce].map((value) => Math.round((value as number) * 1e6) / 1e6)).toEqual([12, 3.6]);
    expect(squash(worked.faded.prompt)).toContain("5 rad/s ile dönen bir tablanın oluğunda 0,3 kg'lık blok dışa 1,2 m/s ile kayıyor.");
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    // Dünya: bir yıldız gününde (86 164 s) bir tur.
    const earth = (2 * Math.PI) / 86_164;
    const scaled = (value: number, power: number) => comma(value / 10 ** power, 1);
    expect(card('lavabo')).toContain(`${comma(earth * 1e5, 2)} × 10⁻⁵ rad/s'dir. Su 0,1 m/s ile akarsa 2ωv en çok ${scaled(2 * earth * 0.1, -5)} × 10⁻⁵ m/s² olur: yerçekimi ivmesinin milyonda biri düzeyi.`);
    expect(Math.round((2 * earth * 0.1) / 9.81 / 1e-6)).toBe(1);
    expect(card('kasirga')).toContain(`10 m/s'lik rüzgârda 2ωv en çok ${scaled(2 * earth * 10, -3)} × 10⁻³ m/s²'dir.`);
    expect(card('kasirga')).toContain("on saat sürerse 50 m/s'lik");
    expect(Math.round((2 * earth * 10 * 36_000) / 10) * 10).toBe(50);
  });
});
