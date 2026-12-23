import { describe, expect, it } from 'vitest';
import { computeLayout, hangersOf } from '@/components/sims/firstorder/geometry';
import { readoutRows } from '@/components/sims/firstorder/text';
import { respond } from '@/lib/physics/firstorder';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Birinci Mertebe Cevap ve Zaman Sabiti sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar,
 * quiz ve çözümlü örnek, ulaşılabilen 40 931 durumun modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = conceptOf('me.control.response.first-order-time-constant');
const config = concept.data.sim!;
const sim = simOf(concept);
type Params = { water: number; tau: number; time: number };
type Solved = Record<'temp' | 'progress' | 'remaining' | 'rate' | 'initialRate' | 'half', number>;
const defaults = sim.normalize(config.defaults) as Params;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as Params;
const controls = new Set([...config.primary, ...config.secondary]);
const grid = (id: keyof Params) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const states: Params[] = grid('water').flatMap((water) => grid('tau').flatMap((tau) => grid('time').map((time) => ({ water, tau, time }))));
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;

/** Modelden bağımsız beklenen değerler: yolun payı ve sıcaklık, doğrudan üstelden */
const START = 20;
const share = (x: number) => 1 - Math.exp(-x);
const percent = (x: number) => `%${Math.round(100 * share(x))}`;
const tempAt = ({ water, tau, time }: Params) => START + (water - START) * share(time / tau);
/** Çözümlü örnekteki ve `cubuk` formülündeki çubuk: τ = ρcd/(4h) */
const rod = (h: number, d = 0.003) => (7900 * 500 * d) / (4 * h);

