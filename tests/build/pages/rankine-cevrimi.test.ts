import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/rankine/text';
import { saturation, solveRankine, superheated } from '@/lib/physics/rankine';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';

/**
 * Rankine Çevrimi sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz ve çözümlü
 * örnek, ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.thermodynamics.power-cycles.rankine-cycle')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);

type State = { pb: number; t3: number; pk: number };
type Solved = State & Record<'efficiency' | 'carnot' | 'x4' | 'wt' | 'wp' | 'qin' | 'qout' | 'tm' | 'tk', number>;
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const grid = (id: string): number[] => {
  if (!controls.has(id)) return [Number(defaults[id as keyof State])];
  const { min, max, step } = sim.range(id, defaults);
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
};
const states: State[] = grid('pb').flatMap((pb) => grid('t3').flatMap((t3) => grid('pk').map((pk) => ({ pb, t3, pk }))));
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;
const row = (params: SimParams, id: string) => squash(readoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [forty, dry] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Rankine Çevrimi', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: 3 MPa\'da pompanın payı', () => {
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toContain(`${shown.pb} MPa'ya, yani atmosfer basıncının yaklaşık ${Math.round((shown.pb * 1000) / 101.325)} katına`);
    expect(options.map(({ id, label }) => [id, label])).toEqual([
      ['yarisi', 'Yaklaşık yarısı'], ['onda-biri', 'Yaklaşık onda biri'], ['binde-uc', 'Yüzde birinden azı'],
    ]);
    // Seçeneğin anlattığı aralık; 3 MPa'da ulaşılabilen her durumda tek doğru aynıdır.
    const range: Record<string, readonly [number, number]> = { yarisi: [0.4, 0.6], 'onda-biri': [0.07, 0.13], 'binde-uc': [0, 0.01] };
    for (const state of states.filter(({ pb }) => pb === 3)) {
      const { wp, wt } = solve(state);
      const right = options.filter(({ id }) => wp / wt > range[id]![0] && wp / wt < range[id]![1]).map(({ id }) => id);
      expect(right).toEqual(options.filter((option) => option.correct).map(({ id }) => id));
    }
    expect([Math.round(solve(shown).wp), row(shown, 'wt')]).toEqual([3, '980 kJ/kg']);
    for (const { feedback } of options) expect(squash(feedback)).toMatch(/pompa 3 kJ\/kg alır, türbin 980 kJ\/kg verir/iu);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const text of locked) expect(text).not.toMatch(/yüzde |%|yarı|onda|bedava|pompa(?:nın)? (?:işi|oku) .*(?:az|küçük|ince)|geri gider/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['tm', 'tk']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['pump-eats-turbine-work']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    for (const entry of concept.data.misconceptions) for (const { text } of stringsIn(entry)) expect(text).not.toMatch(/yüzde bir|%1\b/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved) => boolean;
    const sabit: Check = () => true;
    const kelvin = (celsius: number) => celsius + 273.15;
    const better: Check = (q) => {
      const up = (patch: Partial<State>) => solve({ pb: q.pb, t3: q.t3, pk: q.pk, ...patch }).efficiency > q.efficiency;
      return (q.pk === 5 || up({ pk: q.pk - 5 })) && (q.t3 === 550 || up({ t3: q.t3 + 10 })) && (q.pb === 14 || up({ pb: q.pb + 1 }));
    };
    const hotter: Check = (q) => (q.t3 === 550 || solve({ ...q, t3: q.t3 + 10 }).tm > q.tm) && (q.pb === 14 || solve({ ...q, pb: q.pb + 1 }).tm > q.tm);
    const cooler: Check = (q) => q.pk === 5 || solve({ ...q, pk: q.pk - 5 }).tk < q.tk;
    const wetter: Check = (q) =>
      (q.pk === 5 || solve({ ...q, pk: q.pk - 5 }).x4 < q.x4) && (q.pb === 14 || solve({ ...q, pb: q.pb + 1 }).x4 < q.x4) && (q.t3 === 550 || solve({ ...q, t3: q.t3 + 10 }).x4 > q.x4);
    // Buharın özgül hacmi ideal gazdan (düşük basınçta %1 içinde): v = RT/P, R = 0,4615 kJ/kg·K.
    const dense: Check = (q) => (saturation(q.pk).vf * 1000) < (q.x4 * 0.98 * 0.4615 * kelvin(q.tk)) / q.pk;
    const underCarnot: Check = (q) => q.efficiency < q.carnot && q.tm < q.t3;
    const pump: Check = () => Math.round(solve(shown).wp) === 3 && Math.round(solve(shown).wt) === 980;
    const table: ReadonlyArray<[string, Check]> = [
      ['Bir buhar santralinde türbinden çıkan buhar yeniden suya çevrilir ve kazanda alınan ısının büyük bölümü orada atılır.', (q) => q.qout / q.qin > 0.5],
      ['Bu durak neden vazgeçilmezdir?', sabit],
      ["Bir buhar santralinde pompa suyu 3 MPa'ya, yani atmosfer basıncının yaklaşık 30 katına çıkarıyor.", sabit],
      ['Türbinin ürettiği işin ne kadarı pompayı çevirmeye geri gider?', sabit],
      ['Gaz sıkıştıran bir makinede öyle olabilirdi.', sabit],
      ['Burada sıvı sıkıştırılıyor: pompa 3 kJ/kg alır, türbin 980 kJ/kg verir.', pump],
      ['Çok daha azı: pompa 3 kJ/kg alır, türbin 980 kJ/kg verir.', pump],
      ['Sıvının özgül hacmi çok küçüktür.', dense],
      ['Pompa 3 kJ/kg alır, türbin 980 kJ/kg verir.', pump],
      ['Şemada pompanın oku bu yüzden kıl kadar incedir.', (q) => (q.wp * 44) / 3500 < 1],
      ['Rankine çevrimi, Carnot çevriminin yapılabilir hâlidir.', sabit],
      ['Pompa suyu kazan basıncına çıkarır (1-2), kazan onu kaynatıp kızdırır (2-3), türbin buharı genişletip iş alır (3-4), kondenser kalan buharı yoğuşturur (4-1).', (q) => q.t3 > saturation(1000 * q.pb).t && q.x4 > 0],
      ['Carnot çevrimi burada su-buhar karışımını sıkıştırmak isterdi; damlalı buhar sıkıştıran bir makine yapmak zordur.', sabit],
      ['Rankine karışımı tümüyle suya çevirir.', sabit],
      ['Sıkıştırma işi özgül hacimle orantılıdır; suyun özgül hacmi, türbinden çıkan karışımınkinin binde birinden küçüktür.', dense],
      ['T-s diyagramındaki kesikli eğri doyma kubbesidir: solunda sıvı, sağında kızgın buhar, altında su-buhar karışımı vardır.', sabit],
      ['Isı şu an ortalama {tm} sıcaklıkta alınıyor, {tk} sıcaklıkta atılıyor.', (q) => q.tm > q.tk],
      ['Verimi bu iki sıcaklık belirler.', (q) => Math.abs(100 * (1 - kelvin(q.tk) / kelvin(q.tm)) - q.efficiency) < 0.05],
      ['Kondenser basıncını düşürmek ısının atıldığı sıcaklığı indirir.', cooler],
      ['Buharı kızdırmak ve kazan basıncını yükseltmek, ısının alındığı ortalama sıcaklığı yükseltir.', hotter],
      ['Üçü de verimi artırır.', better],
      ['Yine de ısının çoğu türbin girişinden soğukken alınır; verim bu yüzden Carnot veriminin altında kalır.', underCarnot],
      ['Bedel türbinin çıkışındadır.', sabit],
      ['Kuruluk derecesi (x₄), çıkan karışımda buharın kütlece payıdır.', (q) => q.x4 > 0 && q.x4 < 1],
      ["Kabaca 0,9'un altında su damlaları son kanatları aşındırır.", sabit],
      ["Kazan basıncını yükseltmek ve kondenser basıncını düşürmek x₄'ü azaltır, buharı kızdırmak artırır.", wetter],
      ['w_t türbin işi, w_p pompa işi, q_g kazanda alınan ısı, q_ç kondenserde atılan ısıdır; hepsi 1 kg su için.', (q) => Math.abs((q.wt - q.wp) / q.qin - (1 - q.qout / q.qin)) < 1e-9],
      ['Rankine çevrimi buharı tümüyle yoğuşturur, çünkü sıkıştırma işi özgül hacimle orantılıdır.', sabit],
      ['Verimin üç kolu: kondenser basıncını düşür, buharı kızdır, kazan basıncını yükselt.', better],
      ["Kuruluk derecesi kabaca 0,9'un altına inerse damlalar türbinin son kanatlarını aşındırır.", sabit],
      ['Kondenserin basıncını düşürmek verimi neden artırır?', better],
      ['Isının atıldığı sıcaklığı kullanarak kendi kelimelerinle yaz.', sabit],
      ['Rankine verimini en az %40 yap.', sabit],
      ['η ≥ %40', sabit],
      ['Tek kol yetmez.', () => [defaults, shown].every((start) => [...controls].every((id) => grid(id).every((value) => !holds({ ...start, [id]: value }, forty))))],
      ['Isının alındığı ortalama sıcaklığı iki kaydırıcı yükseltir; üçüncüsü ısının atıldığı sıcaklığı düşürür.', (q) => hotter(q) && cooler(q)],
      ["Verim %40'a ulaştı; kuruluk derecesi ise 0,85'in altında.", (q) => !holds(q, forty) || q.x4 < 0.845],
      ['Aynı uç sıcaklıklarda Carnot verimi hâlâ daha yüksek.', underCarnot],
      ['Kazan basıncı en az 6 MPa iken kuruluk derecesini en az 0,90 yap.', sabit],
      ['P_b ≥ 6 MPa, x₄ ≥ 0,90', sabit],
      ['Basınç yükselince türbin çizgisi sola kayar.', (q) => q.pb === 14 || superheated(q.pb + 1, q.t3).s < superheated(q.pb, q.t3).s],
      ['Onu sağa hangi kaydırıcı iter?', (q) => q.t3 === 550 || superheated(q.pb, q.t3 + 10).s > superheated(q.pb, q.t3).s],
      ['Kondenserin sıcaklığı da işe yarar.', wetter],
      ['Yüksek basıncın ıslaklığını kızdırma ve daha sıcak bir kondenser giderdi.', (q) => !holds(q, dry) || (q.t3 > shown.t3 + 100 && q.pk > shown.pk)],
      ["Bedeli verimdir: %36'yı geçmiyor.", (q) => !holds(q, dry) || q.efficiency < 36],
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
    expect(states).toHaveLength(12 * 21 * 15);
    const wrong = new Set<string>();
    const active = table.filter(([, check]) => check !== sabit);
    // Durumdan bağımsız denetimler (parametresiz) yalnızca ilk durumda koşar.
    for (const [i, state] of states.entries()) {
      const q = solve(state);
      for (const [sentence, check] of active) if (check.length > 0 || i === 0) if (!check(q)) wrong.add(`${sentence} ${JSON.stringify(state)}`);
    }
    expect([...wrong].slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const number = (text: string) => Number(/\d+(?:,\d+)?/.exec(text)![0].replace(',', '.'));
    const mismatched = states.filter((state) => {
      const [efficiency, x4] = [number(row(state, 'efficiency')), number(row(state, 'x4'))];
      return holds(state, forty) !== efficiency >= 40 || holds(state, dry) !== (state.pb >= 6 && x4 >= 0.9);
    });
    expect(mismatched).toEqual([]);
    expect(states.filter((state) => holds(state, forty)).length).toBeGreaterThan(200);
    expect(states.filter((state) => holds(state, dry)).length).toBeGreaterThan(50);
    // Gösteri sonundan iki kaydırıcıyla: kondenser 10 kPa'da kalırken kazan 10 MPa'da beşten çok sıcaklık yeter.
    expect(grid('t3').filter((t3) => holds({ ...shown, pb: 10, t3 }, forty)).length).toBeGreaterThanOrEqual(5);
    for (const start of [defaults, shown])
      for (const challenge of config.challenges) {
        expect(holds(start, challenge)).toBe(false);
        for (const id of controls) for (const value of grid(id)) expect(holds(sim.normalize({ [id]: value }, start), challenge), `${challenge.id} ${id} ${value}`).toBe(false);
      }
    for (const preset of config.presets) {
      // Hazır ayar üç kontrolü de yazar: sonuç başlangıca bağlı değildir.
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      const after = sim.normalize(preset.values, shown) as State;
      expect(after).toEqual(preset.values);
      for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
      const r = solveRankine(after);
      expect(squash(preset.description!)).toBe(`${after.pb} MPa, ${after.t3} °C, ${after.pk} kPa: verim %${comma(100 * r.efficiency, 1)}, kuruluk derecesi ${comma(r.x4, 2)}.`);
    }
  });

  it('quiz ve çözümlü örneğin sayıları modelle ve elle hesapla tutar', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    expect(quiz.map((item) => item.right)).toEqual(['Neredeyse aynı kalır', 'Net iş kalmaz: kompresör hepsini alır', 'Verim artar, çıkışta damla çoğalır']);
    // Birinci madde: pompa işi iki katına çıkınca h₂ de o kadar artar.
    const r = solveRankine({ pb: 3, t3: 350, pk: 75 });
    const worn = (r.wt - 2 * r.wp) / (r.qin - r.wp);
    expect(squash(q1.prompt)).toContain(`3 MPa ve 350 °C'de, kondenseri 75 kPa'da çalışan ideal çevrimin verimi %${Math.round(100 * r.efficiency)}'dır`);
    expect(q1.why).toBe(`Pompa işi ${r.wp.toFixed(0)} kJ/kg'dan ${(2 * r.wp).toFixed(0)} kJ/kg'a çıkar, türbin işi ${r.wt.toFixed(0)} kJ/kg'dır. Verim %${comma(100 * r.efficiency, 1)}'dan %${comma(100 * worn, 1)}'a iner.`);
    expect(q2.why).toContain('verdiği işin tam karşılığını ister');
    // Üçüncü madde: yön sözcükleri ve sayılar iki durumdan.
    const [a, b] = [4, 12].map((pb) => solveRankine({ pb, t3: 450, pk: 10 })) as [typeof r, typeof r];
    expect(squash(q3.prompt)).toContain("450 °C'de, kondenser 10 kPa'da tutuluyor; kazan basıncı 4 MPa'dan 12 MPa'ya");
    expect(b.efficiency > a.efficiency && b.x4 < a.x4).toBe(true);
    expect(q3.why).toBe(`Verim %${comma(100 * a.efficiency, 1)}'dan %${comma(100 * b.efficiency, 1)}'a çıkar, kuruluk derecesi ${comma(a.x4, 2)}'ten ${comma(b.x4, 2)}'e iner. Pompa işi üç katına çıksa da ${b.wp.toFixed(0)} kJ/kg'dır.`);
    expect(b.wp / a.wp).toBeCloseTo(3, 1);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of body) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());

    const { worked } = concept.data;
    const [low, steam] = [saturation(20), superheated(6, 450)];
    expect(squash(worked.intro)).toBe(
      `İdeal çevrim. Tablodan: h₁ = ${comma(low.hf, 1)} kJ/kg; v₁ = ${comma(low.vf, 6)} m³/kg; 20 kPa'da s_f = ${comma(low.sf, 3)}, s_g = ${comma(low.sg, 3)} kJ/kg·K ve h_fg = ${comma(low.hg - low.hf, 1)} kJ/kg; h₃ = ${comma(steam.h, 1)} kJ/kg; s₃ = ${comma(steam.s, 3)} kJ/kg·K.`,
    );
    // Elle: yuvarlanmış değerlerle adım adım.
    const h2 = 251.4 + Number((0.001017 * 5980).toFixed(1));
    const x = Number(((6.722 - 0.832) / (7.907 - 0.832)).toFixed(3));
    const h4 = Math.round(251.4 + x * 2357.5);
    const [qin, qout] = [Math.round(3302.8 - h2), Math.round(h4 - 251.4)];
    const steps = worked.steps.map((step) => squash(step.text));
    expect(steps[0]).toContain(`= ${comma(0.001017 * 5980, 1)} kJ/kg; h₂ = 251,4 + 6,1 = ${comma(h2, 1)} kJ/kg`);
    expect(steps[1]).toContain(`= ${comma(x, 3)}; h₄ = 251,4 + ${comma(x, 3)} × 2357,5 = ${h4} kJ/kg`);
    expect(steps[2]).toBe(`q_g = 3302,8 − ${comma(h2, 1)} = ${qin} kJ/kg; q_ç = ${h4} − 251,4 = ${qout} kJ/kg`);
    expect(steps[3]).toContain(`1 − ${qout}/${qin} = ${comma(1 - qout / qin, 3)}; yani %${comma(100 * (1 - qout / qin), 1)}. Aynı uç sıcaklıklarda Carnot verimi 1 − 333/723 = ${comma(1 - 333 / 723, 2)}`);
    const model = solveRankine({ pb: 6, t3: 450, pk: 20 });
    expect(Math.abs(model.efficiency - (1 - qout / qin))).toBeLessThan(0.002);

    // Sıra sende: verilen tablo değerleri modelin girdisidir.
    const f = solveRankine(worked.faded.given as unknown as State);
    const at = saturation(40);
    expect(worked.faded.given).toEqual({ pb: 10, t3: 400, pk: 40 });
    expect(squash(worked.faded.prompt)).toContain(
      `Kazan 10 MPa, türbin girişi 400 °C, kondenser 40 kPa. h₁ = ${comma(f.h1, 1)} kJ/kg; h₂ = ${comma(f.h2, 1)} kJ/kg; h₃ = ${f.h3.toFixed(0)} kJ/kg; s₃ = ${comma(f.s3, 3)} kJ/kg·K; 40 kPa'da s_f = ${comma(at.sf, 3)} ve s_g = ${comma(at.sg, 3)} kJ/kg·K, h_fg = ${comma(at.hg - at.hf, 1)} kJ/kg`,
    );
    // Elle, sorudaki yuvarlanmış sayılarla: x₄ = 5,188/6,643 ve verim %34,6; ikisi de kabul edilir.
    const [xField, etaField] = worked.faded.fields;
    const byHand = (6.214 - 1.026) / (7.669 - 1.026);
    const eta = 100 * (1 - (byHand * 2318.5) / (3097 - 327.8));
    expect([comma(byHand, 3), comma(eta, 1)]).toEqual(['0,781', '34,6']);
    expect(Math.abs(byHand - f.x4) / f.x4).toBeLessThan(xField!.tolerance);
    expect(Math.abs(eta / 100 - f.efficiency) / f.efficiency).toBeLessThan(etaField!.tolerance);
    // Sayfanın başka durumlarda yazdığı kuruluk ve verim (çözümlü örnek, quiz, açılış, gösteri sonu, hazır ayarlar) kopyalanınca tutmaz.
    for (const other of [model, a, b, solveRankine(defaults), solveRankine(shown), ...config.presets.map((preset) => solveRankine(preset.values as unknown as State))]) {
      expect(Math.abs(Number(other.x4.toFixed(2)) - f.x4) / f.x4).toBeGreaterThan(xField!.tolerance);
      expect(Math.abs(Number(other.efficiency.toFixed(3)) - f.efficiency) / f.efficiency).toBeGreaterThan(etaField!.tolerance);
    }
  });
});
