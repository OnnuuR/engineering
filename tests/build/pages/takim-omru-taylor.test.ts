import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/toollife/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { conceptOf } from '../support/page';

/**
 * Takım Ömrü sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, kartlar ve çözümlü
 * örneğin sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir. Bütün sayfaların ortak kuralları
 * `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.manufacturing.machining.taylor-tool-life')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d“])/u).filter(Boolean);

interface State { speed: number; change: number }
/** Fiziğin bağımsız karşılığı: C = 500 m/dk, n = 0,25, parça başına kesme yolu 120 m. */
const lifeOf = (speed: number) => (500 / speed) ** 4;
/** Parça başına süre: kesme ve o parçaya düşen uç değişimi */
const minutesPerPart = ({ speed, change }: State) => (120 / speed) * (1 + change / lifeOf(speed));
const partsOf = (s: State) => 60 / minutesPerPart(s);
const cutOf = ({ speed, change }: State) => 60 / (1 + change / lifeOf(speed));
const peakSpeed = (change: number) => 500 / (3 * change) ** 0.25;

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: keyof State): number[] => {
  if (!controls.includes(id)) return [defaults[id]];
  const { min, max, step } = sim.range(id, { ...defaults });
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
};
const states: State[] = grid('speed').flatMap((speed) => grid('change').map((change): State => ({ speed, change })));
const near = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) < tolerance;
const solve = (params: SimParams | State) => sim.solve({ ...params }) as Record<string, number>;
const row = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((entry) => entry.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [slowTask, fastTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const coreFormulas = concept.data.formulas.filter((formula) => !formula.depth);

describe('Takım Ömrü: Taylor Denklemi', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: hız iki katına çıkınca saatte çıkan parça yarıya iner', () => {
    expect([defaults, shown]).toEqual([{ speed: 250, change: 4 }, { speed: 500, change: 4 }]);
    const [before, after] = [solve(defaults), solve(shown)];
    const ratio = after.parts! / before.parts!;
    const verdict = near(ratio, 2) ? 'iki-kat' : ratio > 1 && ratio < 2 ? 'artar' : near(ratio, 0.5) ? 'yariya' : 'hiçbiri';
    const { prompt, options } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([verdict]);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([['iki-kat', 'İki katına çıkar'], ['artar', 'Artar, ama iki katına varmaz'], ['yariya', 'Yarıya iner']]);
    expect(squash(prompt)).toBe(
      `Karbür uç 250 m/dk hızda ${lifeOf(250)} dk, 500 m/dk hızda ${lifeOf(500)} dk dayanıyor; değiştirilmesi ${defaults.change} dk sürüyor. ` +
        "Hep aynı parça işleniyor ve tezgâh yalnızca uç değişirken duruyor. Hızı 250'den 500 m/dk'ya çıkarırsan saatte çıkan parça sayısı ne olur?",
    );
    const [cut, less, parts, fewer] = [cutOf(defaults), cutOf(shown), partsOf(defaults), partsOf(shown)].map((value) => String(Math.round(value)));
    const end = `${parts} parça yerine ${fewer}.`;
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      'iki-kat': `Parça iki kat çabuk kesiliyor, ama saatin ${60 - Number(less)} dk'sı artık uç değiştirmeye gidiyor: ${end}`,
      artar: `Kesmeye kalan süre ${cut} dk'dan ${less} dk'ya iniyor; iki kat hız bu kaybı karşılamaz: ${end}`,
      yariya: `Hız iki katına çıktı, ama kesmeye kalan süre ${cut} dk'dan ${less} dk'ya, dörtte birine indi: ${end}`,
    });
    expect([row(defaults, 'parts'), row(shown, 'parts'), row(shown, 'changeTime')]).toEqual(['100,0', '50,0', '48,0 dk']);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...coreFormulas.map((formula) => formula.note ?? '')];
    for (const sentence of locked.flatMap(sentencesOf)) {
      expect(sentence).not.toMatch(/yarı(?:ya|sı)|azal|düş(?:er|ür)|iki katına çıkar\b/iu);
      // Kapının değişikliği (hızı iki katına çıkarmak) ile sorduğu büyüklük (parça) aynı cümlede geçmez.
      if (/iki kat|\b(?:250|500)\b/iu.test(sentence)) expect(sentence).not.toMatch(/parça/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['life']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['faster-cutting-more-parts']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/yarı|azal|düş|\biner\b|\d/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(41 * 10);
    type Check = (s: State) => boolean;
    /** Tanım, soru ya da ölçülmeyen bir malzeme bilgisi */
    const always: Check = () => true;
    const faster = (s: State): State => ({ ...s, speed: s.speed + 10 });
    const longer = (s: State): State => ({ ...s, change: s.change + 1 });
    const peakAt = (s: State) => solve({ ...s, speed: solve(s).bestSpeed! });
    /** Bir saatteki uç değişimi sayısı */
    const changes = (s: State) => solve(s).changeTime! / s.change;
    const gate: Check = () => row(defaults, 'parts') === '100,0' && row(shown, 'parts') === '50,0' && row(defaults, 'cutTime') === '48,0 dk' && row(shown, 'cutTime') === '12,0 dk';
    const taylor: Check = (s) => near(s.speed * solve(s).life! ** 0.25, 500) && near(solve({ ...s, speed: 500 }).life!, 1);
    const sensitive: Check = (s) => near(lifeOf(1.25 * s.speed) / lifeOf(s.speed), 0.41, 0.005) && near(solve({ ...s, speed: 1.25 * s.speed }).life! / solve(s).life!, 0.41, 0.005) && near(solve(s).life! / solve({ ...s, speed: 2 * s.speed }).life!, 16);
    const divided: Check = (s) => near(solve(s).cutTime! + solve(s).changeTime!, 60) && near(solve(s).cutTime!, cutOf(s)) && near(solve(s).parts!, (solve(s).cutTime! * s.speed) / 120);
    const best: Check = (s) => near(peakAt(s).life!, 3 * s.change) && states.every((other) => other.change !== s.change || partsOf(other) <= peakAt(s).parts! + 1e-9);
    const table: ReadonlyArray<[string, Check]> = [
      ['Hızlı kesen uç parçayı çabuk bitirir, kendisi de çabuk aşınır.', (s) => 120 / faster(s).speed < 120 / s.speed && solve(faster(s)).life! < solve(s).life!],
      ['Bir saatte en çok parçayı hangi hız verir?', always],
      ['Karbür uç 250 m/dk hızda 16 dk, 500 m/dk hızda 1 dk dayanıyor; değiştirilmesi 4 dk sürüyor.', () => row(defaults, 'life') === '16,0 dk' && row(shown, 'life') === '1,0 dk' && defaults.change === 4 && shown.change === 4],
      ['Hep aynı parça işleniyor ve tezgâh yalnızca uç değişirken duruyor.', divided],
      ["Hızı 250'den 500 m/dk'ya çıkarırsan saatte çıkan parça sayısı ne olur?", () => defaults.speed === 250 && shown.speed === 500],
      ["Parça iki kat çabuk kesiliyor, ama saatin 48 dk'sı artık uç değiştirmeye gidiyor: 100 parça yerine 50.", gate],
      ["Kesmeye kalan süre 48 dk'dan 12 dk'ya iniyor; iki kat hız bu kaybı karşılamaz: 100 parça yerine 50.", gate],
      ["Hız iki katına çıktı, ama kesmeye kalan süre 48 dk'dan 12 dk'ya, dörtte birine indi: 100 parça yerine 50.", gate],
      ['Kesme hızı (v), metalin kesici kenarın önünden geçme hızıdır.', always],
      ['Kesen uç aşınır; yüzey ve ölçü bozulur.', always],
      ['Aşınma izin verilen sınıra varınca uç, kırılması beklenmeden değiştirilir.', always],
      ['O ana kadar geçen toplam kesme süresi takım ömrüdür (T, şu an {life}).', (s) => near(solve(s).life!, lifeOf(s.speed))],
      ['Hız arttıkça uç ısınır, daha çabuk aşınır.', (s) => solve(faster(s)).life! < solve(s).life!],
      ['Hız ile ömrü Taylor denklemi bağlar: v·Tⁿ = C.', taylor],
      ['Sabit C, ömrü 1 dk yapan hızdır.', taylor],
      ["Taylor üssü n takımın malzemesine bağlıdır; karbürde yaklaşık 0,25'tir.", (s) => near(Math.log(faster(s).speed / s.speed) / Math.log(solve(s).life! / solve(faster(s)).life!), 0.25)],
      ["Karbürde hız %25 artınca ömrün %41'i, iki katına çıkınca 16'da biri kalır.", sensitive],
      ['Saat ikiye bölünür: uç ya keser ya değişir.', divided],
      ['Uç değiştirme süresi (t_d) boyunca parça işlenmez.', divided],
      ['Hız artınca her parça daha çabuk kesilir, ama uç daha sık değişir.', (s) => 120 / faster(s).speed < 120 / s.speed && changes(faster(s)) > changes(s)],
      ['En çok parça, bu iki etkinin dengelendiği hızda çıkar: orada T = (1/n − 1)·t_d olur.', best],
      ['Karbürde bu, uç değiştirme süresinin üç katıdır; saatin 45 dakikası kesmeye kalır.', (s) => best(s) && near(solve(s).bestLife!, 3 * s.change) && near(peakAt(s).cutTime!, 45)],
      ['Tek bir takım ve malzeme çifti, sabit ilerleme ve kesme derinliği içindir.', always],
      ["Karbürde parantezin değeri 3'tür.", (s) => near(solve(s).bestLife! / s.change, 3)],
      ['Takım ömrü, aşınma izin verilen sınıra varana kadar geçen toplam kesme süresidir; ucun kırıldığı an değildir.', always],
      ["Karbürde (n = 0,25) ömür hızın dördüncü kuvvetiyle kısalır: iki kat hızda 16'da biri kalır.", sensitive],
      ['Saatte en çok parça T = (1/n − 1)·t_d iken çıkar.', best],
      ['Karbürde bu, uç değiştirme süresinin üç katıdır.', best],
      ['Ucu en uzun yaşatan hız neden saatte en çok parçayı vermez?', (s) => solve({ ...s, speed: 100 }).life! === Math.max(...grid('speed').map((speed) => solve({ ...s, speed }).life!)) && solve({ ...s, speed: 100 }).parts! < 0.7 * peakAt(s).parts!],
      ['Kendi kelimelerinle yaz.', always],
      ['Uç değiştirme süresi 8 dk iken saatte en az 84 parça çıkar.', always],
      ['t_d = 8 dk, ≥ 84 parça', always],
      ['Önce uç değiştirme süresini 8 dk yap ve bayrağı izle: tepe hangi yana kaydı?', always],
      ['Sonra kesme hızıyla noktayı oraya götür.', () => holds({ change: 8, speed: 10 * Math.round(peakSpeed(8) / 10) }, slowTask)],
      ['Uç değişimi uzayınca tepe yavaş hıza kaydı: uç daha seyrek değişmeli.', (s) => solve(longer(s)).bestSpeed! < solve(s).bestSpeed! && peakAt(longer(s)).life! > peakAt(s).life!],
      ['En az 400 m/dk hızla keserken saatte en az 100 parça çıkar.', always],
      ['v ≥ 400 m/dk, ≥ 100 parça', always],
      ['Bu hızda uç sık değişir.', (s) => s.speed < 400 || solve(s).life! < 3],
      ['Hızı düşürmeden şeritteki kırmızıyı azalt: uç değiştirme süresini kısalt.', (s) => solve(s).changeTime! < solve(longer(s)).changeTime!],
      ['Uç 3 dk bile dayanmıyor.', (s) => !holds(s, fastTask) || solve(s).life! < 3],
      // Hedefi hız değil kısa değişim tutturur: değişim 3 dk ya da daha uzunsa 400 m/dk ve üstündeki hiçbir hız yetmez.
      ['Hedefi, uç değişimi kısa sürdüğü için tutturdun.', (s) => !holds(s, fastTask) || s.change < 3],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...coreFormulas.flatMap((formula) => sentencesOf(formula.note ?? '')),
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

  it('formüller: sayfanın yazdığı her bağıntı beklenen metindir ve modelin değerleri ona her durumda uyar', () => {
    const [n, C, L] = [0.25, 500, 120];
    /** Yazılan formül ve onun elle yazılmış karşılığı: eşitliğin iki yanı; `b` tepedeki, `f` 10 m/dk hızlı durum */
    type Values = { v: number; td: number; T: number; P: number; b: { v: number; T: number }; f: { v: number; T: number } };
    const table: ReadonlyArray<readonly [latex: string, sides: (q: Values) => readonly [number, number]]> = [
      [String.raw`v\,T^n = C`, ({ v, T }) => [v * T ** n, C]],
      [String.raw`T_{\text{en çok}} = \left(\frac{1}{n} - 1\right) t_d`, ({ td, b }) => [b.T, (1 / n - 1) * td]],
      [String.raw`P = \frac{60\ \text{dk} \cdot T}{T + t_d} \cdot \frac{v}{L}`, ({ v, T, td, P }) => [P, ((60 * T) / (T + td)) * (v / L)]],
      // Türetim
      [String.raw`\log v = \log C - n\,\log T`, ({ v, T }) => [Math.log10(v), Math.log10(C) - n * Math.log10(T)]],
      [String.raw`\frac{T_2}{T_1} = \left(\frac{v_1}{v_2}\right)^{1/n}`, ({ v, T, f }) => [f.T / T, (v / f.v) ** (1 / n)]],
      [String.raw`\text{süre} = \frac{L}{v}\left(1 + \frac{t_d}{T}\right)`, ({ v, T, td, P }) => [60 / P, (L / v) * (1 + td / T)]],
      [String.raw`\left(\frac{1}{n} - 1\right)\frac{t_d}{T} = 1`, ({ td, b }) => [((1 / n - 1) * td) / b.T, 1]],
      [String.raw`v = \frac{C}{T^n}`, ({ b }) => [b.v, C / b.T ** n]],
      // Çözümlü örnek: yüksek hız çeliği
      [String.raw`n = \frac{\log(50/40)}{\log(88/14{,}8)}`, () => [Math.log10(50 / 40) / Math.log10(88 / 14.8), 0.125]],
      [String.raw`C = v\,T^n`, () => [50 * 14.8 ** 0.125, 70]],
      [String.raw`T = \left(\frac{1}{0{,}125} - 1\right) t_d`, () => [(1 / 0.125 - 1) * 4, 28]],
      [String.raw`v = \frac{C}{T^n}`, () => [70 / 28 ** 0.125, 46.15]],
    ];
    const { formulas, derivation, worked } = concept.data;
    expect([...formulas, ...derivation, ...worked.steps].flatMap((entry) => ('latex' in entry && entry.latex ? [entry.latex] : []))).toEqual(table.map(([latex]) => latex));
    const wrong = states.flatMap((s) => {
      const q = solve(s);
      // Tepe, bağıntıdan değil hızı tarayarak bulunur.
      const speeds = Array.from({ length: 4001 }, (_, i) => 100 + i / 10);
      const top = speeds.reduce((a, b) => (partsOf({ ...s, speed: b }) > partsOf({ ...s, speed: a }) ? b : a));
      expect(Math.abs(q.bestSpeed! - top)).toBeLessThan(0.11);
      const values: Values = { v: s.speed, td: s.change, T: q.life!, P: q.parts!, b: { v: q.bestSpeed!, T: solve({ ...s, speed: q.bestSpeed! }).life! }, f: { v: s.speed + 10, T: solve({ ...s, speed: s.speed + 10 }).life! } };
      return table.filter(([latex, sides]) => {
        const [left, right] = sides(values);
        // Deneyden bulunan üs ve sabit üç basamağa yuvarlanır.
        return !near(left / right, 1, /14\{,\}8|^C = |^v = /.test(latex) ? 2e-3 : 1e-9);
      }).map(([latex]) => `${JSON.stringify(s)}: ${latex}`);
    });
    expect(wrong.slice(0, 10)).toEqual([]);
  }, 20_000);

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: keyof State, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    // Tek kaydırıcıyla: birinci görev hiçbir yerden, ikincisi gösteri sonundan uç değişimi 1 dakikaya inince biter.
    for (const start of [defaults, shown]) {
      expect([along('speed', start, slowTask), along('change', start, slowTask)]).toEqual([[], []]);
      expect(along('speed', { ...start, change: 8 }, slowTask)).toEqual([210, 220, 230, 240]);
      expect(along('speed', start, fastTask)).toEqual([]);
    }
    expect([along('change', defaults, fastTask), along('change', shown, fastTask)]).toEqual([[], [1]]);
    expect(along('speed', { ...shown, change: 1 }, fastTask)).toEqual([400, 410, 420, 430, 440, 450, 460, 470, 480, 490, 500]);
    expect(along('speed', { ...shown, change: 2 }, fastTask)).toEqual([400, 410, 420, 430, 440]);
    // Bu beş hız, aynı değişim süresinde 250 m/dk'dan az parça verir: başarı cümlesi hızlı kesmenin kazandırdığını söyleyemez.
    expect(states.filter((s) => s.change === 2 && holds(s, fastTask) && partsOf(s) >= partsOf({ ...s, speed: 250 }))).toEqual([]);
    expect(squash(fastTask.success)).not.toMatch(/kazan/iu);
    const number = (s: State) => Number(row(s, 'parts').replace(',', '.'));
    const mismatched = states.filter((s) => holds(s, slowTask) !== (s.change === 8 && number(s) >= 84) || holds(s, fastTask) !== (s.speed >= 400 && number(s) >= 100));
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar elle; "tepe" kaydırıcının en çok parça veren basamağıdır; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['yavas', 'Yavaş kesim', { speed: 100, change: 4 }],
      ['uzun', 'Uzun süren değişimde tepe', { speed: 210, change: 10 }],
      ['cabuk', 'Kısa süren değişimde tepe', { speed: 380, change: 1 }],
    ]);
    const [slow, long, quick] = config.presets.map((preset) => ({ text: squash(preset.description!), s: preset.values as unknown as State })) as Array<{ text: string; s: State }>;
    expect(slow!.text).toBe(`Hız 100 m/dk: uç ${lifeOf(100)} dk dayanır. Saatin ${comma(cutOf(slow!.s), 1)} dk'sı kesmedir, ama yalnızca ${comma(partsOf(slow!.s), 1)} parça çıkar.`);
    for (const { text, s } of [long!, quick!]) {
      expect(text).toBe(`Uç ${s.change} dk'da değişiyor. Tepeye yakın hız ${s.speed} m/dk: uç ${Math.round(lifeOf(s.speed))} dk dayanır, saatte ${comma(partsOf(s), 1)} parça çıkar.`);
      expect(partsOf(s)).toBe(Math.max(...grid('speed').map((speed) => partsOf({ ...s, speed }))));
    }
    const solved = config.presets.flatMap((preset) =>
      states.flatMap((state) => {
        const after = sim.normalize(preset.values, { ...state });
        return config.challenges.filter((c) => !holds(state, c) && holds(after, c)).map((c) => `${preset.id} ${c.id} ${JSON.stringify(state)}`);
      }),
    );
    expect(solved.slice(0, 5)).toEqual([]);
    // Gerçek dünya kartlarının yön sözcükleri: değişim kısalınca tepe hızlanır, uzayınca yavaşlar.
    const card = (id: string) => concept.data.applications.find((entry) => entry.id === id)!;
    expect(config.challenges.map((c) => c.unlocks)).toEqual(['freze', 'takma']);
    expect([card('takma').preset, card('freze').preset, card('bicak').preset]).toEqual(['cabuk', 'uzun', undefined]);
    expect([card('takma').verdict, card('freze').verdict, card('bicak').verdict]).toEqual(['genuine', 'partial', 'misattributed']);
    expect(squash(card('takma').description)).toContain('Değiştirme süresi kısaldıkça en çok parçayı veren hız yükselir.');
    expect(squash(card('freze').description)).toContain('değiştirmek uzun sürer; bu, en çok parçayı veren hızı düşürür.');
    expect(solve({ speed: 250, change: 1 }).bestSpeed! > solve(defaults).bestSpeed! && solve({ speed: 250, change: 10 }).bestSpeed! < solve(defaults).bestSpeed!).toBe(true);
    expect(squash(card('bicak').description)).toContain(`${lifeOf(250) / lifeOf(500)} kat çabuk köreltmez`);
  });

  it('freze kartı, bağlandığı Merchant sayfasının anlattığı şeyi anar: eksi talaş açısı ucu kalınlaştırır; o sayfanın kapısının cevabını söylemez', () => {
    const card = concept.data.applications.find(({ id }) => id === 'freze')!;
    expect(card.see).toBe('me.manufacturing.machining.merchant-circle');
    const { applications, predict } = conceptOf(card.see!).data;
    expect(squash(applications.find(({ id }) => id === 'karbur')!.description)).toContain('Talaş açısı eksi olunca uç kalınlaşır ve kırılmaya daha iyi dayanır.');
    expect(squash(card.description)).toContain('aşınmadan da kırılabilir; Taylor denklemi bunu saymaz. Kırılmaya karşı bir önlem eksi talaş açısıdır: ucu kalınlaştırır.');
    // O kapı, talaş açısı değişince kesme kuvvetine ne olduğunu sorar: kart açıyı anar, kuvveti anmaz.
    expect(squash(predict.prompt)).toMatch(/talaş açısı 0°'den 15°'ye çıktı.*kesme kuvveti ne olur\?$/u);
    expect(squash(card.description)).not.toMatch(/kuvvet/iu);
  });

  it('quiz: doğru seçenekler elle hesapla; uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [life, faster, longest] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    // Ömür: kesme sürelerinin toplamı; kırılma anı 5 dk sonrası, duvar saati bekleme dahil.
    expect(life.ask).toBe('Bir uç 9 dk kesti, 30 dk bekledi, 6 dk daha kesti ve aşınması sınıra vardı. Kesmeyi sürdürseydi 5 dk sonra kırılacaktı. Takım ömrü ne kadardır?');
    expect(life.right).toBe(`${9 + 6} dk`);
    expect(life.labels).toEqual([`${9 + 6} dk`, `${9 + 6 + 5} dk`, `${9 + 30 + 6} dk`]);
    expect(life.why).toBe('Aşınma sınıra varana kadar yalnızca kesme sayılır: 9 + 6 = 15 dk.');
    // 3 dk ömür veren hız tepenin sağındadır.
    const speedFor = (minutes: number) => 500 / minutes ** 0.25;
    expect(faster.ask).toBe('Karbür uç 3 dk dayanıyor, değiştirilmesi 4 dk sürüyor. Saatte daha çok parça çıkması için hız ne olmalı?');
    expect(faster.labels).toEqual(['Artmalı', 'Aynı kalmalı', 'Düşmeli']);
    const slope = partsOf({ speed: speedFor(3) + 1, change: 4 }) - partsOf({ speed: speedFor(3), change: 4 });
    expect(faster.right).toBe(slope < 0 ? 'Düşmeli' : 'Artmalı');
    expect(faster.why).toBe(`En çok parça ömür 3 × 4 = ${3 * 4} dk iken çıkar. Uç 3 dk dayanıyorsa hız fazladır.`);
    expect(speedFor(3)).toBeGreaterThan(speedFor(12));
    // Aynı uç, iki ömür: 60 ve 15 dk
    const [slow, best] = [60, 15].map((minutes) => partsOf({ speed: speedFor(minutes), change: 5 })) as [number, number];
    expect(longest.ask).toBe("Aynı işi yapan iki tezgâhta karbür uç 5 dk'da değişiyor. Uç birinde 60 dk, öbüründe 15 dk dayanıyor. Hangisi saatte daha çok parça çıkarır?");
    expect(longest.labels).toEqual(['Ucu 60 dk dayanan', 'Ucu 15 dk dayanan', 'İkisi eşit çıkarır']);
    expect(longest.right).toBe(best > slow + 5 ? 'Ucu 15 dk dayanan' : 'Ucu 60 dk dayanan');
    expect(longest.why).toBe(`En çok parçayı veren ömür 3 × 5 = ${3 * 5} dk'dır. Uç 60 dk dayanıyorsa tezgâh gereğinden yavaş kesiyordur.`);
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const others = item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length);
      expect([...item.right].length, item.id).toBeLessThanOrEqual(Math.max(...others) + 1);
      expect([...item.right].length, item.id).toBeGreaterThanOrEqual(Math.min(...others) - 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['a', 'c', 'b']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['tool-life-ends-at-breakage', 'faster-cutting-more-parts', 'longest-tool-life-is-best']);
  });

  it('tekrar kartları aynen beklenen metindir; sayıları elle', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Takım ömrü (T) nedir?', 'Ucun aşınması izin verilen sınıra varana kadar geçen toplam kesme süresi. Bekleme sayılmaz; uç kırılmadan değiştirilir.'],
      ['Taylor denklemini yaz. C ve n neyi anlatır?', 'v·Tⁿ = C. C, ömrü 1 dk yapan kesme hızıdır. n takım malzemesine bağlı üstür; küçükse ömür hıza çok duyarlıdır.'],
      ['Karbür uçta (n = 0,25) hız iki katına çıkarsa ömür ne olur?', `2⁴ = ${2 ** (1 / 0.25)}'da birine iner. Örnek: 250 m/dk hızda ${lifeOf(250)} dk, 500 m/dk hızda ${lifeOf(500)} dk.`],
      ['Saatte en çok parçayı veren takım ömrü ne kadardır?', `T = (1/n − 1)·t_d. Karbürde uç değiştirme süresinin üç katı: t_d = 4 dk ise T = ${(1 / 0.25 - 1) * 4} dk.`],
    ]);
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe('Yüksek hız çeliğinden bir takım 40 m/dk hızda 88 dk, 50 m/dk hızda 14,8 dk dayandı. Takımı değiştirmek 4 dk sürüyor, parça başına kesme yolu 120 m. Saatte en çok parçayı hangi hız verir?');
    const [top, bottom] = [Math.log10(50 / 40), Math.log10(88 / 14.8)];
    const n = Math.round((top / bottom) * 1000) / 1000;
    const constant = Math.round(50 * 14.8 ** n);
    const best = (1 / n - 1) * 4;
    const speed = Math.round(constant / best ** n);
    const cutting = (60 * best) / (best + 4);
    const parts = (cutting * speed) / 120;
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `${comma(top, 4)} / ${comma(bottom, 4)} = ${comma(n, 3)}; karbürdekinin yarısı`,
      `50 m/dk × 14,8 üzeri 0,125 = 50 m/dk × ${comma(14.8 ** n, 2)} = ${constant} m/dk`,
      `${1 / n - 1} × 4 dk = ${best} dk`,
      `${constant} m/dk / ${comma(best ** n, 3)} = ${speed} m/dk`,
      `Kesmeye 60 dk × 28/32 = ${comma(cutting, 1)} dk kalır. ${comma(cutting, 1)} dk × ${speed} m/dk / 120 m = ${parts.toFixed(0)} parça: karbürün aynı koşuldaki ${comma(partsOf({ speed: peakSpeed(4), change: 4 }), 1)} parçasının beşte biri.`,
    ]);
    expect(n).toBe(0.25 / 2);
    expect(partsOf({ speed: peakSpeed(4), change: 4 }) / parts).toBeCloseTo(5, 1);
    // Deney sayıları gerçekten bu takımındır.
    expect([(70 / 40) ** 8, (70 / 50) ** 8].map((minutes) => Math.round(minutes * 10) / 10)).toEqual([88, 14.8]);

    expect(squash(worked.faded.prompt)).toBe('Bu sayfadaki karbür uç (C = 500 m/dk, n = 0,25) 200 m/dk hızla kesiyor. Uç değiştirmek 5 dk sürüyor, parça başına kesme yolu 120 m. Takım ömrünü ve uzun bir vardiyada saatte ortalama kaç parça çıktığını bul.');
    expect(worked.faded.given).toEqual({ speed: 200, change: 5 });
    const given = solve(worked.faded.given);
    expect(worked.faded.fields.map(({ id, unit, quantity }) => [id, unit, quantity])).toEqual([['omur', 'dk', 'life'], ['parca', 'parça', 'parts']]);
    // 2,5⁴ = 39,0625; 60 × 39,0625/44,0625 × 200/120
    expect([given.life, given.parts]).toEqual([expect.closeTo(39.0625, 9), expect.closeTo(88.652, 3)]);
    // Soru uzun vardiyanın ortalamasını sorar: yeni uçla başlayan ilk saatte uç bir kez değişir ve 91,7 parça çıkar.
    // Vardiyanın uçlarını tek tek sayan öğrenci, 8 saatte bile kabul payının içindedir.
    const counted = (hours: number) => {
      const cycle = lifeOf(200) + 5;
      const full = Math.floor((60 * hours) / cycle);
      return ((full * lifeOf(200) + Math.min(lifeOf(200), 60 * hours - full * cycle)) * 200) / 120 / hours;
    };
    const slack = given.parts! * worked.faded.fields[1]!.tolerance;
    expect(comma(counted(1), 1)).toBe('91,7');
    expect(counted(1) - given.parts!).toBeGreaterThan(slack);
    for (const hours of [8, 12, 24]) expect(Math.abs(counted(hours) - given.parts!), `${hours} saat`).toBeLessThan(slack);
    expect(squash(worked.faded.fields[0]!.hint)).toContain(`500/200 = ${comma(500 / 200, 1)}. 1/n = ${1 / 0.25} olduğundan ömür bu oranın dördüncü kuvvetidir`);
    expect(squash(worked.faded.fields[1]!.hint)).toBe("Kesmeye 60 dk × T/(T + t_d) kalır. Onu hızla çarp, 120 m'ye böl.");
  });

  it('türetim, varsayımlar, "Nerede bozulur?" ve yanılgı kartlarının sayıları ve yönleri elle hesapla tutar', () => {
    const { derivation, assumptions, breaks } = concept.data;
    const step = (title: string) => squash(derivation.find((entry) => entry.title === title)!.text);
    expect(step('Hızın ömre etkisi')).toContain(`Karbürde 1/n = 4'tür: hız %25 artınca 0,8 üzeri 4, yani yaklaşık ${comma(0.8 ** 4, 2)} kalır.`);
    expect(step('En çok parçayı veren hız')).toBe(`Karbürde uç değiştirme 4 dk sürüyorsa T = 12 dk ve v = ${Math.round(peakSpeed(4))} m/dk çıkar.`);
    expect(squash(assumptions[0]!)).toContain('C = 500 m/dk, n = 0,25; ikisi de 100-500 m/dk aralığında sabittir');
    expect([Math.min(...grid('speed')), Math.max(...grid('speed'))]).toEqual([100, 500]);
    expect(squash(assumptions[1]!)).toContain('parça başına kesme yolu (120 m)');
    const speeds = Array.from({ length: 4001 }, (_, i) => 100 + i / 10);
    const argmin = (cost: (speed: number) => number) => speeds.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    // Parçaya sabit bağlama süresi eklenince en iyi hız yerinde kalır, parça azalır.
    expect(squash(assumptions[3]!)).toBe('Parçayı bağlama süresi sayılmaz. Sabitse en iyi hızı değiştirmez, yalnızca parça sayısını düşürür');
    expect(argmin((speed) => minutesPerPart({ speed, change: 4 }) + 1)).toBe(argmin((speed) => minutesPerPart({ speed, change: 4 })));
    // En ucuz parça: tezgâhın dakikası 1 birim, her uç ayrıca 10 birim.
    const cost = (speed: number) => minutesPerPart({ speed, change: 4 }) + (10 * 120) / speed / lifeOf(speed);
    expect(squash(breaks.at(-1)!.why)).toContain('En ucuz parça, en çok parçayı veren hızdan daha yavaş bir hızda çıkar.');
    expect(argmin(cost)).toBeLessThan(argmin((speed) => minutesPerPart({ speed, change: 4 })) - 10);
    const longest = concept.misconceptions.find(({ id }) => id === 'longest-tool-life-is-best')!;
    expect(squash(longest.data.whyWrong)).toContain(`Bu sayfadaki uç 100 m/dk hızda ${lifeOf(100)} dk dayanır; saatte yalnızca yaklaşık 50 parça çıkar.`);
    for (const change of grid('change')) expect(Math.abs(partsOf({ speed: 100, change }) - 50)).toBeLessThan(1);
  });
});
