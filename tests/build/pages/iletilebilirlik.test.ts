import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/isolation/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { comma, gridOf, squash } from '../support/page';

/**
 * İletilebilirlik ve Titreşim Yalıtımı sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz,
 * formüller ve çözümlü örnek, ulaşılabilen 1173 durumun modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.vibrations.forced.transmissibility')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}r])/u).filter(Boolean);
const numbers = (text: string, unit: string) => [...squash(text).matchAll(new RegExp(`(\\d+(?:,\\d+)?) ${unit}(?!\\p{L})`, 'gu'))].map((match) => Number(match[1]!.replace(',', '.')));
const near = (a: number, b: number, slack = 1e-9) => Math.abs(a - b) <= slack;

type State = { r: number; zeta: number };
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const grid = (id: keyof State): number[] => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const [RS, ZETAS] = [grid('r'), grid('zeta')];
const states: State[] = ZETAS.flatMap((zeta) => RS.map((r) => ({ r, zeta })));
const row = (params: SimParams, id: string) => squash(readoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.value);

/** Elle: ürünün fiziğini çağırmaz. Sönüm terimi s = (2ζr)². */
const T = (r: number, zeta: number) => Math.sqrt((1 + (2 * zeta * r) ** 2) / ((1 - r * r) ** 2 + (2 * zeta * r) ** 2));
const slow = (r: number) => r * r < 2;
/** Eğrinin tepesi, ince taramayla */
const PEAKS = new Map(ZETAS.map((zeta) => [zeta, Math.max(...Array.from({ length: 4001 }, (_, i) => T(i / 2000, zeta)))]));
const peakOf = (zeta: number) => PEAKS.get(zeta)!;

