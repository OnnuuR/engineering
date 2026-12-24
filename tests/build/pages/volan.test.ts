import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/flywheel/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { comma, gridOf, squash } from '../support/page';

/**
 * Volan sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz, formüller ve çözümlü örnek,
 * ulaşılabilen 4455 durumda elle hesaba karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.theory-of-machines.machine-dynamics.flywheel')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u).filter(Boolean);
const near = (a: number, b: number, slack = 1e-9) => Math.abs(a - b) <= slack;

type State = { inertia: number; speed: number; work: number };
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const grid = (id: keyof State): number[] => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const states: State[] = grid('inertia').flatMap((inertia) => grid('speed').flatMap((speed) => grid('work').map((work) => ({ inertia, speed, work }))));
const row = (params: SimParams, id: string) => squash(readoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.value);

/**
 * Elle, ürünün fiziğini çağırmadan. `period` iki vuruşun başlangıcı arasındaki, `stroke` bir vuruşun süresi [s]; güçler
 * [kW], enerjiler [kJ], hızlar [d/dk], dalgalanma [%].
 */
function hand({ inertia, speed, work }: State, period = 1, stroke = 0.1) {
  const motor = work / period;
  const taken = work - motor * stroke;
  const highest = (2 * Math.PI * speed) / 60;
  const lowest = Math.sqrt(highest ** 2 - (2000 * taken) / inertia);
  return {
    motor,
    peak: work / stroke,
    taken,
    stored: (inertia * highest ** 2) / 2000,
    slowest: (lowest * 60) / (2 * Math.PI),
    delta: (200 * (highest - lowest)) / (highest + lowest),
  };
}

