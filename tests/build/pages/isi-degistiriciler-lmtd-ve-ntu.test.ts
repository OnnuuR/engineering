import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/exchanger/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { comma, gridOf, squash } from '../support/page';

/**
 * Isı Değiştiriciler: LMTD ve ε-NTU sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz,
 * formüller ve çözümlü örnek, ulaşılabilen 240 durumun modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.heat-transfer.heat-exchangers.lmtd-ntu')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}ε])/u).filter(Boolean);
const numbers = (text: string, unit: string) => [...squash(text).matchAll(new RegExp(`(\\d+(?:,\\d+)?) ${unit}(?!\\p{L})`, 'gu'))].map((match) => Number(match[1]!.replace(',', '.')));
const near = (a: number, b: number, slack = 1e-9) => Math.abs(a - b) <= slack;

type State = { area: number; cold: number };
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const grid = (id: keyof State): number[] => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const [AREAS, FLOWS] = [grid('area'), grid('cold')];
const states: State[] = AREAS.flatMap((area) => FLOWS.map((cold) => ({ area, cold })));

/**
 * Elle: ürünün fiziğini çağırmaz. C_sıcak = 0,10 · 4180 = 418 W/K, U = 1000 W/(m²·K), girişler 80 ve 20 °C. Fark yol
 * boyunca e^(−UPA) kadar değişir, P = 1/C_sıcak ± 1/C_soğuk; Q iki akımın enerji dengesinden çıkar.
 */
type Side = 'par' | 'ctr';
function own(side: Side, { area, cold }: State) {
  const [ch, cc] = [418, 4180 * cold];
  const p = side === 'par' ? 1 / ch + 1 / cc : 1 / ch - 1 / cc;
  const left = Math.exp(-1000 * p * area);
  const equal = Math.abs(p) < 1e-12;
  const heat = side === 'par' ? (60 * (1 - left)) / p : equal ? 60 / (1 / (1000 * area) + 1 / ch) : (60 * (1 - left)) / (1 / ch - left / cc);
  const [hotOut, coldOut] = [80 - heat / ch, 20 + heat / cc];
  const ends = side === 'par' ? ([60, 60 * left] as const) : ([80 - coldOut, hotOut - 20] as const);
  const mean = near(ends[0], ends[1], 1e-6) ? ends[0] : (ends[0] - ends[1]) / Math.log(ends[0] / ends[1]);
  return { heat: heat / 1000, hotOut, coldOut, ends, half: (ends[0] + ends[1]) / 2, mean, eff: heat / (60 * Math.min(ch, cc)) };
}
const both = (s: State) => ({ par: own('par', s), ctr: own('ctr', s) });
/** Tablonun hücresi: satır kimliği ve düzen */
const cell = (s: SimParams, id: string, side: Side) => squash(readoutRows(sim.solve(s), false).find((row) => row.id === id)!.values[side === 'par' ? 0 : 1]!);
const read = (text: string) => Number(/[\d,]+/u.exec(text)![0].replace(',', '.'));

