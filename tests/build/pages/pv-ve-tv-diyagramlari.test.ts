import { describe, expect, it } from 'vitest';
import { HAIRLINE, P_FULL, T_FULL, V_FULL } from '@/components/sims/phasechange/geometry';
import { readoutRows } from '@/components/sims/phasechange/text';
import { SATURATION, saturation } from '@/lib/physics/phasechange';
import { saturation as steamTable } from '@/lib/physics/rankine';
import { evaluateConditions } from '@/lib/sim/conditions';
import { parsePhasechangeParams } from '@/lib/sim/phasechange.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, presetStates, simOf, squash } from '../support/page';

/**
 * P-v ve T-v Diyagramları sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz ve çözümlü
 * örnek, ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = conceptOf('me.thermodynamics.pure-substances.pv-tv-diagrams');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);

type State = { q: number; p: number; diagram: 'tv' | 'pv' };
type Solved = Record<'q' | 'p' | 't' | 'v' | 'x' | 'steamMass' | 'steamVolume' | 'tsat' | 'vf' | 'vg' | 'ratio', number>;
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const controls = new Set([...config.primary, ...config.secondary]);
const grid = (id: 'q' | 'p'): number[] => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;
const states: State[] = grid('p').flatMap((p) => grid('q').map((q) => ({ q, p, diagram: 'tv' as const })));
const row = (params: State, id: string) => squash(readoutRows(parsePhasechangeParams(params), sim.solve(params), false).find((entry) => entry.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [lastDrop, shortLine] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
/** Buharın hacim payı, kütle payından ve doyma değerlerinden elle */
const volumeShare = (x: number, p: number) => (x * saturation(p).vg) / (x * saturation(p).vg + (1 - x) * saturation(p).vf);

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('P-v ve T-v Diyagramları', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: kütlenin onda biri buharken hacmin payı', () => {
    const { prompt, options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['onda-biri', 'Yaklaşık onda birini'], ['yarisi', 'Yaklaşık yarısını'], ['tamami', 'Neredeyse tamamını'],
    ]);
    const said: Record<string, readonly [number, number]> = { 'onda-biri': [0.05, 0.15], yarisi: [0.4, 0.6], tamami: [0.94, 1] };
    const right = (x: number, p: number) => options.filter(({ id }) => volumeShare(x, p) > said[id]![0] && volumeShare(x, p) < said[id]![1]).map(({ id }) => id);
    const correct = options.filter((option) => option.correct).map(({ id }) => id);
    expect(right(0.1, shown.p)).toEqual(correct);
    // Gösteri sorunun durumunda biter: 100 kPa, kütlenin onda biri buhar.
    const end = solve(shown);
    expect([shown.p, Number(end.x.toFixed(2))]).toEqual([100, 0.1]);
    expect(right(end.x, shown.p)).toEqual(correct);
    expect(squash(prompt)).toBe(`Pistonlu bir silindirde ${shown.p} kPa'da su ile buharı dengede duruyor. Kütlenin yalnızca onda biri buhar. Silindirin hacminin ne kadarını buhar kaplar?`);
    // Kaydırıcının her basıncında aynı seçenek doğrudur; açıklamadaki %99 ise yalnızca sorulan 100 kPa içindir.
    for (const p of grid('p')) expect(right(0.1, p), `${p} kPa`).toEqual(correct);
    expect([volumeShare(0.1, 100) > 0.99, volumeShare(0.1, 200) > 0.99]).toEqual([true, false]);
    for (const { feedback } of options) expect(squash(feedback)).toContain(`1 kg buhar, 1 kg suyun ${end.ratio.toFixed(0)} katı yer tutar`);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const { misconceptions, predict, formulas } = concept.data;
    const locked = [
      ...body, ...formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt,
      ...config.challenges.flatMap(({ goal, hint, short }) => [goal, hint, short ?? '']),
    ].map(squash);
    for (const text of locked) expect(text).not.toMatch(/%|film|1624|1600|\bkatı|hacim pay|hacmin|tamam|onda bir|kaplar/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['t', 'tsat']);
    const gate = predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).toEqual(['quality-is-volume-fraction']);
    expect(gate).not.toContain(misconceptions[0]!.id);
    for (const entry of concept.misconceptions) for (const { text } of stringsIn(entry.data)) expect(text).not.toMatch(/%|film|1624|1600|tamam|onda bir/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, state: State) => boolean;
    const sabit: Check = () => true;
    const inside = (q: Solved) => Number.isFinite(q.x);
    const next = (state: State) => solve({ ...state, q: Math.min(2800, state.q + 20) });
    const last = (state: State) => state.q === 2800;
    // Kaynarken: sıcaklık aynı, buharın payı ve hacim büyür.
    const boils: Check = (q, state) => !inside(q) || !inside(next(state)) || (next(state).t === q.t && next(state).x > q.x && next(state).v > q.v);
    const still: Check = (q, state) => boils(q, state) && inside(q) === (q.t === q.tsat) && q.tsat === saturation(state.p).t;
    const liquid: Check = (q, state) => q.v >= q.vf || ((next(state).t > q.t || inside(next(state))) && next(state).t >= q.t && q.v / V_FULL < 6e-4);
    const superheated: Check = (q, state) => q.v <= q.vg || (q.t > q.tsat && (last(state) || next(state).t > q.t));
    const between: Check = (q) => !inside(q) || (q.v >= q.vf && q.v <= q.vg && Math.abs((q.v - q.vf) / (q.vg - q.vf) - q.x) < 1e-9);
    const undecided: Check = (q, state) => !inside(q) || !inside(next(state)) || (next(state).t === q.t && next(state).p === q.p && next(state).v !== q.v);
    const higher: Check = (q, state) => state.p === 1000 || (solve({ ...state, p: state.p + 100 }).tsat > q.tsat && solve({ ...state, p: state.p + 100 }).vg - solve({ ...state, p: state.p + 100 }).vf < q.vg - q.vf);
    const ratio: Check = (q, state) => Math.round(solve(shown).ratio) === 1624 && boils(q, state);
    const film: Check = () => 1 - volumeShare(0.1, 100) < 0.01;
    const nine: Check = () => film(solve(shown), shown) && Math.abs(0.9 / 0.1 - 9) < 1e-9;
    const critical: Check = () => {
      const top = SATURATION.at(-1)!;
      return comma(top.p / 1000, 2) === '22,06' && Math.round(top.t) === 374 && top.vf === top.vg && top.t > 1.5 * T_FULL && top.p > 10 * P_FULL;
    };
    // En geniş tuvalde (860 px) bile bir pikselden az.
    const hugs: Check = () => SATURATION.filter(({ p }) => p <= 3400).every(({ vf }) => (vf / V_FULL) * 860 < 1);
    const boilingPoints: Check = () => [100, 200, 1000].map((p) => Math.round(saturation(p).t)).join() === '100,120,180';
    const latent = (p: number) => saturation(p).hg - saturation(p).hf;
    const tooLong: Check = (_, state) => state.p > 400 || !holds(state, shortLine);
    const table: ReadonlyArray<[string, Check]> = [
      ['Tencerede su kaynarken ocak ısı vermeyi sürdürür, termometre ise kıpırdamaz.', still],
      ['Verilen ısı suda neyi değiştirir?', sabit],
      ["Pistonlu bir silindirde 100 kPa'da su ile buharı dengede duruyor.", sabit],
      ['Kütlenin yalnızca onda biri buhar.', sabit],
      ['Silindirin hacminin ne kadarını buhar kaplar?', sabit],
      ['Onda bir, kütlenin payıdır.', () => Math.abs(solve(shown).x - 0.1) < 0.001],
      ['Kaynarken termometre durur, piston koşar: 1 kg buhar, 1 kg suyun 1624 katı yer tutar.', ratio],
      ["Hacmin %99'dan çoğu buhardır.", film],
      ['Su, silindirin dibinde bir film kadar kalır.', film],
      ['Çok daha fazlasını: 1 kg buhar, 1 kg suyun 1624 katı yer tutar.', ratio],
      ['Kütlesi buharın dokuz katı olan su, silindirin dibinde bir film kadar kalır.', nine],
      ['Özgül hacim (v), 1 kg maddenin hacmidir.', sabit],
      ['Silindirde 1 kg su var ve piston basıncı sabit tutuyor; sıcaklık şu an {t}.', (q, state) => q.p === state.p],
      ['Isı verdikçe sıkıştırılmış sıvı ısınır, piston neredeyse kıpırdamaz.', liquid],
      ['Su doyma sıcaklığında kaynar; seçtiğin basınçta bu sıcaklık {tsat}.', still],
      ['Artık ısı sıcaklığı değil, buharın payını artırır: termometre durur, piston ilerler.', boils],
      ['T-v diyagramındaki yatay çizgi budur.', sabit],
      ['Sol ucu doymuş sıvı (v_f), sağ ucu doymuş buhardır (v_g).', between],
      ['Son damla da bitince sıcaklık yeniden yükselir: kızgın buhar.', superheated],
      ['Noktanın çizginin neresinde durduğunu kuruluk derecesi (x) söyler.', between],
      ['Bu, buharın kütlece payıdır: kütlenin yarısı buharsa nokta çizginin ortasındadır.', (q, state) => between(q, state) && (!inside(q) || Math.abs(q.steamMass - 100 * q.x) < 1e-9)],
      ['Basınç yükselince doyma sıcaklığı yükselir, yatay çizgi kısalır.', higher],
      ['Bütün basınçların uçlarını birleştiren eğri doyma kubbesidir.', sabit],
      ['İki uç kritik noktada (22,06 MPa, 374 °C) birleşir; orası bu çizimin çok üstündedir.', critical],
      ['Şematik çizimlerde kubbe geniş ve simetrik görünür; gerçek ölçekte sıvı kolu sol kenara yapışır.', hugs],
      ['P-v diyagramında aynı ısıtma baştan sona yataydır, çünkü basınç değişmez.', (q, state) => next(state).p === q.p],
      ['Kubbenin içinde basınç ile sıcaklık birbirine bağlıdır: ikisini bilmek durumu bulmaya yetmez, v ya da x de gerekir.', undecided],
      ['v_f doymuş sıvının, v_g doymuş buharın özgül hacmidir; x buharın kütlece payıdır.', sabit],
      ['Yalnızca doyma kubbesinin içinde geçerlidir.', between],
      ['Sabit basınçta kaynayan suda termometre durur: ısı suyu ısıtmaz, buhara çevirir.', boils],
      ["Su 100 kPa'da yaklaşık 100 °C'de, 200 kPa'da 120 °C'de, 1 MPa'da 180 °C'de kaynar.", boilingPoints],
      ['Kuruluk derecesi (x) buharın kütlece payıdır; nokta yatay çizgide x oranında ilerler.', between],
      ['Kubbenin içinde basınç ve sıcaklık durumu bulmaya yetmez: v ya da x de gerekir.', undecided],
      ['Kaynayan suya ısı verirken termometre neden durur, piston neden ilerler?', boils],
      ['Kendi kelimelerinle yaz.', sabit],
      ['Kuruluk derecesini en az 0,90 yap; silindirde hâlâ su kalsın.', (q, state) => !holds(state, lastDrop) || q.steamMass < 100],
      ['x ≥ 0,90', sabit],
      ['Isıyı artırırken termometreye bak.', sabit],
      ['Kuruluk derecesi yalnızca su ile buhar birlikteyken vardır.', (q) => inside(q) === (q.v >= q.vf && q.v <= q.vg)],
      ['Isının çoğu suyu ısıtmaya değil, buhara çevirmeye gitti.', (q, state) => !holds(state, lastDrop) || q.x * latent(state.p) > 0.7 * state.q],
      ['Kaynama boyunca sıcaklık hiç değişmedi.', still],
      ["Kütlenin en az yarısı buhar olsun, ama özgül hacim 0,200 m³/kg'ı geçmesin.", sabit],
      ['x ≥ 0,50, v ≤ 0,200 m³/kg', sabit],
      ["100 kPa'da çizgi bunun için çok uzun.", tooLong],
      ['Onu kısaltan kaydırıcıyı bul, sonra yeniden ısıt.', higher],
      ['Basınç yükselince yatay çizgi yukarı çıktı ve kısaldı: aynı kütlede buhar daha küçük bir hacme sığdı.', (q, state) => higher(q, state) && (!holds(state, shortLine) || q.vg < saturation(100).vg / 4)],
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
    expect(states).toHaveLength(141 * 10);
    // Durumdan bağımsız denetimler (parametresiz) yalnızca ilk durumda koşar.
    const active = table.filter(([, check]) => check !== sabit);
    const wrong = states.flatMap((state, i) => {
      const q = solve(state);
      return active.filter(([, check]) => (check.length > 0 || i === 0) && !check(q, state)).map(([sentence]) => `${sentence} ${JSON.stringify(state)}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu ve hazır ayar tamamlamaz', () => {
    const number = (text: string) => Number((/\d+(?:,\d+)?/.exec(text)?.[0] ?? 'NaN').replace(',', '.'));
    const mismatched = states.filter((state) => {
      const [x, v] = [number(row(state, 'x')), number(row(state, 'v'))];
      return holds(state, lastDrop) !== x >= 0.9 || holds(state, shortLine) !== (x >= 0.5 && v <= 0.2);
    });
    expect(mismatched).toEqual([]);
    // Birinci görev her basınçta yalnızca ısıyla tamamlanır; açılıştan ve gösteri sonundan 12 ısı değeri yeter.
    for (const p of grid('p')) expect(grid('q').filter((q) => holds({ q, p, diagram: 'tv' }, lastDrop)).length, `${p} kPa`).toBeGreaterThanOrEqual(10);
    expect(grid('q').filter((q) => holds({ ...shown, q }, lastDrop))).toEqual(Array.from({ length: 12 }, (_, i) => 2360 + 20 * i));
    // İkinci görev 500 kPa'dan başlayarak her basınçta en az beş ısı değeriyle; tek kaydırıcı yetmez.
    const solving = grid('p').map((p) => grid('q').filter((q) => holds({ q, p, diagram: 'tv' }, shortLine)).length);
    expect(solving.slice(0, 4)).toEqual([0, 0, 0, 0]);
    expect(Math.min(...solving.slice(4))).toBeGreaterThanOrEqual(5);
    for (const start of [defaults, shown]) {
      for (const challenge of config.challenges) expect(holds(start, challenge)).toBe(false);
      for (const id of ['q', 'p'] as const) for (const value of grid(id)) expect(holds(sim.normalize({ [id]: value }, start), shortLine), `${id} ${value}`).toBe(false);
    }
    for (const preset of config.presets)
      for (const after of presetStates(sim, defaults, preset)) for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
  });

  it('hazır ayarların durumu ve açıklaması modelden; öğrencinin seçtiği diyagrama dokunmazlar', () => {
    const at = config.presets.map((preset) => {
      expect(Object.keys(preset.values).sort()).toEqual(['p', 'q']);
      const after = sim.normalize(preset.values, { ...shown, diagram: 'pv' }) as State;
      expect(after).toEqual({ ...preset.values, diagram: 'pv' });
      return { id: preset.id, text: squash(preset.description!), given: `${after.p} kPa, ${after.q} kJ/kg:`, q: solve(after) };
    });
    expect(at.map(({ id }) => id)).toEqual(['yarisi', 'duduklu', 'kizgin']);
    const [half, cooker, dry] = at as [(typeof at)[0], (typeof at)[0], (typeof at)[0]];
    expect(half.text).toBe(`${half.given} kuruluk derecesi ${comma(half.q.x, 2)}, özgül hacim ${comma(half.q.v, 3)} m³/kg.`);
    expect(comma(half.q.x, 2)).toBe('0,50');
    expect(cooker.text).toBe(`${cooker.given} su ${cooker.q.t.toFixed(0)} °C'de kaynıyor.`);
    expect(cooker.q.x).toBeGreaterThan(0);
    expect(dry.text).toBe(`${dry.given} ${dry.q.t.toFixed(0)} °C, silindirde su kalmadı.`);
    expect([dry.q.steamMass, dry.q.t > dry.q.tsat]).toEqual([100, true]);
  });

  it('quiz: doğru seçenek ve sayılar modelden; doğru harf hep aynı değil, seçenekler benzer uzunlukta', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // 1: doymuş buhardan yarı yarıya karışıma dönerken sıcaklık değişmez, nokta sola gider.
    const back = grid('q').map((q) => solve({ q, p: 200 })).filter(({ x }) => x >= 0.5);
    expect(back.length).toBeGreaterThan(50);
    expect(new Set(back.map(({ t }) => t.toFixed(0)))).toEqual(new Set(['120']));
    expect(back[0]!.v).toBeLessThan(back.at(-1)!.v);
    expect(q1.ask).toBe("Silindirde 200 kPa'da doymuş buhar var. Piston basıncı sabit tutarken buhardan ısı çekiliyor ve yarısı suya dönüyor. Sıcaklık ne olur?");
    expect(q1.labels).toEqual(["120 °C'nin altına düşer", "120 °C'dedir, orada kalır", "120 °C'nin üstüne çıkar"]);
    expect(q1.right).toBe(q1.labels[1]);
    // "Basınç sabitken" gereklidir: sert kapta (0,30 m³/kg) ısı alan karışımın basıncı 300 kPa'dan 400 kPa'ya çıkar, sıcaklığı da artar.
    const rigid = [300, 400].map(saturation).filter((s) => s.vf < 0.3 && s.vg > 0.3).map((s) => s.t);
    expect([rigid.length, rigid[1]! > rigid[0]!]).toEqual([2, true]);
    expect(q1.why).toBe('Kaynamanın tersi olur: nokta aynı yatay çizgide sola gider. Basınç sabitken su ile buhar birlikteyse, ısı alıp vermek sıcaklığı değil buharın payını değiştirir.');
    // 2: 70 kPa'nın doyma sıcaklığı; iki tablo aynı değeri verir.
    const mountain = saturation(70).t;
    expect(steamTable(70).t).toBeCloseTo(mountain, 2);
    expect(q2.ask).toContain('hava basıncı 70 kPa');
    expect(q2.labels).toEqual(["Yaklaşık 90 °C'de", "Tam 100 °C'de", "Yaklaşık 110 °C'de"]);
    expect(q2.right).toBe(`Yaklaşık ${mountain.toFixed(0)} °C'de`);
    expect(q2.why).toContain(`Basınç düşünce doyma sıcaklığı da düşer: 70 kPa'da ${mountain.toFixed(0)} °C`);
    // 3: iki faz eşit hacimdeyken kütlelerin oranı özgül hacimlerin tersidir.
    const { vf, vg } = saturation(100);
    const x = 1 / vg / (1 / vg + 1 / vf);
    const near = [0.5, 1, 0].sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0]!;
    expect(q3.labels).toEqual(["0,5'e yakın", "1'e yakın", "0'a yakın"]);
    expect(q3.right).toBe(q3.labels[[0.5, 1, 0].indexOf(near)]);
    expect(q3.ask).toContain("100 kPa'da su ile buhar dengede. Tankın hacminin yarısı su, yarısı buhar.");
    expect(q3.why).toBe(`Aynı hacimde su, buhardan ${(vg / vf).toFixed(0)} kat ağırdır. Kuruluk derecesi ${comma(x, 4)} çıkar: kütlenin neredeyse tamamı sudur.`);
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'a', 'c']);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örneğin ve "Sıra sende"nin sayıları elle hesapla ve modelle tutar', () => {
    const { worked } = concept.data;
    const s = saturation(300);
    expect(squash(worked.intro)).toBe(
      `Hacmi 0,60 m³ olan kapalı bir tankta 2 kg su var; mutlak basınç 300 kPa. Tablodan: T_d = ${comma(s.t, 1)} °C; v_f = ${comma(s.vf, 6)} m³/kg; v_g = ${comma(s.vg, 4)} m³/kg.`,
    );
    const v = 0.6 / 2;
    expect(worked.steps[0]!.latex).toContain(`= ${comma(v, 2).replace(',', '{,}')}\\ \\text{m}^3/\\text{kg}`);
    expect(v > s.vf && v < s.vg).toBe(true);
    const steps = worked.steps.map((step) => squash(step.text));
    expect(steps[1]).toContain(`sıcaklık doyma sıcaklığıdır, ${comma(s.t, 1)} °C`);
    const x = (0.3 - 0.001073) / (0.6058 - 0.001073);
    expect(steps[2]).toBe(`(0,30 − 0,001073) / (0,6058 − 0,001073) = ${comma(x, 3)}`);
    expect(steps[3]).toBe(`${comma(x, 3)} × 2 kg = ${comma(Number(x.toFixed(3)) * 2, 2)} kg buhar; kalan ${comma(2 - Number(x.toFixed(3)) * 2, 2)} kg sıvı sudur.`);

    // Sıra sende: verilen tablo değerleri modelinkidir; V/m, modelin hacmidir.
    const given = solve(worked.faded.given);
    const f = saturation(500);
    expect(squash(worked.faded.prompt)).toContain(`hacmi 0,51 m³; içinde 500 kPa'da 2,5 kg su var. Tablodan: T_d = ${comma(f.t, 1)} °C; v_f = ${comma(f.vf, 6)} m³/kg; v_g = ${comma(f.vg, 4)} m³/kg`);
    expect(Math.abs(0.51 / 2.5 / given.v - 1)).toBeLessThan(0.001);
    const byHand = (0.51 / 2.5 - 0.001093) / (0.3748 - 0.001093);
    expect(Math.abs(byHand / given.x - 1)).toBeLessThan(0.002);
    expect(given.t).toBe(f.t);
  });

  it('formüllerin metni aynen; aynı bağıntılar gösteri sonunda modelin v, x ve hacim payını verir', () => {
    // Silindirde 1 kg su var; 100 kPa'da 20 °C'lik suyun özgül entalpisi 84,01 kJ/kg'dır, verilen ısı ona eklenir.
    const { x, v, steamMass, steamVolume } = solve(shown);
    const { vf, vg, hf, hg } = saturation(shown.p);
    const [m, mg, h] = [1, steamMass / 100, 84.01 + shown.q];
    const mf = m - mg;
    const mixed = [v, (mf / m) * vf + (mg / m) * vg, (1 - x) * vf + x * vg];
    const place = [x, (v - vf) / (vg - vf)];
    const raw = String.raw;
    // Alan, metin ve metindeki eşitliğin yanları. Tabloda olmayan formül de, sayfada kalmamış satır da testi düşürür.
    const table: ReadonlyArray<[at: string, latex: string, sides: number[]]> = [
      ['formulas[0].latex', raw`v = v_f + x\,(v_g - v_f)`, [v, vf + x * (vg - vf)]],
      ['formulas[1].latex', raw`x = \frac{m_g}{m_f + m_g} = \frac{h - h_f}{h_g - h_f}`, [x, mg / (mf + mg), (h - hf) / (hg - hf)]],
      ['formulas[2].latex', raw`\frac{V_g}{V} = \frac{x\,v_g}{v}`, [steamVolume / 100, (x * vg) / v]],
      ['derivation[0].latex', raw`V = m_f v_f + m_g v_g`, [m * v, mf * vf + mg * vg]],
      ['derivation[1].latex', raw`v = \frac{m_f}{m}\,v_f + \frac{m_g}{m}\,v_g = (1 - x)\,v_f + x\,v_g`, mixed],
      ['derivation[1].latexNarrow', raw`\begin{aligned} v &= \frac{m_f}{m}\,v_f + \frac{m_g}{m}\,v_g \\ &= (1 - x)\,v_f + x\,v_g \end{aligned}`, mixed],
      ['derivation[2].latex', raw`x = \frac{v - v_f}{v_g - v_f}`, place],
      ['worked.steps[0].latex', raw`v = \frac{V}{m} = \frac{0{,}60\ \text{m}^3}{2\ \text{kg}} = 0{,}30\ \text{m}^3/\text{kg}`, [0.6 / 2, 0.3]],
      ['worked.steps[2].latex', raw`x = \frac{v - v_f}{v_g - v_f}`, place],
    ];
    const written = stringsIn(concept.data).filter(({ at }) => /latex(?:Narrow)?$/u.test(at));
    expect(Object.fromEntries(written.map(({ at, text }) => [at, text]))).toEqual(Object.fromEntries(table.map(([at, latex]) => [at, latex])));
    expect(table.filter(([, , sides]) => sides.some((side) => Math.abs(side / sides[0]! - 1) > 1e-9)).map(([at]) => at)).toEqual([]);
    expect([comma(x, 3), comma(v, 3), comma(steamVolume, 1)]).toEqual(['0,100', '0,171', '99,5']);
  });

  it('bilgi kartları: ön ve arka yüz aynen; "sol/sağ" ile "yukarı/kısalır" modelin eğiliminden', () => {
    // v ekseni sağa doğru büyür: özgül hacmi küçük olan uç soldadır.
    const [left, right] = SATURATION.slice(0, -1).every(({ vf, vg }) => vf < vg) ? ['sıvı (v_f)', 'buhar (v_g)'] : ['buhar (v_g)', 'sıvı (v_f)'];
    const inside = states.map(solve).filter((q) => q.v > q.vf && q.v < q.vg);
    expect(inside.length).toBeGreaterThan(900);
    expect(inside.every((q) => q.t === q.tsat && q.steamMass > 0 && q.steamMass < 100)).toBe(true);
    // Kuruluk derecesi kütle payıdır; hacim payı x·v_g/v'dir ve her durumda ondan büyüktür.
    expect(inside.every((q) => Math.abs(q.steamMass / 100 - q.x) < 1e-9 && Math.abs(q.steamVolume / 100 - (q.x * q.vg) / q.v) < 1e-9)).toBe(true);
    const isVolumeShare = inside.every((q) => q.steamVolume > q.steamMass) ? 'Hayır' : 'Evet';
    // Doyma çizgisinin her basınç adımı, 60 kPa'dan kritik noktaya.
    const steps = SATURATION.slice(1).map((after, i) => [SATURATION[i]!, after] as const);
    const level = steps.every(([before, after]) => after.t > before.t) ? 'Yukarı çıkar' : 'Aşağı iner';
    const length = steps.every(([before, after]) => after.vg - after.vf < before.vg - before.vf) ? 'kısalır' : 'uzar';
    expect(SATURATION.at(-1)!.vg).toBe(SATURATION.at(-1)!.vf);
    expect(concept.cards.flashcards.map(({ id, front, back }) => [id, squash(front), squash(back)])).toEqual([
      ['f1', 'T-v diyagramında, kaynayan suyun yatay çizgisinin iki ucu nedir?', `Sol uç doymuş ${left}, sağ uç doymuş ${right}. Aralarında su ile buhar birlikte durur ve sıcaklık doyma sıcaklığıdır.`],
      ['f2', 'Kuruluk derecesi buharın hacim payı mıdır?', `${isVolumeShare}, kütlece payıdır. Hacim payı ayrıca hesaplanır: x·v_g/v.`],
      ['f3', 'Basınç yükselince T-v diyagramındaki yatay çizgi nasıl değişir?', `${level} ve ${length}. Kritik noktada iki ucu birleşir.`],
    ]);
  });

  it('Derinleş: türetimin oranları, kartların ve varsayımların sayıları modelden', () => {
    const { derivation, applications, assumptions, breaks } = concept.data;
    const ratio = (p: number) => saturation(p).vg / saturation(p).vf;
    expect(squash(derivation[3]!.text)).toContain(`v_g/v_f oranı 1 MPa'da ${ratio(1000).toFixed(0)}, 10 MPa'da ${ratio(10000).toFixed(0)}, 20 MPa'da ${comma(ratio(20000), 1)}'dur. Kritik noktada ${ratio(22064)} olur`);
    expect(squash(breaks.at(-1)!.condition)).toBe(`Basınç ${comma(SATURATION.at(-1)!.p / 1000, 2)} MPa'nın üstündeyse`);
    // Kazan: 1 MPa'da doymuş su 100 kPa'ya inince; entalpisi ya da entropisi korunsun, aynı cümle çıkar.
    const [hot, cold] = [saturation(1000), saturation(100)];
    const [sHot, sCold] = [steamTable(1000), steamTable(100)];
    for (const x of [(hot.hf - cold.hf) / (cold.hg - cold.hf), (sHot.sf - sCold.sf) / (sCold.sg - sCold.sf)]) {
      expect(Math.round(1 / x)).toBeGreaterThanOrEqual(6);
      expect(Math.round(1 / x)).toBeLessThanOrEqual(7);
      expect((cold.vf + x * (cold.vg - cold.vf)) / hot.vf).toBeGreaterThan(200);
    }
    const text = (id: string) => squash(applications.find((app) => app.id === id)!.description);
    expect(text('kazan')).toContain("1 MPa'da kaynamak üzere olan su birden 100 kPa'ya açılırsa yaklaşık yedide biri buhara döner; karışım, suyun ilk hacminin 200 katından çok yer ister.");
    const cooker = config.presets.find(({ id }) => id === applications.find(({ id: app }) => app === 'duduklu')!.preset)!;
    expect(text('duduklu')).toContain(`${cooker.values.p} kPa örnek bir değerdir`);
    // Ölçek ve film: metindeki sınırlar çizimin sabitleridir.
    expect(assumptions.some((entry) => squash(entry).includes(`${T_FULL} °C'de ve ${P_FULL} kPa'da biter`))).toBe(true);
    expect(assumptions.some((entry) => entry.includes('en az bir piksel')) && HAIRLINE >= 1).toBe(true);
    const boils = concept.misconceptions.find(({ id }) => id === 'water-boils-at-100')!.data.correct;
    expect(squash(boils)).toContain(`Su 60 kPa'da ${saturation(60).t.toFixed(0)} °C'de, 200 kPa'da ${saturation(200).t.toFixed(0)} °C'de, 1 MPa'da ${saturation(1000).t.toFixed(0)} °C'de kaynar.`);
  });
});