type Challenge = (typeof config.challenges)[number];
const [amplify, balance] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('İletilebilirlik ve Titreşim Yalıtımı', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: üç kat frekansta sönüm beş katına çıkınca cihazın genliği', () => {
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toMatch(/genliği hiç değişmeden, cihazın doğal frekansının üç katı frekansla düşey sarsılıyor\. Yay ve kütle aynı kalıyor, sönüm oranı 0,20 iken beş katına/u);
    expect([defaults, shown]).toEqual([{ r: 3, zeta: 0.2 }, { r: 3, zeta: expect.closeTo(5 * defaults.zeta, 9) }]);
    const [before, after] = [T(3, 0.2), T(3, 1)];
    expect([sim.solve(defaults).trans, sim.solve(shown).trans]).toEqual([expect.closeTo(before, 9), expect.closeTo(after, 9)]);
    const says: Record<string, boolean> = { kucul: after < before - 0.01, buyur: after > before + 0.01, ayni: near(after, before, 0.01) };
    expect(options.map(({ id, label }) => [id, label])).toEqual([['kucul', 'Küçülür'], ['buyur', 'Büyür'], ['ayni', 'Aynı kalır']]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(Object.keys(says).filter((id) => says[id]));
    // Cevap başlangıçtaki sönüme bağlı değildir: r = 3'te her artış genliği büyütür.
    for (const zeta of ZETAS) expect(T(3, zeta + 0.05)).toBeGreaterThan(T(3, zeta));
    for (const { feedback } of options) expect(numbers(feedback, 'katından').concat(numbers(feedback, 'katına'))).toEqual([Number(before.toFixed(2)), Number(after.toFixed(2))]);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].map(squash);
    // Sönümün geçen titreşime ne yaptığını söyleyen her kalıp; "sönüme bağlı değildir" yalnızca sınır içindir.
    for (const text of locked) expect(text).not.toMatch(/sönüm\p{L}*[^.;:]*(?:art|azal|büyü|küçü|indir|kaldır|çeker|yaklaş(?!ık)|bozar)|0,61|beş kat|makas|soluk eğri/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['zeta', 'r']);
    const gate = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).toEqual(['more-damping-less-vibration']);
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gate.includes(id)))
      for (const { at, text } of stringsIn(entry.data)) if (!/^(?:title|claim)$/.test(at)) expect(squash(text)).not.toMatch(/büyür|büyüt|artar|artır|0,61/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (s: State) => boolean;
    const sabit: Check = () => true;
    const gate: Check = () => comma(T(3, 0.2), 2) === '0,19' && comma(T(3, 1), 2) === '0,61' && defaults.r === 3 && shown.zeta === 1;
    // Sönümü artırmak √2'nin altında küçültür, üstünde büyütür.
    const scissors: Check = ({ r, zeta }) => (slow(r) ? T(r, zeta + 0.05) < T(r, zeta) : T(r, zeta + 0.05) > T(r, zeta));
    const wouldShrink: Check = ({ r, zeta }) => !slow(r) || zeta === 0.2 || T(r, zeta) < T(r, 0.2);
    const region: Check = (s) => (T(s.r, s.zeta) > 1) === slow(s.r) && (row(s, 'region') === 'r < √2: büyütür') === slow(s.r);
    const live = (id: 'zeta' | 'r'): Check => (s) => formatById(sim, sim.solve(s), id) === comma(s[id], 2);
    // Yayın boy değişimi bölü zeminin genliği: r²·M
    const stretch = ({ r, zeta }: State) => (r * r) / Math.sqrt((1 - r * r) ** 2 + (2 * zeta * r) ** 2);
    const quiet: Check = ({ zeta }) => stretch({ r: 0.1, zeta }) < 0.011 && near(T(0.1, zeta), 1, 0.011);
    const resonance: Check = ({ zeta }) => T(1, zeta) > 1.1 && near(peakOf(0.2), T(0.96, 0.2), 0.001);
    const falls: Check = ({ r, zeta }) => r <= 1 || T(r + 0.05, zeta) < T(r, zeta);
    const limit: Check = ({ zeta }) => near(T(Math.SQRT2, zeta), 1) && T(1.41, zeta) > 1 && T(1.42, zeta) < 1 && comma(Math.SQRT2, 2) === '1,41';
    // Zeminin frekansı sabitken r = ω·√(m/k); çökme δ = m·g/k. Yumuşak yay ve ağır kaide ikisini de büyütür.
    const mount = (m: number, k: number) => ({ r: 10 * Math.sqrt(m / k), sag: (m * 9.81) / k, push: 1 / k, knock: 1 / Math.sqrt(k * m) });
    const [now, soft, heavy] = [mount(2, 200), mount(2, 100), mount(4, 200)];
    const softer: Check = () => soft.r > now.r && heavy.r > now.r && soft.sag > now.sag && heavy.sag > now.sag;
    // Aynı itme cihazı F/k, aynı darbe J/√(km) kadar oynatır: kolay sallanmak yumuşak yayın bedelidir, ağır kaidenin değil.
    const sways: Check = (s) => softer(s) && soft.push > now.push && soft.knock > now.knock && heavy.push === now.push && heavy.knock < now.knock;
    const table: ReadonlyArray<[string, Check]> = [
      ['Yandaki makine zemini titretince duyarlı bir mikroskobun görüntüsü bulanır.', sabit],
      ['Altına yaylı ayak koymak ne zaman işe yarar?', sabit],
      ['Bir cihaz yaylı ve sönümleyicili ayaklar üstünde duruyor.', sabit],
      ['Zemin, genliği hiç değişmeden, cihazın doğal frekansının üç katı frekansla düşey sarsılıyor.', () => defaults.r === 3 && shown.r === 3],
      ['Yay ve kütle aynı kalıyor, sönüm oranı 0,20 iken beş katına çıkarılıyor.', () => near(defaults.zeta, 0.2) && near(shown.zeta, 5 * defaults.zeta)],
      ['Cihazın titreşiminin genliği ne olur?', sabit],
      ['Zeminin genliğinin 0,19 katından 0,61 katına çıkar: sönümleyici, hızlı oynayan zemini cihaza bağlar.', gate],
      ["Sönüm, frekans oranı √2'nin altındayken genliği küçültür, üstündeyken büyütür.", scissors],
      ["Frekans oranı √2'nin altında olsaydı aynı değişiklik genliği küçültürdü.", wouldShrink],
      ['Kütle cihazı yerinde tutmaya çalışır, ama sönümleyici de kuvvet taşır: genlik, zemininkinin 0,19 katından 0,61 katına çıkar.', gate],
      ["Frekans oranı √2'nin altında olsaydı küçülürdü.", wouldShrink],
      ['Sarsılan zemin cihazı yalnızca ayaklar üzerinden zorlar; buna taban uyarımı denir.', sabit],
      ['Yayın kuvveti, zemin ile cihaz arasındaki uzaklığın ne kadar değiştiğine bağlıdır; sönümleyicinin kuvveti, ne kadar hızlı değiştiğine.', sabit],
      ['Sönümleyicinin gücünü sönüm oranı söyler (ζ, şu an {zeta}).', live('zeta')],
      ['İletilebilirlik (T), kalıcı rejimde cihazın genliğinin zeminin genliğine oranıdır.', (s) => near(sim.solve(s).trans as number, T(s.r, s.zeta))],
      ["T 1'den büyükse ayak sarsıntıyı büyütür, küçükse yalıtır.", region],
      ['Bunu frekans oranı belirler: zeminin frekansı bölü cihazın doğal frekansı (r, şu an {r}).', (s) => region(s) && live('r')(s)],
      ['Çok yavaş sarsıntıda yayın boyu neredeyse değişmez; cihaz zeminle birlikte iner çıkar.', quiet],
      ['r = 1 dolayında rezonans vardır: cihaz zeminden çok oynar.', resonance],
      ['Sarsıntı daha da hızlanınca cihaz ona yetişemez.', falls],
      ["r, √2'yi (yaklaşık 1,41) geçince T 1'in altına iner.", limit],
      ['Titreşim yalıtımı burada başlar; sınır sönüme bağlı değildir.', limit],
      ['Zeminin frekansını çoğu zaman seçemezsin.', sabit],
      ["r'yi büyütmek için doğal frekansı düşürürsün: yumuşak yay ya da ağır kaide.", softer],
      ['Bedeli, yayın daha çok çökmesidir.', softer],
      ['X cihazın, Y zeminin genliğidir; s sönüm terimidir.', sabit],
      ['r = √2 iken (1 − r²)² = 1 olur: s ne olursa olsun T = 1 çıkar.', limit],
      ['Harmonik sarsıntı, doğrusal yay ve kalıcı rejim içindir.', sabit],
      ["Titreşim yalıtımı r > √2'de başlar: sarsıntı, doğal frekansın yaklaşık 1,41 katından hızlı olmalı.", limit],
      ['Sınır sönüme bağlı değildir.', limit],
      ["Kütle ve sarsıntı aynıyken yumuşak yay doğal frekansı düşürür, r'yi büyütür.", softer],
      ['Cihaza kuvveti yay da sönümleyici de taşır.', sabit],
      ["Hafif sönümde (ζ = 0,20) cihaz, r = 1'de zeminin 2,7 katı, r = 3'te yaklaşık beşte biri kadar oynar.", () => comma(T(1, 0.2), 1) === '2,7' && near(5 * T(3, 0.2), 1, 0.05)],
      ['Yumuşak yay cihazı hızlı sarsıntıdan neden korur?', softer],
      ['Kendi kelimelerinle yaz.', sabit],
      ['Sönüm oranı 1,00 iken ayağın sarsıntıyı büyüttüğü bir yer bul: iletilebilirlik en az 1,10 olsun.', sabit],
      ['ζ = 1,00 ve T ≥ 1,10', sabit],
      ['Nokta, vidanın hangi yanında T = 1 çizgisinin üstüne çıkar?', region],
      ["En ağır sönüm bile büyütmeyi önlemedi: √2'nin solunda ayak sarsıntıyı her sönümde büyütür.", (s) => region(s) && (!holds(s, amplify) || (s.zeta === 1 && slow(s.r)))],
      ['Tek bir sönümle ikisini birden sağla: eğrinin tepesi en çok 1,50, iletilebilirlik en çok 0,45 olsun.', sabit],
      ['tepe ≤ 1,50 ve T ≤ 0,45', sabit],
      ['Sönümü azalttıkça eğrinin tepesi kalkar, sağ ucu iner.', ({ zeta }) => zeta === 0.2 || (peakOf(zeta) < T(0.96, 0.2) && T(3.5, zeta - 0.05) < T(3.5, zeta))],
      ["İkisinin arasını bul; r'yi büyütmek de işe yarar.", ({ r, zeta }) => r === 3.5 || T(3.5, zeta) < T(r, zeta)],
      ['Yandaki makine hızlanırken sarsıntı rezonanstan geçer: tepeyi sönüm alçalttı.', (s) => !holds(s, balance) || peakOf(s.zeta) < peakOf(0.2) - 1],
      ['Fazlası yalıtımı bozardı.', ({ r }) => T(r, 1) > 0.455],
      // "Sert ayak daha iyi yalıtır" kartının düzeltmesi, çekirdeğin son cümlesinin uzun biçimidir.
      ['Yalıtım için doğal frekans düşürülür: yumuşak yay ya da ağır kaide.', softer],
      ['Bedeli, yayın daha çok çökmesidir; yumuşak yayda cihaz ayrıca kolay sallanır.', sways],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
      ...concept.misconceptions.filter(({ id }) => id === 'stiffer-mount-isolates-better').flatMap(({ data }) => sentencesOf(data.correct)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(states).toHaveLength(69 * 17);
    const wrong: string[] = [];
    for (const state of states) for (const [sentence, check] of checks) if (!check(state)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çözüm sayısı, tabloyla aynı koşul; açılış, gösteri sonu ve hazır ayarlar tamamlamaz', () => {
    const read = (state: State, id: string) => Number(/[\d,]+/u.exec(row(state, id))![0].replace(',', '.'));
    const mismatched = states.filter(
      (state) => holds(state, amplify) !== (state.zeta === 1 && read(state, 'trans') >= 1.1) || holds(state, balance) !== (read(state, 'peak') <= 1.5 && read(state, 'trans') <= 0.45),
    );
    expect(mismatched).toEqual([]);
    const along = (id: keyof State, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    const wide = [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.05];
    expect(along('r', shown, amplify)).toEqual(wide);
    expect([along('r', defaults, amplify), along('zeta', defaults, amplify)]).toEqual([[], []]);
    for (const start of [defaults, shown]) {
      expect([holds(start, amplify), holds(start, balance)]).toEqual([false, false]);
      expect(along('zeta', start, balance)).toEqual([0.5, 0.55, 0.6, 0.65]);
      expect(along('r', start, balance)).toEqual([]);
    }
    expect(states.filter((state) => holds(state, balance))).toHaveLength(75);

    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['yavas', 'Yavaş, sönüm 0,20', { r: 0.2, zeta: 0.2 }],
      ['rezonans', 'Rezonans, sönüm 0,20', { r: 1, zeta: 0.2 }],
      ['hizli', 'Hızlı, sönüm 0,20', { r: 3.5, zeta: 0.2 }],
    ]);
    for (const preset of config.presets) {
      // Hazır ayar iki kontrolü de yazar: sonuç başlangıca bağlı değildir. Adı, yazdığı sönümü de söyler.
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      const after = sim.normalize(preset.values, shown) as State;
      expect(after).toEqual(preset.values);
      expect(preset.label.endsWith(`, sönüm ${comma(after.zeta, 2)}`), preset.label).toBe(true);
      for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
      const text = squash(preset.description!);
      expect(text).toContain(`r = ${String(after.r).replace('.', ',')}, ζ = 0,2: cihazın genliği zemininkinin ${comma(T(after.r, 0.2), 2)} katı`);
      expect(/neredeyse aynen geçer/.test(text)).toBe(near(T(after.r, 0.2), 1, 0.05));
    }
  });

  it('formüller: çekirdek bağıntı ve derinleştekiler tam metniyle; modelin söylediğini verirler', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['iletilebilirlik', '\\begin{aligned} T &= \\frac{X}{Y}, \\quad s = (2\\zeta r)^2 \\\\ T &= \\sqrt{\\frac{1 + s}{(1-r^2)^2 + s}} \\end{aligned}', false],
      ['kuvvet', '\\frac{F_\\text{zemin}}{F_0} = T', true],
      ['cokme', 'f_n = \\frac{1}{2\\pi}\\sqrt{\\frac{g}{\\delta}}', true],
    ]);
    for (const { r, zeta } of states) {
      const s = (2 * zeta * r) ** 2;
      expect(Math.abs(Math.sqrt((1 + s) / ((1 - r * r) ** 2 + s)) - (sim.solve({ r, zeta }).trans as number))).toBeLessThan(1e-9);
    }
    // Türetim: ayağın zorlaması kY√(1 + (2ζr)²), genlik oranı M; çarpımları T. Aynı sayı eklenince kesir 1'e yaklaşır.
    const latex = concept.data.derivation.map((step) => step.latex);
    expect(latex).toEqual([
      'm\\ddot{x} + c(\\dot{x} - \\dot{y}) + k(x - y) = 0',
      'm\\ddot{x} + c\\dot{x} + kx = ky + c\\dot{y}',
      '\\begin{aligned} T &= M\\sqrt{1 + (2\\zeta r)^2} \\\\ M &= \\frac{1}{\\sqrt{(1-r^2)^2 + (2\\zeta r)^2}} \\end{aligned}',
      'T = 1 \\;\\Rightarrow\\; (1 - r^2)^2 = 1 \\;\\Rightarrow\\; r = \\sqrt{2}',
      'T^2 = \\frac{1 + s}{(1 - r^2)^2 + s}',
    ]);
    const [, , , , last] = concept.data.derivation;
    expect(squash(last!.text)).toContain("Sönüm bu yüzden T'yi √2'nin solunda indirir, sağında kaldırır. Sonsuz sönüm cihazı zemine kilitler: T = 1.");
    for (const r of [0.5, 1, 3]) expect(T(r, 1e6)).toBeCloseTo(1, 6);
  });

  it('tekrar kartları tam metniyle; söyledikleri modelden', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['İletilebilirlik (T) nedir?', 'Kalıcı rejimde cihazın genliğinin, sarsılan zeminin genliğine oranı: T = X/Y.'],
      ['Titreşim yalıtımı hangi frekans oranında başlar? Sönüm bu sınırı değiştirir mi?', "r = √2'nin (yaklaşık 1,41) üstünde. Değiştirmez: r = √2'de T her sönümde 1'dir."],
      [
        'Yalıtım bölgesinde (r > √2) sönüm artarsa iletilebilirlik ne olur?',
        'Büyür: sönümleyici zeminin hareketini cihaza taşır. Sönüm yine de istenir, çünkü rezonanstan geçerken genliği sınırlar.',
      ],
    ]);
    for (const zeta of ZETAS) {
      expect(T(Math.SQRT2, zeta)).toBeCloseTo(1, 12);
      expect(T(2, zeta + 0.05)).toBeGreaterThan(T(2, zeta));
      expect(T(1, zeta + 0.05)).toBeLessThan(T(1, zeta));
    }
  });

  it('quizin sayıları ve doğru seçenekleri elle hesapla tutar; doğru seçenek yerinden, boyundan ve gövdeden seçilmez', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Birinci madde: sönümleyici sökülünce (ζ → 0) genlik nerede azalır?
    const less = (r: number) => ZETAS.every((zeta) => T(r, 0.001) < T(r, zeta));
    expect(squash(q1.prompt)).toMatch(/sönümleyiciler sökülüyor, yaylar kalıyor\. Masa hangi zemin sarsıntısında eskisinden az titrer\?$/u);
    expect(q1.labels).toEqual(['Frekansı doğal frekansın yarısıysa', 'Hiçbirinde, hep eskisinden çok titrer', 'Frekansı doğal frekansın dört katıysa']);
    expect([less(0.5), less(1), less(4)]).toEqual([false, false, true]);
    expect(q1.right).toBe('Frekansı doğal frekansın dört katıysa');
    expect(q1.why).toMatch(/^r = 4, √2'nin üstündedir: orada sönümleyici sarsıntıyı masaya taşıyordu\. r = 0,5'te ve rezonansta ise genliği sınırlıyordu\.$/u);
    // İkinci madde: r = 4/5; ayaksız tartı zemin kadar titrer (T = 1).
    const [f, fn] = numbers(q2.prompt, 'Hz') as [number, number];
    expect([f, fn]).toEqual([4, 5]);
    const change = ZETAS.map((zeta) => (T(f / fn, zeta) > 1.05 ? 'Artar' : T(f / fn, zeta) < 0.95 ? 'Azalır' : 'Değişmez'));
    expect(q2.labels).toEqual(['Artar', 'Değişmez', 'Azalır']);
    expect(new Set(change)).toEqual(new Set([q2.right]));
    expect(q2.why).toContain(`r = ${f}/${fn} = ${comma(f / fn, 1)}, √2'nin altında ve rezonansa yakındır: ayak sarsıntıyı büyütür.`);
    // Üçüncü madde: dört kat yumuşak yay frekansı yarıya indirir; öbür iki yol T'yi 1'in altına indirmez.
    const [shake, natural] = numbers(q3.prompt, 'Hz') as [number, number];
    expect([shake, natural]).toEqual([15, 12]);
    const isolated = (frequency: number) => ZETAS.every((zeta) => T(shake / frequency, zeta) < 1);
    const never = (frequency: number) => ZETAS.every((zeta) => T(shake / frequency, zeta) > 1);
    expect([never(natural), never(natural * 2), isolated(natural / 2)]).toEqual([true, true, true]);
    expect(q3.labels).toEqual(['Yayları dört kat sertleştiririm', 'Yayları dört kat yumuşatırım', 'Sönümü dört katına çıkarırım']);
    expect(q3.right).toBe('Yayları dört kat yumuşatırım');
    expect(q3.why).toBe(`Doğal frekans yarıya, ${natural / 2} Hz'e iner: r = ${comma(shake / (natural / 2), 1)} olur ve √2'yi geçer. Sert yayda r = ${comma(shake / (natural * 2) + 1e-9, 2)}'tür, ayak yine büyütür. Sönüm sınırı oynatmaz.`);
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text).toLocaleLowerCase('tr')).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(new Set(quiz.map((item) => item.correct)).size).toBe(quiz.length);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek, "Sıra sende" ve gerçek dünya kartlarının sayıları elle hesapla tutar', () => {
    const { worked, applications } = concept.data;
    const steps = worked.steps.map((step) => squash(step.text));
    expect(squash(worked.intro)).toMatch(/zemini 25 Hz ile sarsıyor\..*frekans oranı 3 olacak biçimde.*sönüm oranları 0,10\.$/u);
    const natural = Number((25 / 3).toFixed(2));
    const angular = Number((2 * Math.PI * natural).toFixed(1));
    const sag = (1000 * 9.81) / angular ** 2;
    expect(steps[0]).toBe(`f zeminin frekansıdır: fₙ = 25 Hz / 3 = ${comma(natural, 2)} Hz`);
    expect(steps[1]).toBe(`2π × ${comma(natural, 2)} Hz = ${comma(angular, 1)} rad/s; δ = 9,81 m/s² / (${comma(angular, 1)} rad/s)² = ${comma(sag / 1000, 4)} m, yani ${comma(sag, 1)} mm. Yay mikroskobun ağırlığıyla bu kadar çökmelidir.`);
    // Aynı zeminde δ, r'nin karesiyle orantılıdır: r² 9'dan 2'ye iner.
    const edge = (1000 * 9.81 * 2) / (2 * Math.PI * 25) ** 2;
    expect(steps[2]).toBe(`Aynı sarsıntıda δ, r'nin karesiyle orantılıdır: r = √2 için 3,6 mm × 2/9 = ${comma(edge, 2)} mm. Bundan az çöken ayak bu sarsıntıyı büyütür.`);
    expect(comma((3.6 * 2) / 9, 2)).toBe(comma(edge, 2));
    const passed = T(3, 0.1);
    expect(steps[3]).toBe(`2ζr = 0,60 ve T = √(1 + 0,36)/√((1 − 9)² + 0,36) = ${comma(passed, 3)}. Zeminin genliği 40 µm ise mikroskobunki ${comma(passed, 3)} × 40 µm = ${comma(40 * passed, 1)} µm olur.`);
    // Çekirdek formülü ile sayfanın çökme formülü aynı ayağı verir: fₙ = √(g/δ)/2π.
    expect(Math.sqrt(9810 / 3.578) / (2 * Math.PI)).toBeCloseTo(25 / 3, 2);

    const { faded } = worked;
    const given = faded.given as State;
    expect(numbers(faded.prompt, 'Hz')).toEqual([20, 8]);
    expect([given.r, given.zeta]).toEqual([20 / 8, 0.3]);
    expect(squash(faded.prompt)).toContain('sönüm oranı 0,30.');
    // Cevap anahtarı, elle: r = 20/8; T = √((1 + 2,25)/(27,5625 + 2,25)).
    expect(faded.fields.map(({ quantity }) => sim.solve(given)[quantity!])).toEqual([2.5, expect.closeTo(Math.sqrt(3.25 / 29.8125), 12)]);
    expect(faded.fields.map(({ quantity }) => formatById(sim, sim.solve(given), quantity!))).toEqual(['2,50', '0,33']);
    expect(faded.fields.map(({ label }) => label)).toEqual(['Frekans oranı r', 'İletilebilirlik T']);
    expect(squash(faded.fields[1]!.hint)).toBe("2ζr = 1,50 ve (1 − r²)² = 27,56. 1,50'nin karesi kesrin hem üstünde hem altındadır.");

    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    // Masa: 25 Hz, 1-2 Hz'in √2 katının çok üstünde. Altlık: 1200 d/dk = 20 Hz, sınırı 20/√2 = 14 Hz.
    expect(card('masa')).toMatch(/1-2 Hz dolayındadır\. Yandaki makinenin 25 Hz'lik titreşimi bunun çok üstünde kalır ve yalıtılır/u);
    expect(T(25 / 2, 1)).toBeLessThan(0.2);
    expect(card('altlik')).toContain(`Dakikada 1200 devirle sıkan makine ${1200 / 60} Hz ile titreşir. Altlık yeterince yumuşak değilse doğal frekans ${(20 / Math.SQRT2).toFixed(0)} Hz'in üstünde kalır; altlık, zemine geçen kuvveti azaltmaz, artırır.`);
    for (const zeta of ZETAS) expect(T(20 / 14.2, zeta)).toBeGreaterThan(1);
  });
});
