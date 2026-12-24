import { describe, expect, it } from 'vitest';
import water from '@/data/boiling-water.json';
import { LEIDENFROST, NUCLEATE, PEAK, Q_MAX, Q_MIN, atExcess, atFlux, staysOnFilm } from '@/lib/physics/boiling';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, loadMisconceptions, stringsIn } from '../support/content';

/**
 * Kaynama Eğrisi sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz ve çözümlü
 * örnek, ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.heat-transfer.boiling-condensation.boiling-curve')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);

type State = { mode: 'sicaklik' | 'guc'; dt: number; q: number; film: boolean };
type Solved = { excess: number; surface: number; water: number; flux: number; critical: number; lowest: number; onFilm: boolean; melted: boolean };
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const grid = (id: string): number[] => {
  const { min, max, step } = sim.range(id, defaults);
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
};
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;
/** Ulaşılabilen durumlar: her sıcaklık; her güç, mümkünse iki kolda. */
const states: State[] = [
  ...grid('dt').map((dt): State => ({ mode: 'sicaklik', dt, q: 100, film: false })),
  ...grid('q').flatMap((q) => [...new Set([staysOnFilm(q * 1000, false), staysOnFilm(q * 1000, true)])].map((film): State => ({ mode: 'guc', dt: 50, q, film }))),
];
type Challenge = (typeof config.challenges)[number];
const [peakTask, loopTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
const flux = (dt: number) => atExcess(dt).flux / 1000;

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Kaynama Eğrisi', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: akısı büyük olan yüzeyde su daha çabuk biter', () => {
    const { prompt, options } = concept.data.predict;
    // Açılış ve gösteri sonu sorunun iki yüzeyidir.
    const [cool, hot] = [solve(defaults), solve(shown)];
    expect(squash(prompt)).toContain(`biri ${cool.surface} °C'deki, öbürü ${hot.surface} °C'deki bir tavaya`);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['sicak', `${hot.surface} °C'deki`], ['ilik', `${cool.surface} °C'deki`], ['ayni', 'İkisi aynı anda biter'],
    ]);
    const ratio = cool.flux / hot.flux;
    const right = ratio > 1.2 ? 'ilik' : ratio < 1 / 1.2 ? 'sicak' : 'ayni';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    for (const { feedback } of options)
      expect(squash(feedback)).toContain(`ısı akısı ${cool.surface} °C'de ${cool.flux.toFixed(0)} kW/m², ${hot.surface} °C'de ${hot.flux.toFixed(0)} kW/m²'dir.`);
    // Örtü yalnızca sıcak yüzeydedir.
    expect([cool.onFilm, hot.onFilm]).toEqual([false, true]);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const text of locked) expect(text).not.toMatch(/damla|tava|örtü|150 °C|300 °C|buharlaş/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['surface', 'critical']);
    const gate = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).toEqual(['hotter-surface-boils-faster']);
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.data.misconceptions) for (const { text } of stringsIn(entry)) expect(text).not.toMatch(/damla|tava|150|300/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, state: State) => boolean;
    const sabit: Check = () => true;
    const gate: Check = () => flux(50).toFixed(0) === '76' && flux(200).toFixed(0) === '43' && atExcess(200).regime === 'film';
    const rises = (from: number, to: number) => [...Array(40).keys()].every((i) => flux(from + ((to - from) * i) / 40) < flux(from + ((to - from) * (i + 1)) / 40));
    const falls: Check = () => !rises(PEAK, LEIDENFROST) && flux(PEAK * 1.05) < flux(PEAK) && flux(LEIDENFROST * 0.95) > flux(LEIDENFROST);
    // Çekirdekli kolda akı farkın küpüyle, film kolunda birinci kuvvetine yakın büyür.
    const steep: Check = () => rises(3, PEAK) && flux(16) / flux(8) > 7.9;
    const slow: Check = () => rises(LEIDENFROST, 250) && flux(200) / flux(100) < 2;
    const leap: Check = () => atFlux(Q_MAX * 1.001, false).excess - PEAK > 1000 && atFlux(Q_MAX * 1.001, false).regime === 'film';
    const stays: Check = () => [0.9, 0.5, 0.1].every((part) => staysOnFilm(Q_MAX * part, true)) && !staysOnFilm(Q_MIN * 0.99, true);
    const boils: Check = (q) => q.water === 100 && Math.abs(q.surface - q.water - q.excess) < 1e-9;
    const table: ReadonlyArray<[string, Check]> = [
      ['Isıtılan bir metalin üstünde su bazen fokur fokur kaynar, bazen neredeyse sessizdir.', sabit],
      ['Metal ısındıkça suya geçen ısı nasıl değişir?', sabit],
      ["Aynı büyüklükte iki su damlası, biri 150 °C'deki, öbürü 300 °C'deki bir tavaya düşüyor.", sabit],
      ['Hangisi daha çabuk buharlaşıp biter?', sabit],
      ['Bu kadar sıcak yüzeyde damlanın altında bir buhar örtüsü oluşur ve damlayı yüzeyden ayırır.', gate],
      ['Daha sıcak yüzeyde damlanın altında bir buhar örtüsü oluşur ve damlayı yüzeyden ayırır.', gate],
      ['Sıcaklık farkı değil, suyun yüzeye değip değmediği belirler.', gate],
      ["Su havuzunda ısı akısı 150 °C'de 76 kW/m², 300 °C'de 43 kW/m²'dir.", gate],
      ["Su, basıncın belirlediği doyma sıcaklığında kaynar; açık kapta bu yaklaşık 100 °C'dir.", boils],
      ['Kaynadığı sürece de orada kalır.', boils],
      ['Isınan, altındaki yüzeydir: şu an {surface}.', (q) => q.surface > q.water],
      ['Yüzeyin doyma sıcaklığını aşan kısmına sıcaklık fazlası (ΔT_e) denir.', boils],
      ['Kaynama eğrisi, yüzeyin bir metrekaresinden geçen gücün, yani ısı akısının (q) bu fazlayla nasıl değiştiğini gösterir.', sabit],
      ['Önce çekirdekli kaynama gelir: kabarcıklar yüzeyde doğar, ısıyı alıp götürür ve suyu karıştırır.', sabit],
      ['Akı çok hızlı artar.', steep],
      ['Artış kritik ısı akısında biter: {critical}.', (q) => q.critical === Q_MAX / 1000 && steep(q, defaults)],
      ['Buhar, suyun yüzeye dönmesini engeller; geçiş kaynamasında akı düşer.', falls],
      ['Leidenfrost noktasında yüzeyi kesintisiz bir buhar filmi kaplar ve akı en aza iner.', () => falls(solve(shown), shown) && slow(solve(shown), shown)],
      ['Sonrası film kaynamasıdır: akı yeniden, ama yavaş artar.', slow],
      ['Isıtıcının gücünü ayarlıyorsan akıyı sen seçersin, sıcaklığı yüzey bulur.', (q, state) => state.mode !== 'guc' || q.flux === state.q],
      ['Tepeden büyük akıyı yalnızca eğrinin film kolu geçirebilir.', (q) => q.flux <= q.critical || q.onFilm],
      ['Nokta oraya sıçrar, yüzey bin dereceden çok ısınır.', leap],
      ['Buna yanma denir.', sabit],
      ['Gücü biraz kısmak filmi bozmaz.', stays],
      ['Film, akı en düşük değerin altına inince çöker.', stays],
      ['Gidişle dönüşün ayrı yollardan olmasına histerezis denir.', sabit],
      ['Geçiş bölümünün güvenilir bir formülü yoktur; kesikli çizgi yalnızca iki ucu birleştirir.', sabit],
      ["1 atm'de su ve bakır yüzey için, yalnızca çekirdekli kaynamada geçerlidir.", sabit],
      ['T_y yüzeyin, T_d suyun doyma sıcaklığıdır; q W/m² çıkar.', () => Math.abs(NUCLEATE - 140) < 0.5],
      ['Kaynamada ısı akısı önce tepeye çıkar, sonra düşer: buhar, suyu yüzeyden uzaklaştırır.', falls],
      ['Açık kaptaki suda kritik ısı akısı 1 MW/m² mertebesindedir; yüzey o anda 120 °C dolayındadır.', () => Math.round(Math.log10(Q_MAX)) === 6 && Math.abs(PEAK - 20) < 1],
      ['Gücü sen ayarlıyorsan tepeyi aşma: yüzey film koluna sıçrar ve gücü kısmak onu geri getirmeyebilir.', (q, state) => leap(q, state) && stays(q, state)],
      ['Yüzeyi daha çok ısıtmak neden bazen suya geçen ısıyı azaltır?', falls],
      ['Kendi kelimelerinle yaz.', sabit],
      ['Yüzeyin sıcaklığını ayarla: ısı akısı en az 500 kW/m² olsun.', sabit],
      ['q ≥ 500 kW/m²', sabit],
      ['Eğrinin tepesine bak.', sabit],
      ['Oraya varmak için yüzeyi ısıtman mı gerekir, soğutman mı?', () => [defaults, shown].every(({ dt }) => dt > PEAK)],
      ["Yüzey 130 °C'nin altında, akı ise 300 °C'deki yüzeyinkinin on katından fazla.", (q, state) => !holds(state, peakTask) || (q.surface < 130 && q.flux > 10 * flux(200))],
      ["Isıtıcının gücünü ayarla: akı en çok 300 kW/m² iken yüzey 500 °C'den sıcak olsun.", sabit],
      ['q ≤ 300 kW/m², T_y > 500 °C', sabit],
      ['Gücü yavaşça artırmak yetmez.', (_, state) => state.film || !holds(state, loopTask)],
      ['Önce tepeyi aş, sonra gücü kıs.', (_, state) => !holds(state, loopTask) || state.film],
      ["Tepe aşılmadan önce bu akı yüzeyi 115 °C'nin altında tutuyordu.", (q, state) => !holds(state, loopTask) || 100 + atFlux(q.flux * 1000, false).excess < 115],
      ['Şimdi aynı akı başka bir kolda geçiyor.', (q, state) => !holds(state, loopTask) || q.onFilm],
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
    // 250 sıcaklık; 150 güç, bunların 2-126. adımlarında iki kol.
    expect(states).toHaveLength(250 + 150 + 125);
    const wrong = states.flatMap((state) => {
      const q = solve(state);
      return table.filter(([, check]) => !check(q, state)).map(([sentence]) => `${sentence} ${JSON.stringify(state)}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu, kip değişimi ve hazır ayar tamamlamaz', () => {
    const mismatched = states.filter((state) => {
      const { flux: shownFlux, surface } = solve(state);
      const [q, t] = [Math.round(shownFlux), Math.round(surface)];
      return holds(state, peakTask) !== (state.mode === 'sicaklik' && q >= 500) || holds(state, loopTask) !== (state.mode === 'guc' && q <= 300 && t > 500);
    });
    expect(mismatched).toEqual([]);
    expect(states.filter((state) => holds(state, peakTask)).map(({ dt }) => dt)).toEqual([16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27]);
    expect(states.filter((state) => holds(state, loopTask)).length).toBeGreaterThan(15);
    for (const start of states) {
      // Kip değişince ısıtıcı baştan açılır: ikinci görev yalnızca tepe aşılarak tamamlanır.
      const other = sim.normalize({ mode: start.mode === 'guc' ? 'sicaklik' : 'guc' }, start);
      expect(holds(other, loopTask)).toBe(false);
      if (start.mode === 'sicaklik') for (const q of [10, 300, 1260]) expect(holds(sim.normalize({ q }, other), loopTask)).toBe(false);
      for (const preset of config.presets) for (const challenge of config.challenges) expect(holds(sim.normalize(preset.values, start), challenge), preset.id).toBe(false);
    }
    for (const start of [defaults, shown]) for (const challenge of config.challenges) expect(holds(start, challenge)).toBe(false);
  });

  it('hazır ayarların durumu ve açıklaması modelden', () => {
    const at = config.presets.map((preset) => ({ text: squash(preset.description!), q: solve(preset.values), regime: preset.values.mode === 'guc' ? 'film' : atExcess(Number(preset.values.dt)).regime, preset }));
    expect(at.map(({ preset }) => preset.id)).toEqual(['tekil', 'dip', 'yanma']);
    const [single, bottom, burnout] = at as [(typeof at)[0], (typeof at)[0], (typeof at)[0]];
    for (const { q, text } of [single, bottom]) expect(text).toBe(`Yüzey ${q.surface} °C iken ısı akısı ${q.flux.toFixed(0)} kW/m².`);
    expect(single.regime).toBe('nucleate');
    // Leidenfrost noktasının hemen sağı: film kesintisizdir, yazılan akı en düşük akıdır.
    expect(bottom.regime).toBe('film');
    expect(Number(bottom.preset.values.dt)).toBe(Math.ceil(LEIDENFROST));
    expect(bottom.q.flux.toFixed(0)).toBe((Q_MIN / 1000).toFixed(0));
    expect(burnout.text).toBe(`Isıtıcı ${burnout.q.flux} kW/m² verirken yüzey film kolundadır: bakırı eritecek kadar sıcak.`);
    expect([burnout.q.flux > burnout.q.critical, burnout.q.onFilm, burnout.q.melted]).toEqual([true, true, true]);
  });

  it('quiz: doğru seçenek, yön sözcükleri ve sayılar modelden; seçenekler benzer uzunlukta', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Soğuyan parça eğriyi sağdan sola geçer: akının yön değiştirmeleri.
    expect(q1.ask).toMatch(/^600 °C'deki/);
    const cooling = Array.from({ length: 498 }, (_, i) => flux(500 - i));
    const turns = cooling.slice(1).map((value, i) => (value < cooling[i]! ? 'azalır' : 'artar')).filter((way, i, all) => way !== all[i - 1]);
    expect(turns).toEqual(['azalır', 'artar', 'azalır']);
    expect(q1.right).toBe('Azalır, tepe yapar, yine azalır');
    expect(q1.why).toContain(`${(Q_MIN / 1000).toFixed(0)} kW/m²'ye kadar azalır, film çökünce ${(Q_MAX / 1000).toFixed(0)} kW/m²'lik tepeye çıkar`);
    const base = [20, 60].map((q) => Math.round(100 + atFlux(q * 1000, false).excess));
    expect(q2.ask).toContain("20 kW/m²'den 60 kW/m²'ye");
    expect(q2.right).toBe('Su aynı kalır, taban ısınır');
    expect(q2.why).toBe(`Taban ${base[0]} °C'den ${base[1]} °C'ye çıkar, su yerinde kalır. Üç kat ısı, üç kat buhar demektir.`);
    const [cold, hot] = [false, true].map((film) => 100 + atFlux(900_000, film).excess) as [number, number];
    expect(q3.right).toBe('Eskisinden çok sıcak, film altında');
    expect(hot - cold).toBeGreaterThan(1000);
    expect(q3.why).toContain(`çekirdekli kolda ${cold.toFixed(0)} °C, film kolunda yaklaşık ${Math.round(hot / 100) * 100} °C'lik yüzey ister`);
    expect(q3.why).toContain(`${(Q_MIN / 1000).toFixed(0)} kW/m²'nin altına inilmeden`);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örneğin, türetimin ve formüllerin sayıları elle hesapla ve modelle tutar', () => {
    const { worked, derivation, formulas, assumptions } = concept.data;
    const q = 1.5 / 0.005;
    expect(q).toBeCloseTo(300, 9);
    expect(squash(worked.intro)).toContain('gücü 1,5 kW, suya değen alanı 50 cm²');
    const excess = Math.cbrt((q * 1000) / 140);
    expect(excess).toBeCloseTo(12.9, 1);
    expect(atFlux(q * 1000, false).excess).toBeCloseTo(12.9, 1);
    expect(worked.steps[1]!.latex).toContain('\\approx 12{,}9');
    expect(squash(worked.steps[1]!.text)).toContain('Yüzey yaklaşık 113 °C');
    expect(Q_MAX / 1000).toBeCloseTo(1260, -1);
    expect(squash(worked.steps[2]!.text)).toContain('1260/300 = 4,2');
    expect(Math.round((100 + atFlux(q * 1000, true).excess) / 10) * 10).toBe(1070);
    expect(squash(worked.steps[3]!.text)).toContain('yaklaşık 1070 °C iken');
    expect(Math.round(Math.cbrt(400_000 / 140))).toBe(Math.round(solve(worked.faded.given).excess));
    const { rho, sigma, hfg } = water.liquid;
    const vapour = water.steam[0]![1]!;
    const limit = ((sigma * 9.81 * (rho - vapour)) / vapour ** 2) ** 0.25;
    expect(squash(derivation[3]!.text!)).toBe(
      `ρ_b = ${vapour.toFixed(3).replace('.', ',')} kg/m³, h_sb = ${(hfg / 1000).toFixed(0)} kJ/kg, σ = ${sigma.toFixed(4).replace('.', ',')} N/m ve ρ_s = ${rho.toFixed(0)} kg/m³ ile sınır hız ${limit.toFixed(1).replace('.', ',')} m/s, kritik ısı akısı yaklaşık 1260 kW/m² çıkar.`,
    );
    expect(0.149 * vapour * hfg * limit).toBeCloseTo(Q_MAX, 3);
    expect(formulas.map(({ latex }) => /0\{,\}149|0\{,\}09|140/.exec(latex)?.[0])).toEqual(['140', undefined, '0{,}149', '0{,}09']);
    expect(assumptions.some((text) => text.includes('0,8') && text.includes('Berenson'))).toBe(true);
  });

  it('ortak listede olmayan birimler sayısına elle bağlıdır: kW, kW/m², MW/m², cm²', () => {
    const own = loadMisconceptions().filter((entry) => concept.data.misconceptions.some(({ id }) => entry.file.endsWith(`${id}.yaml`)));
    expect(own).toHaveLength(3);
    const texts = [...stringsIn(concept.data), ...stringsIn(concept.cards), ...own.flatMap((entry) => stringsIn(entry.data)), { at: 'body', text: concept.body }].filter(({ at }) => !at.includes('latex'));
    const unit = '(?:[kM]?W(?:\\/m²)?|cm²)(?!\\p{L})';
    expect(texts.filter(({ text }) => new RegExp(`\\d[ \\u00a0]${unit}`, 'u').test(text)).map(({ at }) => at)).toEqual([]);
    expect(texts.filter(({ text }) => new RegExp(`\\d\\u202f${unit}`, 'u').test(text)).length).toBeGreaterThan(10);
  });
});
