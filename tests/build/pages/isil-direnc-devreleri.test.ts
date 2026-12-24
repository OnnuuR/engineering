import { describe, expect, it } from 'vitest';
import { layerRows, readoutRows } from '@/components/sims/thermalwall/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Isıl Direnç Devreleri sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz ve
 * çözümlü örnek. Beklenen değerler burada dirençlerden yeniden hesaplanır; ürünün çözümü onlarla karşılaştırılır.
 */
const concept = conceptOf('me.heat-transfer.steady-conduction.thermal-resistance');
const config = concept.data.sim!;
const sim = simOf(concept);
const number = (text: string) => Number(text.replace(',', '.').replace('−', '-'));
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}{])/u).filter(Boolean);

const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults);
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
const grid = (id: string): number[] => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);

/** Elle: 1/h ve L/k; T_iç = 20 °C, h_iç = 8, tuğla 0,7, yalıtım 0,035 W/(m·K) */
interface State { brick: number; ins: number; tout: number; hout: number }
const solve = ({ brick, ins, tout, hout }: State) => {
  const r = { in: 1 / 8, brick: brick / 70, ins: ins / 3.5, out: 1 / hout };
  const total = r.in + r.brick + r.ins + r.out;
  const q = (20 - tout) / total;
  return { r, total, q, surface: 20 - q * r.in };
};
type Solved = ReturnType<typeof solve> & { s: State };
const states: State[] = grid('brick').flatMap((brick) => grid('ins').flatMap((ins) => grid('tout').flatMap((tout) => grid('hout').map((hout) => ({ brick, ins, tout, hout })))));
const solved: Solved[] = states.map((s) => ({ s, ...solve(s) }));
const cell = (params: SimParams, id: 'flux' | 'surface') => squash(readoutRows(sim.solve(params), false).find((row) => row.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [loss, surface] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
const lossDone = ({ s, q }: Solved) => s.tout === -5 && q < 20.05;
const surfaceDone = ({ s, surface: t }: Solved) => s.tout === -15 && t >= 16.95;

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Isıl Direnç Devreleri', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('modelin çözümü elle hesapla bütün ızgarada aynıdır; akı her katmanda aynı, düşüş direncin payıdır', () => {
    expect(states).toHaveLength(31 * 11 * 26 * 7);
    const wrong: string[] = [];
    for (const { s, r, total, q, surface: t } of solved) {
      const m = sim.solve({ ...s }) as Record<string, number>;
      const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
      const share = (['in', 'brick', 'ins', 'out'] as const).every((part) => {
        const [R, D] = { in: [m.rIn, m.dIn], brick: [m.rBrick, m.dBrick], ins: [m.rIns, m.dIns], out: [m.rOut, m.dOut] }[part] as [number, number];
        return near(R, r[part]) && near(D, (R / total) * (20 - s.tout)) && (R === 0 || Math.abs(D / R - q) < 1e-6);
      });
      if (!share || !near(m.total!, total) || !near(m.flux!, q) || !near(m.surface!, t)) wrong.push(JSON.stringify(s));
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    type Check = (state: Solved) => boolean;
    const always: Check = () => true;
    const outward: Check = ({ q, s }) => q > 0 && s.tout < 20;
    const gate: Check = () => {
      const [before, after] = [solve(defaults as never), solve(shown as never)];
      return Math.round(before.q) === 55 && Math.round(after.q) === 34 && Math.round((100 * after.q) / before.q) === 61;
    };
    /** Yalnızca tuğla iki katına çıkınca: tuğlanın direnci iki kat, filmler aynı, akı yarıdan çok kalır. */
    const twice: Check = ({ s, r, q }) => {
      const b = solve({ ...s, brick: 2 * s.brick });
      return Math.abs(b.r.brick / r.brick - 2) < 1e-9 && b.r.in === r.in && b.r.out === r.out && b.q < q && b.q > q / 2;
    };
    const both: Check = (state) => gate(state) && twice(state);
    /** Duvarın içinde eğim q/k: yalıtım varsa en dik orada. */
    const steepest: Check = ({ s, q, r }) => s.ins === 0 || (q * r.ins) / s.ins > (q * r.brick) / s.brick;
    /** Aynı oranda (%10) büyütülen dirençlerden akıyı en çok değiştiren en büyüğüdür. */
    const governs: Check = ({ r, s, total }) => {
      const parts = Object.values(r);
      const after = parts.map((part) => (20 - s.tout) / (total + 0.1 * part));
      return after[parts.indexOf(Math.max(...parts))]! <= Math.min(...after) + 1e-12;
    };
    const centimetre: Check = () => Math.abs(1 / 3.5 - 20 / 70) < 1e-12;
    const slows: Check = ({ s, q }) => solve({ ...s, ins: s.ins + 1 }).q < q && solve({ ...s, ins: s.ins + 1 }).q > 0;
    const table: ReadonlyArray<[string, Check]> = [
      ['Kışın evin ısısı duvardan durmadan dışarı akar.', outward],
      ['Bu akışı en çok duvarın hangi kısmı yavaşlatır?', always],
      ['20 cm kalınlığında, yalıtımsız bir tuğla duvarın kalınlığını iki katına çıkarıyorsun.', () => defaults.brick === 20 && defaults.ins === 0 && shown.brick === 40],
      ['İç ve dış hava sıcaklıkları aynı kalıyor.', () => shown.tout === defaults.tout],
      ['Duvardan ısı kaybı ne olur?', always],
      ['Tuğlanın direnci iki katına çıkar, ama iki yüzdeki hava filmlerinin direnci yerinde kalır.', twice],
      ["Isı akısı 55 W/m²'den 34 W/m²'ye iner: eskisinin yaklaşık yüzde 61'i.", both],
      ['Yalnızca tuğlanın direnci iki katına çıkar; hava filmlerininki yerinde kalır.', twice],
      ["Kalın tuğla daha büyük dirençtir: ısı akısı 55 W/m²'den 34 W/m²'ye iner.", both],
      ['Hava filmlerinin direnci yerinde kaldığı için yarıya inmez.', twice],
      ['Bir metrekare duvardan her saniye geçen ısıya ısı akısı (q) denir.', always],
      ['Sıcaklıklar zamanla değişmiyorsa, yani sürekli rejimde, hiçbir katmanda ısı birikmez.', always],
      ['Bu yüzden akı her katmanda aynıdır; seri dirençlerden geçen akım gibi.', always],
      ['Her katman akıya kendi ısıl direnciyle (R) karşı koyar.', ({ r }) => r.brick > 0 && r.in > 0 && r.out > 0],
      ['Direnç, kalınlığın ısı iletim katsayısına (k) bölümüdür.', centimetre],
      [
        '{brick} tuğlanın direnci {rBrick}.',
        ({ s, r }) => {
          const m = sim.solve({ ...s });
          return m.brick === s.brick && Math.abs((m.rBrick as number) - r.brick) < 1e-12;
        },
      ],
      ["Yalıtım köpüğü 20 kat kötü iletkendir; 1 cm'si 20 cm tuğla kadar direnir.", centimetre],
      ['Duvarın iki yüzüne değen ince hava tabakaları, yani yüzey filmleri de birer dirençtir.', ({ r }) => r.in > 0 && r.out > 0],
      ['Filmin direnci duvarın kalınlığına değil, havanın hareketine bağlıdır.', twice],
      ['Akı aynı olduğundan sıcaklık, her dirençte onun toplamdaki payı kadar düşer.', always],
      ['Duvarın içinde sıcaklık çizgisi en kötü iletken katmanda en diktir.', steepest],
      ['Toplamı da en büyük direnç yönetir: zincirin en uzun parçası.', governs],
      ['Isı hep sıcaktan soğuğa akar.', outward],
      ['Yalıtım onu durdurmaz, yavaşlatır.', slows],
      ['Sürekli rejimde ve ısı tek doğrultuda akarken geçerlidir.', always],
      ['ΣR, yol üstündeki bütün dirençlerin toplamıdır.', always],
      ['L katmanın kalınlığı, k ısı iletim katsayısı, h yüzeydeki ısı taşınım katsayısıdır.', always],
      ['Dirençler 1 m² duvar içindir.', always],
      ['Isı, seri dirençlerden geçen akım gibidir: akı her katmanda aynıdır, sıcaklık en çok en büyük dirençte düşer.', ({ r, q }) => Math.max(...Object.values(r).map((R) => q * R)) === q * Math.max(...Object.values(r))],
      ['1 cm yalıtım köpüğü, 20 cm tuğla kadar direnir.', centimetre],
      ['Bir katmanın direnci kalınlığıyla orantılıdır; akı ise toplam dirençle ters orantılıdır.', ({ s, q, total }) => Math.abs(q * total - (20 - s.tout)) < 1e-9],
      ['Bir duvarda sıcaklık neden en çok yalıtımda düşer?', always],
      ['Kendi kelimelerinle yaz.', always],
      ['Dışarısı −5 °C iken ısı akısını en çok 20,0 W/m² yap.', always],
      ["−5 °C'de q ≤ 20,0 W/m²", always],
      ["Hangi katmanın 1 cm'si zincire daha uzun bir parça ekliyor?", () => 1 / 3.5 > 1 / 70],
      ['Onu kalınlaştır.', slows],
      ['Kaybı düşüren, zincire eklenen uzun parça oldu: birkaç santimetre yalıtım en az tuğlanın tamamı kadar direniyor.', (state) => !lossDone(state) || (state.s.ins >= 2 && state.r.ins >= state.r.brick - 1e-12)],
      ['Dışarısı −15 °C iken iç yüzeyi en az 17,0 °C yap.', always],
      ["−15 °C'de iç yüzey ≥ 17,0 °C", always],
      ['İç filmdeki sıcaklık düşüşü akıyla orantılıdır.', ({ q, surface: t }) => Math.abs((20 - t) / q - 0.125) < 1e-9],
      ['Akıyı küçült.', slows],
      ['Akı küçük olunca iç filmdeki düşüş de küçük kalır: iç yüzey oda sıcaklığına yakındır.', (state) => !surfaceDone(state) || 20 - state.surface < 3.1],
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
      ...config.challenges.flatMap((c) => [c.goal, c.short ?? '', c.hint, c.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong: string[] = [];
    for (const [sentence, check] of checks) {
      const bad = solved.find((state) => !check(state));
      if (bad) wrong.push(`${JSON.stringify(bad.s)}: ${sentence}`);
    }
    expect(wrong).toEqual([]);
  });

  it('kapının tek doğru seçeneği gösteri sonundaki modelin söylediğidir', () => {
    expect([defaults, shown]).toEqual([{ brick: 20, ins: 0, tout: -5, hout: 25 }, { brick: 40, ins: 0, tout: -5, hout: 25 }]);
    const ratio = (sim.solve(shown).flux as number) / (sim.solve(defaults).flux as number);
    const answer = ratio > 0.99 ? 'ayni' : ratio > 0.51 ? 'azalir' : 'yarim';
    const right = concept.data.predict.options.filter((option) => option.correct);
    expect(right.map(({ id, label }) => [id, label])).toEqual([[answer, 'Azalır, ama yarıya inmez']]);
    expect(ratio).toBeCloseTo(0.612, 3);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/yarı(?:ya|sı)|iki kat|yüzde \d|61|34|azal/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['brick', 'rBrick']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['double-thickness-halves-loss']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/yarıya inmez|yüzde|azalır/iu);
    }
  });

  it('görevler: açılıştan ve gösteri sonundan yalıtımla; koşul tablonun yazdığıyla aynı, her tuğla kalınlığında çözüm var', () => {
    const along = (id: string, start: SimParams, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    expect(along('ins', defaults, loss)).toEqual([3, 3.5, 4, 4.5, 5]);
    expect(along('ins', shown, loss)).toEqual([2, 2.5, 3, 3.5, 4, 4.5, 5]);
    for (const start of [defaults, shown]) {
      for (const id of ['brick', 'tout', 'hout']) expect(along(id, start, loss), id).toEqual([]);
      for (const id of controls) expect(along(id, start, surface), id).toEqual([]);
    }
    const cold = (start: SimParams) => sim.normalize({ tout: -15 }, start);
    expect(along('ins', cold(defaults), surface)).toEqual([3.5, 4, 4.5, 5]);
    expect(along('ins', cold(shown), surface)).toEqual([2.5, 3, 3.5, 4, 4.5, 5]);
    for (const brick of grid('brick')) {
      expect(along('ins', { ...defaults, brick }, loss).length, `${brick}`).toBeGreaterThan(0);
      expect(along('ins', { ...defaults, brick, tout: -15 }, surface).length, `${brick}`).toBeGreaterThan(0);
    }
    const mismatched = solved.filter((state) => {
      const params = { ...state.s };
      return (
        holds(params, loss) !== (params.tout === -5 && number(cell(params, 'flux').split(' ')[0]!) <= 20) ||
        holds(params, surface) !== (params.tout === -15 && number(cell(params, 'surface').split(' ')[0]!) >= 17)
      );
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: açıklamanın sayıları modelden; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['ince', { brick: 20, ins: 1, tout: -5, hout: 25 }],
      ['ruzgar', { brick: 20, ins: 0, tout: -5, hout: 40 }],
      ['ilik', { brick: 20, ins: 5, tout: 5, hout: 25 }],
    ]);
    // Her hazır ayar bütün kontrolleri verir: başlangıç durumu sonucu değiştirmez.
    for (const preset of config.presets) {
      expect(Object.keys(preset.values).sort(), preset.id).toEqual([...controls].sort());
      const after = sim.normalize(preset.values, shown);
      for (const challenge of config.challenges) expect(holds(after, challenge), `${preset.id} ${challenge.id}`).toBe(false);
      expect(squash(preset.description!)).toContain(`ısı akısı ${cell(after, 'flux')}`);
    }
    const [thin, wind, mild] = config.presets.map((preset) => solve(preset.values as never)) as [ReturnType<typeof solve>, ReturnType<typeof solve>, ReturnType<typeof solve>];
    expect(thin.q).toBeCloseTo(solve(shown as never).q, 9);
    expect(wind.q).toBeGreaterThan(solve(defaults as never).q);
    expect(squash(config.presets[2]!.description!)).toContain(`iç yüzey ${comma(mild.surface, 1)} °C`);
  });

  it('quizin doğru seçenekleri dirençlerden gelir; doğru seçenek tek başına en uzun değildir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    type Item = (typeof quiz)[number];
    const [q1, q2, q3] = quiz as [Item, Item, Item];
    // q1: dirençler 9 : 1, yüzeyler 20 ve 0 °C; yanılgı sahibi ortayı (10 °C) seçer.
    expect(q1.ask).toMatch(/dış yüzeyi 0 °C, iç yüzeyi 20 °C.*İçeride köpük, dışarıda beton.*dokuzda biri/u);
    expect([q1.right, ...q1.labels]).toEqual([`${20 - (20 * 9) / 10} °C`, '2 °C', '10 °C', '18 °C']);
    expect(q1.why).toContain("20 °C'lik farkın 18 °C'si köpükte düşer; betona 2 °C kalır.");
    // q2: 0,165 + 0,005 → 0,165 + 0,010
    expect(q2.ask).toContain('direnci 0,005, iki yüzey filminin toplamı 0,165');
    expect(q2.right).toBe(`Yaklaşık yüzde ${Math.round(100 * (1 - 0.17 / 0.175))}`);
    expect(q2.labels).toContain('Yaklaşık yüzde 50');
    expect(q2.why).toContain("0,170'ten 0,175'e çıkar; akı 0,170/0,175 ≈ 0,97 katına iner.");
    // q3: 3 cm × 1,5/0,03
    expect(q3.ask).toMatch(/3 cm köpük \(k = 0,03 .*betonla \(k = 1,5 /u);
    expect(q3.right).toBe(`${Math.round((3 * 1.5) / 0.03)} cm`);
    expect(q3.labels).toContain('3 cm');
    expect(q3.why).toContain('L = 1,5 m gerekir: köpüğün 50 katı.');
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(` ${item.right.toLocaleLowerCase('tr')}`);
    }
    expect(quiz.map((item) => item.misconception?.id)).toEqual(concept.data.misconceptions.map((entry) => entry.id));
  });

  it('çözümlü örnek ve "Sıra sende" elle yapılan hesapla tutar', () => {
    const { intro, steps, faded } = concept.data.worked;
    expect(squash(intro)).toMatch(/iç yüzeyi 380 °C, ortam 20 °C.*10 cm ateş tuğlası \(k = 1 .*5 cm yalıtımdan \(k = 0,05 .*h = 10 /u);
    const r = [0.1 / 1, 0.05 / 0.05, 1 / 10] as const;
    const total = r[0] + r[1] + r[2];
    const q = 360 / total;
    expect([total, q]).toEqual([expect.closeTo(1.2, 9), expect.closeTo(300, 6)]);
    const texts = steps.map((step) => squash(step.text));
    expect(texts[0]).toContain(`= ${comma(r[0], 1)}; yalıtım: 0,05/0,05 = ${r[1]}; dış film: 1/10 = ${comma(r[2], 1)}. Toplam: ${comma(total, 1)} m²·K/W.`);
    expect(steps[1]!.latex).toContain('= 300\\');
    const drops = r.map((part) => Math.round(q * part));
    expect(texts[2]).toContain(`= ${drops[0]} °C, yalıtımda 300 × 1 = ${drops[1]} °C, filmde ${drops[2]} °C. Sırayla: 380, ${380 - drops[0]!}, ${380 - drops[0]! - drops[1]!} ve 20 °C.`);
    expect(r[1] / total).toBeCloseTo(5 / 6, 9);
    expect(faded.given).toEqual({ brick: 25, ins: 3, tout: 2, hout: 25 });
    expect(squash(faded.prompt)).toMatch(/^25 cm tuğla ve 3 cm yalıtımdan oluşan duvarda dışarısı 2 °C, içerisi 20 °C\..*tuğla 0,7 ve yalıtım 0,035 .*iç film 8, dış film 25 /u);
    expect(squash(faded.fields[0]!.hint)).toContain('0,25/0,7 + 0,03/0,035');
    const own = solve(faded.given as never);
    // Elle: 1/8 + 0,25/0,7 + 0,03/0,035 + 1/25 = 1,3793 m²·K/W; 18/1,3793 = 13,05 W/m².
    const sum = 1 / 8 + 0.25 / 0.7 + 0.03 / 0.035 + 1 / 25;
    expect([own.total, own.q]).toEqual([expect.closeTo(sum, 9), expect.closeTo((20 - 2) / sum, 9)]);
    expect([comma(sum, 4), comma(18 / sum, 2)]).toEqual(['1,3793', '13,05']);
    // Filmleri unutan cevap kabul payının dışındadır.
    expect(1 - (0.25 / 0.7 + 0.03 / 0.035) / own.total).toBeGreaterThan(faded.fields[0]!.tolerance);
    // Toplamı tek ondalıkla yazan öğrenci ayrılır: doğrusu 1,4 olur ve iki alanda da geçer, dış filmi unutanınki 1,3 olur ve geçmez.
    const [total10, wrong10] = [sum, sum - 1 / 25].map((value) => Number(value.toFixed(1))) as [number, number];
    expect([total10, wrong10]).toEqual([1.4, 1.3]);
    const off = (value: number, right: number) => Math.abs(value - right) / right;
    expect([off(total10, own.total) < faded.fields[0]!.tolerance, off(18 / total10, own.q) < faded.fields[1]!.tolerance]).toEqual([true, true]);
    expect([off(wrong10, own.total) > faded.fields[0]!.tolerance, off(18 / wrong10, own.q) > faded.fields[1]!.tolerance]).toEqual([true, true]);
    expect(layerRows(sim.solve(faded.given), false).at(-1)!.resistance).toBe('1,379');
  });
});
