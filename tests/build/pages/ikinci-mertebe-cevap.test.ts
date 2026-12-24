import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/secondorder/text';
import { START_TEMP, STEP, TAU_OVEN, TAU_SENSOR, overshoot as overTarget, respond, steadyError } from '@/lib/physics/pid';
import { settlingTime, stepAt, stepRateAt, type SecondOrder } from '@/lib/physics/secondorder';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * İkinci Mertebe Cevap ve Aşım sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz,
 * kartlar, formüller ve çözümlü örnek, ulaşılabilen 2929 durumun modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = conceptOf('me.control.response.second-order-step');
const config = concept.data.sim!;
const sim = simOf(concept);
type Solved = Record<'peak' | 'overshoot' | 'peakTime' | 'settling', number>;
const defaults = sim.normalize(config.defaults) as unknown as SecondOrder;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, config.defaults) as unknown as SecondOrder;
const controls = new Set([...config.primary, ...config.secondary]);
const grid = (id: keyof SecondOrder) => (controls.has(id) ? gridOf(sim.range(id, config.defaults)) : [defaults[id]]);
const states: SecondOrder[] = grid('omega').flatMap((omega) => grid('zeta').map((zeta) => ({ omega, zeta })));
const solve = (params: SecondOrder | SimParams) => sim.solve({ ...params }) as unknown as Solved;
const at = (omega: number, zeta: number): SecondOrder => ({ omega, zeta });

/** Elle: aşımın payı ve tepe zamanı, doğrudan formülden */
const share = (zeta: number) => Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta ** 2));
const percent = (zeta: number) => `%${Math.round(100 * share(zeta))}`;
const summit = ({ omega, zeta }: SecondOrder) => Math.PI / (omega * Math.sqrt(1 - zeta ** 2));
/** Eğrinin kendisinden: hedefe ilk varış anı ve tepenin anı ile yüksekliği (0,001 s'lik adımla) */
function flight(p: SecondOrder) {
  let cross = 0;
  while (stepAt(p, cross) < 1) cross += 0.001;
  let top = cross;
  while (stepAt(p, top + 0.001) > stepAt(p, top)) top += 0.001;
  return { cross, speed: stepRateAt(p, cross), top, height: stepAt(p, top) };
}

type Challenge = (typeof config.challenges)[number];
const [string, sit] = config.challenges as [Challenge, Challenge];
const holds = (p: SecondOrder, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });
const row = (p: SecondOrder, id: string) => squash(readoutRows(sim.solve({ ...p }), false).find((entry) => entry.id === id)!.value);