type Challenge = (typeof config.challenges)[number];
const [open, warm] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Isı Değiştiriciler: LMTD ve ε-NTU', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: eşit debide soğuk çıkış, sıcak çıkışı hangi düzende aşabilir?', () => {
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toBe(
      "80 °C'lik su ile 20 °C'lik su, ince bir duvarın iki yanında akıyor. Debileri eşit, dışarıya ısı kaçmıyor; duvarı istediğin kadar uzatabilirsin. Soğuk giren su, sıcak giren suyun çıkış sıcaklığından daha sıcak çıkabilir mi?",
    );
    expect([defaults, shown]).toEqual([{ area: 0.4, cold: 0.1 }, { area: 1.2, cold: 0.1 }]);
    // Duvar istenen uzunlukta: ızgaranın çok ötesi de denenir.
    const passes = (side: Side) => [...AREAS, 5, 20].some((area) => own(side, { area, cold: 0.1 }).coldOut > own(side, { area, cold: 0.1 }).hotOut + 1e-9);
    const says: Record<string, boolean> = { hayir: !passes('par') && !passes('ctr'), zit: passes('ctr'), ayni: passes('par') };
    expect(options.map(({ id, label }) => [id, label])).toEqual([['hayir', 'Hayır, en fazla eşitlenirler'], ['zit', 'Evet, zıt yönde akarlarsa'], ['ayni', 'Evet, aynı yönde akarlarsa']]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(Object.keys(says).filter((id) => says[id]));
    // Gösteri cevabı gösterir: açılışta aşmaz, sonunda aşar.
    expect([own('ctr', defaults), own('ctr', shown)].map(({ coldOut, hotOut }) => coldOut > hotOut)).toEqual([false, true]);
    const { par, ctr } = both(shown);
    const [cold, hot] = [comma(ctr.coldOut, 1), comma(ctr.hotOut, 1)];
    for (const { feedback } of options) expect(squash(feedback)).toContain(`soğuk su ${cold} °C'de, sıcak su ${hot} °C'de`);
    expect(squash(options.find(({ id }) => id === 'ayni')!.feedback)).toContain(`aynı uçtan ${comma(par.hotOut, 1)} °C ve ${comma(par.coldOut, 1)} °C'de çıkarlar`);
    for (const { feedback } of options) expect(numbers(feedback, 'm²')).toEqual([1.2]);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].map(squash);
    for (const text of locked) expect(text).not.toMatch(/zıt|çıkış\p{L}*[^.;:]*(?:aş|geç|daha sıcak|eşit)|daha sıcak|64,5|35,5/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['heatCtr', 'heatPar']);
    const gate = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).toEqual(['cold-outlet-below-hot-outlet']);
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gate.includes(id)))
      for (const { at, text } of stringsIn(entry.data)) if (!/^(?:title|claim)$/.test(at)) expect(squash(text)).not.toMatch(/zıt|ters|aşar|aşabil|daha sıcak/iu);
    // Hazır ayar açıklamaları kilitliyken de okunur: çıkış sıcaklığı yazmazlar.
    for (const preset of config.presets) expect(squash(preset.description!)).not.toMatch(/°C|çıkış/u);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (s: State) => boolean;
    const sabit: Check = () => true;
    const gate: Check = () => comma(own('ctr', shown).coldOut, 1) === '64,5' && comma(own('ctr', shown).hotOut, 1) === '35,5';
    const live = (id: 'heatPar' | 'heatCtr', side: Side): Check => (s) => formatById(sim, sim.solve(s), id) === `${comma(own(side, s).heat, 1)}\u202fkW`;
    /** Uç farklarının oranı: 1 ise fark yol boyunca aynıdır. */
    const spread = (side: Side, s: State) => Math.max(...own(side, s).ends) / Math.min(...own(side, s).ends);
    const closes: Check = (s) => own('par', s).ends[1] < own('par', s).ends[0] / 2 + 1e-9 && own('par', { ...s, area: 1.6 }).ends[1] < 0.2;
    const evener: Check = (s) => spread('ctr', s) < spread('par', s) && (s.cold !== 0.1 || near(spread('ctr', s), 1, 1e-6));
    const more: Check = (s) => own('ctr', s).heat > own('par', s).heat;
    const varies: Check = (s) => spread('par', s) > 1.5;
    const lm: Check = (s) => (['par', 'ctr'] as const).every((side) => near(1000 * s.area * own(side, s).mean, 1000 * own(side, s).heat, 1e-3) && own(side, s).mean <= own(side, s).half + 1e-9);
    const rate: Check = (s) => near((1000 * s.area) / Math.min(418, 4180 * s.cold), sim.solve(s).ntu as number);
    const share: Check = (s) => near(own('ctr', s).eff, sim.solve(s).effCtr as number) && near(own('par', s).eff, sim.solve(s).effPar as number);
    // Aynı duvara 0,1 m² eklemek: kazanç artıdır ve bir öncekinden küçüktür.
    const gain = (side: Side, s: State, area: number) => own(side, { ...s, area: area + 0.1 }).eff - own(side, { ...s, area }).eff;
    const fading: Check = (s) => (['par', 'ctr'] as const).every((side) => gain(side, s, s.area) > 0 && gain(side, s, s.area) < gain(side, s, s.area - 0.1));
    const half: Check = (s) => own('par', { ...s, cold: 0.1 }).eff < 0.5 && own('par', { area: 50, cold: 0.1 }).eff <= 0.5 + 1e-12;
    // Eşit C'li ters akışta NTU = 3 olan alan: 3 · 418 / 1000 m²
    const threeQuarters: Check = () => near(own('ctr', { area: 1.254, cold: 0.1 }).eff, 0.75);
    const stuck: Check = (s) => own('par', { ...s, area: 1.6 }).heat - own('par', { ...s, area: 1.5 }).heat < 0.05;
    const longer: Check = (s) => s.cold === 0.2 || own('par', { ...s, cold: s.cold + 0.01 }).ends[1] > own('par', s).ends[1];
    /**
     * Birinci görevi tamamlayan durumda soğuk su, aynı duvarda eşit debidekinden az ısınmıştır; fark duvarın ortasında da
     * sonunda da eşit debidekinden büyüktür. Yine de kapanır: sonda girişteki 60 °C'nin sekizde biri bile kalmaz. İki su aynı
     * uçtan girdiği için duvarın ortasındaki fark, yarı uzunluktaki duvarın çıkışındaki farktır.
     */
    const slowed: Check = (s) => {
      const gap = (area: number, cold: number) => own('par', { area, cold }).ends[1];
      return !holds(s, open) || (own('par', s).coldOut < own('par', { ...s, cold: 0.1 }).coldOut && [s.area / 2, s.area].every((area) => gap(area, s.cold) > gap(area, 0.1)) && gap(s.area, s.cold) < 60 / 8);
    };
    const ceiling: Check = () => comma(own('par', { area: 50, cold: 0.1 }).heat, 1) === '12,5';
    const warmer: Check = (s) => s.cold === 0.05 || own('ctr', { ...s, cold: s.cold - 0.01 }).coldOut > own('ctr', s).coldOut;
    const table: ReadonlyArray<[string, Check]> = [
      ['Kombide çeşme suyu, kalorifer suyuna karışmadan ısınır.', sabit],
      ['Aradaki duvardan geçen ısıyı ne belirler?', sabit],
      ["80 °C'lik su ile 20 °C'lik su, ince bir duvarın iki yanında akıyor.", (s) => sim.solve(s).hotIn === 80 && sim.solve(s).coldIn === 20],
      ['Debileri eşit, dışarıya ısı kaçmıyor; duvarı istediğin kadar uzatabilirsin.', () => defaults.cold === 0.1 && shown.cold === 0.1],
      ['Soğuk giren su, sıcak giren suyun çıkış sıcaklığından daha sıcak çıkabilir mi?', sabit],
      ['İki su aynı uçtan çıksaydı öyle olurdu.', (s) => own('par', s).coldOut < own('par', s).hotOut],
      ["Zıt yönde akarlarsa ayrı uçlardan çıkarlar: 1,2 m² duvarda soğuk su 64,5 °C'de, sıcak su 35,5 °C'de.", gate],
      ["Ayrı uçlardan çıkarlar: 1,2 m² duvarda soğuk su 64,5 °C'de, sıcak su 35,5 °C'de.", gate],
      ['Isı yine her noktada sıcak sudan karşısındaki soğuk suya geçer.', (s) => Math.min(...own('ctr', s).ends) > 0],
      ["1,2 m² duvarda, aynı uçtan 50,1 °C ve 49,9 °C'de çıkarlar: sıcak olan yine sıcaktır.", (s) => own('par', s).ends[1] > 0 && comma(own('par', shown).hotOut, 1) === '50,1' && comma(own('par', shown).coldOut, 1) === '49,9'],
      ["Zıt yönde soğuk su 64,5 °C'de, sıcak su 35,5 °C'de çıkar.", gate],
      ['Isı değiştirici, iki akımı karıştırmadan aralarındaki duvardan ısı geçirir.', sabit],
      ['Her noktada ısı akısı, oradaki sıcaklık farkının U katıdır; U toplam ısı geçiş katsayısıdır.', sabit],
      ['Akımlar soğuyup ısındıkça fark da değişebilir.', varies],
      ['Aynı yönlü akışta akımlar aynı uçtan girer.', (s) => own('par', s).ends[0] === 60],
      ['Fark hızla kapanır; uzun duvarın sonu neredeyse ısı geçirmez.', closes],
      ['Ters akışta karşılıklı uçlardan girerler, fark yola daha eşit dağılır.', evener],
      ['Aynı duvardan daha çok ısı geçer: şu an {heatCtr}, aynı yönlüde {heatPar}.', (s) => more(s) && live('heatCtr', 'ctr')(s) && live('heatPar', 'par')(s)],
      ['Hesaba tek bir fark girer: uçlardaki iki farkın logaritmik ortalaması ($\\Delta T_{lm}$, LMTD).', lm],
      ['Kapanan fark küçüldükçe daha yavaş kapanır; bu yüzden $\\Delta T_{lm}$ yarı toplamı aşmaz.', lm],
      ['Çıkışlar biliniyorsa gereken alanı LMTD verir, bilinmiyorsa ε-NTU kullanılır.', lm],
      ["Bir akımı 1 °C ısıtan güce ısı sığası debisi denir (C = ṁ·c: debi çarpı özgül ısı); küçüğü $C_\\text{min}$'dir.", rate],
      ['NTU (geçiş birimi sayısı) duvarın bu akıma göre büyüklüğü, etkenlik (ε) geçen ısının geçebilecek en çok ısıya oranıdır.', (s) => rate(s) && share(s)],
      ['Duvar uzadıkça ε artar, ama eklenen her metrekare öncekinden az kazandırır: fark küçülmüştür.', fading],
      ['ΔT₁ ve ΔT₂ uçlardaki sıcak eksi soğuk farklardır; eşitlerse ΔT_lm odur.', lm],
      ['U sabitken ve dışarıya ısı kaçmazken geçerlidir.', sabit],
      ['ΔT_giriş, giriş sıcaklıklarının farkıdır.', share],
      ["ε'yi NTU, C'lerin oranı ve akış düzeni belirler.", (s) => share(s) && more(s)],
      ['Isıyı her noktada oradaki fark geçirir.', sabit],
      ['Aynı yönlü akışta fark hızla kapanır, ters akışta yola daha eşit dağılır.', (s) => closes(s) && evener(s)],
      ["Aynı yönlü akışta C'ler eşitse ε, duvar ne kadar uzarsa uzasın 0,50'yi geçemez.", half],
      ["Ters akışta C'ler eşitken NTU 3 ise geçebilecek ısının dörtte üçü geçer (ε = 0,75).", threeQuarters],
      ['Ters akış neden daha çok ısı geçirir?', more],
      ['Kendi kelimelerinle yaz.', sabit],
      ['Aynı yönlü akışta en az 14,0 kW ısı geçir.', sabit],
      ['aynı yönlü: Q ≥ 14,0 kW', sabit],
      ['Şeritler birbirine yapışınca eklenen alan neredeyse hiç ısı geçirmez.', stuck],
      ['Farkı daha uzun yol açık tutacak ayar hangisi?', longer],
      ['Bol su az ısındı, farkın kapanması yavaşladı.', slowed],
      ["Eşit debide bu düzen yaklaşık 12,5 kW'ı geçemez.", ceiling],
      ["Ters akışta soğuk suyu en az 70,0 °C'de çıkar.", sabit],
      ['ters akış: soğuk ≥ 70,0 °C', sabit],
      ['Aynı ısı, az suyu çok suya göre daha çok ısıtır.', warmer],
      ['Duvar da yeterince uzun olmalı.', (s) => s.area > 0.5 || !holds(s, warm)],
      ['Az su çok ısındı, ama aynı duvardan eşit debidekinden az ısı geçiyor.', (s) => !holds(s, warm) || (s.cold < 0.1 && own('ctr', s).heat < own('ctr', { ...s, cold: 0.1 }).heat)],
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
    expect(states).toHaveLength(15 * 16);
    const wrong: string[] = [];
    for (const state of states) for (const [sentence, check] of checks) if (!check(state)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çözüm sayısı, tabloyla aynı koşul; açılış, gösteri sonu ve hazır ayarlar tamamlamaz', () => {
    const mismatched = states.filter(
      (s) => holds(s, open) !== read(cell(s, 'heat', 'par')) >= 14 || holds(s, warm) !== read(cell(s, 'coldOut', 'ctr')) >= 70,
    );
    expect(mismatched).toEqual([]);
    const along = (id: keyof State, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    // Gösteri sonundan: birinci görev soğuk suyu çoğaltarak, ikincisi azaltarak; alan tek başına ikisini de tamamlamaz.
    expect(along('cold', shown, open)).toEqual([0.13, 0.14, 0.15, 0.16, 0.17, 0.18, 0.19, 0.2]);
    expect(along('cold', shown, warm)).toEqual([0.05, 0.06, 0.07, 0.08]);
    expect([along('area', shown, open), along('area', shown, warm)]).toEqual([[], []]);
    // Açılıştan iki kontrol de gerekir.
    for (const id of ['area', 'cold'] as const) expect([along(id, defaults, open), along(id, defaults, warm)]).toEqual([[], []]);
    for (const start of [defaults, shown]) expect([holds(start, open), holds(start, warm)]).toEqual([false, false]);
    expect([states.filter((s) => holds(s, open)).length, states.filter((s) => holds(s, warm)).length]).toEqual([80, 35]);

    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['esit', 'En büyük alan, eşit debi', { area: 1.6, cold: 0.1 }],
      ['az-soguk', 'Küçük alan, az soğuk su', { area: 0.4, cold: 0.05 }],
      ['bol-soguk', 'Küçük alan, bol soğuk su', { area: 0.4, cold: 0.2 }],
    ]);
    expect(Math.max(...AREAS)).toBe(1.6);
    for (const preset of config.presets) {
      // Hazır ayar iki kontrolü de yazar: sonuç başlangıca bağlı değildir.
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      const after = sim.normalize(preset.values, shown) as State;
      expect(after).toEqual(preset.values);
      for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
      const { par, ctr } = both(after);
      const text = squash(preset.description!);
      expect(text).toContain(`aynı yönlü akışta ${comma(par.heat, 1)} kW, ters akışta ${comma(ctr.heat, 1)} kW geçer.`);
      expect(numbers(text, 'm²')).toEqual([after.area]);
      expect(numbers(text, 'kg/s')).toEqual(after.cold === 0.1 ? [] : [after.cold]);
    }
  });

  it('formüller tam metniyle; modelin söylediğini verirler', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['lmtd', '\\begin{gathered} Q = U A\\,\\Delta T_{lm} \\\\[10pt] \\Delta T_{lm} = \\frac{\\Delta T_1 - \\Delta T_2}{\\ln(\\Delta T_1/\\Delta T_2)} \\end{gathered}', false],
      ['ntu', '\\begin{gathered} \\mathrm{NTU} = \\frac{U A}{C_\\text{min}}, \\quad \\varepsilon = \\frac{Q}{Q_\\text{maks}} \\\\[10pt] Q_\\text{maks} = C_\\text{min}\\,\\Delta T_\\text{giriş} \\end{gathered}', false],
      ['etkenlik-ayni', '\\varepsilon = \\frac{1 - e^{-\\mathrm{NTU}(1 + C_r)}}{1 + C_r}', true],
      ['etkenlik-ters', '\\varepsilon = \\frac{1 - e^{-\\mathrm{NTU}(1 - C_r)}}{1 - C_r\\,e^{-\\mathrm{NTU}(1 - C_r)}}', true],
    ]);
    for (const s of states) {
      const q = sim.solve(s) as Record<string, number>;
      const [min, max] = [Math.min(418, 4180 * s.cold), Math.max(418, 4180 * s.cold)];
      const [ntu, cr] = [(1000 * s.area) / min, min / max];
      const { par, ctr } = both(s);
      const where = JSON.stringify(s);
      expect(near(q.ntu!, ntu), where).toBe(true);
      for (const [side, mean, heat] of [[par, q.meanPar!, q.heatPar!], [ctr, q.meanCtr!, q.heatCtr!]] as const) {
        expect(near(mean, side.mean, 1e-6) && near(heat, side.heat, 1e-9) && near(heat, s.area * mean, 1e-6), where).toBe(true);
      }
      expect(near(q.effPar!, (1 - Math.exp(-ntu * (1 + cr))) / (1 + cr)), where).toBe(true);
      const left = Math.exp(-ntu * (1 - cr));
      expect(near(q.effCtr!, cr === 1 ? ntu / (1 + ntu) : (1 - left) / (1 - cr * left)), where).toBe(true);
      // "ε, 1/(1 + C_r) değerini geçemez": aynı yönlü akış için
      expect(q.effPar!, where).toBeLessThanOrEqual(1 / (1 + cr));
    }
    const note = (id: string) => squash(concept.data.formulas.find((entry) => entry.id === id)!.note!);
    expect(note('etkenlik-ayni')).toBe('C_r = C_min/C_maks. Duvar ne kadar uzarsa uzasın ε, 1/(1 + C_r) değerini geçemez.');
    expect(note('etkenlik-ters')).toBe('C_r = 1 iken kesir 0/0 olur; o zaman ε = NTU/(1 + NTU).');
  });

  it('türetim: işaretler ve son adım elle hesapla tutar', () => {
    expect(concept.data.derivation.map((step) => step.latex)).toEqual([
      'dQ = U\\,\\Delta T\\,dA',
      '\\begin{aligned} dT_\\text{sıcak} &= -\\frac{dQ}{C_\\text{sıcak}} \\\\[6pt] dT_\\text{soğuk} &= \\pm\\frac{dQ}{C_\\text{soğuk}} \\end{aligned}',
      '\\begin{gathered} \\frac{d(\\Delta T)}{\\Delta T} = -U P\\,dA \\\\[8pt] P = \\frac{1}{C_\\text{sıcak}} \\pm \\frac{1}{C_\\text{soğuk}} \\end{gathered}',
      '\\begin{gathered} \\ln\\frac{\\Delta T_1}{\\Delta T_2} = U A P \\\\[6pt] \\Delta T_1 - \\Delta T_2 = Q P \\end{gathered}',
      '\\varepsilon = \\frac{Q}{C_\\text{min}\\,\\Delta T_1} = \\frac{1 - e^{-U A P}}{C_\\text{min} P}',
    ]);
    const text = concept.data.derivation.map((step) => squash(step.text));
    expect(text[1]).toContain('Aynı yönlü akışta soğuk akım ısınır (+). Ters akışta onu girişine doğru izlersin: sıcaklığı azalır (−).');
    expect(text[2]).toContain("Artı aynı yönlü, eksi ters akış içindir; C'ler eşitse ters akışta P = 0 olur ve fark değişmez.");
    expect(text[3]).toContain("ΔT₁ − ΔT₂'yi logaritmaya bölünce P gider, Q = U·A·ΔT_lm kalır.");
    expect(text[4]).toContain('C_min·P = 1 + C_r ve U·A·P = NTU·(1 + C_r) olur.');
    for (const s of states)
      for (const [side, sign] of [['par', 1], ['ctr', -1]] as const) {
        const { ends, heat, eff } = own(side, s);
        const p = 1 / 418 + sign / (4180 * s.cold);
        expect(near(Math.log(ends[0] / ends[1]), 1000 * s.area * p, 1e-9) && near(ends[0] - ends[1], 1000 * heat * p, 1e-9), `${side} ${JSON.stringify(s)}`).toBe(true);
        if (side === 'par') expect(near(eff, (1 - Math.exp(-1000 * s.area * p)) / (Math.min(418, 4180 * s.cold) * p)), JSON.stringify(s)).toBe(true);
      }
  });

  it('tekrar kartları tam metniyle; söyledikleri modelden', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Logaritmik ortalama sıcaklık farkı (ΔT_lm) nasıl hesaplanır?', 'İki uçtaki farktan: ΔT_lm = (ΔT₁ − ΔT₂)/ln(ΔT₁/ΔT₂). Geçen ısı Q = U·A·ΔT_lm.'],
      ['Geçiş birimi sayısı (NTU) nedir?', 'NTU = U·A/C_min: duvarın, küçük ısı sığası debisine göre ne kadar büyük olduğu.'],
      ['Etkenlik (ε) nedir?', 'Geçen ısının geçebilecek en çok ısıya oranı: ε = Q/Q_maks. Q_maks = C_min·ΔT_giriş; ΔT_giriş iki akımın giriş sıcaklıklarının farkıdır.'],
      ['Isı değiştirici hesabında ne zaman LMTD, ne zaman ε-NTU kullanılır?', 'Giriş ve çıkış sıcaklıkları biliniyorsa LMTD gereken alanı verir. Alan bilinip çıkışlar bilinmiyorsa ε-NTU geçen ısıyı ve çıkışları verir.'],
      ['Girişler, debiler ve alan aynıyken hangi akış düzeni daha çok ısı geçirir, neden?', 'Ters akış. Sıcaklık farkı yol boyunca daha eşit dağılır; aynı yönlü akışta fark girişte toplanır ve hızla kapanır.'],
    ]);
    for (const s of states) expect(own('ctr', s).heat, JSON.stringify(s)).toBeGreaterThan(own('par', s).heat);
  });

  it('quizin sayıları ve doğru seçenekleri elle hesapla tutar; doğru seçenek yerinden, boyundan ve gövdeden seçilmez', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Birinci madde: soğuk çıkışın sınırı, karşısındaki sıcak giriştir. Simülasyonun sayılarıyla da öyledir.
    expect(squash(q1.prompt)).toBe("Ters akışta sıcak su 90 °C'de girip 50 °C'de çıkıyor. Soğuk suyun çıkışı hangi sıcaklığı aşamaz?");
    expect(q1.labels).toEqual(['50 °C', '70 °C', '90 °C']);
    // Sıcak su 40 °C soğurken, C oranı r ise soğuk su 40/r ısınır: küçük r'de çıkışı 70 °C'yi de geçer, 90 °C'yi geçemez.
    const outlets = [0.42, 0.6, 1].flatMap((r) => [21, 30, 45].map((inlet) => inlet + 40 * Math.min(1 / r, (90 - inlet) / 40)));
    expect([Math.max(...outlets) > 70, Math.max(...outlets) <= 90]).toEqual([true, true]);
    for (const s of states) expect(own('ctr', s).coldOut).toBeLessThan(80);
    expect([q1.right, q1.why]).toEqual(['90 °C', "Soğuk su, sıcak suyun girdiği uçtan çıkar; karşısında 90 °C'lik su akar. 50 °C'lik su öbür uçtadır."]);
    // İkinci madde
    const [far, close] = numbers(q2.prompt, '°C') as [number, number];
    expect([far, close]).toEqual([40, 10]);
    const mean = (far - close) / Math.log(far / close);
    expect(q2.labels).toEqual([comma(mean, 1), comma((far + close) / 2, 1), comma(far - close, 1)].map((value) => `${value} °C`));
    expect(q2.right).toBe(`${comma(mean, 1)} °C`);
    expect(q2.why).toBe('(40 − 10)/ln(40/10) = 21,6 °C. Yolun çoğu, yarı toplamdan (25,0 °C) küçük farkla geçilir.');
    // "Yolun çoğu": üstel azalan farkın yarı toplama indiği yer, yolun yarısından öncedir.
    expect(Math.log(far / ((far + close) / 2)) / Math.log(far / close)).toBeLessThan(0.5);
    // Üçüncü madde: ε = 0,50, C'ler eşit → NTU = 1; duvar iki kat → NTU = 2.
    expect(squash(q3.prompt)).toBe("Ters akışlı bir değiştiricide C'ler eşit, ε = 0,50. Duvar iki katına uzatılıyor, girişler, debiler, U aynı. Geçen ısı ne olur?");
    const [one, two] = [0.418, 0.836].map((area) => own('ctr', { area, cold: 0.1 }).eff) as [number, number];
    expect([one, two]).toEqual([expect.closeTo(0.5, 12), expect.closeTo(2 / 3, 12)]);
    expect(q3.labels).toEqual(['İki katına çıkar', 'Üçte bir artar', 'Hiç değişmez']);
    expect([q3.right, two / one]).toEqual(['Üçte bir artar', expect.closeTo(4 / 3, 12)]);
    expect(q3.why).toBe("Burada ε = NTU/(1 + NTU): NTU 1'den 2'ye, ε 0,50'den 0,67'ye çıkar. Fark küçülür.");
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text).toLocaleLowerCase('tr')).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(new Set(quiz.map((item) => item.correct)).size).toBe(quiz.length);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    const steps = worked.steps.map((step) => squash(step.text));
    expect(squash(worked.intro)).toBe("Yağ 90 °C'de girip 50 °C'de çıkacak; debisi 0,50 kg/s, özgül ısısı 2000 J/(kg·K). Soğutma suyu 20 °C'den 40 °C'ye ısınıyor. U = 250 W/(m²·K).");
    const heat = 0.5 * 2000 * (90 - 50);
    expect(steps[0]).toBe(`Yağdan: 0,50 kg/s × 2000 J/(kg·K) × 40 °C = ${heat / 1000} kW.`);
    const lm = (a: number, b: number) => (a - b) / Math.log(a / b);
    const counter = lm(90 - 40, 50 - 20);
    expect(worked.steps[1]!.latex).toBe(`\\Delta T_{lm} = \\frac{50 - 30}{\\ln(50/30)} = ${comma(counter, 1).replace(',', '{,}')}\\ ^\\circ\\text{C}`);
    expect(steps[1]).toBe('Yağın girdiği uçta fark 90 − 40 = 50 °C, çıktığı uçta 50 − 20 = 30 °C.');
    const area = heat / (250 * Number(counter.toFixed(1)));
    const result = `\\frac{40\\,000}{250 \\times 39{,}2} = ${comma(area, 1).replace(',', '{,}')}\\ \\text{m}^2`;
    expect(worked.steps[2]!.latex).toBe(`A = \\frac{Q}{U\\,\\Delta T_{lm}} = ${result}`);
    expect(worked.steps[2]!.latexNarrow).toBe(`\\begin{aligned} A &= \\frac{Q}{U\\,\\Delta T_{lm}} \\\\[6pt] &= ${result} \\end{aligned}`);
    const parallel = lm(90 - 20, 50 - 40);
    const larger = heat / (250 * Number(parallel.toFixed(1)));
    expect(steps[3]).toBe(
      `Uçlarda fark 90 − 20 = 70 °C ve 50 − 40 = 10 °C: ΔT_lm = 60/ln 7 = ${comma(parallel, 1)} °C ve A = ${comma(larger, 1)} m². Yarı toplam iki düzende de ${(70 + 10) / 2} °C'dir; aradaki ${comma(larger - area, 1)} m²'yi göremezdi.`,
    );
    expect((50 + 30) / 2).toBe((70 + 10) / 2);

    const { faded } = worked;
    expect(squash(faded.prompt)).toBe("Ters akışlı bir değiştiricide iki akım da su: debileri 0,10 kg/s, c = 4180 J/(kg·K). Girişler 80 °C ve 20 °C, U = 1000 W/(m²·K), alan 0,8 m². Çıkış sıcaklıkları bilinmiyor. NTU'yu ve geçen ısıyı bul.");
    expect(faded.given).toEqual({ area: 0.8, cold: 0.1 });
    // Cevap anahtarı, elle: NTU = 800/418; ε = NTU/(1 + NTU); Q = ε · 418 · 60.
    const ntu = 800 / 418;
    const key = [ntu, ((ntu / (1 + ntu)) * 418 * 60) / 1000];
    expect(faded.fields.map(({ quantity }) => sim.solve(faded.given)[quantity!])).toEqual(key.map((value) => expect.closeTo(value, 9)));
    expect(faded.fields.map(({ quantity }) => squash(formatById(sim, sim.solve(faded.given), quantity!)))).toEqual(['1,91', '16,5 kW']);
    expect(faded.fields.map(({ label, unit, hint }) => [squash(label), unit, squash(hint)])).toEqual([
      ['Geçiş birimi sayısı NTU', undefined, "İki akımda da C = 0,10 × 4180 = 418 W/K. U·A'yı buna böl."],
      ['Geçen ısı Q', 'kW', "C'ler eşitken ters akışta ε = NTU/(1 + NTU). Geçebilecek en çok ısı 418 W/K × 60 °C'dir."],
    ]);
  });

  it('yanılgı ve gerçek dünya kartlarının sayıları ve yönleri elle hesapla tutar', () => {
    const card = (id: string) => squash(stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map((entry) => entry.text).join(' '));
    expect(card('mean-difference-is-half-sum')).toContain(`Bir uçta fark 60 °C, öbür uçta 10 °C ise ortalama fark ${(60 + 10) / 2} °C'dir`);
    expect(card('mean-difference-is-half-sum')).toContain(`(60 − 10)/ln 6 = ${comma(50 / Math.log(6), 1)} °C`);
    expect(card('mean-difference-is-half-sum')).toContain('Yarı toplam bu yüzden geçen ısıyı olduğundan büyük, gereken alanı olduğundan küçük gösterir.');
    const at = (area: number) => both({ area, cold: 0.1 });
    expect(card('double-area-doubles-heat')).toContain(
      `ısı ters akışta ${comma(at(0.4).ctr.heat, 1)} kW'tan ${comma(at(0.8).ctr.heat, 1)} kW'a, aynı yönlü akışta ${comma(at(0.4).par.heat, 1)} kW'tan ${comma(at(0.8).par.heat, 1)} kW'a çıkar`,
    );
    expect(card('double-area-doubles-heat')).toContain('Alan büyüyünce sıcak akım daha çok soğur, soğuk akım daha çok ısınır; ΔT_lm küçülür.');
    for (const s of states.filter(({ area }) => area < 1.6))
      for (const side of ['par', 'ctr'] as const) {
        const [now, next] = [own(side, s), own(side, { ...s, area: s.area + 0.1 })];
        expect(next.hotOut < now.hotOut && next.coldOut > now.coldOut && next.mean < now.mean, `${side} ${JSON.stringify(s)}`).toBe(true);
      }
    const { applications } = concept.data;
    expect(applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([
      ['kombi', 'genuine', 'az-soguk'],
      ['geri-kazanim', 'genuine', 'esit'],
      ['ordek', 'partial', undefined],
      ['kule', 'misattributed', undefined],
    ]);
    expect(config.challenges.map(({ unlocks }) => unlocks)).toEqual(['geri-kazanim', 'kombi']);
    const app = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    // Az su daha çok ısınır; eşit C'de aynı yönlü akış yarıyı geçemez, ters akış geçer.
    expect(app('kombi')).toContain('musluğu kısarsan su daha sıcak akar: az su, aynı duvarda daha çok ısınır');
    expect(own('ctr', { area: 0.4, cold: 0.05 }).coldOut).toBeGreaterThan(own('ctr', { area: 0.4, cold: 0.1 }).coldOut);
    expect(app('geri-kazanim')).toContain('aynı yönlü akış, geçebilecek ısının en çok yaklaşık yarısını kurtarırdı. Ters akış yarıyı aşabilir.');
    expect([own('par', { area: 50, cold: 0.1 }).eff <= 0.5 + 1e-12, own('ctr', { area: 1.6, cold: 0.1 }).eff > 0.5]).toEqual([true, true]);
    // Faz değiştiren akım: C_r = 0'da iki düzenin formülü aynıdır.
    const boiling = squash(concept.data.breaks.find(({ condition }) => condition.startsWith('Kaynayan'))!.why);
    expect(boiling).toContain('O zaman C_r = 0 olur ve iki düzen aynı ısıyı geçirir.');
    expect(own('par', { area: 1, cold: 1e6 }).heat).toBeCloseTo(own('ctr', { area: 1, cold: 1e6 }).heat, 3);
  });
});
