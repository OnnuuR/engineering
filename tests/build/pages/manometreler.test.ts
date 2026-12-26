import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/manometer/text';
import { isWithinTolerance } from '@/lib/format';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, CONCEPTS, conceptOf, gridOf, simOf, squash, readingCore } from '../support/page';

/**
 * Manometreler sayfasına özgü iddialar: canlı anlatım, kapı, çekirdek cümleleri, görevler, hazır ayarlar, formüller, quiz,
 * tekrar kartları, çözümlü örnek ve Derinleş'in sayıları. Beklenen değerler burada elle yazılmış hidrostatikten gelir.
 * Bütün sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.fluid-mechanics.fluid-statics.manometers');
const config = concept.data.sim!;
const sim = simOf(concept);
/** Cümleler; "h" ile başlayan da cümledir. */
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d]|h )/u).filter(Boolean);

type Fluid = 'water' | 'oil' | 'mercury';
interface State { p: number; fluid: Fluid; tilt: number }
const G = 9.81;
const RHO: Record<Fluid, number> = { water: 1000, oil: 800, mercury: 13600 };
const FLUIDS: Fluid[] = ['water', 'oil', 'mercury'];
const RAD = Math.PI / 180;
/** Elle: düşey fark [mm] = Δp/(ρ_m·g); eksi basınçta da büyüklüktür */
const heightOf = ({ p, fluid }: State) => (Math.abs(p) * 1e6) / (RHO[fluid] * G);
/** 400 mm'lik kol, yatınca 400·sin θ kadar yükselir; daha büyük fark taşar. */
const spillsAt = (s: State) => s.p > 0 && heightOf(s) > 400 * Math.sin(s.tilt * RAD);
/** Soldaki yüzeyin yüksekliği [mm]: iki koldaki sıvının toplam boyu 400 mm'dir. */
const leftOf = (s: State) => { const slope = Math.sin(s.tilt * RAD); return (400 * slope - Math.sign(s.p) * heightOf(s)) / (1 + slope); };
const rightOf = (s: State) => leftOf(s) + Math.sign(s.p) * heightOf(s);

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: 'p' | 'tilt'): number[] => (controls.includes(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
const fluids = controls.includes('fluid') ? FLUIDS : [defaults.fluid];
const states: State[] = grid('p').flatMap((p) => fluids.flatMap((fluid) => grid('tilt').map((tilt) => ({ p, fluid, tilt }))));
const solve = (params: SimParams | State) => sim.solve({ ...params });
type Quantities = ReturnType<typeof solve>;
const near = (a: number, b: number, slack = 1e-6) => Math.abs(a - b) < slack;
const cell = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((row) => row.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [leftTask, tiltTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const cardText = (id: string) => stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map(({ text }) => squash(text)).join(' ');

describe('Manometreler', () => {
  it('çekirdek süresi, canlı anlatım dışında en çok 420 s', () => {
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: soldaki yüzey 204 mm alçaktaysa gazın basıncı havanınkinden yüksektir', () => {
    expect([defaults, shown]).toEqual([{ p: 0, fluid: 'water', tilt: 90 }, { p: 2, fluid: 'water', tilt: 90 }]);
    // Sorunun düzeneği gösterinin sonudur: su, soldaki yüzey aşağıda, fark elle de 204 mm.
    expect(leftOf(shown)).toBeLessThan(rightOf(shown));
    expect(comma(heightOf(shown), 0)).toBe('204');
    expect(squash(concept.data.predict.prompt)).toBe(
      'Bu kez balonun yerinde kapalı bir gaz tankı var; sağ uç yine havaya açık. Soldaki su yüzeyi sağdakinden 204 mm aşağıda duruyor. Tanktaki gazın basıncı, dışarıdaki havanınkine göre nasıldır?',
    );
    const { options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([['dusuk', 'Daha düşük'], ['ayni', 'Aynı'], ['yuksek', 'Daha yüksek']]);
    // Doğru seçenek, sorudaki farkı kuran basıncın işaretinden çıkar.
    const verdict = (shown.p > 0 && solve(shown).rightHigher === true) ? 'yuksek' : shown.p < 0 ? 'dusuk' : 'ayni';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([verdict]);
    const reason = `Soldaki yüzeyin düzeyinde iki kolda da basınç eşittir; sağda o düzeyin üstünde ${comma(heightOf(shown), 0)} mm su var: ${comma((1000 * G * 0.204) / 1000, 0)} kPa. Gazın basıncı havanınkinden bu kadar yüksek.`;
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      dusuk: `Alçak yüzey düşük basınç demek değildir. ${reason}`,
      ayni: `Öyle olsaydı iki yüzey aynı düzeyde dururdu. ${reason}`,
      yuksek: reason,
    });
    expect(options.map((option) => option.misconception?.id)).toEqual(['low-surface-low-pressure', undefined, undefined]);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [
      ...body,
      ...concept.cards.sticky.map((entry) => entry.text),
      ...concept.data.formulas.filter((formula) => !formula.depth).map((formula) => formula.note ?? ''),
      concept.cards.selfExplainPrompt,
    ];
    // Hangi yüzeyin alçakta ya da yukarıda durduğu ve gazın basıncının yönü çekirdekte geçmez.
    for (const text of locked) expect(squash(text)).not.toMatch(/alçak|alçal|aşağı|yukarı|yüksel|iter|bastır|havanınkinden|daha (?:yüksek|düşük|büyük|küçük)|204/iu);
    // Kaydırıcıların ipucu da yüzeylerin yerini söylemez.
    for (const { hint = '' } of sim.params) expect(squash(hint)).not.toMatch(/yüzey|sol|sağ/iu);
    // Gazın basıncı canlı yazılmaz: kapı kilitliyken "2,0 kPa" yazar ve yönü söylerdi.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['h', 'rho']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const id of gated) expect(cardText(id), id).not.toMatch(/yüksektir|büyüktür|aşağıda|2 kPa|204/iu);
  });

  it('kontrollerin ipuçları tam metniyle; yönleri ve sayıları elle ve modelden', () => {
    expect(sim.params.map(({ id, hint = '' }) => [id, squash(hint)])).toEqual([
      ['p', 'Gösterge basıncı: dışarıdaki havaya göre. Eksi değerde gazın basıncı havanınkinden düşüktür.'],
      ['fluid', 'Yoğunluk ρ_m: su 1000, manometre yağı 800, cıva 13.600 kg/m³.'],
      ['tilt', 'Yataydan ölçülür: 90° dik kol. Kolun boyu 400 mm; yattıkça daha küçük basınçta taşar.'],
    ]);
    expect(FLUIDS.map((fluid) => solve({ ...defaults, fluid }).rho)).toEqual([1000, 800, 13600]);
    // Eksi basınçta hava ağır basar: sıvıyı tanka doğru iter, soldaki yüzey yükselir.
    for (const p of grid('p')) expect([solve({ ...defaults, p }).leftHigher, leftOf({ ...defaults, p }) > rightOf({ ...defaults, p }) + 1e-9], String(p)).toEqual([p < 0, p < 0]);
    // Suyun taşmaya başladığı basınç [kPa]: kol yattıkça küçülür, dik kol aralıkta hiç taşmaz.
    const first = (tilt: number) => grid('p').find((p) => solve({ p, fluid: 'water', tilt }).spills === true);
    expect([10, 20, 30, 40, 90].map(first)).toEqual([0.7, 1.4, 2, 2.6, undefined]);
    for (const tilt of [10, 20, 30, 40]) expect(first(tilt)).toBe(grid('p').find((p) => spillsAt({ p, fluid: 'water', tilt })));
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(61 * 3 * 17);
    type Check = (s: State, q: Quantities) => boolean;
    /** Tanım, soru, istek ya da duruma bağlı olmayan olgu */
    const always: Check = () => true;
    /** Çizginin düzeyinde iki koldan hesaplanan basınç aynıdır: solda gaz ve üstündeki sıvı, sağda hava ve üstündeki sıvı. */
    const equal: Check = (s, q) => {
      if (spillsAt(s)) return q.spills === true && Number.isNaN(q.level);
      const low = Math.min(leftOf(s), rightOf(s));
      const fromLeft = s.p + (RHO[s.fluid] * G * (leftOf(s) - low)) / 1e6;
      const fromRight = (RHO[s.fluid] * G * (rightOf(s) - low)) / 1e6;
      return near(fromLeft, fromRight) && near(q.level as number, fromLeft);
    };
    /** Yürüyüş: gazın basıncı, inerken eklenen, çıkarken çıkan; açık yüzeyde sıfır */
    const walk: Check = (s, q) => spillsAt(s) || (near(s.p + (q.down as number) - (q.up as number), 0) && (q.down as number) > 0 && (q.up as number) > 0);
    /** Fark yalnızca basınç ile yoğunluğa bağlıdır; aynı basınçta her eğimde aynıdır. */
    const height: Check = (s, q) => spillsAt(s) || (near(q.h as number, heightOf(s)) && near(q.rho as number, RHO[s.fluid]) && near(solve({ ...s, tilt: 90 }).h as number, heightOf(s)));
    const tilted: Check = (s, q) => spillsAt(s) || Number.isNaN(q.len) || (near((q.len as number) * Math.sin(s.tilt * RAD), q.h as number) && (s.tilt === 90 || s.p === 0 || (q.len as number) > (q.h as number)));
    const scale: Check = () => comma(1e6 / (1000 * G), 0) === '102' && comma(1e6 / (13600 * G), 1) === '7,5';
    const gate: Check = () => shown.p === 2 && comma(heightOf(shown), 0) === '204' && solve(shown).rightHigher === true;
    const leftDone: Check = (s, q) => !holds(s, leftTask) || (s.p < 0 && q.leftHigher === true && leftOf(s) - rightOf(s) >= 250);
    const leftHint: Check = (s, q) => (s.p === 0 || spillsAt(s) || (s.p < 0 ? q.leftHigher === true : q.rightHigher === true)) && !(s.fluid === 'mercury' && holds(s, leftTask));
    const tiltDone: Check = (s, q) => !holds(s, tiltTask) || (comma(q.h as number, 1) === '7,5' && Math.round((q.len as number) * 10) >= 2 * Math.round((q.h as number) * 10));
    /** Balonun bastırdığı yanda (soldaki kol) su iner, öbür yanda yükselir. */
    const pushed: Check = (s, q) => spillsAt(s) || s.p <= 0 || (leftOf(s) < rightOf(s) && q.rightHigher === true);
    /** Okunan fark, gazın gösterge basıncını (büyüklüğüyle) geri verir. */
    const main: Check = (s, q) => spillsAt(s) || near(((q.rho as number) * G * (q.h as number)) / 1e6, Math.abs(q.p as number));
    /** Canlı anlatımın balonu 1 kPa, ayıcık oturunca 2 kPa'dır (`scenes/manometreler.svelte`); fark santimetreyle okunur. */
    const cm = (p: number, fluid: Fluid, digits: number) => comma(heightOf({ p, fluid, tilt: 90 }) / 10, digits);
    const above: Check = () => cm(1, 'water', 0) === '10' && rightOf({ p: 1, fluid: 'water', tilt: 90 }) > leftOf({ p: 1, fluid: 'water', tilt: 90 });
    const doubled: Check = () => cm(1, 'water', 0) === '10' && cm(2, 'water', 0) === '20';
    const heavy: Check = () => comma(RHO.mercury / RHO.water, 1) === '13,6' && cm(2, 'mercury', 1) === '1,5';
    const table: ReadonlyArray<[string, Check]> = [
      ['Manometre, içinde sıvı duran U biçimli bir borudur.', always],
      ['İki yandaki sıvının farkını cetvelle ölçer, basıncı bulursun.', main],
      ['U biçimli cam boruya renkli su döküyoruz.', always],
      ['İki ucu da açık: su iki kolda, yani iki dik yanda, aynı düzeye geliyor.', (s) => s.p !== 0 || near(leftOf(s), rightOf(s))],
      ['Sol uca şişirilmiş bir balon takalım.', always],
      ['İçindeki sıkışmış hava suyu itiyor: su solda iniyor, sağda yükseliyor.', pushed],
      ['Sağdaki su soldakinden 10 santimetre yukarıda ve orada duruyor.', above],
      ['Çizginin üstünde kalan suyun ağırlığı, balonun itmesine eşit.', main],
      ['Ayıcık oturunca balondaki basınç iki katına çıkıyor.', always],
      ['Sudaki fark da iki katına: 10 santimetreden 20 santimetreye.', doubled],
      ['Cıva sudan 13,6 kat ağır; aynı basınç onda yalnızca 1,5 santimetre fark açıyor.', heavy],
      ['Eski tansiyon aletleri, boru kısa kalsın diye cıvalıydı.', always],
      ['Manometre böyle çalışır: yükseklik farkını ölçersin, basınç farkını bulursun.', main],
      ['Yoğunluk, yerçekimi ve yükseklik çarpılır: Δp = ρ_m·g·h.', main],
      ['Bu kez balonun yerinde kapalı bir gaz tankı var; sağ uç yine havaya açık.', always],
      ['Soldaki su yüzeyi sağdakinden 204 mm aşağıda duruyor.', gate],
      ['Tanktaki gazın basıncı, dışarıdaki havanınkine göre nasıldır?', always],
      ['Alçak yüzey düşük basınç demek değildir.', gate],
      ['Öyle olsaydı iki yüzey aynı düzeyde dururdu.', (s, q) => s.p !== 0 || (q.h === 0 && near(leftOf(s), rightOf(s)))],
      ['Soldaki yüzeyin düzeyinde iki kolda da basınç eşittir; sağda o düzeyin üstünde 204 mm su var: 2 kPa.', gate],
      ['Gazın basıncı havanınkinden bu kadar yüksek.', gate],
      ['Manometrede ibre yoktur, yalnızca bir sıvı durur.', always],
      ['Hesap tek kurala dayanır: aynı sıvının içinde, kesintisiz bağlı ve aynı yükseklikteki iki noktada basınç eşittir.', equal],
      ['Çizimdeki yatay çizgi böyle iki noktayı birleştirir.', equal],
      ['Gerisi borunun içinde yürümektir: inerken ρgh ekle, çıkarken çıkar.', walk],
      ['Yana doğru gitmek hidrostatik basıncı değiştirmez.', equal],
      ['Havaya açık yüzeyde gösterge basıncı sıfırdır, hesap orada kapanır.', walk],
      ['İki yüzeyin yükseklik farkı şu an {h}.', height],
      ['Onu basınç farkı ile sıvının yoğunluğu (ρ_m, şu an {rho}) belirler.', height],
      ['Borunun kalınlığı ve eğimi hesaba girmez.', height],
      ['1 kPa suda 102 mm, cıvada 7,5 mm fark açar.', scale],
      ['Yüzeylerin üstünde gaz varsa onun ağırlığı sayılmaz.', always],
      ['Su varsa sayılır: iki uç aynı yükseklikteyse $\\Delta p = (\\rho_m - \\rho)gh$ olur.', always],
      ['İki yüzeyin yükseklik farkını ölç, sıvının yoğunluğu ve yerçekimiyle çarp: basınç farkını bulursun.', main],
      ['Yüzeylerin üstünde gaz varken geçerlidir.', always],
      ['Buradaki ρ_m, manometrenin içindeki sıvının yoğunluğudur.', height],
      ['Bir uç havaya açıksa Δp, gaz ile hava arasındaki basınç farkıdır.', main],
      ['Aynı sıvıda, kesintisiz bağlı ve aynı yükseklikteki iki noktada basınç eşittir.', equal],
      ['İnerken ρgh ekle, çıkarken çıkar.', walk],
      ['Farkı kolun kalınlığı değil, basınç ile yoğunluk belirler.', height],
      ['Üstte gaz varken Δp = ρ_m·g·h.', height],
      ['Üstte sıvı varsa ve iki uç aynı yükseklikteyse Δp = (ρ_m − ρ)gh.', always],
      ['Aynı basınç, neden suda uzun, cıvada kısa bir sütunla ölçülür?', scale],
      ['Kendi kelimelerinle yaz.', always],
      ['Soldaki yüzeyi sağdakinden en az 250 mm yukarı çıkar.', always],
      ['sol yüzey 250 mm yukarıda', always],
      ['Soldaki yüzeyin üstünde gaz, sağdakinin üstünde hava var; basıncı küçük olan yanda sıvı yukarıda durur.', leftHint],
      ['Cıvayla bu kadar fark çıkmaz.', leftHint],
      ['Gazın basıncı havanınkinden düşük: sıvıyı tanka gaz çekmiyor, açık koldan bastıran hava itiyor.', leftDone],
      ['Cıvayla 1 kPa ölç; kol boyunca en az 15 mm okunsun.', always],
      ['cıva, 1 kPa, L ≥ 15 mm', always],
      ['1 kPa cıvada düşeyde 7,5 mm açar, bunu eğim değiştirmez.', scale],
      ['Uzayan, kol boyunca okunandır: L = h/sin θ.', tilted],
      ['Düşey fark yine 7,5 mm, ama kol boyunca en az iki katı okunuyor.', tiltDone],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...concept.data.story!.flatMap(({ say }) => sentencesOf(say)),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => [formula.says ?? '', formula.note ?? ''].flatMap(sentencesOf)),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.hint, c.success].flatMap(sentencesOf)),
      ...config.challenges.map((c) => squash(c.short ?? '')),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong: string[] = [];
    for (const state of states) {
      const q = solve(state);
      for (const [sentence, check] of checks) if (!check(state, q)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan en az beş değer tamamlar; koşul tablonun yazdığıyla aynıdır', () => {
    const along = (id: 'p' | 'tilt', start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    const low = [-3, -2.9, -2.8, -2.7, -2.6, -2.5];
    expect([along('p', defaults, leftTask), along('p', shown, leftTask)]).toEqual([low, low]);
    expect(along('p', { ...shown, fluid: 'oil' }, leftTask)).toEqual([...low, -2.4, -2.3, -2.2, -2.1, -2]);
    // Eğim onu etkilemez, cıva hiç tamamlamaz.
    for (const tilt of grid('tilt')) expect(along('p', { p: 0, fluid: 'water', tilt }, leftTask), String(tilt)).toEqual(low);
    expect(states.filter((state) => state.fluid === 'mercury' && holds(state, leftTask))).toEqual([]);
    expect(along('tilt', { p: 1, fluid: 'mercury', tilt: 90 }, tiltTask)).toEqual([10, 15, 20, 25, 30]);
    // Tek bir kontrolle bitmez: gösteri sonundan sıvı, basınç ve eğim birlikte değişir.
    for (const start of [defaults, shown]) {
      expect([...along('p', start, tiltTask), ...along('tilt', start, tiltTask), ...along('tilt', start, leftTask)]).toEqual([]);
      for (const fluid of FLUIDS) for (const challenge of config.challenges) expect(holds({ ...start, fluid }, challenge)).toBe(false);
    }
    const mismatched: string[] = [];
    const number = (text: string) => (text === '—' ? Number.NaN : Number(text.replace(/ (?:mm|kPa)$/u, '').replace(',', '.').replace('−', '-')));
    for (const state of states) {
      const [verdict, h, len, p] = [cell(state, 'verdict'), number(cell(state, 'h')), number(cell(state, 'len')), number(cell(state, 'p'))];
      if (holds(state, leftTask) !== (verdict.startsWith('Soldaki yüzey') && h >= 250)) mismatched.push(`sol ${JSON.stringify(state)}`);
      if (holds(state, tiltTask) !== (state.fluid === 'mercury' && p === 1 && len >= 15)) mismatched.push(`eğik ${JSON.stringify(state)}`);
    }
    expect(mismatched).toEqual([]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['sol-yukari', 'pipet'], ['egik-civa', 'egik-kol']]);
  });

  it('hazır ayarlar: durum ve sayılar elle; hiçbiri taşmaz ve hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['kanal', 'Havalandırma kanalı', { p: 0.2, fluid: 'oil', tilt: 10 }],
      ['emis', 'Emişteki tank', { p: -1.5, fluid: 'water', tilt: 90 }],
      ['civa', 'Cıvalı manometre', { p: 2, fluid: 'mercury', tilt: 90 }],
    ]);
    const [duct, suction, mercury] = config.presets.map(({ values }) => values as unknown as State) as [State, State, State];
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `0,2 kPa'lık küçük bir basınç, yağ ve 10° eğik kol: h ${comma(heightOf(duct), 1)} mm, kol boyunca ${comma(heightOf(duct) / Math.sin(10 * RAD), 1)} mm.`,
      `Gazın basıncı havanınkinden düşük: su soldaki kolda ${comma(heightOf(suction), 1)} mm daha yukarıda durur.`,
      `Dik kolda 2 kPa, bu kez cıvayla: yüzeylerin farkı yalnızca ${comma(heightOf(mercury), 1)} mm.`,
    ]);
    expect(leftOf(suction)).toBeGreaterThan(rightOf(suction));
    expect(mercury.p).toBe(shown.p);
    expect(config.presets.map(({ values }) => cell(values, 'verdict'))).toEqual(['Sağdaki yüzey yukarıda', 'Soldaki yüzey yukarıda', 'Sağdaki yüzey yukarıda']);
    for (const preset of config.presets) {
      // Üç parametreyi de verir: başlangıç durumu sonucu değiştirmez.
      expect(Object.keys(preset.values).sort()).toEqual(['fluid', 'p', 'tilt']);
      expect(spillsAt(preset.values as unknown as State)).toBe(false);
      for (const challenge of config.challenges) expect(holds(preset.values, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('formüller, türetim ve tekrar kartları tam metniyle; bağıntılar elle yürüyüşle aynı sayıyı verir', () => {
    expect(concept.data.formulas.map(({ id, label, latex, depth }) => [id, label, latex, depth])).toEqual([
      ['fark', 'İki uç arasındaki basınç farkı', '\\Delta p = \\rho_m\\, g\\, h', false],
      ['ustte-sivi', 'Yüzeylerin üstünde sıvı varsa', '\\Delta p = (\\rho_m - \\rho)\\, g\\, h', true],
      ['egik', 'Eğik kol boyunca okunan uzunluk', 'L = \\frac{h}{\\sin\\theta}', true],
    ]);
    expect(concept.data.formulas.slice(1).map((formula) => squash(formula.note!))).toEqual(['ρ üstteki sıvının yoğunluğudur; iki uç aynı yüksekliktedir.', 'θ kolun yatayla açısıdır.']);
    // Ana formül sayıyla: 203,87 mm su 2 kPa, 14,99 mm cıva 2 kPa.
    for (const fluid of FLUIDS) expect((RHO[fluid] * G * (solve({ ...shown, fluid }).h as number)) / 1e6, fluid).toBeCloseTo(2, 9);
    expect(concept.data.derivation.map(({ title, latex }) => [title, latex])).toEqual([
      ['Dipten dolaş', 'p_1 + \\rho_m g y - \\rho_m g y = p_2'],
      ['Açık yüzeye çık', 'p - \\rho_m g h = 0 \\quad\\Rightarrow\\quad p = \\rho_m g h'],
      ['Üstte su varsa', 'p_1 + \\rho g\\,(a + h) - \\rho_m g h - \\rho g a = p_2'],
      ['Eğik kol', 'h = L \\sin\\theta'],
    ]);
    const [, open, above] = concept.data.derivation;
    expect(squash(open!.text)).toBe('Gazın değdiği yüzeyin düzeyinden, havanın değdiği yüzeye h kadar çıkılır; orada gösterge basıncı sıfırdır. Hava yüzeyi alçaktaysa h kadar inilir ve p eksi çıkar.');
    expect(squash(above!.text)).toBe("Yatay borudaki iki delik aynı yüksekliktedir; a, yukarıdaki cıva yüzeyinin deliklerden düşey uzaklığıdır. a'lı terimler birbirini götürür: p₁ − p₂ = (ρ_m − ρ)gh.");
    // Üçüncü adım sayıyla: a ne olursa olsun fark aynıdır.
    for (const a of [0.1, 0.6]) {
      const [h, water, mercury] = [0.15, 1000 * G, 13600 * G];
      const second = 200_000 + water * (a + h) - mercury * h - water * a;
      expect(200_000 - second).toBeCloseTo((13600 - 1000) * G * h, 6);
    }
    // Dar ekranın yazımı aynı eşitliktir.
    for (const { latex, latexNarrow } of concept.data.derivation) {
      if (latexNarrow) expect(latexNarrow.replace(/\\begin\{aligned\} | \\end\{aligned\}| \\\\|&/g, '').replace(/ +/g, ' ')).toBe(latex);
    }

    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['U manometrede hangi iki noktada basınç eşittir?', 'Aynı sıvının içinde, kesintisiz bağlı ve aynı yükseklikte olan iki noktada.'],
      ['Manometrenin bir ucundan öbürüne yürürken basınç nasıl hesaplanır?', 'İnerken ρgh eklenir, çıkarken çıkarılır; h düşey uzaklıktır. Havaya açık yüzeyde gösterge basıncı sıfırdır.'],
      ["1 kPa'lık basınç farkı suda ve cıvada kaç milimetre açar?", `Suda ${comma(heightOf({ p: 1, fluid: 'water', tilt: 90 }), 0)} mm, cıvada ${comma(heightOf({ p: 1, fluid: 'mercury', tilt: 90 }), 1)} mm: h = Δp/(ρ_m·g).`],
      ['Su borusuna bağlı cıvalı fark manometresinde Δp nasıl bulunur?', 'Δp = (ρ_m − ρ)gh; delikler aynı yükseklikteyken. Cıvanın üstündeki su da hesaba girer.'],
      ['Eğik kol boyunca okunan L uzunluğundan düşey fark nasıl bulunur?', `h = L·sin θ; θ kolun yatayla açısıdır. 30°'de L, h'nin ${comma(1 / Math.sin(30 * RAD), 0)} katıdır.`],
    ]);
  });

  it('quiz: doğru seçenekler elle hesapla; yerleri farklı, uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [tanks, wide, differential] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'c', 'a']);

    expect(tanks.ask).toBe('Su dolu üç manometrenin sol ucu birer gaz tankına bağlı, sağ ucu havaya açık. Soldaki yüzey sağdakine göre birincide 50 mm aşağıda, ikincide 100 mm aşağıda, üçüncüde 100 mm yukarıda. En yüksek basınçlı tank hangisine bağlı?');
    expect(tanks.labels).toEqual(['Birinciye', 'İkinciye', 'Üçüncüye']);
    // Sorudaki sayılardan, yürüyerek: soldaki yüzeyden sağdakine çıkılan su [Pa]
    const rises = [...tanks.ask.matchAll(/(\d+) mm (aşağıda|yukarıda)/gu)].map(([, mm, way]) => (1000 * G * Number(mm) * (way === 'aşağıda' ? 1 : -1)) / 1000);
    expect(rises).toEqual([490.5, 981, -981]);
    expect(tanks.right).toBe(tanks.labels[rises.indexOf(Math.max(...rises))]);
    expect(tanks.why).toBe(`Gazın basıncı, soldaki yüzeyden açık yüzeye çıkılan suyun basıncıdır: ikincide 100 mm, ${comma(rises[1]!, 0)} Pa. Üçüncüde çıkılmaz, inilir: gazın basıncı havanınkinden düşüktür.`);

    expect(wide.ask).toBe('Bir U manometrenin açık kolu, çapı iki kat olan bir boruyla değiştiriliyor. Sıvı ve tanktaki basınç aynı. Yüzeylerin düşey farkı ne olur?');
    expect(wide.labels).toEqual(['Dörtte birine iner', 'Yarısına iner', 'Olduğu gibi kalır']);
    // Kesit farklıyken: dar koldan inen hacim geniş kolda çapın karesi kadar az yükselir; denge farkı yine Δp/(ρ_m·g) ister.
    const apart = (ratio: number, p = 1000) => { const total = p / (1000 * G); const narrow = total / (1 + 1 / ratio ** 2); return narrow + narrow / ratio ** 2; };
    expect(apart(2)).toBeCloseTo(apart(1), 12);
    expect(wide.why).toBe("Geniş kolda yüzey az, dar kolda çok oynar; düşey fark yine h = Δp/(ρ_m·g)'dir.");

    expect(differential.ask).toBe('Cıvalı bir manometrenin iki ucu yatay bir boruya bağlı. Boruda önce hava, sonra su akarken hep 100 mm okunuyor. Basınç farkı hangisinde daha büyüktür?');
    expect(differential.labels).toEqual(['Hava akarken', 'Su akarken', 'İkisinde de eşit']);
    const [air, water] = [1.2, 1000].map((above) => (13600 - above) * G * 0.1) as [number, number];
    expect(differential.right).toBe(air > water ? 'Hava akarken' : 'Su akarken');
    expect(differential.why).toBe(`Havada 13.600 × 9,81 × 0,100 = ${(13600 * G * 0.1).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} Pa. Suda, cıvanın üstündeki fazladan su düşülür: (13.600 − 1000) × 9,81 × 0,100 = ${water.toLocaleString('tr-TR', { maximumFractionDigits: 0 })} Pa.`);
    // Havanın kendi sütunu yazılan sonucu değiştirmez (binde bir bile değil).
    expect(Math.abs(air - 13600 * G * 0.1)).toBeLessThan(1.3);

    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of core) expect(text, item.id).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe('Yatay bir su borusunda, bir vananın önündeki ve arkasındaki iki delik cıvalı bir U manometreye bağlı. Delikler aynı yükseklikte, bağlantı hortumları suyla dolu. Cıva yüzeylerinin düşey farkı 150 mm. Vanada basınç kaç kPa düşüyor?');
    const [right, wrong] = [(13600 - 1000) * G * 0.15, 13600 * G * 0.15];
    const pascal = (value: number) => value.toLocaleString('tr-TR', { maximumFractionDigits: 0 });
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      'ρ_m = 13.600 kg/m³ (cıva), ρ = 1000 kg/m³ (su), h = 0,150 m, g = 9,81 m/s².',
      '1, vananın önündeki deliktir. Oradan alçaktaki cıva yüzeyine in, dirsekten geç, öbür cıva yüzeyine çık: suda h kadar fazladan inilir, cıvada h kadar çıkılır. Geri kalan su sütunları iki yanda birbirini götürür.',
      `(13.600 − 1000) kg/m³ × 9,81 m/s² × 0,150 m = ${pascal(right)} Pa ≈ ${comma(right / 1000, 1)} kPa.`,
      `13.600 kg/m³ × 9,81 m/s² × 0,150 m = ${pascal(wrong)} Pa ≈ ${comma(wrong / 1000, 1)} kPa bulurdun: %${comma((wrong / right - 1) * 100, 0)} fazla.`,
    ]);
    expect([pascal(right), pascal(wrong)]).toEqual(['18.541', '20.012']);
    expect(worked.steps.map((step) => step.latex)).toEqual([undefined, 'p_1 + \\rho g h - \\rho_m g h = p_2', '\\Delta p = (\\rho_m - \\rho)\\, g\\, h', undefined]);

    const { faded } = worked;
    expect(faded.given).toEqual({ p: 0.6, fluid: 'oil', tilt: 20 });
    const given = faded.given as unknown as State;
    expect(squash(faded.prompt)).toBe(
      `Bir havalandırma kanalının basıncı, içinde manometre yağı (ρ_m = 800 kg/m³) olan eğik bir manometreyle ölçülüyor. Açık kol yatayla 20° yapıyor. Soldaki yüzeyin düzeyinden sağdaki yüzeye, kol boyunca ${comma(heightOf(given) / Math.sin(20 * RAD), 0)} mm okunuyor. Yüzeylerin düşey farkını ve kanaldaki gösterge basıncını bul.`,
    );
    const solved = solve(faded.given);
    // Soruda yazan 224 mm'den giden öğrenci: h = 224·sin 20°, p = 800·9,81·h
    const [h, p] = [224 * Math.sin(20 * RAD), (800 * G * 0.224 * Math.sin(20 * RAD)) / 1000];
    expect([comma(h, 1), comma(p, 2)]).toEqual(['76,6', '0,60']);
    for (const [id, expected] of [['h', h], ['p', p]] as const) {
      const field = faded.fields.find((entry) => entry.id === id)!;
      expect(solved[field.quantity!] as number, id).toBeGreaterThan(0);
      expect(isWithinTolerance(expected, solved[field.quantity!] as number, field.tolerance), id).toBe(true);
    }
    expect(faded.fields.map(({ hint }) => squash(hint))).toEqual(["Eğik kol bir dik üçgenin hipotenüsüdür; düşey kenar 20°'lik açının karşısındadır.", "p = ρ_m·g·h. h'yi metre yaz; paskalı 1000'e bölünce kPa olur."]);
  });

  it('Derinleş’teki sayılar ve hükümler elle hesapla tutar; sayfaya bağlanan sayfa kapıyı cevaplamaz', () => {
    const { assumptions, breaks, applications } = concept.data;
    expect(assumptions.map(squash)).toEqual([
      'Sıvı durgundur ve yoğunluğu sabittir',
      'Bütün basınçlar gösterge basıncıdır; sağ kol havaya açıktır',
      `Gazın kendi sütunu ihmal edilir: 400 mm havanın basıncı yaklaşık ${comma(1.2 * G * 0.4, 0)} Pa'dır`,
      'İki kolun kesiti eştir; yüzey gerilimi ihmal edilir',
      "Simülasyonda iki kolun boyu da kollardaki sıvının toplam boyu da 400 mm'dir; borunun kalınlığı, dirsek ve dalgıç ölçekli değildir",
    ]);
    const why = Object.fromEntries(breaks.map((entry) => [squash(entry.condition), squash(entry.why)]));
    const limit = (tilt: number) => (1000 * G * 0.4 * Math.sin(tilt * RAD)) / 1000;
    expect(why['Sıvı kolda kalmıyorsa']).toBe(`Kolun boyu ölçülebilecek en büyük basıncı sınırlar. Simülasyondaki 400 mm'lik dik kol suyla en çok ${comma(limit(90), 1)} kPa ölçer, 30°'ye yatırılınca bunun yarısını; fazlasında sıvı taşar.`);
    expect(limit(30) / limit(90)).toBeCloseTo(0.5, 12);
    expect([solve({ p: 1.9, tilt: 30 }).spills, solve({ p: 2, tilt: 30 }).spills]).toEqual([false, true]);
    expect(why['Boru birkaç milimetreden inceyse']).toBe('Yüzey gerilimi dar borudaki suyu yükseltir, cıvayı alçaltır. İki kol aynı kalınlıktaysa etki iki yanda eşittir ve farka girmez; kalınlıkları farklıysa girer.');
    expect(why['Üstteki akışkan akıyorsa']).toBe('Manometre, bağlandığı deliğin ağzındaki basıncı okur. Çepere açılan delikte bu statik basınçtır; ağzı akışa dönük tüpte ise durma basıncıdır.');

    expect(applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['tansiyon', 'genuine', undefined, undefined],
      ['filtre', 'genuine', undefined, undefined],
      ['egik-kol', 'genuine', 'kanal', undefined],
      ['pipet', 'genuine', 'emis', undefined],
      ['kombi', 'partial', undefined, undefined],
    ]);
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    // 1 mmHg = 133,322 Pa; aynı basınç metre su olarak
    const blood = 120 * 133.322;
    expect(card('tansiyon')).toContain(`120 mmHg, ${comma(blood / 1000, 1)} kPa eder; su kullanılsaydı sütun ${comma(blood / (1000 * G), 1)} m olurdu.`);
    expect(card('filtre')).toBe("Klima santralinde hava filtresinin önü ve arkası bir manometreye bağlanır. Filtre kirlendikçe yüzeylerin farkı büyür; imalatçının verdiği sınıra gelince filtre değişir. Fark çoğunlukla 1 kPa'nın altındadır, sütun bu yüzden cıva değil su ya da yağdır.");
    expect(card('egik-kol')).toContain(`10°'ye yatan kolda düşey fark kol boyunca ${comma(1 / Math.sin(10 * RAD), 1)} kat uzun görünür. Bedeli: aynı boydaki kol daha küçük basınçta taşar.`);
    expect(card('pipet')).toBe(`Suyu pipete ağız çekmez, bardağın yüzeyine bastıran hava iter. Ağızdaki basınç havanınkinden 1 kPa düşükse su, bardaktaki yüzeyin ${comma(heightOf({ p: 1, fluid: 'water', tilt: 90 }), 0)} mm üstüne çıkar.`);
    expect(card('kombi')).toBe('Günlük dilde ona da manometre denir ve okuduğu yine gösterge basıncıdır. Ama içinde sıvı sütunu yoktur: kıvrık, ince bir metal boru (Bourdon borusu) basınçla açılır ve ibreyi çevirir.');

    expect(concept.misconceptions.map((entry) => squash(entry.data.title))).toEqual(['Hesaba yalnızca manometre sıvısı girer', 'Geniş kolda sıvı çoktur, fark değişir', 'Yüzeyi alçak olan yanda basınç da küçüktür']);
    // Kapının yanılgı kartı tam metniyle: sayfanın ana kuralı burada da doğru yönde yazar, kapının cevabı yazmaz.
    expect(cardText('low-surface-low-pressure')).toBe(
      [
        'Yüzeyi alçak olan yanda basınç da küçüktür',
        'Manometrede sıvı bir yanda alçalmışsa o yanda basınç azdır; öbür yandaki yüksek sütun, basıncın orada büyük olduğunu gösterir.',
        'Basıncı yüzeyin yüksekliği tek başına söylemez. İki yüzeyi karşılaştırmak için önce iki kolda aynı düzeyi seçmek gerekir: orada basınç eşittir. Sonra o düzeyin üstünde her kolda ne durduğuna bakılır.',
        'Uçlardaki basınçları yüzeylerin yerinden tahmin etme, borunun içinde yürüyerek hesapla: inerken ρgh ekle, çıkarken çıkar.',
      ].join(' '),
    );
    expect(cardText('only-manometer-liquid-counts')).toContain('İki uç aynı yükseklikteyse Δp = (ρ_m − ρ)gh. Cıvanın üstünde su varken onu unutan, basınç farkını %8 fazla bulur.');
    expect(cardText('wider-arm-changes-reading')).toContain('Geniş kolda yüzey az, dar kolda çok oynar; aralarındaki düşey fark aynıdır.');
    // Bu sayfaya gövdesinden bağlanan her sayfada, bağı taşıyan cümle kapının sorusunu cevaplamaz.
    const incoming = CONCEPTS.flatMap(({ body: text, links }) =>
      links.filter(({ href }) => href === concept.url).map((link) => sentencesOf(text).find((sentence) => sentence.includes(link.text))!),
    );
    expect(incoming.length).toBeGreaterThan(0);
    for (const sentence of incoming) expect(sentence).not.toMatch(/alçak|aşağı|yukarı|daha (?:yüksek|düşük)|gaz/iu);
    // Atmosferin altını bu sayfanın açık kollu manometresi ölçer ("Emişteki tank"); bağ veren sayfa kapalısını istemez.
    const vacuum = CONCEPTS.filter(({ links }) => links.some(({ href }) => href === concept.url)).flatMap(({ data }) => data.breaks.filter(({ condition }) => /vakum/iu.test(condition)).map((entry) => squash(entry.why))).join(' ');
    expect(vacuum).toContain('böyle bir basıncı U borulu manometre ölçer.');
    expect(vacuum).not.toMatch(/kapalı bir manometre/iu);
  });
});