const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\dζω])/u).filter(Boolean);
const body = concept.body.trim().split(/\n\s*\n/u).map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('İkinci Mertebe Cevap ve Aşım', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(101 * 29);
    type Check = (p: SecondOrder, q: Solved) => boolean;
    const always: Check = () => true;
    const [before, after] = [flight(defaults), flight(shown)];
    const near = (a: number, b: number, tolerance = 2e-3) => Math.abs(a - b) <= tolerance * Math.abs(b);
    const story: Check = () => comma(before.height, 2) === '1,37' && stepAt(defaults, 2 * before.top) < 1 && stepAt(defaults, 3 * before.top) > 1.05;
    const twice: Check = () => near(after.speed, 2 * before.speed) && near(after.top - after.cross, (before.top - before.cross) / 2, 0.01);
    const level: Check = () => comma(after.height, 2) === '1,37' && comma(before.height, 2) === '1,37';
    const sooner: Check = (p, q) => level(p, q) && comma(before.top, 2) === '3,29' && comma(after.top, 2) === '1,65';
    // İvme, eğrinin kendisinden (merkezî fark): kalan farkla orantılı itme eksi hızla orantılı fren
    const pushed: Check = (p) =>
      [0.3, 1.1, 2.6].every((t) => {
        const force = (stepRateAt(p, t + 1e-4) - stepRateAt(p, t - 1e-4)) / 2e-4;
        return Math.abs(force - (p.omega ** 2 * (1 - stepAt(p, t)) - 2 * p.zeta * p.omega * stepRateAt(p, t))) < 1e-5;
      });
    const starts: Check = (p) => stepRateAt(p, 0) === 0 && stepAt(p, 0.02) < 0.002 && stepRateAt(p, 0.1) > 0;
    // Aşım yalnızca ζ < 1 iken vardır; ζ ≥ 1 iken eğri hep yükselir ve hedefin altında kalır.
    const crosses: Check = (p) => (p.zeta < 1 ? stepAt(p, summit(p)) > 1 && stepRateAt(p, 1.2 * summit(p)) < 0 : [0.5, 2, 5, 8].every((t) => stepAt(p, t) < 1 && stepRateAt(p, t) > 0));
    const none: Check = (p, q) => p.zeta < 1 || (q.overshoot === 0 && row(p, 'overshoot') === 'yok' && crosses(p, q));
    const measured: Check = (p, q) => p.zeta >= 1 || (near(q.overshoot, 100 * (stepAt(p, q.peakTime) - 1), 1e-6) && Math.abs(stepRateAt(p, q.peakTime)) < 1e-9);
    const shrinks: Check = (p, q) => p.zeta >= 1 || solve({ ...p, zeta: p.zeta + 0.05 }).overshoot < q.overshoot;
    const earlier: Check = (p) => p.omega === 3 || [0.2, 0.5, 1].every((x) => stepAt({ ...p, omega: p.omega + 0.02 }, x / p.omega) > stepAt(p, x / p.omega));
    const settled: Check = (p, q) => [0, 0.1, 0.5, 1.3, 4].every((more) => Math.abs(stepAt(p, q.settling + more) - 1) <= 0.02 + 1e-9) && Math.abs(stepAt(p, q.settling - 0.002) - 1) > 0.02;
    const live: Check = (p, q) => squash(formatById(sim, sim.solve({ ...p }), 'settling')) === `${comma(q.settling, 1)} s`;
    // "Hafif sönüm" ζ ≤ 0,3'tür; "aşırı sönüm" gövdedeki tanımıyla her ζ > 1'dir. İkisi de orta sönümün (ζ 0,55-0,95) en geç oturanından geç oturur.
    const between = (min: number, max: number) => grid('zeta').filter((zeta) => zeta >= min && zeta <= max);
    const [light, middle, heavy] = [between(0.1, 0.3), between(0.55, 0.95), between(1.05, 1.5)];
    const lateAt = new Set(grid('omega').filter((omega) => {
      const time = (zeta: number) => settlingTime(at(omega, zeta));
      const slowest = Math.max(...middle.map(time));
      return [...light, ...heavy].every((zeta) => time(zeta) > slowest) && [0.1, 0.2, 0.3, 1.2, 1.5].every((zeta) => time(zeta) > 2 * time(0.8));
    }));
    const late: Check = ({ omega }) => lateAt.has(omega);
    const swings: Check = ({ omega }) => light.every((zeta) => [2, 3].every((k) => Math.abs(stepAt(at(omega, zeta), k * summit(at(omega, zeta))) - 1) > 0.02));
    const creeps: Check = (p, q) => late(p, q) && heavy.every((zeta) => crosses(at(p.omega, zeta), q));
    const magnitudes: Check = () => [[0.2, '9,8'], [0.7, '3,0'], [1.5, '5,3']].every(([zeta, text]) => comma(settlingTime(at(2, Number(zeta))), 1) === text);
    const quick: Check = (p, q) => !holds(p, string) || (p.omega > shown.omega && q.settling < solve({ ...p, omega: 2 }).settling && q.peak === solve({ ...p, omega: 1 }).peak);
    const lowered: Check = (p, q) => !holds(p, string) || (p.zeta > shown.zeta && solve({ ...p, zeta: shown.zeta }).peak > 1.2 && quick(p, q));
    const delayed: Check = ({ omega }) => [1, 1.1, 1.2, 1.3, 1.4].every((zeta) => settlingTime(at(omega, zeta + 0.1)) > settlingTime(at(omega, zeta))) && comma(settlingTime(at(Math.max(...grid('omega')), 1.5)), 1) === '3,6';
    const table: ReadonlyArray<[string, Check]> = [
      ['Drone\'a "bir metre yüksel" dedin.', always],
      ['Önce fazla yükseliyor, sonra geri iniyor; birkaç salınımdan sonra duruyor.', story],
      ['Ne kadar fazla yükseleceğini ne belirler?', always],
      ['Drone\'a "1 m yüksel" diyorsun.', always],
      ["1,37 m'ye çıkıyor, yani hedefi %37 aşıyor.", (p, q) => story(p, q) && percent(defaults.zeta) === '%37'],
      ['Kontrolcüyü yeniden ayarladın: hareketin temposu (doğal açısal frekans, ωₙ) iki katına çıktı, sönüm oranı (ζ) değişmedi.', () => shown.omega === 2 * defaults.omega && shown.zeta === defaults.zeta],
      ['Yeni aşım ne olur?', always],
      ['Hedefe gerçekten iki kat hızlı gelir, ama yarı sürede de durur.', twice],
      ["Tepe yine 1,37 m'dedir; oraya 3,29 s yerine 1,65 s'de varır.", sooner],
      ['Hedefe iki kat hızlı gelir, ama yarı sürede durur.', twice],
      ['Ne kadar aşacağını ζ, ne kadar çabuk olacağını ωₙ söyler.', (p, q) => sooner(p, q) && q.peak === solve({ ...p, omega: 1 }).peak && near(q.settling * p.omega, solve({ ...p, omega: 1 }).settling)],
      ['Hareket gerçekten iki kat çabuk söner, ama drone hedefe de iki kat hızlı gelir.', (p, q) => twice(p, q) && near(solve(shown).settling, solve(defaults).settling / 2)],
      ["Tepe yine 1,37 m'dedir.", level],
      ['Drone komutu alınca birden 1 m yukarıda olamaz: kütlesi vardır; önce hızlanmalı, sonra durmalıdır.', starts],
      ['Kontrolcü onu hedefe kalan farkla orantılı iter, hızıyla orantılı frenler.', pushed],
      ['İtmenin hızı değil ivmeyi belirlediği böyle sisteme ikinci mertebe sistem denir.', (p, q) => pushed(p, q) && starts(p, q)],
      ['Ani ve kalıcı komut bir basamaktır; verilen cevap basamak cevabıdır.', always],
      ['Frenin payını sönüm oranı (ζ) söyler.', pushed],
      ['ζ < 1 ise sistem az sönümlüdür: drone hedefi geçer, sonra geri döner.', crosses],
      ['Hedefin üstüne çıktığı en büyük miktara, basamağın yüzdesi olarak, aşım denir; tepeye vardığı an tepe zamanıdır.', measured],
      ['ζ = 1 (kritik sönümlü) ve ζ > 1 (aşırı sönümlü) iken aşım yoktur.', none],
      ['Hareketin temposunu doğal açısal frekans (ωₙ) söyler: ζ sabitken ωₙ büyüdükçe drone hedefe daha erken yaklaşır.', earlier],
      ["Drone'un, hedefin iki yanındaki %2'lik banda girip bir daha çıkmaması için geçen süreye oturma süresi denir; şu an {settling}.", (p, q) => settled(p, q) && live(p, q)],
      ['Hafif sönümde drone uzun süre salınır; aşırı sönümde salınmaz, ama hedefe sürünerek yaklaşır.', (p, q) => swings(p, q) && creeps(p, q)],
      ["y kalkış yerinden yükseklik, r istenen yükselme, ζ sönüm oranı, ωₙ doğal açısal frekanstır.", always],
      ['Motorlar istenen itkiyi verebildikçe geçerlidir.', always],
      ['ζ < 1 ise sistem oturacağı değeri aşar, ζ küçüldükçe daha çok; ζ ≥ 1 ise aşım yoktur.', (p, q) => crosses(p, q) && shrinks(p, q) && none(p, q)],
      ["ωₙ = 2 rad/s iken oturma süresi ζ = 0,2'de 9,8 s, 0,7'de 3,0 s, 1,5'te 5,3 s'dir.", magnitudes],
      ['ωₙ sabitken hafif sönüm salındırır, aşırı sönüm süründürür: ikisi de oturmayı geciktirir.', (p, q) => swings(p, q) && creeps(p, q)],
      ['Hafif sönüm de aşırı sönüm de oturmayı neden geciktirir?', late],
      ['Kendi kelimelerinle yaz.', always],
      ["Drone'u hızlandır ama ipe değdirme: ωₙ en az 2,50 rad/s, en yüksek nokta 1,20 m'nin altında.", always],
      ['ωₙ ≥ 2,50 ve tepe < 1,20 m', always],
      ["Önce ωₙ'yi büyüt ve tepenin yüksekliğine bak.", quick],
      ['Sonra aynı denemeyi ζ ile yap.', lowered],
      ['Tepeyi ipin altına ζ indirdi.', lowered],
      ['ωₙ yalnızca süreleri kısalttı.', quick],
      ["ζ en az 1,00 iken drone'u en geç 2,5 s'de oturt.", always],
      ['ζ ≥ 1,00 ve oturma ≤ 2,5 s', always],
      ["Önce ζ'yi 1,50'ye götür ve oturma süresine bak.", delayed],
      ["Sonra geri gel ve ωₙ'yi büyüt.", (p) => !holds(p, sit) || (p.zeta < 1.5 && p.omega > shown.omega)],
      ["Aşım ζ = 1'de biter.", none],
      ['Daha büyük sönüm yalnızca geciktirir: ζ = 1,50 iken en büyük ωₙ ile bile 3,6 s sürer.', delayed],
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
    for (const p of states) {
      const q = solve(p);
      for (const [sentence, check] of checks) if (!check(p, q)) wrong.push(`${JSON.stringify(p)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: tempo iki katına çıkınca tepe aynı yükseklikte kalır', () => {
    const { prompt, options } = concept.data.predict;
    expect([defaults, shown]).toEqual([{ omega: 1, zeta: 0.3 }, { omega: 2, zeta: 0.3 }]);
    const [before, after] = [flight(defaults).height, flight(shown).height];
    expect(squash(prompt)).toContain(`${comma(before, 2)} m'ye çıkıyor, yani hedefi %${Math.round(100 * (before - 1))} aşıyor.`);
    const id = Math.abs(after - before) < 1e-5 ? 'ayni' : after > before ? 'buyur' : 'kuculur';
    expect(options.filter((option) => option.correct).map((option) => option.id)).toEqual([id]);
    expect(options.map((option) => [option.id, option.label])).toEqual([
      ['buyur', 'Büyür: hedefe daha hızlı gelir'],
      ['ayni', 'Aynı kalır: yalnızca tempo artar'],
      ['kuculur', 'Küçülür: hareket çabuk söner'],
    ]);
    // Üç seçenek aynı biçimde ve yakın uzunluktadır.
    const lengths = options.map((option) => option.label.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(4);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((f) => !f.depth).map((f) => f.note ?? ''), concept.cards.selfExplainPrompt];
    for (const text of locked) {
      expect(squash(text)).not.toMatch(/iki kat|yarı|%37|1,37|yalnızca ζ|aynı|değişme|bağlı değil|etkilemez|biçim|ölçek/iu);
      // Tempo ile aşım hiçbir cümlede bir araya gelmez.
      for (const sentence of sentencesOf(text)) if (/ωₙ|tempo/u.test(sentence)) expect(sentence).not.toMatch(/aşım|aşar|tepe|geçer/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['settling']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['faster-overshoots-more']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id)))
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/aynı kal|değişmez|%37|1,37|yalnızca ζ|ωₙ/iu);
  });

  it('görevler: açılıştan ve gösteri sonundan iki kaydırıcıyla, birçok değerle; tek kaydırıcı ve hazır ayar bitirmez; koşul tabloyla aynı', () => {
    const done = (challenge: Challenge) => states.filter((p) => holds(p, challenge));
    // İp: ζ 0,50-1,50 (21 değer) × ωₙ 2,50-3,00 (26 değer)
    expect([done(string).length, Math.min(...done(string).map((p) => p.zeta)), Math.min(...done(string).map((p) => p.omega))]).toEqual([21 * 26, 0.5, 2.5]);
    // Oturma: ζ'nin her değeri için en küçük ωₙ; ζ = 1,20'den sonra hiçbir ωₙ yetmez.
    const least = Object.fromEntries([...new Set(done(sit).map((p) => p.zeta))].map((zeta) => [comma(zeta, 2), Math.min(...done(sit).filter((p) => p.zeta === zeta).map((p) => p.omega))]));
    expect(least).toEqual({ '1,00': 2.3, '1,05': 2.52, '1,10': 2.72, '1,15': 2.92 });
    expect(done(sit)).toHaveLength(36 + 25 + 15 + 5);
    for (const challenge of config.challenges) {
      for (const start of [defaults, shown])
        for (const id of ['omega', 'zeta'] as const)
          expect(grid(id).filter((value) => holds({ ...start, [id]: value }, challenge)), `${challenge.id} ${id}`).toEqual([]);
      for (const preset of config.presets) for (const start of states.filter((_, i) => i % 97 === 0)) expect(holds(sim.normalize(preset.values, { ...start }) as unknown as SecondOrder, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
    const read = (p: SecondOrder, id: string) => Number(row(p, id).replace(/[^\d,]/g, '').replace(',', '.'));
    const mismatched = states.filter((p) => holds(p, string) !== (p.omega >= 2.5 && read(p, 'peak') < 1.2) || holds(p, sit) !== (p.zeta >= 1 && read(p, 'settling') <= 2.5));
    expect(mismatched).toEqual([]);
  });

  it('hazır ayarların durumu ve açıklaması modelden; üçü de aynı tempodadır', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['hafif-sonum', 'Hafif sönüm', { omega: 2, zeta: 0.2 }],
      ['orta-sonum', 'Orta sönüm', { omega: 2, zeta: 0.7 }],
      ['asiri-sonum', 'Aşırı sönüm', { omega: 2, zeta: 1.5 }],
    ]);
    for (const { values, description } of config.presets) {
      const p = values as unknown as SecondOrder;
      const top = p.zeta < 1 ? `aşım ${percent(p.zeta)}` : 'aşım yok';
      expect(squash(description!)).toBe(`ωₙ = ${p.omega} rad/s, ζ = ${comma(p.zeta, 1)}: ${top}, oturma süresi ${comma(settlingTime(p), 1)} s.`);
      expect(settlingTime(p)).toBeCloseTo({ 0.2: 9.801, 0.7: 2.989, 1.5: 5.327 }[p.zeta]!, 2);
    }
    expect([percent(0.2), percent(0.7)]).toEqual(['%53', '%5']);
  });

  it('quiz: doğru seçenekler ve sayılar modelden; harfleri farklı; seçenekler aynı biçimde', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      const labels = item.options.map((option) => squash(option.label));
      return { ...item, labels, right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    type Item = (typeof quiz)[number];
    const [q1, q2, q3] = quiz as [Item, Item, Item];
    // q1: aşımı %16 yapan ζ = 0,5'tir; tepe zamanı 0,6 s'den 0,3 s'ye. Üç seçeneğin yeni cevabı:
    expect(q1.ask).toContain('aşım %16, tepe zamanı 0,6 s. Yeni ayarda aşım yine %16, tepe zamanı 0,3 s.');
    const old = at(Math.PI / (0.6 * Math.sqrt(0.75)), 0.5);
    expect([percent(0.5), comma(summit(old), 1)]).toEqual(['%16', '0,6']);
    const answers = { a: at(2 * old.omega, old.zeta), b: at(2 * old.omega, 2 * old.zeta), c: at(old.omega, old.zeta / 2) };
    const fits = Object.entries(answers).filter(([, p]) => p.zeta < 1 && percent(p.zeta) === '%16' && comma(summit(p), 1) === '0,3').map(([id]) => id);
    expect(fits).toEqual([q1.correct]);
    expect(q1.labels).toEqual(['ωₙ iki katına çıktı, ζ aynı kaldı', 'ωₙ de ζ de iki katına çıktı', 'ζ yarıya indi, ωₙ aynı kaldı']);
    expect(q1.why).toBe("Aşım aynıysa ζ de aynıdır: ζ büyüseydi aşım küçülür, küçülseydi büyürdü. Süreyi yarıya indiren ωₙ'dir.");
    expect(share(0.6) < share(0.5) && share(0.4) > share(0.5)).toBe(true);
    // q2: aynı ωₙ ile üç ζ'nin oturma süresi; yanılgı sahibi en büyüğünü seçer.
    const options = [1.8, 0.8, 0.1];
    const times = options.map((zeta) => settlingTime(at(1, zeta)));
    expect(q2.ask).toContain('ζ = 1,4');
    expect(q2.labels).toEqual(["1,8'e çıkarılmalı", "0,8'e indirilmeli", "0,1'e indirilmeli"]);
    expect(q2.correct).toBe(['a', 'b', 'c'][times.indexOf(Math.min(...times))]);
    expect(times[0]!).toBeGreaterThan(settlingTime(at(1, 1.4)));
    expect(times[2]!).toBeGreaterThan(settlingTime(at(1, 1.4)));
    expect(q2.why).toBe("Fren zaten ağır basıyor: 1,8 daha da süründürür, 0,1 ise uzun süre salındırır. En çabuk 0,8 oturur; aşımı %2'nin altındadır.");
    expect(share(0.8)).toBeLessThan(0.02);
    // q3: basamak 2 m; %16'sı 0,32 m. Çeldiriciler: 16 cm ve 5 m'nin %16'sı
    expect(q3.ask).toContain("3 m'de asılı duran drone'a \"5 m'ye çık\" deniyor. Aşım %16 ise");
    expect(q3.labels).toEqual([`${comma(5 + 0.16, 2)} m`, `${comma(5 + 0.16 * 5, 2)} m`, `${comma(5 + 0.16 * (5 - 3), 2)} m`]);
    expect(q3.right).toBe('5,32 m');
    expect(q3.why).toBe("Aşım basamağın yüzdesidir. Basamak 5 − 3 = 2 m, onun %16'sı 0,32 m'dir: 5 + 0,32 = 5,32 m.");
    expect(quiz.map((item) => item.correct)).toEqual(['a', 'b', 'c']);
    for (const item of quiz) for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text), item.id).not.toContain(item.right);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('tekrar kartlarının cevapları tam metniyle ve modelden', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Sönüm oranı 0,3; 0,5 ve 0,7 iken aşım yaklaşık yüzde kaçtır?', `${percent(0.3)}, ${percent(0.5)} ve ${percent(0.7)}.`],
      ['ζ aynı kalıp ωₙ iki katına çıkarsa aşıma ve oturma süresine ne olur?', 'Aşım değişmez, oturma süresi yarıya iner.'],
      ['Basamak cevabı hangi sönüm oranlarında oturacağı değeri hiç aşmaz?', 'ζ ≥ 1 iken: kritik ve aşırı sönümlü sistemde.'],
      ["ωₙ sabitken ζ 0,7'den 1,5'e çıkarsa oturma süresine ne olur? Neden?", 'Uzar. Fren ağır basar, sistem hedefe sürünerek yaklaşır.'],
    ]);
    expect([percent(0.3), percent(0.5), percent(0.7)]).toEqual(['%37', '%16', '%5']);
    for (const zeta of [0.2, 0.7, 1.5]) {
      expect(solve(at(2, zeta)).overshoot).toBe(solve(at(1, zeta)).overshoot);
      expect(solve(at(2, zeta)).settling / solve(at(1, zeta)).settling).toBeCloseTo(0.5, 9);
    }
    expect(settlingTime(at(2, 1.5))).toBeGreaterThan(settlingTime(at(2, 0.7)));
  });

  it('formüller ve türetim tam metniyle; bağıntılar modeldekidir', () => {
    const { formulas, derivation } = concept.data;
    expect(formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['denklem', '\\ddot{y} + 2\\zeta\\omega_n\\dot{y} + \\omega_n^2 y = \\omega_n^2 r', false],
      ['asim', '\\frac{y_\\text{tepe} - r}{r} = e^{-\\pi\\zeta/\\sqrt{1-\\zeta^2}}', true],
      ['tepe-zamani', 't_p = \\frac{\\pi}{\\omega_d}, \\qquad \\omega_d = \\omega_n\\sqrt{1-\\zeta^2}', true],
      ['oturma', 't_{\\%2} \\approx \\frac{4}{\\zeta\\,\\omega_n}', true],
    ]);
    const notes = formulas.map((formula) => squash(formula.note ?? ''));
    expect(notes[1]).toBe(`ζ < 1 iken geçerlidir. Formülde ωₙ yoktur: aşımı yalnızca ζ belirler. ζ = 0,3'te ${percent(0.3)}, 0,5'te ${percent(0.5)}, 0,7'de ${percent(0.7)}.`);
    const rough = (zeta: number) => Math.round(100 * (4 / zeta / settlingTime(at(1, zeta)) - 1));
    expect(notes[2]).toBe('ωd sönümlü açısal frekanstır: az sönümlü sistem hedefin çevresinde bu frekansla salınır. ζ sabitken bütün süreler ωₙ ile ters orantılıdır.');
    for (const zeta of [0.1, 0.5, 0.9]) for (const id of ['peakTime', 'settling'] as const) expect(3 * solve(at(3, zeta))[id], `${id} ${zeta}`).toBeCloseTo(solve(at(1, zeta))[id], 9);
    expect(notes[3]).toBe(`Yalnızca hafif sönümde iyi bir kestirimdir. ζ = 0,8'de gerçek süreden %${rough(0.8)} uzun, ζ = 1,5'te %${-rough(1.5)} kısa çıkar. Simülasyon süreyi eğriden okur.`);
    // "Hafif sönümde iyi": ζ ≤ 0,2 iken hata %5'i geçmez.
    for (const zeta of [0.1, 0.15, 0.2]) expect(Math.abs(rough(zeta))).toBeLessThanOrEqual(5);
    expect(derivation.map((step) => step.latex)).toEqual([
      'm\\ddot{y} = K_p\\,(r - y) - K_d\\,\\dot{y}',
      '\\begin{gathered} \\ddot{y} + 2\\zeta\\omega_n\\dot{y} + \\omega_n^2 y = \\omega_n^2 r \\\\ \\omega_n = \\sqrt{\\frac{K_p}{m}}, \\quad \\zeta = \\frac{K_d}{2\\sqrt{K_p m}} \\end{gathered}',
      '\\begin{aligned} y &= r\\left(1 - e^{-\\zeta\\omega_n t}\\,s\\right) \\\\ s &= \\cos\\omega_d t + \\frac{\\zeta\\omega_n}{\\omega_d}\\sin\\omega_d t \\end{aligned}',
      '\\begin{gathered} \\dot{y} = 0 \\;\\Rightarrow\\; t_p = \\frac{\\pi}{\\omega_d} \\\\ \\frac{y(t_p) - r}{r} = e^{-\\zeta\\omega_n\\pi/\\omega_d} \\end{gathered}',
    ]);
    expect(derivation.map((step) => [step.title, squash(step.text)])).toEqual([
      ['Kuvvetler', 'Kp kalan farkın, Kd hızın kazancıdır. Askıdaki itki ağırlığı taşır; denklemde yalnızca ek itki vardır.'],
      ['Standart biçim', "İki yan kütleye bölünür. Kp hem ωₙ'yi hem ζ'yi değiştirir: yalnız Kp büyürse ωₙ büyür, ζ küçülür."],
      ['Az sönümlü çözüm', 'Başta yükseklik de hız da sıfırdır. Zaman yalnızca ωₙt çarpımıyla girer: ωₙ eğriyi yatayda sıkıştırır, biçimini ζ belirler.'],
      ['Tepe', 'Hız, e^(−ζωₙt)·sin(ωd·t) ile orantılıdır; ilk kez yarım dönem sonra sıfırlanır. ωd yerine ωₙ√(1 − ζ²) yazınca üstte ωₙ sadeleşir.'],
    ]);
    // Üçüncü adımın yazdığı çözüm ile dördüncünün üssü, modelin eğrisidir.
    for (const p of [at(1.5, 0.5), at(2, 0.3), at(3, 0.8)]) {
      const damped = p.omega * Math.sqrt(1 - p.zeta ** 2);
      for (const t of [0.4, 1.7, 3]) {
        const written = 1 - Math.exp(-p.zeta * p.omega * t) * (Math.cos(damped * t) + ((p.zeta * p.omega) / damped) * Math.sin(damped * t));
        expect(stepAt(p, t)).toBeCloseTo(written, 12);
        expect(stepAt(at(1, p.zeta), p.omega * t)).toBeCloseTo(written, 12);
        // Dördüncü adım: hızın e^(−ζωₙt)·sin(ωd·t)'ye oranı sabittir.
        expect(stepRateAt(p, t) / (Math.exp(-p.zeta * p.omega * t) * Math.sin(damped * t))).toBeCloseTo(p.omega ** 2 / damped, 9);
      }
      expect(flight(p).height - 1).toBeCloseTo(Math.exp((-p.zeta * p.omega * Math.PI) / damped), 5);
      expect(flight(p).top).toBeCloseTo(Math.PI / damped, 2);
    }
    expect(concept.data.breaks.map(({ condition, why }) => [condition, squash(why)])).toEqual([
      ['Motorlar sınırına dayanınca', "Kalkışta istenen ivme ωₙ²r'dir: 1 m'lik basamakta ve 3 rad/s'de 9 m/s². Basamak büyür de motorlar bunu veremezse drone daha geç hızlanır; süreler uzar ve aşım basamağın boyuna da bağlı olur."],
      ['Fren, hız yerine hatanın değişimine bakarsa', "Komut değiştiği an hata sıçrar ve drone'a fazladan bir itme gelir. Aşım, formülün verdiğinden büyük çıkar."],
      ['Araya başka bir gecikme girerse', 'Motorun hızlanması ya da ölçüm gecikirse fren geç kalır ve aşım artar. Gecikme, hareketin temposuna göre çok kısaysa ikinci mertebe model yine iyi bir yaklaşıklıktır.'],
    ]);
    expect(stepRateAt(at(3, 0.7), 1e-6) / 1e-6).toBeCloseTo(9, 3);
    // Fren hatanın değişimine bakınca cevaba (2ζ/ωₙ)·y′ eklenir; tepesi formülün verdiğinden yüksektir.
    for (const zeta of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(Math.max(...Array.from({ length: 800 }, (_, i) => stepAt(at(1, zeta), i / 100) + 2 * zeta * stepRateAt(at(1, zeta), i / 100)))).toBeGreaterThan(1.01 + share(zeta));
  });

  it('çözümlü örnek ve "Sıra sende" elle yapılan hesapla tutar', () => {
    const { worked } = concept.data;
    const [m, kp, kd] = [2, 4.5, 3];
    const gains = (stiffness: number) => at(Math.sqrt(stiffness / m), kd / (2 * Math.sqrt(stiffness * m)));
    expect(squash(worked.intro)).toBe(
      "Kütlesi 2 kg olan bir drone'un kontrolcüsü, hedefe kalan her metre için 4,5 N iter (Kp = 4,5 N/m) ve hızın her 1 m/s'si için 3 N frenler (Kd = 3 N·s/m).",
    );
    // Öğrenci hesabı bu iki formülle yapar.
    expect(worked.steps.map(({ title, latex }) => [title, latex])).toEqual([
      ['Doğal açısal frekans', '\\omega_n = \\sqrt{K_p/m}'],
      ['Sönüm oranı', '\\zeta = \\frac{K_d}{2\\sqrt{K_p m}}'],
      ['Aşım ve tepe zamanı', undefined],
      ['Yalnız Kp iki katına çıkarsa', undefined],
    ]);
    const steps = worked.steps.map((step) => squash(step.text));
    const [first, second] = [gains(kp), gains(2 * kp)];
    expect([first.omega, first.zeta]).toEqual([1.5, 0.5]);
    expect(steps[0]).toBe('ωₙ = √(4,5 N/m ÷ 2 kg) = 1,50 rad/s');
    expect(steps[1]).toBe('2√(4,5 N/m × 2 kg) = 6 N·s/m, ζ = 3/6 = 0,50');
    expect(2 * Math.sqrt(kp * m)).toBe(6);
    const root = Number(Math.sqrt(1 - 0.25).toFixed(2));
    expect([comma(Math.exp((-3.14 * 0.5) / root), 2), comma(3.14 / (1.5 * root), 1)]).toEqual(['0,16', '2,4']);
    expect(steps[2]).toBe(`√(1 − 0,50²) = ${comma(root, 2)}. Aşım e^(−3,14 × 0,50/0,87) = 0,16, yani ${percent(0.5)}. Tepe zamanı 3,14/(1,50 × 0,87) = ${comma(summit(first), 1)} s.`);
    expect(steps[3]).toBe(
      `Kp = 9 N/m olur: ωₙ = √(9/2) = ${comma(second.omega, 2)} rad/s, ζ = 3/(2√(9 × 2)) = ${comma(second.zeta, 2)}. Drone çabuklaşır, aşım da ${percent(second.zeta)}'e çıkar. Aşımı büyüten hız değil, küçülen ζ'dir.`,
    );
    expect(percent(second.zeta)).toBe('%31');

    const { faded } = worked;
    expect(faded.given).toEqual({ omega: 2.5, zeta: 0.6 });
    expect(squash(faded.prompt)).toContain('Sönüm oranı 0,60, doğal açısal frekansı 2,50 rad/s olan');
    expect(faded.fields.map(({ id, unit, quantity }) => [id, unit, quantity])).toEqual([['tepe', 's', 'peakTime'], ['asim', '%', 'overshoot']]);
    expect(squash(faded.fields[0]!.hint)).toBe("√(1 − 0,60²) = 0,80 ve ωd = 2,50 × 0,80 rad/s. Tepe zamanı π/ωd'dir.");
    expect(squash(faded.fields[1]!.hint)).toBe("Aşım e^(−π × 0,60/0,80)'dir; yüzdesi için 100 ile çarp.");
    const key = solve(faded.given);
    // Elle: √(1 − 0,36) = 0,8; ωd = 2 rad/s; π/2 = 1,571 s; 100·e^(−0,75π) = 9,48
    expect(key.peakTime).toBeCloseTo(1.571, 3);
    expect(key.overshoot).toBeCloseTo(9.478, 3);
    // ωd yerine ωₙ kullanan (π/2,5 = 1,26 s) ve kökü unutan (100·e^(−0,6π) = 15) cevap kabul edilmez.
    expect(Math.abs(Math.PI / 2.5 - key.peakTime) / key.peakTime).toBeGreaterThan(faded.fields[0]!.tolerance);
    expect(Math.abs(100 * Math.exp(-0.6 * Math.PI) - key.overshoot) / key.overshoot).toBeGreaterThan(faded.fields[1]!.tolerance);
  });

  it('yanılgı ve gerçek dünya kartlarının sayıları, yönleri ve bağları', () => {
    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    const damping = card('more-damping-settles-faster');
    expect(squash(damping.whyWrong)).toContain('ζ ≥ 1 iken aşım zaten yoktur; ek sönüm sistemi yalnızca yavaşlatır.');
    expect(squash(damping.correct)).toBe(
      `Oturma süresi orta sönümde kısadır. ωₙ = 2 rad/s iken ${[[0.2, "0,2'de"], [0.7, "0,7'de"], [1.5, "1,5'te"]].map(([zeta, text]) => `ζ = ${text} ${comma(settlingTime(at(2, Number(zeta))), 1)} s`).join(', ')}'dir.`,
    );
    // Kart, hareketi çabuklaştıran ayarın freni de değiştirdiğini söylemez: çözümlü örnekte yalnız Kp büyür, Kd aynı kalır.
    const faster = card('faster-overshoots-more');
    expect([faster.claim, faster.whyWrong, faster.correct].map(squash)).toEqual([
      "Drone'u hedefe daha hızlı gelecek biçimde ayarlarsam hızını alamaz, hedefi daha çok geçer.",
      'Yalnızca geliş hızına bakar. Hedefin ne kadar geçileceğini hız ile fren birlikte belirler.',
      'Tek başına hıza değil, frenin payına bak: adı sönüm oranıdır (ζ).',
    ]);
    const level = card('overshoot-is-share-of-level');
    expect(squash(level.claim)).toContain(`20 °C'den 120 °C'ye ısıtılan fırın en çok 130 °C'yi gördüyse aşım 10/120, yani %${Math.round((100 * 10) / 120)}'dir.`);
    expect(squash(level.correct)).toBe(`Aşılan miktarı basamağın boyuna böl: 10/${120 - 20} = %${(100 * 10) / (120 - 20)}.`);
    expect(concept.data.applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['terazi', 'genuine', 'hafif-sonum', undefined],
      ['firin', 'partial', undefined, 'me.control.feedback.pid-control'],
      ['top', 'misattributed', undefined, 'me.dynamics.impulse-momentum.impact-restitution'],
    ]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['ipe-degme', 'terazi'], ['oturt', 'firin']]);
    // Fırın, bağlandığı PID sayfasının modeliyle. O sayfa aşımı hedefe göre yazar; I kapalıyken ζ'nin verdiği pay ise oturulan değere göredir.
    expect(squash(concept.data.applications.find(({ id }) => id === 'firin')!.description)).toBe(
      "Fırının sıcaklığı da hedefi aşıp salınarak oturabilir. I kapalıyken sistem ikinci mertebedendir, ama hedefin altında oturur: ζ'nin verdiği aşım hedefe değil, oturduğu değere göredir. I açılınca mertebe üçe çıkar ve aşım yalnızca ζ'den hesaplanamaz.",
    );
    const oven = (kp: number, ki: number) => {
      const response = respond({ kp, ki, kd: 0 });
      const settled = STEP - steadyError({ kp, ki, kd: 0 })!;
      // I kapalıyken kapalı çevrim: τ₁τ₂s² + (τ₁ + τ₂)s + 1 + Kp
      const zeta = (TAU_OVEN + TAU_SENSOR) / (2 * Math.sqrt(TAU_OVEN * TAU_SENSOR * (1 + kp)));
      return [settled < STEP, percent(zeta), `%${Math.round(100 * ((Math.max(...response.temp) - START_TEMP) / settled - 1))}`, `%${Math.round(overTarget(response))}`];
    };
    expect([oven(4, 0), oven(8, 0)]).toEqual([[true, '%12', '%12', '%0'], [true, '%24', '%24', '%10']]);
    // I açılınca hedefe oturur, ama aynı ζ'nin verdiği pay artık tutmaz.
    expect(oven(8, 0.4)).toEqual([false, '%24', '%19', '%19']);
  });
});
