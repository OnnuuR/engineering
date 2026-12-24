import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/pid/text';
import { HORIZON, START_TEMP, STEP, TARGET_TEMP, TAU_OVEN, TAU_SENSOR, integralLimit, isStable, overshoot, respond, settlingTime, type Gains } from '@/lib/physics/pid';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, incomingCards, simOf, squash } from '../support/page';
import { symbolsIn } from '../support/symbols';

/**
 * PID Kontrol sayfasına özgü iddialar: çekirdek cümleleri, görevler, hazır ayarlar, quiz ve çözümlü örnek,
 * ulaşılabilen 5330 durumun modeline karşı. Bütün sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.control.feedback.pid-control');
const config = concept.data.sim!;
const sim = simOf(concept);
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults);
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
const grid = (id: keyof Gains) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);

/** Durumun sonuçları, tanımdan değil fizikten: kalıcı hata burada benzetimin kendisinden okunur. */
interface State extends Gains {
  stable: boolean;
  os: number;
  ts: number | null;
  response: ReturnType<typeof respond>;
}
const key = ({ kp, ki, kd }: Gains) => `${kp}/${ki}/${kd}`;
const solve = (gains: Gains): State => {
  const response = respond(gains);
  const stable = isStable(gains);
  return { ...gains, stable, os: overshoot(response), ts: settlingTime(response, gains.ki > 0 ? 0 : STEP / (1 + gains.kp)), response };
};
const states = new Map<string, State>();
for (const kp of grid('kp')) for (const ki of grid('ki')) for (const kd of grid('kd')) states.set(key({ kp, ki, kd }), solve({ kp, ki, kd }));
const all = [...states.values()];
const near = (s: State, patch: Partial<Gains>): State | undefined => states.get(key({ kp: s.kp, ki: s.ki, kd: s.kd, ...patch }));

type Challenge = (typeof config.challenges)[number];
const [erase, brake] = config.challenges as [Challenge, Challenge];
const quantities = new Map(all.map((s) => [key(s), sim.solve({ kp: s.kp, ki: s.ki, kd: s.kd })]));
const holds = (gains: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...gains, ...quantities.get(key(gains as unknown as Gains))! });
const row = (gains: SimParams, id: string) => squash(readoutRows(sim.solve(gains), false).find((entry) => entry.id === id)!.value);