type Challenge = (typeof config.challenges)[number];
const [heavy, light] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Volan', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: motor, bir vuruşun işini iki vuruş arasındaki sürede koyar', () => {
    const { prompt, options } = concept.data.predict;
    const asked = /saniyede bir kez vuruyor\. Her vuruş (0,1) saniye sürüyor ve (\d) kJ istiyor: vuruş sırasında (\d+) kW\. Milinde yeterince büyük bir volan var, kayıplar önemsiz\. Motorun gücü en az ne kadar olmalı\?$/u.exec(squash(prompt))!;
    const [stroke, work, peak] = asked.slice(1).map((text) => Number(text.replace(',', '.'))) as [number, number, number];
    expect([defaults.work, shown.work]).toEqual([work, work]);
    expect(work / stroke).toBeCloseTo(peak, 9);
    // Yetmeyen her motorda volan her dönemde enerji yitirir; yeten en küçük motor, dönemde konan ile harcananı eşitler.
    const gained = (kw: number) => kw * 1 - work;
    const offered = options.map(({ id, label }) => [id, Number(/^([\d,]+) kW olmalı$/u.exec(squash(label))![1]!.replace(',', '.'))] as const);
    expect(offered).toEqual([['vurus', 20], ['ortalama', 2], ['onda-bir', 0.2]]);
    const enough = offered.filter(([, kw]) => gained(kw) >= -1e-9).sort((a, b) => a[1] - b[1]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([enough[0]![0]]);
    expect(sim.solve(defaults).motorPower).toBeCloseTo(enough[0]![1], 9);
    expect(gained(enough[0]![1])).toBeCloseTo(0, 9);
    expect([options[0]!.misconception?.id, options[1]!.misconception?.id, options[2]!.misconception?.id]).toEqual(['motor-sized-by-peak', undefined, 'flywheel-adds-power']);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].map(squash);
    // Motorun gücünü, ortalama gücü ya da vuruş ile motorun payı arasındaki oranı söyleyen hiçbir kalıp yoktur.
    for (const text of locked) expect(text).not.toMatch(/ortalama güç|motorun gücü|motor\p{L}*[^.;:]*(?:yeter|kW|küçük|ince)|kW|onda bir/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['inertia', 'fluctuation']);
    // Derinleş kapalıyken de formüllerin ve ilk yanılgının adı görünür.
    for (const { label } of concept.data.formulas) expect(label).not.toMatch(/güc|güç|motor/iu);
    const gate = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gate.includes(id)))
      for (const { at, text } of stringsIn(entry.data)) if (!/^(?:title|claim)$/.test(at)) expect(squash(text)).not.toMatch(/ortalama|\d kW|onda bir|bölü/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (s: State) => boolean;
    const sabit: Check = () => true;
    const at = (s: State, patch: Partial<State>) => hand({ ...s, ...patch });
    // Kapının düzeneği: 2 kJ, saniyede bir, 0,1 s.
    const gate = hand(defaults);
    const asked: Check = () => near(gate.peak, 20) && near(gate.motor, 2) && near(gate.taken, 1.8);
    // 0,2 kW: her dönemde 1,8 kJ eksik kalır; büyük volan da sonunda vuruşa yetmez.
    const tooWeak: Check = (s) => near(0.2 * 1, 0.2) && 0.2 - 2 < 0 && hand(s).stored / 1.8 < 100;
    const refills: Check = (s) => near(hand(s).motor * 0.9, hand(s).taken) && hand(s).slowest < s.speed;
    const live = (id: 'inertia' | 'fluctuation', value: (s: State) => string): Check => (s) => squash(formatById(sim, sim.solve(s), id)) === value(s);
    const energy: Check = (s) => near(sim.solve(s).stored as number, (s.inertia * ((s.speed * Math.PI) / 30) ** 2) / 2000);
    const sameBucket: Check = (s) => [20, 60, 100].every((inertia) => near(sim.solve({ ...s, inertia }).taken as number, hand(s).taken));
    // Seviyenin inişi ω_max² − ω_min² ile orantılıdır.
    const drop = (s: State) => s.speed ** 2 - hand(s).slowest ** 2;
    const wide: Check = (s) => drop({ ...s, inertia: s.inertia + 1 }) < drop(s);
    const deep: Check = (s) => near(drop({ ...s, speed: s.speed + 10 }), drop(s), 1e-6) && s.speed + 10 - at(s, { speed: s.speed + 10 }).slowest < s.speed - hand(s).slowest;
    const definition: Check = (s) => near(sim.solve(s).fluctuation as number, (100 * (s.speed - hand(s).slowest)) / ((s.speed + hand(s).slowest) / 2), 1e-6);
    // Hızı iki katına, atalet momentini dört katına çıkarmak aynı dalgalanmayı verir.
    const square: Check = (s) => at(s, { inertia: s.inertia + 1 }).delta < hand(s).delta && at(s, { speed: s.speed + 10 }).delta < hand(s).delta && near(at(s, { speed: 2 * s.speed }).delta, at(s, { inertia: 4 * s.inertia }).delta, 1e-9);
    const doubles: Check = (s) => near(at(s, { inertia: 2 * s.inertia }).stored, 2 * hand(s).stored, 1e-9) && near(at(s, { speed: 2 * s.speed }).stored, 4 * hand(s).stored, 1e-9);
    // İkinci görevin sınırı: 50 kg·m² yeter, daha büyük volan sayılmaz.
    const capped: Check = (s) => (s.inertia <= 50 || !holds(s, light)) && holds({ inertia: 50, speed: 300, work: 2 }, light);
    // 250 d/dk vuruştan önceki hız da olsa formüldeki ortalama hız da olsa yetmez; 260'ta ortalama sayan öğrenci %4,9 bulurdu.
    const slower: Check = (s) => at(s, { speed: 250 }).delta >= 5.05 && (100_000 * hand(s).taken) / (s.inertia * ((250 * Math.PI) / 30) ** 2) >= 5.05;
    const big = hand(shown);
    const magnitude: Check = () => shown.inertia === 80 && shown.speed === 240 && shown.work === 2 && Math.round(big.stored) === 25 && comma(big.taken, 1) === '1,8' && comma(big.delta, 1) === '3,7';
    const table: ReadonlyArray<[string, Check]> = [
      ['Pres parçayı bir anda deler, motoru ise hiç durmadan döner.', refills],
      ['İkisinin arasındaki ağır çark ne işe yarar?', sabit],
      ['Bir pres bütün gün, saniyede bir kez vuruyor.', sabit],
      ['Her vuruş 0,1 saniye sürüyor ve 2 kJ istiyor: vuruş sırasında 20 kW.', asked],
      ['Milinde yeterince büyük bir volan var, kayıplar önemsiz.', sabit],
      ['Motorun gücü en az ne kadar olmalı?', sabit],
      ["Vuruşun gücü 20 kW'tır, ama yalnızca 0,1 saniye sürer.", asked],
      ["Enerjisinin 1,8 kJ'ünü volan verir; motor bunu saniyenin geri kalanında 2 kW ile yerine koyar.", (s) => asked(s) && near(2 * 0.9, 1.8)],
      ["Her saniye 2 kJ harcanır; motorun her saniye 2 kJ koyması yeter, bu da 2 kW'tır.", asked],
      ["Boş geçen sürede volanı doldurur, vuruş 1,8 kJ'ünü oradan alır.", asked],
      ['Bu motor her saniye 0,2 kJ koyar, vuruş ise 2 kJ harcar.', tooWeak],
      ['Volan farkı bir süre kapatır, ama her vuruştan biraz daha yavaş çıkar ve sonunda pres durur.', tooWeak],
      ['En az 2 kW gerekir.', asked],
      ['Volan, mille birlikte dönen ağır bir çarktır.', sabit],
      ['Enerji üretmez, saklar: vuruşlar arasında motor onu hızlandırır, volan dolar; vuruşta yavaşlar, sakladığından verir.', refills],
      ['Dönen volanda $E = \\tfrac12 I\\omega^2$ kadar enerji vardır.', energy],
      ['I atalet momentidir (şu an {inertia}).', live('inertia', (s) => `${s.inertia} kg·m²`)],
      ['Yalnızca kütleye değil, kütlenin eksenden uzaklığının karesine de bağlıdır: ince bir çemberde $I = mr^2$ olur.', sabit],
      ['Çizimdeki depo bu enerjinin ölçekli resmidir: tabanı I, derinliği hızın karesi, suyu enerjidir.', energy],
      ['Aynı iş hep aynı kovayı alır.', sameBucket],
      ['Geniş depoda seviye az iner.', wide],
      ['Derin depoda seviye sığdaki kadar iner, hız daha az düşer: yukarıda hız çentikleri seyrektir.', deep],
      ['Hızın ne kadar oynadığını hız dalgalanması (δ, şu an {fluctuation}) ölçer: en yüksek ve en düşük hızın farkı bölü ikisinin ortalaması.', (s) => definition(s) && live('fluctuation', (state) => `%${comma(hand(state).delta, 1)}`)(s)],
      ['Öbür adı düzgünsüzlük derecesidir.', sabit],
      ['Aynı vuruşta onu küçültmek için atalet momentini ya da hızı büyütürsün; hızı iki katına çıkarmak, atalet momentini dört katına çıkarmaya denktir.', square],
      ["ω açısal hızdır (rad/s), ω_ort iki uç hızın ortalamasıdır.", definition],
      ['ΔE, vuruşun volandan aldığı enerjidir.', (s) => near(sim.solve(s).taken as number, hand(s).taken)],
      ['Rijit volan ve kayıpsız mil içindir.', sabit],
      ['Volan enerji üretmez, saklar: vuruşlar arasında hızlanıp dolar, vuruşta yavaşlayıp verir.', refills],
      ['E = ½Iω²: yalnızca I iki katına çıkarsa enerji iki katına, yalnızca hız iki katına çıkarsa dört katına çıkar.', doubles],
      ["80 kg·m²'lik volan 240 d/dk'da 25 kJ saklar; vuruş 1,8 kJ'ünü alınca hız dalgalanması %3,7 olur.", magnitude],
      ['Volan enerji üretmediği hâlde pres neden ona muhtaçtır?', (s) => hand(s).motor < hand(s).peak],
      ['Kendi kelimelerinle yaz.', sabit],
      ["3 kJ'lük vuruşta hız dalgalanması %5,0'ı geçmesin.", sabit],
      ['W = 3 kJ ve δ ≤ %5,0', sabit],
      ['Depoyu genişletmek seviyenin inişini kısaltır.', wide],
      ['Derinleştirmek de işe yarar: yukarıda hız çentikleri seyrektir, aynı iniş hızdan daha az götürür.', deep],
      ['Kova büyüdü, ama depo ona göre büyük.', (s) => !holds(s, heavy) || (s.work > defaults.work && hand(s).stored > 9 * hand(s).taken)],
      ['Motor yine vuruşun gücünün yalnızca onda birini veriyor.', (s) => near(hand(s).peak / hand(s).motor, 10) && near((sim.solve(s).strokePower as number) / (sim.solve(s).motorPower as number), 10)],
      ["Volan en çok 50 kg·m², vuruş en az 2 kJ olsun; hız dalgalanması yine %5,0'ı geçmesin.", sabit],
      ['I ≤ 50, W ≥ 2, δ ≤ %5,0', sabit],
      ["Volan 50 kg·m²'yi aşamaz.", capped],
      ["Formülde paydada I'nın yanında başka ne var, üssü kaç?", sabit],
      ["Hız, eksik atalet momentinin yerini tuttu: 250 d/dk'da dönseydi bu volan yetmezdi.", (s) => !holds(s, light) || (s.speed > 250 && slower(s))],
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
    expect(states).toHaveLength(81 * 11 * 5);
    const wrong: string[] = [];
    for (const [sentence, check] of checks) {
      const bad = check === sabit ? undefined : states.find((state) => !check(state));
      if (bad) wrong.push(`${JSON.stringify(bad)}: ${sentence}`);
    }
    expect(wrong).toEqual([]);
  });

  it('görevler: çözüm sayısı, tabloyla aynı koşul; açılış, gösteri sonu ve hazır ayarlar tamamlamaz', () => {
    const percent = (state: State) => Number(row(state, 'fluctuation').slice(1).replace(',', '.'));
    const mismatched = states.filter(
      (state) => holds(state, heavy) !== (state.work === 3 && percent(state) <= 5) || holds(state, light) !== (state.inertia <= 50 && state.work >= 2 && percent(state) <= 5),
    );
    expect(mismatched).toEqual([]);
    expect([states.filter((state) => holds(state, heavy)).length, states.filter((state) => holds(state, light)).length]).toEqual([209, 37]);
    for (const start of [defaults, shown]) expect(config.challenges.map((challenge) => holds(start, challenge))).toEqual([false, false]);
    // Tek dokunuş hiçbirini bitirmez; ikinci dokunuşta yeten değerler, gösteri sonundan ve açılıştan sayılır.
    const along = (id: keyof State, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    for (const start of [defaults, shown]) for (const id of ['inertia', 'speed', 'work'] as const) for (const challenge of config.challenges) expect(along(id, start, challenge), `${id} ${challenge.id}`).toEqual([]);
    const from89 = Array.from({ length: 12 }, (_, i) => 89 + i);
    expect([along('inertia', { ...shown, work: 3 }, heavy), along('speed', { ...shown, work: 3 }, heavy)]).toEqual([from89, [260, 270, 280, 290, 300]]);
    expect(along('inertia', { ...defaults, work: 3 }, heavy)).toEqual(from89);
    expect([along('speed', { ...shown, inertia: 50 }, light), along('inertia', { ...shown, speed: 300 }, light)]).toEqual([[270, 280, 290, 300], Array.from({ length: 13 }, (_, i) => 38 + i)]);

    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['kucuk', 'Küçük volan', { inertia: 20, speed: 240, work: 2 }],
      ['buyuk', 'Büyük volan', { inertia: 80, speed: 240, work: 2 }],
      ['hizli', 'Küçük ama hızlı volan', { inertia: 20, speed: 300, work: 2 }],
      ['agir', 'Küçük volan, ağır vuruş', { inertia: 20, speed: 240, work: 3 }],
    ]);
    for (const preset of config.presets) {
      // Hazır ayar üç kontrolü de yazar: sonuç başlangıca bağlı değildir.
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      const after = sim.normalize(preset.values, shown) as State;
      expect(after).toEqual(preset.values);
      for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
      const { slowest, delta } = hand(after);
      const text = squash(preset.description!);
      expect(text.startsWith(`${after.inertia} kg·m², ${after.speed} d/dk, ${after.work} kJ: `), preset.id).toBe(true);
      expect(text, preset.id).toContain(`${comma(slowest, 1)} d/dk'ya iner, dalgalanma %${comma(delta, 1)}.`);
      expect([row(after, 'slowest'), row(after, 'fluctuation')]).toEqual([`${comma(slowest, 1)} d/dk`, `%${comma(delta, 1)}`]);
      // Geçerlilik: volanın enerjisi vuruşa yeter.
      expect(hand(after).stored, preset.id).toBeGreaterThan(hand(after).taken);
    }
  });

  it('formüller: çekirdek bağıntı ve derinleştekiler tam metniyle; modelin söylediğini verirler', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['dalgalanma', '\\begin{aligned} E &= \\tfrac12 I \\omega^2 \\\\ \\delta &= \\frac{\\omega_\\text{max} - \\omega_\\text{min}}{\\omega_\\text{ort}} = \\frac{\\Delta E}{I\\,\\omega_\\text{ort}^2} \\end{aligned}', false],
      ['cember', '\\begin{aligned} I_\\text{çember} &= m r^2 \\\\ I_\\text{disk} &= \\tfrac12 m r^2 \\end{aligned}', true],
      ['alanlar', '\\begin{aligned} \\Delta E &= E_\\text{max} - E_\\text{min} \\\\ E(\\theta) &= E_0 + \\int_0^\\theta (M - M_\\text{ort})\\,d\\theta \\end{aligned}', true],
    ]);
    const off = states.filter((state) => {
      const { taken, slowest } = hand(state);
      const mean = (((state.speed + slowest) / 2) * Math.PI) / 30;
      return !near(sim.solve(state).fluctuation as number, (100 * 1000 * taken) / (state.inertia * mean ** 2), 1e-8);
    });
    expect(off).toEqual([]);
    // Çember ve disk: kütle halkalara bölünür, her halka m·r² katar.
    const rings = Array.from({ length: 20_000 }, (_, i) => (i + 0.5) / 20_000);
    expect(rings.reduce((sum, r) => sum + 2 * r * r ** 2, 0) / rings.length).toBeCloseTo(0.5, 6);
    // Moment-açı alanları: birikimin en büyüğü ile en küçüğünün farkı, en büyük tek alandan çoktur.
    const note = squash(concept.data.formulas[2]!.note!);
    const areas = /sırayla ([+−\d, ]+) kJ ise/u.exec(note)![1]!.split(', ').map((text) => Number(text.replace('−', '-')));
    expect(areas).toEqual([4, -1, 3, -4, 1, -3]);
    let level = 0;
    const levels = [0, ...areas.map((area) => (level += area))];
    expect(level).toBe(0);
    const [most, least] = [Math.max(...levels), Math.min(...levels)];
    expect(note).toContain(`birikim en çok +${most} kJ, en az ${least} olur: ΔE = ${most - least} kJ. En büyük tek alan (${Math.max(...areas.map(Math.abs))} kJ) bunu vermez.`);

    expect(concept.data.derivation.map((step) => step.latex)).toEqual([
      '\\Delta E = \\tfrac12 I\\left(\\omega_\\text{max}^2 - \\omega_\\text{min}^2\\right)',
      '\\Delta E = I\\,\\frac{\\omega_\\text{max} + \\omega_\\text{min}}{2}\\,(\\omega_\\text{max} - \\omega_\\text{min})',
      '\\Delta E = I\\,\\omega_\\text{ort}^2\\,\\delta \\;\\Rightarrow\\; \\delta = \\frac{\\Delta E}{I\\,\\omega_\\text{ort}^2}',
      '\\begin{aligned} P\\,T &= W \\\\ \\Delta E &= W - P\\,t_v = W\\left(1 - \\frac{t_v}{T}\\right) \\end{aligned}',
    ]);
    expect(squash(concept.data.derivation[3]!.text)).toContain('Burada T = 1 s, t_v = 0,1 s: ΔE = 0,9·W.');
    for (const work of grid('work')) expect(sim.solve({ work }).taken).toBeCloseTo(0.9 * work, 12);
    // "Nerede bozulur?": aralıkta vuruşun sonunda enerjinin en az %38'i kalır.
    const left = Math.min(...states.map((state) => 1 - hand(state).taken / hand(state).stored));
    expect(squash(concept.data.breaks[0]!.why)).toContain(`en az %${Math.floor(100 * left)}'i kalır.`);
  });

  it('tekrar kartları tam metniyle; söyledikleri modelden', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Volan ne yapar, ne yapmaz?', 'Vuruşlar arasında hızlanıp enerji saklar, vuruşta yavaşlayıp verir. Enerji üretmez.'],
      ['Volanda saklanan enerji neye bağlıdır?', 'Atalet momentine ve hızın karesine: E = ½Iω².'],
      [
        'Hız dalgalanması δ nedir, neyle küçülür?',
        'En yüksek ve en düşük hızın farkının ortalama hıza oranıdır: δ = ΔE/(I·ω_ort²). Aynı vuruşta büyük I ya da yüksek hız onu küçültür.',
      ],
      [
        'Volanı yeterince büyük, kayıpsız bir preste motorun gücü en az ne kadar olmalıdır?',
        'Ortalama güç kadar: bir vuruşun işi bölü iki vuruşun başlangıcı arasındaki süre. Vuruşun ne kadar kısa sürdüğü motoru değiştirmez.',
      ],
    ]);
    for (const stroke of [0.05, 0.1, 0.4]) expect(hand(defaults, 1, stroke).motor).toBe(sim.solve(defaults).motorPower);
    expect(hand(defaults, 2).motor).toBe(1);
  });

  it('quizin sayıları ve doğru seçenekleri elle hesapla tutar; doğru seçenek yerinden, boyundan ve gövdeden seçilmez', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Birinci madde: ince çemberde I = mr²; kütle yarıya, yarıçap iki katına.
    expect(q1.ask).toMatch(/ince çember biçimli volanı değişiyor: yenisinin kütlesi eskisinin yarısı, yarıçapı iki katı\. Vuruş ve vuruştan önceki hız aynı\. Hız dalgalanması ne olur\?$/u);
    const scaled = 0.5 * 2 ** 2;
    const trend = (after: number, before: number) => (after > before ? 'Artar' : after < before ? 'Azalır' : 'Değişmez');
    expect(q1.labels).toEqual(['Artar', 'Değişmez', 'Azalır']);
    expect(new Set(states.map((state) => trend(hand({ ...state, inertia: scaled * state.inertia }).delta, hand(state).delta)))).toEqual(new Set([q1.right]));
    // Yalnızca kütleye bakan öğrenci tersini seçer.
    expect(trend(hand({ ...shown, inertia: shown.inertia / 2 }).delta, hand(shown).delta)).toBe('Artar');
    expect(q1.why).toBe('I = mr²: kütle yarıya iner, yarıçapın karesi dört katına çıkar; I iki katı olur. Aynı kova geniş depoyu az indirir.');
    // İkinci madde: vuruşun süresi yarıya iner, iş ve sıklık aynı.
    expect(q2.ask).toMatch(/vuruşun işi ve dakikadaki vuruş sayısı aynı kalıyor, ama vuruş artık yarı sürede bitiyor\. Volan yeterince büyük, kayıplar önemsiz\. Gereken en küçük motor gücü ne olur\?$/u);
    const [slow, fast] = [hand(defaults, 1, 0.1), hand(defaults, 1, 0.05)];
    expect([fast.motor / slow.motor, fast.peak / slow.peak, fast.taken > slow.taken]).toEqual([1, 2, true]);
    expect(q2.labels).toEqual(['İki katına çıkar', 'Aynı kalır', 'Yarıya iner']);
    expect(q2.right).toBe('Aynı kalır');
    expect(q2.why).toBe('Vuruşun gücü iki katına çıkar, ama dakikada harcanan enerji değişmez. Motor onu yerine koyar, kısa vuruşu volan karşılar.');
    // Üçüncü madde: motorun gücü parça başına işin kaç katıysa dakikada o kadar parça; atalet momenti hesaba girmez.
    const pieces = Number(/dakikada (\d+) parça deliyor/u.exec(q3.ask)![1]);
    expect(q3.ask).toMatch(/^Motoru tam gücüyle çalışan bir pres .*Volanın atalet momenti iki katına çıkarılıyor, motor aynı kalıyor\. Kayıplar önemsizse/u);
    const perMinute = (inertia: number) => (60 * hand({ ...defaults, inertia }).motor) / defaults.work;
    expect([perMinute(20), perMinute(40)]).toEqual([pieces, pieces]);
    expect(q3.labels).toEqual(['60 parça', '90 parça', '120 parça']);
    expect(q3.right).toBe(`${pieces} parça`);
    expect(q3.why).toBe('Her parçanın enerjisini sonunda motor koyar. Büyük volan hızı daha az oynatır, enerji eklemez.');
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text).toLocaleLowerCase('tr')).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'b', 'a']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['flywheel-mass-is-all', 'motor-sized-by-peak', 'flywheel-adds-power']);
    expect(concept.data.misconceptions.map((entry) => entry.id).sort()).toEqual(quiz.map((item) => item.misconception!.id).sort());
  });

  it('çözümlü örnek, "Sıra sende", yanılgı ve gerçek dünya kartlarının sayıları elle hesapla tutar', () => {
    const { worked, applications, assumptions } = concept.data;
    const steps = worked.steps.map((step) => squash(step.text));
    expect(squash(worked.intro)).toBe('Bir makine 2 s\'de bir sac kesiyor. Her kesme 0,2 s sürüyor ve 5 kJ istiyor. Mil ortalama 300 d/dk ile dönecek, hız dalgalanması 0,10 olacak. Volanın atalet momenti ne olmalı?');
    expect(worked.steps.map((step) => step.latex)).toEqual(['P = \\frac{W}{T}', '\\Delta E = W - P\\,t_v', 'I = \\frac{\\Delta E}{\\delta\\,\\omega_\\text{ort}^2}', 'm = \\frac{I}{r^2}']);
    const { motor, taken } = hand({ inertia: 1000, speed: 300, work: 5 }, 2, 0.2);
    expect(steps[0]).toBe(`T iki kesmenin başlangıcı arasındaki süredir: 5 kJ / 2 s = ${comma(motor, 1)} kW`);
    expect(steps[1]).toBe(`t_v kesmenin süresidir; motor o sırada da çalışır: 5 kJ − ${comma(motor, 1)} kW × 0,2 s = ${comma(taken, 1)} kJ`);
    const mean = (300 * Math.PI) / 30;
    const inertia = (1000 * taken) / (0.1 * mean ** 2);
    expect(steps[2]).toBe(`300 d/dk = ${comma(mean, 1)} rad/s; I = ${1000 * taken} J / (0,10 × (${comma(mean, 1)} rad/s)²) = ${comma(inertia, 1)} kg·m²`);
    expect(comma((1000 * taken) / (0.1 * 31.4 ** 2), 1)).toBe(comma(inertia, 1));
    const mass = 45.6 / 0.6 ** 2;
    expect(steps[3]).toBe(`0,6 m yarıçaplı ince çemberde 45,6 kg·m² / (0,6 m)² = ${comma(mass, 1)} kg. Aynı yarıçapta dolu disk iki katı kütle ister: ${(2 * mass).toFixed(0)} kg.`);

    const { faded } = worked;
    const given = faded.given as State;
    expect(given).toEqual({ inertia: 20, speed: 210, work: 3 });
    expect(squash(faded.prompt)).toMatch(/^Saniyede bir vuran presin volanı 20 kg·m²\. Her vuruş 0,1 s sürüyor ve 3 kJ istiyor; volan vuruşa 210 d\/dk ile giriyor\./u);
    // Cevap anahtarı, elle: 3 − 0,3 = 2,7 kJ; 210 d/dk = 7π rad/s, ω² = 21,99² − 2 × 2700/20.
    expect(faded.fields.map(({ quantity }) => quantity)).toEqual(['taken', 'slowest']);
    const answers = faded.fields.map(({ quantity }) => sim.solve(given)[quantity!] as number);
    expect(answers).toEqual([expect.closeTo(2.7, 9), expect.closeTo((Math.sqrt((7 * Math.PI) ** 2 - 270) * 30) / Math.PI, 9)]);
    expect(faded.fields.map(({ quantity }) => squash(formatById(sim, sim.solve(given), quantity!)))).toEqual(['2,70 kJ', '139,6 d/dk']);
    // Yanlış kuran öğrenci payın dışında kalır: ortalama hızı ya da vuruştan önceki hızı yazan, motorun payını unutup ΔE = 3 kJ
    // alan, üstüne 210 d/dk'yı δ'nın ortalama hızı sayan.
    const slack = answers[1]! * faded.fields[1]!.tolerance;
    const forgotMotor = (Math.sqrt((7 * Math.PI) ** 2 - 300) * 30) / Math.PI;
    const alsoMean = 210 * (1 - 3000 / (20 * (7 * Math.PI) ** 2));
    expect([comma(forgotMotor, 1), comma(alsoMean, 1)]).toEqual(['129,4', '144,9']);
    expect(Math.min(210 - answers[1]!, (210 + answers[1]!) / 2 - answers[1]!, answers[1]! - forgotMotor, alsoMean - answers[1]!)).toBeGreaterThan(slack);
    // Ara değerleri ipucundaki gibi yuvarlayan öğrenci payın içindedir.
    expect(Math.abs(Math.sqrt(21.99 ** 2 - 270) * 9.55 - answers[1]!)).toBeLessThan(slack);
    expect(squash(faded.fields[1]!.hint)).toBe(`210 d/dk = ${comma((210 * Math.PI) / 30, 2)} rad/s. ½Iω²'den ΔE'yi düş, kalandan hızı bul; rad/s'yi 60/(2π) = ${comma(30 / Math.PI, 2)} ile çarp.`);

    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    // Üç kat hızlı mil: aynı ΔE ve δ için I hızın karesiyle azalır.
    expect(card('hizli-mil')).toContain('ağır ağır dönen eksantrik mile değil, motora yakın hızlı mile takılır.');
    expect(card('hizli-mil')).toContain('Üç kat hızlı dönen mile takılan volan, aynı vuruşta aynı dalgalanmayı dokuzda bir atalet momentiyle sağlar.');
    expect(hand({ inertia: 90, speed: 100, work: 1 }).delta).toBeCloseTo(hand({ inertia: 10, speed: 300, work: 1 }).delta, 9);
    expect(applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([
      ['motor', 'genuine', undefined], ['hizli-mil', 'genuine', 'hizli'], ['regulator', 'misattributed', undefined], ['bedava', 'misattributed', undefined],
    ]);
    const mistake = (id: string) => Object.fromEntries(Object.entries(concept.misconceptions.find((entry) => entry.id === id)!.data).map(([key, value]) => [key, squash(String(value))]));
    expect(mistake('motor-sized-by-peak').whyWrong).toBe('Volansız makinede bu doğrudur: o anda enerji verebilecek başka bir şey yoktur. Volan varsa vuruşun enerjisinin çoğu, vuruş başlamadan önce saklanmıştır.');
    expect(sim.params.flatMap((param) => (param.hint ? [squash(param.hint)] : []))).toEqual(['Volan her vuruşa bu hızla girer.', 'Vuruş saniyede bir gelir ve hep 0,1 s sürer.']);
    // Aynı devirde hız yarıçapla, enerji hızın karesiyle artar; I = mr² ve ½mr².
    expect(mistake('flywheel-mass-is-all').whyWrong).toMatch(/Aynı devirde, eksenden iki kat uzaktaki bir kilogram iki kat hızlı gider ve dört kat enerji saklar\.$/u);
    expect(mistake('flywheel-mass-is-all').correct).toMatch(/Aynı kütle ve aynı dış yarıçapta ince çember, dolu diskin iki katı atalet momenti verir; ince çemberin yarıçapı iki katına çıkarsa atalet momenti dört katına çıkar\.$/u);
    // Sabit momentli motorla fark `flywheel.test.ts` içinde sayısal çözümle sınanır.
    expect(assumptions.map(squash)).toContain('Motorun gücü hep aynıdır. Gücü yerine momenti sabit olsaydı vuruşun sonundaki hız bu aralıkta en çok 0,2 d/dk değişirdi');
    expect(assumptions.map(squash)).toContain('Vuruş saniyede bir gelir, 0,1 s sürer; bu sürede gücü sabittir');
  });

  it('derinleşte yön bildiren cümleler tam metniyledir', () => {
    const { applications, breaks, derivation } = concept.data;
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(card('motor')).toContain('gaz pistonu iki turda yalnızca bir kez iter; öbür üç zamanda pistonu mil yürütür. Volan iten zamanda dolar, ötekilerde boşalır.');
    expect(card('regulator')).toContain('volan hızı geri getirmez, yalnızca düşüşü yavaşlatır.');
    expect(card('regulator')).toMatch(/Volan bir dönemin içindeki oynamayı küçültür, ortalama hızı ayarlamaz\.$/u);
    expect(card('bedava')).toMatch(/lambalar bir süre yanar, volan yavaşlar\. Sürekli çıkan güç, sürekli giren güçten çok olamaz\.$/u);
    expect(breaks.map(({ why }) => squash(why)).slice(1)).toEqual([
      'Asenkron motor yavaşlayınca momentini artırır ve vuruşa kendisi de katılır. Volan işini ancak yavaşlayabildiği ölçüde yapar.',
      'Dönen çemberdeki gerilme de hızın karesiyle büyür. Hızı artırmanın sınırı budur: dayanımını aşan volan parçalanır.',
      'Mil yay gibi burulur; volan ile pres birbirine göre salınır ve hız bu hesaptan başka türlü oynar.',
    ]);
    expect(squash(derivation[3]!.text)).toContain('Motorun bir dönemde koyduğu enerji harcanana eşit olmalı; az olursa hız dönemden döneme düşer.');
    const adds = concept.misconceptions.find((entry) => entry.id === 'flywheel-adds-power')!.data;
    expect(squash(adds.whyWrong)).toMatch(/yerine koyamazsa volan her vuruşa bir öncekinden yavaş girer\.$/u);
    expect(squash(adds.correct)).toMatch(/Gücü yetmeyen motoru büyük volan kurtarmaz, yalnızca makinenin duruşunu geciktirir\.$/u);
  });
});