type Challenge = (typeof config.challenges)[number];
const [wait, hurry] = config.challenges as [Challenge, Challenge];
const holds = (params: Params, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
const row = (params: Params, id: string) => squash(readoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.value);

const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u).filter(Boolean);
const body = concept.body.trim().split(/\n\s*\n/u).map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Birinci Mertebe Cevap ve Zaman Sabiti', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(61 * 11 * 61);
    type Check = (p: Params, q: Solved) => boolean;
    const always: Check = () => true;
    const l = computeLayout(332, 371);
    const later = (p: Params, by: number) => respond(p.water, p.tau, p.time + by);
    // Hız = kalan fark/τ ve zamanla azalır; ikisi de eğrinin kendisinden (merkezî fark) okunur.
    const proportional: Check = (p, q) => {
      const slope = (later(p, 1e-4).temp - q.temp) / 1e-4;
      return Math.abs(slope - q.remaining / p.tau) < 1e-3 && q.remaining > 0 && later(p, 1).remaining < q.remaining && later(p, 1).rate < q.rate;
    };
    const closes: Check = (p, q) => Math.round((100 * later(p, p.tau).remaining) / q.remaining) === 37 && percent(1) === '%63';
    const milestones: Check = ({ water, tau }) =>
      [[1, 63], [3, 95], [5, 99]].every(([k, value]) => Math.round((100 * (respond(water, tau, k! * tau).temp - START)) / (water - START)) === value);
    const tangent: Check = (p, q) => Math.abs(START + q.initialRate * p.tau - p.water) < 1e-9 && later({ ...p, time: 0 }, p.tau).temp < p.water;
    const hang: Check = ({ water, tau }) => {
      const five = hangersOf(l, water, tau).map(({ top, tip }) => tip - top);
      return five.length === 5 && five.slice(1).every((length, i) => Math.round((100 * length) / five[i]!) === 37);
    };
    const gate: Check = () => (shown.water - START) / (defaults.water - START) === 3 && solve(shown).initialRate === 12 && solve(defaults).initialRate === 4;
    const half: Check = (p, q) => Math.abs(respond(p.water, p.tau, q.half).temp - (START + p.water) / 2) < 1e-9 && solve(shown).half === solve(defaults).half;
    const quick: Check = (p, q) => Math.abs(q.progress - 100 * share(p.time / p.tau)) < 1e-9;
    const waited: Check = (p) => !holds(p, wait) || (p.time > 3.6 * p.tau && Math.abs(Math.log(50) - 4) < 0.1 && percent(1) === '%63');
    const hurried: Check = (p, q) => !holds(p, hurry) || (p.tau < defaults.tau && quick(p, q) && Math.abs(q.initialRate * p.tau - (p.water - START)) < 1e-9);
    const table: ReadonlyArray<[string, Check]> = [
      ['Soğuk bir termometreyi suya daldırdın.', (p) => p.water > START],
      ['Gösterge önce fırlıyor, sonra gittikçe ağırlaşıyor.', proportional],
      ['Suyun derecesini okumak için ne kadar beklemelisin?', always],
      ["20 °C'deki termometreyi 40 °C'lik suya daldırdın: yolun yarısına, yani 30 °C'ye, yaklaşık 3,5 s'de vardı.", () => defaults.water === 40 && (START + 40) / 2 === 30 && comma(defaults.tau * Math.LN2, 1) === '3,5'],
      ["Aynı termometreyi yine 20 °C'den, aynı biçimde karıştırılan 80 °C'lik suya daldırıyorsun.", () => shown.water === 80 && shown.tau === defaults.tau],
      ['Isı, sıcaklık farkıyla orantılı bir hızla akar.', proportional],
      ["Yolun yarısına, 50 °C'ye ne kadar sürede varır?", () => (START + shown.water) / 2 === 50],
      ['Yol üç kat uzun, ama başlangıç hızı da üç kat büyük: 4 °C/s değil, 12 °C/s.', gate],
      ["Biri öbürünü karşılar; yarı yola yine yaklaşık 3,5 s'de varılır.", half],
      ['Yol üç kat uzun, başlangıç hızı da üç kat büyük: 4 °C/s yerine 12 °C/s.', gate],
      ['Süreyi suyun sıcaklığı değil, termometrenin kendisi ve karıştırma belirler.', half],
      ['Isı gerçekten üç kat hızlı akar, ama yol da üç kat uzundur.', gate],
      ['Suya daldırılan termometrenin çevresi birden değişir.', always],
      ['Böyle ani ve kalıcı bir değişime basamak denir; simülasyonda boyu şu an {step}.', (p) => squash(formatById(sim, sim.solve(p), 'step')) === `${p.water - START} °C`],
      ['Termometre basamağı hemen izleyemez: suyla arasında bir kalan fark vardır.', (_, q) => q.remaining > 0],
      ['Isıyı akıtan da bu farktır.', proportional],
      ['Fark büyükken ısı hızlı akar, sıcaklık hızla yükselir.', proportional],
      ['Termometre ısındıkça fark küçülür, yükselme de yavaşlar.', proportional],
      ['Değişim hızı kalan farkla orantılı olan sisteme birinci mertebe sistem denir.', proportional],
      ['Kural soğurken de aynıdır.', always],
      ['Cevabın temposunu zaman sabiti (τ) belirler.', half],
      ["Her τ'da kalan farkın %63'ü kapanır, geriye %37'si kalır.", closes],
      ["Çizimdeki sarkıtlar bu farktır: her birinin boyu öncekinin %37'sidir.", hang],
      ["Yolun τ'da %63'ü, 3τ'da %95'i, 5τ'da %99'u alınmış olur.", milestones],
      ['Demek ki τ varış süresi değildir.', tangent],
      ['Termometre suyun sıcaklığına τ anında ancak ilk hızı hiç azalmasaydı varırdı; çizimdeki başlangıç teğeti bunu gösterir.', tangent],
      ['Kalın termometrede τ uzar, su iyi karıştırılınca kısalır.', () => rod(1000, 0.006) > rod(1000, 0.003) && rod(2000) < rod(1000)],
      ['y sıcaklığın, r suyun başlangıçtan farkıdır; r basamağın boyudur.', always],
      ['Giriş bir kez değişip sabit kaldığında geçerlidir.', always],
      ["Her τ'da kalan farkın %63'ü kapanır; geriye hep %37'si kalır.", closes],
      ['Hız kalan farkla orantılıdır: cevap başta hızlı, sona doğru yavaştır.', proportional],
      ["Beklenecek süre %95 için 3τ, %99 için yaklaşık 5τ'dur; τ anında daha %63'tesin.", milestones],
      ['Termometre suyun sıcaklığına yaklaştıkça neden yavaşlar?', proportional],
      ["Kalan farkı ve τ'yu kullanarak kendi kelimelerinle yaz.", always],
      ["Zaman sabiti en az 10 s olan bir termometreyle yolun en az %98'ini al.", always],
      ['τ ≥ 10 s ve yol ≥ %98', always],
      ["Önce τ'yu büyüt.", (p) => !holds(p, wait) || p.tau > defaults.tau],
      ['Sonra geçen süreyi 2τ, 3τ ve 4τ anlarına götürüp yüzdeye bak.', () => percent(3) !== '%98' && percent(4) === '%98'],
      ["Yolun %98'i yaklaşık 4τ sürer; tek bir τ yalnızca %63'e yeter.", waited],
      ["En geç 10 s'de yolun en az %95'ini al.", always],
      ['t ≤ 10 s ve yol ≥ %95', always],
      ['Önce suyu ısıtıp yüzdeye bak.', quick],
      ['Sonra zaman sabitini oynat.', hurried],
      ['İşi küçük τ gördü.', hurried],
      ['Suyu ısıtmak yüzdeyi değiştirmez: yol da hız da aynı oranda büyür.', hurried],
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
    // Suyun sıcaklığı beşer derece: cümlelerin hiçbiri ara derecelerde değişen bir eşiğe bakmaz.
    const wrong: string[] = [];
    for (const p of states.filter(({ water }) => water % 5 === 0)) {
      const q = solve(p);
      for (const [sentence, check] of checks) if (!check(p, q)) wrong.push(`${JSON.stringify(p)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: yarı yol, sıcak suda da aynı sürede alınır', () => {
    const { prompt, options } = concept.data.predict;
    expect([defaults, shown]).toEqual([{ water: 40, tau: 5, time: 5 }, { water: 80, tau: 5, time: 5 }]);
    /** Yarı yolun süresi, eğride aranarak */
    const reach = (p: Params) => {
      let time = 0;
      while (respond(p.water, p.tau, time).temp < (START + p.water) / 2) time += 0.001;
      return time;
    };
    const [before, after] = [reach(defaults), reach(shown)];
    expect(squash(prompt)).toContain(`yaklaşık ${comma(before, 1)} s'de vardı`);
    const id = Math.abs(after / before - 1) < 0.05 ? 'ayni' : after < before ? 'kisa' : 'uzun';
    expect(options.filter((option) => option.correct).map((option) => option.id)).toEqual([id]);
    expect(options.map((option) => [option.id, squash(option.label)])).toEqual([
      ['uzun', `Yaklaşık ${comma((3 * Math.round(10 * before)) / 10, 1)} s'de`],
      ['ayni', `Yaklaşık ${comma(after, 1)} s'de`],
      ['kisa', `${comma(before, 1)} s'den kısa sürede`],
    ]);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((f) => !f.depth).map((f) => f.note ?? '')];
    for (const text of locked) {
      expect(squash(text)).not.toMatch(/yarı|3,5|50 °C|80 °C|sıcak su|kaynar|aynı süre|özelliğidir|basamağın boyuna|bağlı değil|değişmez/iu);
      // Suyun sıcaklığı ya da basamağın boyu τ ile aynı cümlede bir sonuca bağlanmaz.
      for (const sentence of sentencesOf(text)) expect(sentence).not.toMatch(/(?:büyük|küçük|üç kat).*(?:basamak|sıçrama)|(?:basamak|sıçrama).*(?:büyü|üç kat)/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['step']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['bigger-step-takes-longer']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/aynı süre|değişmez|3,5|yarı|τ/iu);
    }
  });

  it('görevler: gösteri sonundan iki kaydırıcıyla, birçok değerle; tek kaydırıcı ve hazır ayar bitirmez; koşul tabloyla aynı', () => {
    const done = (challenge: Challenge) => states.filter((p) => p.water === shown.water && holds(p, challenge)).map(({ tau, time }) => [tau, time] as const);
    const byTau = (challenge: Challenge) => Object.fromEntries([...new Set(done(challenge).map(([tau]) => tau))].map((tau) => [tau, done(challenge).filter(([t]) => t === tau).map(([, time]) => time)]));
    const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
    expect(byTau(wait)).toEqual({ 10: span(37, 60), 11: span(41, 60), 12: span(45, 60) });
    expect(byTau(hurry)).toEqual({ 2: span(6, 10), 3: span(9, 10) });
    for (const challenge of config.challenges) {
      for (const start of [defaults, shown])
        for (const id of ['water', 'tau', 'time'] as const)
          expect(grid(id).filter((value) => holds({ ...start, [id]: value }, challenge)), `${challenge.id} ${id}`).toEqual([]);
      for (const preset of config.presets) expect(holds(sim.normalize(preset.values, shown) as Params, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
    // Yüzde yalnızca t/τ'ya bağlıdır: su, hiçbir görevde sonucu değiştirmez. Koşul, tablonun yazdığı tam sayıyla aynıdır.
    const mismatched = states.filter((p) => {
      const way = Number(row(p, 'progress').slice(1));
      return holds(p, wait) !== (p.tau >= 10 && way >= 98) || holds(p, hurry) !== (p.time <= 10 && way >= 95) || holds(p, hurry) !== holds({ ...p, water: 40 }, hurry);
    });
    expect(mismatched).toEqual([]);
  });

  it('hazır ayarların durumu ve açıklaması modelden', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['bir-tau', 'Bir τ sonra', { water: 80, tau: 5, time: 5 }],
      ['kucuk-basamak', 'Küçük basamak', { water: 40, tau: 5, time: 5 }],
      ['uc-tau', 'Kalın termometre', { water: 80, tau: 10, time: 30 }],
    ]);
    const [one, small, three] = config.presets.map((preset) => {
      const p = preset.values as Params;
      return { text: squash(preset.description!), p, temp: `${comma(tempAt(p), 1)} °C`, way: percent(p.time / p.tau) };
    }) as [Line, Line, Line];
    type Line = { text: string; p: Params; temp: string; way: string };
    expect(one.text).toBe(`Su ${one.p.water} °C, t = τ = ${one.p.tau} s: sıcaklık ${one.temp}, yolun ${one.way}'ü.`);
    expect(small.text).toBe(`Su ${small.p.water} °C, t = τ = ${small.p.tau} s: sıcaklık ${small.temp}, yine yolun ${small.way}'ü.`);
    expect(three.text).toBe(`Su ${three.p.water} °C, τ = ${three.p.tau} s, t = ${three.p.time} s: sıcaklık ${three.temp}, yolun ${three.way}'i.`);
    expect([one.way, small.way, three.way]).toEqual(['%63', '%63', '%95']);
    expect([one.p.time / one.p.tau, small.p.time / small.p.tau, three.p.time / three.p.tau]).toEqual([1, 1, 3]);
  });

  it('quiz: doğru seçenekler ve sayılar modelden; harfleri farklı; seçenekler aynı biçimde', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      const labels = item.options.map((option) => squash(option.label));
      return { ...item, labels, right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    type Item = (typeof quiz)[number];
    const [q1, q2, q3] = quiz as [Item, Item, Item];
    // q1: 20 s = τ; yol 10'dan 110'a. τ ortama bağlıdır: soru onu gireceği ortam için verir.
    expect(q1.ask).toContain("Fırının havasında zaman sabiti 20 s olan bir algılayıcı 10 °C'lik odadan 110 °C'lik fırına konuyor. 20 s sonra");
    const way = Math.round((110 - 10) * share(20 / 20));
    expect(q1.right).toBe(`${10 + way} °C`);
    expect(q1.why).toContain(`100 °C'lik yolun %${way}'ü alınır: 10 + ${way} = ${10 + way} °C.`);
    // Yanılgı sahibinin cevabı (varış) ve yarı yol çeldiricidir.
    expect(q1.labels).toEqual(['110 °C', '73 °C', `${(10 + 110) / 2} °C`]);
    // q2: iki fark aynı üstelle küçülür: 200'den 50'ye inen süre x = ln 4
    expect(q2.ask).toContain("Biri yağdan 200 °C, öbürü 100 °C soğuk. İlkinin farkı 50 °C'ye indiği anda");
    const x = Math.log(200 / 50);
    expect(q2.right).toBe(`${Math.round(100 * Math.exp(-x))} °C`);
    expect(q2.why).toContain("dörtte birine iner: 200'den 50'ye, 100'den 25'e");
    expect(q2.labels).toEqual(['25 °C', '0 °C', '50 °C']);
    // q3: ilk dakikada 80 °C'lik farkın 40'ı kapandı
    expect(q3.ask).toContain("100 °C'lik küçük bir metal parça 20 °C'lik rüzgârda soğuyor. İlk dakikada 40 °C soğudu.");
    const left = 100 - 20 - 40;
    expect(q3.right).toBe(`${left * (left / 80)} °C`);
    expect(q3.why).toContain(`${100 - 20} °C'lik farkın yarısı kapandı.`);
    expect(q3.why).toContain(`kalan ${left} °C'nin yarısı`);
    expect(q3.labels).toEqual(['40 °C', '10 °C', '20 °C']);
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'a', 'c']);
    for (const item of quiz) for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text), item.id).not.toContain(item.right);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek, derin formüller, türetim ve kartların sayıları elle yapılan hesapla tutar', () => {
    const { worked, formulas, derivation, applications } = concept.data;
    expect(squash(worked.intro)).toBe(
      "3 mm çapındaki çelik çubuk 20 °C'den, karıştırılan 90 °C'lik suya daldırılıyor. Çelikte ρ = 7900 kg/m³ ve c = 500 J/(kg·K); suda h = 1000 W/(m²·K) varsay.",
    );
    const steps = worked.steps.map((step) => squash(step.text));
    const tau = rod(1000);
    expect([7900 * 500 * 0.003, 4 * 1000]).toEqual([11_850, 4000]);
    expect(steps[0]).toBe(`Pay 7900 kg/m³ × 500 J/(kg·K) × 0,003 m = 11.850 J/(m²·K), payda 4 × 1000 W/(m²·K) = 4000 W/(m²·K). τ = 11.850/4000 = ${comma(tau, 2)} s.`);
    const way = Math.round(0.63 * 70);
    expect(steps[1]).toBe(`Basamak 90 − 20 = 70 °C'dir. ${comma(tau, 2)} s sonra ${percent(1)}'ü alınır: 0,63 × 70 °C = ${way} °C, çubuk 20 + ${way} = ${20 + way} °C'dedir.`);
    expect(Math.round(20 + 70 * share(1))).toBe(20 + way);
    expect(squash(worked.steps[2]!.title)).toBe(`Yolun ${percent(3)}'i`);
    expect(steps[2]).toBe(`3τ = 3 × ${comma(tau, 2)} s = ${comma(3 * tau, 1)} s beklemek gerekir.`);
    expect(steps[3]).toBe(`Havada h = 10 W/(m²·K) varsay: h yüz kat küçülür, τ yüz kat uzar. ${Math.round(rod(10))} s, yaklaşık ${Math.round(rod(10) / 60)} dakika.`);
    expect(rod(10) / tau).toBeCloseTo(100, 9);
    // Tek sıcaklık varsayımı bu çubukta tutar: Bi = h·(d/4)/k, paslanmaz çelik gibi düşük bir k (15 W/(m·K)) ile bile
    expect((1000 * 0.003) / 4 / 15).toBeLessThan(0.1);

    const { faded } = worked;
    expect(faded.given).toEqual({ water: 60, tau: 8, time: 16 });
    expect(squash(faded.prompt)).toContain("Zaman sabiti 8 s olan bir termometre 20 °C'den 60 °C'lik suya daldırılıyor. 16 s sonraki");
    expect(squash(faded.fields[0]!.hint)).toBe("16 s iki τ'dur: 40 °C'yi iki kez 0,37 ile çarp.");
    const answer = solve(faded.given);
    expect(Math.abs(40 * 0.37 ** 2 - answer.remaining) / answer.remaining).toBeLessThan(faded.fields[0]!.tolerance);
    expect(Math.abs(60 - 40 * 0.37 ** 2 - answer.temp) / answer.temp).toBeLessThan(faded.fields[1]!.tolerance);
    // Kalan farkı çıkarmayı unutan (60) cevap kabul edilmez.
    expect((60 - answer.temp) / answer.temp).toBeGreaterThan(faded.fields[1]!.tolerance);

    const settle = formulas.find((formula) => formula.id === 'oturma')!;
    expect(settle.latex).toContain(`\\ln 50 \\approx ${comma(Math.log(50), 1).replace(',', '{,}')}`);
    expect(squash(settle.note!)).toContain(`20 °C'lik basamakta ${comma(Math.log(20), 2)}τ, 60 °C'likte ${comma(Math.log(60), 2)}τ sürer`);
    expect(squash(derivation[2]!.text)).toContain(`e⁻¹ = ${comma(Math.exp(-1), 2)}`);
    expect(squash(derivation[3]!.text)).toBe("Teğetin yüksekliği rt/τ'dur; r'ye tam t = τ anında varır.");
    // Kartların bağı: kılıflı algılayıcı, bu sayfada τ'su iki katına çıkan termometredir ve PID sayfasına gider.
    expect(applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['algilayici', 'genuine', 'uc-tau', 'me.control.feedback.pid-control'],
      ['kondansator', 'genuine', undefined, undefined],
      ['isitici', 'partial', undefined, undefined],
    ]);
  });

  it('yanılgı kartlarının sayıları ve yönleri modelden', () => {
    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    expect(squash(card('tau-is-arrival-time').whyWrong)).toContain(`τ anında yolun yalnızca ${percent(1)}'ü alınmıştır`);
    expect(squash(card('tau-is-arrival-time').correct)).toContain(`${percent(3)} için 3τ, ${percent(5)} için yaklaşık 5τ`);
    // Sabit hız iddiası: ikinci 5 saniyede alınan yol, her τ'da ilkinden azdır.
    expect(squash(card('constant-rate-rise').claim)).toContain('ilk 5 saniyede 30 °C ısındıysa sonraki 5 saniyede 30 °C daha ısınır');
    for (const tau of grid('tau')) expect(respond(80, tau, 10).temp - respond(80, tau, 5).temp).toBeLessThan(respond(80, tau, 5).temp - START);
    expect(squash(card('constant-rate-rise').correct)).toContain('Eğri bu yüzden başta dik, sona doğru yatıktır.');
  });
});