const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u).filter(Boolean);
const body = concept.body.trim().split(/\n\s*\n/u).map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('PID Kontrol', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(all).toHaveLength(10 * 41 * 13);
    type Check = (s: State) => boolean;
    const always: Check = () => true;
    const samples = [10, 60, 200, 500, 800];
    const { temp: shownTemp, p: shownP } = states.get(key(shown as unknown as Gains))!.response;
    const gate: Check = () => shown.kp === 4 && Math.round(shownTemp.at(-1)!) === 100 && TARGET_TEMP - 100 === 20 && Math.round(shownP.at(-1)!) === 80;
    // P = Kp·e: hatayla aynı işaret, sıfır hatada sıfır, küçülen hatada küçülen katkı.
    const proportional: Check = ({ kp, response: r }) => samples.every((n) => Math.abs(r.p[n]! - kp * (TARGET_TEMP - r.temp[n]!)) < 1e-6);
    // D = −Kd·(ölçülen eğim), eğim merkezî farkla
    const slope: Check = ({ kd, response: r }) =>
      samples.slice(0, 4).every((n) => Math.abs(r.d[n]! + (kd * (r.temp[n + 1]! - r.temp[n - 1]!)) / 0.1) < 1 + 0.02 * Math.abs(r.d[n]!));
    // I'nın artışı hatanın işaretindedir: hedefin altında büyür, hedefte durur.
    const accumulates: Check = ({ ki, response: r }) =>
      ki === 0 || samples.slice(0, 4).every((n) => Math.abs(r.i[n + 1]! - r.i[n - 1]! - ki * (TARGET_TEMP - r.temp[n]!) * 0.1) < 0.01 * (1 + ki) + 1e-3 * Math.abs(r.i[n]!));
    const erases: Check = (s) => s.ki === 0 || !s.stable || s.ts === null || Math.abs(s.response.temp.at(-1)! - TARGET_TEMP) <= 2;
    const brakes: Check = ({ kd, response: r }) => kd === 0 || r.d.slice(1, 20).every((d) => d < 0);
    const more: Check = (s) => {
      const next = near(s, { ki: Math.round((s.ki + 0.1) * 10) / 10 });
      return !next || !next.stable || next.os >= s.os - 1e-9;
    };
    const limit: Check = ({ kp, ki, kd, stable }) => stable === ((TAU_OVEN + TAU_SENSOR + kd) * (1 + kp) > TAU_OVEN * TAU_SENSOR * ki + 1e-9);
    const limitGrows: Check = ({ kp, kd }) => integralLimit({ kp: kp + 1, kd }) > integralLimit({ kp, kd }) && integralLimit({ kp, kd: kd + 1 }) > integralLimit({ kp, kd });
    const live: Check = ({ kp, ki, kd }) => row({ kp, ki, kd }, 'limit').startsWith(comma(((TAU_OVEN + TAU_SENSOR + kd) * (1 + kp)) / (TAU_OVEN * TAU_SENSOR) + 1e-9, 2));
    const erased: Check = (s) => !holds({ kp: s.kp, ki: s.ki, kd: s.kd }, erase) || (s.ki > 0 && s.os >= 0.5 && Math.abs(s.response.i.at(-1)! - STEP) < 15);
    const braked: Check = (s) => !holds({ kp: s.kp, ki: s.ki, kd: s.kd }, brake) || (s.kd > 0 && s.kp > 4 && s.os < 15.5);
    const table: ReadonlyArray<[string, Check]> = [
      ["Fırının düğmesini 120 °C'ye çevirdin.", () => TARGET_TEMP === 120],
      ['Elektronik devre sıcaklığı ölçüyor ve ısıtıcının gücünü ayarlıyor.', always],
      ['Peki gücü ne kadar açacağına neye bakarak karar veriyor?', always],
      ["20 °C'deki fırının hedefini 120 °C yapıyorsun.", () => START_TEMP === 20 && TARGET_TEMP === 120],
      ['Kontrolcü yalnız P: ısıtıcının gücünü, hedef ile ölçülen sıcaklığın farkıyla (hatayla) orantılı açıyor.', (s) => shown.ki === 0 && shown.kd === 0 && proportional(s)],
      ['Yeterince beklersen sıcaklık nerede durur?', always],
      ["Hedefte hata sıfır olurdu; P'nin itmesi de sıfırlanır, fırın soğurdu.", proportional],
      ["Sıcaklık 100 °C'de durur: hedefin 20 °C altında.", gate],
      ["Sıcaklık 100 °C'de durur.", gate],
      ["Kalan 20 °C'lik hata, K_p = 4 ile 80 °C'lik kontrol sinyali üretir; fırını başlangıcın 80 °C üstünde tutan da budur.", gate],
      ['Hedefin üstünde hata eksidir: P ısıtmaz, kısar.', proportional],
      ['Bu kazançla salınım kısa sürede söner.', () => settlingTime(respond(shown as unknown as Gains), 20)! < HORIZON / 3],
      ['Kontrolcü her an hatayı hesaplar: hedef eksi ölçülen sıcaklık.', proportional],
      ['Buna göre ısıtıcıya bir kontrol sinyali (u) yollar.', always],
      ['Burada u, sürekli verilseydi fırını sonunda kaç derece ısıtacağıyla ölçülür.', always],
      ['Sinyal üç katkının toplamıdır.', always],
      ['P (oransal) şimdiki hataya bakar.', proportional],
      ['Hata küçüldükçe katkısı küçülür; hata sıfırsa P de sıfırdır.', proportional],
      ['I (integral) birikmiş hataya bakar.', accumulates],
      ['Sıcaklık hedefin altında kaldıkça büyür, hata sıfırlanınca olduğu yerde kalır.', accumulates],
      ['Böylece kalıcı hatayı, yani sıcaklık oturduktan sonra hedefle arada kalan farkı siler.', erases],
      ['Ama sıcaklık hedefe vardığında birikmiş katkı fazla gelebilir.', always],
      ['Hedefin üstüne çıkılan bu miktara aşım denir.', always],
      ['D (türev) hatanın gidişine bakar.', slope],
      ['Sıcaklık yükselirken katkısı eksidir: hedefe varmadan frenler.', brakes],
      ['Bu, çoğu ayarda aşımı küçültür.', always],
      ['Ölçümdeki gürültüyü ise büyütür.', always],
      ["K_i'yi büyütmek aşımı artırır.", more],
      ['K_i kararlılık sınırına ulaşınca salınım sönmez.', limit],
      ['Bu sınır öbür iki kazanca bağlıdır: şu anki K_p ve K_d ile sınır {integralLimit}.', (s) => limitGrows(s) && live(s)],
      ['e hata, u kontrol sinyalidir; K_p, K_i ve K_d kazançlardır.', always],
      ['Isıtıcı, istenen her u değerini verebildiği sürece geçerlidir.', always],
      ['P şimdiki hataya, I birikmiş hataya, D hatanın gidişine bakar.', (s) => proportional(s) && accumulates(s) && slope(s)],
      ["P'nin katkısı K_p × hatadır: K_p = 5 iken 10 °C'lik hata 50 °C'lik sinyal üretir.", (s) => proportional(s) && 5 * 10 === 50],
      ['K_i sınırını aşarsa salınım büyür: sistem kararsızdır.', limit],
      ['Sınırı K_p ve K_d yükseltir.', limitGrows],
      ["I ile P'nin işi neden farklı?", always],
      ['Hata sıfırken ikisi ne yapar?', always],
      ['Kendi kelimelerinle yaz.', always],
      ["K_d = 0 iken kalıcı hatayı sıfırla; sıcaklık en çok 20 dk'da otursun.", always],
      ['K_d = 0, e_∞ = 0, en çok 20 dk', always],
      ['Birikmiş hataya bakan kazancı aç.', always],
      ['Azı geç siler, fazlası uzun süre salınır.', always],
      ['Isıtıcıyı artık I açık tutuyor: hata sıfırken bile birikmiş katkısı yerinde duruyor.', erased],
      ['Bedeli aşımdır.', erased],
      ['K_i en az 1,0 dk⁻¹ iken aşımı en çok %15 yap.', always],
      ['K_i ≥ 1,0 ve aşım ≤ %15', always],
      ["D frenler, ama tek başına yetmeyebilir: P'yi de büyüt.", braked],
      ["K_i'yi küçültmeden aşımı K_p ile K_d indirdi.", braked],
      ['Üç kazanç birlikte ayarlanır.', always],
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
    for (const state of all) for (const [sentence, check] of checks) if (!check(state)) wrong.push(`${key(state)}: ${sentence}`);
    expect(wrong.slice(0, 10)).toEqual([]);
    // "çoğu ayarda": aşımı olan kararlı durumların en az beşte dördünde bir adım D aşımı küçültür.
    const over = all.filter((s) => s.stable && s.os >= 0.5 && near(s, { kd: s.kd + 1 }));
    expect(over.filter((s) => near(s, { kd: s.kd + 1 })!.os < s.os).length / over.length).toBeGreaterThan(0.8);
  });

  it('kapının tek doğru seçeneği gösteri sonundaki modelin söylediğidir', () => {
    expect(shown).toEqual({ kp: 4, ki: 0, kd: 0 });
    const { temp } = respond(shown as unknown as Gains);
    const tail = temp.slice(-200);
    const final = temp.at(-1)!;
    const id = Math.max(...tail) - Math.min(...tail) > 1 ? 'salinir' : Math.abs(final - TARGET_TEMP) <= 2 ? 'hedefte' : final < TARGET_TEMP ? 'altinda' : 'ustunde';
    const right = concept.data.predict.options.filter((option) => option.correct);
    expect(right.map((option) => [option.id, option.label])).toEqual([[id, 'Hedefin altında']]);
  });

  it('kilitli kapının altındaki çekirdek ve bu sayfaya bağlanan kartlar kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((f) => !f.depth).map((f) => f.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/yalnız P|altında (?:durur|kalır)|hedefe varmaz|kalıcı hata bırakır|sıfır olmaz/iu);
    for (const text of incomingCards(concept.data.canonical_id)) expect(text).not.toMatch(/hedefin (?:altında|üstünde)|hedefe (?:varmaz|değil)|kalıcı hata/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['integralLimit']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['big-kp-removes-error']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/altında/iu);
    }
  });

  it('görevler: gösteri sonundan beş K_i değeriyle; ikincisi tek kazançla bitmez; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: keyof Gains, start: SimParams, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    expect(along('ki', shown, erase)).toEqual([0.4, 0.5, 0.6, 0.7, 0.8]);
    expect(along('ki', defaults, erase)).toEqual([]);
    for (const start of [defaults, shown]) {
      for (const id of ['kp', 'kd'] as const) expect(along(id, start, erase)).toEqual([]);
      for (const id of ['kp', 'ki', 'kd'] as const) expect(along(id, start, brake)).toEqual([]);
    }
    // Her Kp ≥ 2 için bir Ki vardır; ikinci görev Kp = 7'den başlar.
    expect(new Set(all.filter((s) => holds({ kp: s.kp, ki: s.ki, kd: s.kd }, erase)).map((s) => s.kp))).toEqual(new Set([2, 3, 4, 5, 6, 7, 8, 9, 10]));
    expect(along('kd', { kp: 8, ki: 1, kd: 0 }, brake)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(all.filter((s) => holds({ kp: s.kp, ki: s.ki, kd: s.kd }, brake)).length).toBeGreaterThan(20);
    const mismatched = all.filter((s) => {
      const gains = { kp: s.kp, ki: s.ki, kd: s.kd };
      const minutes = /^(\d+) dk$/.exec(row(gains, 'settling'))?.[1];
      const percent = /^%(\d+)$/.exec(row(gains, 'overshoot'))?.[1];
      return (
        holds(gains, erase) !== (s.kd === 0 && row(gains, 'error') === '0,0 °C' && minutes !== undefined && Number(minutes) <= 20) ||
        holds(gains, brake) !== (s.ki >= 1 && percent !== undefined && Number(percent) <= 15)
      );
    });
    expect(mismatched.map(key)).toEqual([]);
  });

  it('hazır ayarlar: görev tamamlamaz; açıklamalar modelden; yalnızca "Çok fazla I" kararsızdır', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['yalniz-p', { kp: 8, ki: 0, kd: 0 }],
      ['pi', { kp: 8, ki: 0.4, kd: 0 }],
      ['pid', { kp: 8, ki: 0.4, kd: 6 }],
      ['fazla-i', { kp: 4, ki: 3.5, kd: 0 }],
    ]);
    for (const preset of config.presets) {
      const after = sim.normalize(preset.values, shown);
      expect(after).toEqual(preset.values);
      for (const challenge of config.challenges) expect(holds(after, challenge), `${preset.id} ${challenge.id}`).toBe(false);
      expect(isStable(after as unknown as Gains), preset.id).toBe(preset.id !== 'fazla-i');
    }
    const text = config.presets.map((preset) => squash(preset.description!));
    const result = (k: number) => {
      const s = solve(config.presets[k]!.values as unknown as Gains);
      return { os: `aşım %${Math.round(s.os)}`, ts: `oturma süresi ${Math.round(s.ts!)} dk`, e: `kalıcı hata ${comma(s.ki > 0 ? 0 : STEP / (1 + s.kp), 1)} °C` };
    };
    expect(text[0]).toBe(`K_p = 8: ${result(0).e}, ${result(0).os}, ${result(0).ts}.`);
    expect(text[1]).toBe(`K_p = 8, K_i = 0,4 dk⁻¹: ${result(1).e}, ${result(1).os}, ${result(1).ts}.`);
    expect(text[2]).toBe(`PI ile aynı K_p ve K_i, K_d = 6 dk: ${result(2).os}, ${result(2).ts}.`);
    expect(text[3]).toBe(`K_p = 4, K_i = 3,5 dk⁻¹: kararlılık sınırı ${comma(50 / 16 + 1e-9, 2)} dk⁻¹ aşıldı, salınım sönmez.`);
  });

  it('quizin doğru seçenekleri modelden gelir; doğru seçenek tek başına en uzun değildir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    // q1: 12 = r/(1 + L) ve 7 = r/(1 + 2L) tek bir (r, L) çifti verir; hata her L'de artı kalır ve düşer.
    expect(q1.ask).toContain("12 °C'den 7 °C'ye");
    const loop = (12 - 7) / (2 * 7 - 12);
    const r = 12 * (1 + loop);
    expect([r / (1 + loop), r / (1 + 2 * loop)]).toEqual([12, 7]);
    const errors = [1, 2, 4, 40, 4000].map((k) => r / (1 + k * loop));
    expect(errors.every((e, i) => e > 0 && (i === 0 || e < errors[i - 1]!))).toBe(true);
    expect(q1.right).toBe('Azalır, ama hiç bitmez');
    // q2: oturunca yükü I taşır, P sıfırdır.
    const held = respond({ kp: 4, ki: 0.5, kd: 0 });
    expect(Math.abs(held.i.at(-1)!)).toBeGreaterThan(50 * Math.abs(held.p.at(-1)!));
    expect(q2.right).toBe('I: hata düşüşte birikti');
    // q3: sıcaklık sabitken D sıfırdır, kazanç ne olursa olsun.
    expect(Math.abs(respond({ kp: 4, ki: 0.5, kd: 12 }).d.at(-1)!)).toBeLessThan(2);
    expect(q3.right).toBe('Sıfır: eğim yoktur');
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve varsayımların sayıları elle yapılan hesapla tutar', () => {
    const [start, target, , kp] = [...squash(concept.data.worked.intro).matchAll(/\d+/gu)].map((match) => Number(match[0])) as [number, number, number, number];
    expect([start, target, kp]).toEqual([25, 325, 5]);
    const r = target - start;
    const e = r / (1 + kp);
    const steps = concept.data.worked.steps.map((step) => squash(step.text));
    expect(steps[0]).toBe(`r = ${target} − ${start} = ${r} °C`);
    expect(steps[1]).toBe(`e_∞ = ${r}/(1 + ${kp}) = ${e} °C; havya ${target} − ${e} = ${target - e} °C'de durur.`);
    expect(steps[2]).toBe(`Kontrol sinyali ${kp} × ${e} = ${kp * e} °C; havya da başlangıcın ${target - e} − ${start} = ${target - e - start} °C üstündedir.`);
    expect(kp * e).toBe(target - e - start);
    expect(steps[3]).toContain(`${r}/(1 + K_p) = 10 için K_p = ${r / 10 - 1} gerekir.`);
    expect(steps[3]).toContain(`${r} °C'lik sinyali I taşır`);
    const { faded } = concept.data.worked;
    expect(squash(faded.prompt)).toContain(`${START_TEMP} °C'den ${TARGET_TEMP} °C'ye yalnız P ile ısıtılıyor ve K_p = ${faded.given.kp}.`);
    expect(squash(faded.fields[0]!.hint)).toBe(`r = ${STEP} °C, payda 1 + ${faded.given.kp}`);
    // Kp = 3: e = 100/(1 + 3) = 25 °C, sıcaklık 120 − 25 = 95 °C'de durur.
    const result = sim.solve(faded.given);
    expect(faded.fields.map(({ quantity }) => result[quantity!])).toEqual([expect.closeTo(25, 9), expect.closeTo(95, 9)]);
    // İkinci alana kalıcı hatayı çıkarmayı unutan (120) ya da r'yi hedefin kendisi sayan (120 − 120/4 = 90) cevap kabul edilmez.
    // İkisi de payın en az iki katı uzaktadır; varsayılan %5'lik pay 90'ı ancak kıl payı elerdi (%5,3).
    for (const wrong of [TARGET_TEMP, TARGET_TEMP - TARGET_TEMP / 4]) expect(Math.abs(wrong - 95) / 95, String(wrong)).toBeGreaterThan(2 * faded.fields[1]!.tolerance);
    expect(squash(concept.data.assumptions[0]!)).toContain(`ısıl kütlesi (${TAU_OVEN} dk) ile algılayıcı (${TAU_SENSOR} dk)`);
  });

  it('tablo ve tanım kalıcı hatayı formüldeki simgesiyle yazar (e_∞); yalın e o anki hatadır', () => {
    // Sitenin ortak yargısı bunu göremez: tabloda yalın e, bitişik yazım değildir.
    const formula = (id: string) => concept.data.formulas.find((entry) => entry.id === id)!;
    const [steady] = symbolsIn(formula('kalici').latex);
    expect(steady!.written).toBe('e_∞');
    expect(readoutRows(sim.solve(shown), false).find((entry) => entry.id === 'error')!.symbol).toBe(steady!.written);
    expect(sim.quantities.steadyError!.symbol).toBe(steady!.written);
    expect(formula('pid').note).toMatch(/^e hata, /);
  });

  it('°C ve dk sayıya dar bölünemez boşlukla bağlıdır (dk ortak birim listesinde değil)', () => {
    const loose = [...stringsIn(concept.data), ...stringsIn(concept.cards), ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data))]
      .map(({ text }) => text)
      .filter((text) => /\d (?:°C|dk)/u.test(text));
    expect(loose).toEqual([]);
  });
});
