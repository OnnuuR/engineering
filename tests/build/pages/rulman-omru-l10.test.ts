import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/bearinglife/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Rulman Ömrü sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, formüller, quiz, tekrar
 * kartları, çözümlü örnek ve gerçek dünya kartlarının sayıları. Beklenen değerler burada elle yazılmış formüllerden
 * gelir. Bütün sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.machine-design.rolling-bearings.l10-life');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d%])/u).filter(Boolean);

type Id = 'load' | 'speed' | 'elapsed';
type State = Record<Id, number>;
type Quantities = Record<Id | 'rating' | 'ratio' | 'life' | 'lifeHours' | 'turned' | 'failed' | 'running', number>;
const solve = (params: SimParams | State) => sim.solve({ ...params }) as unknown as Quantities;
/** Hesabın elle yazılmış karşılığı: C = 30 kN, ömür milyon devir ve saat, 100 rulmanda beklenen yorulmuş sayısı */
const lifeOf = (load: number) => (30 * 30 * 30) / (load * load * load);
const hoursOf = (load: number, speed: number) => (lifeOf(load) * 1e6) / (60 * speed);
const failedOf = ({ load, speed, elapsed }: State) => Math.round(100 - 100 * 0.9 ** ((elapsed / hoursOf(load, speed)) ** 1.5));

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: Id): number[] => (controls.includes(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
/** Cümle taramasında sürenin başı, ilk adımı, görevin eşiği, açılışı ve sonu */
const TIMES = controls.includes('elapsed') ? [0, 500, 3000, 20_000, 30_000] : [defaults.elapsed];
const states: State[] = grid('load').flatMap((load) => grid('speed').flatMap((speed) => TIMES.map((elapsed) => ({ load, speed, elapsed }))));
const near = (a: number, b: number, tolerance = 1e-9) => Math.abs(a / b - 1) < tolerance;

type Challenge = (typeof config.challenges)[number];
const [slowTask, lightTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const cardText = (id: string) => stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map(({ text }) => squash(text)).join(' ');

describe('Rulman Ömrü: L₁₀', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: yük iki katına çıkınca ömür sekizde birine iner', () => {
    expect([defaults, shown]).toEqual([{ load: 2.5, speed: 1440, elapsed: 20_000 }, { load: 5, speed: 1440, elapsed: 20_000 }]);
    expect(squash(concept.data.predict.prompt)).toBe('Bilyalı bir rulmanın taşıdığı yük iki katına çıkarılıyor. Devir sayısı ve yağlaması aynı kalıyor. Katalogdan hesaplanan ömrü ne olur?');
    const [before, after] = [solve(defaults), solve(shown)];
    expect(after.load / before.load).toBe(2);
    expect([before.life, before.lifeHours, after.life, after.lifeHours]).toEqual([1728, 20_000, 216, 2500]);
    const share = after.life / before.life;
    expect(share).toBe(1 / (2 * 2 * 2));
    expect(after.lifeHours / before.lifeHours).toBe(share);
    const { options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([['yari', 'Yarısına iner'], ['dortte', 'Dörtte birine iner'], ['sekizde', 'Sekizde birine iner'], ['ayni', 'Değişmez']]);
    const answers: Record<string, number> = { yari: 1 / 2, dortte: 1 / 4, sekizde: 1 / 8, ayni: 1 };
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(Object.keys(answers).filter((id) => answers[id] === share));
    // Ters orantı ve "C sınırdır" yanılgısı kendi seçeneklerindedir.
    expect(options.filter((option) => option.misconception).map(({ id, misconception }) => [id, misconception!.id])).toEqual([['yari', 'double-load-halves-life'], ['ayni', 'below-rating-lasts-forever']]);
    const scene = `Sahnede L₁₀ ömrü ${before.lifeHours / 1000} bin saat yerine ${after.lifeHours} saat olur.`;
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      yari: `Ömür yükle değil, yükün küpüyle ters orantılıdır: 2³ = 8. ${scene}`,
      dortte: `Ömür yükün karesiyle değil, küpüyle ters orantılıdır: 2³ = 8. ${scene}`,
      sekizde: `Bilyalı rulmanda ömür yükün küpüyle ters orantılıdır: 2³ = 8. ${scene}`,
      ayni: `Yük büyüyünce bilyenin yuvaya değdiği yerde gerilme artar, yorulma öne gelir. Ömür yükün küpüyle ters orantılıdır: 2³ = 8. ${scene}`,
    });
  });

  it('kilitli kapının altındaki metin kapının cevabını vermez', () => {
    const answer = /sekiz|dörtte|yarısına|2³|yük\S* (?:iki|2) kat/iu;
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((formula) => !formula.depth).map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(answer);
    // Ömür ve yorulmuş sayısı canlı yazılmaz: kilitliyken gövde gösteri sonunu gösterir.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['load', 'speed']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const id of gated) expect(cardText(id)).not.toMatch(/sekiz|dörtte|2³/iu);
    // Kontrollerin ve düğmelerin metni kilitliyken de okunur: iki yükün ömrü yan yana yazılmaz.
    for (const param of sim.params) expect(param.hint ?? '').not.toMatch(/ömür|ömrü|küp/iu);
    for (const preset of config.presets) expect(`${preset.label} ${preset.description}`).not.toMatch(/sekiz|dörtte|\d\ssaat|milyon/iu);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(81 * 21 * TIMES.length);
    type Check = (s: State, q: Quantities) => boolean;
    /** Tanım, soru ya da modelin hesaplamadığı mekanizma */
    const always: Check = () => true;
    /** Dağılım geniştir: aynı koşulda %2'si ile %90'ı yorulmuşken geçen sürelerin oranı ondan büyüktür. */
    const spread: Check = () => (Math.log(0.1) / Math.log(0.98)) ** (1 / 1.5) > 10;
    /** Yükü ve hızı aynı olan bütün rulmanlara hesap tek bir ömür verir; geçen süre onu değiştirmez. */
    const oneLife: Check = (s, q) => near(q.lifeHours, hoursOf(s.load, s.speed)) && solve({ ...s, elapsed: 0 }).lifeHours === q.lifeHours;
    const gate: Check = () => near(solve(shown).life * 8, solve(defaults).life) && solve(shown).lifeHours === 2500 && solve(defaults).lifeHours === 20_000;
    /** L₁₀ anında, yük ve hız ne olursa olsun, 100 rulmandan 10'u yorulmuş, 90'ı sağlamdır. */
    const tenth: Check = (s, q) => {
      const at = solve({ ...s, elapsed: q.lifeHours });
      return at.failed === 10 && at.running === 90;
    };
    const expected: Check = (s, q) => q.failed === failedOf(s) && q.running === 100 - q.failed;
    const rating: Check = (s, q) => q.rating === 30 && solve({ ...s, load: q.rating }).life === 1;
    const cube: Check = (s, q) => near(q.life, q.ratio * q.ratio * q.ratio) && near(q.life, lifeOf(s.load)) && solve({ ...s, load: s.load * 0.99 }).life > q.life;
    const notLimit: Check = (s, q) => s.load < q.rating && Number.isFinite(q.life) && q.life > 1;
    /** Aynı devri yarı sürede atan iki kat hızlı rulmanlardan da aynı sayıda yorulur. */
    const revolutions: Check = (s, q) => solve({ ...s, speed: 2 * s.speed, elapsed: s.elapsed / 2 }).failed === q.failed;
    const convert: Check = (s, q) => near(q.turned * 1e6 + 1, s.elapsed * 60 * s.speed + 1) && near(q.lifeHours, hoursOf(s.load, s.speed));
    const faster: Check = (s, q) => {
      const next = solve({ ...s, speed: s.speed + 120 });
      return next.life === q.life && next.lifeHours < q.lifeHours;
    };
    const fifth: Check = (s, q) => Math.abs(solve({ ...s, load: s.load * 0.8 }).life / q.life - 2) < 0.05;
    const behindFlag: Check = (s, q) => s.elapsed > q.lifeHours || q.failed <= 10;
    const bitLess: Check = () => {
      const at = (load: number) => holds({ load, speed: 1440, elapsed: 20_000 }, lightTask);
      return !at(2.5) && !at(2.4) && at(2.3) && at(2);
    };
    const eight: Check = () => Math.round((1 - 2.3 / 2.5) * 100) === 8 && Math.round((lifeOf(2.3) / lifeOf(2.5) - 1) * 100) === 28;
    const table: ReadonlyArray<[string, Check]> = [
      ['Aynı gün, aynı işe yüz eş rulman takıldı.', always],
      ['Biri bir yılda bitti, öbürü on yıldır dönüyor.', spread],
      ['Hesap hepsine tek bir ömür vermişti.', oneLife],
      ['O sayı neyi söyler?', always],
      ['Bilyalı bir rulmanın taşıdığı yük iki katına çıkarılıyor.', always],
      ['Devir sayısı ve yağlaması aynı kalıyor.', always],
      ['Katalogdan hesaplanan ömrü ne olur?', always],
      ['Ömür yükle değil, yükün küpüyle ters orantılıdır: 2³ = 8.', gate],
      ['Ömür yükün karesiyle değil, küpüyle ters orantılıdır: 2³ = 8.', gate],
      ['Bilyalı rulmanda ömür yükün küpüyle ters orantılıdır: 2³ = 8.', gate],
      ['Yük büyüyünce bilyenin yuvaya değdiği yerde gerilme artar, yorulma öne gelir.', cube],
      ['Ömür yükün küpüyle ters orantılıdır: 2³ = 8.', gate],
      ['Sahnede L₁₀ ömrü 20 bin saat yerine 2500 saat olur.', gate],
      ['Dönen rulmanda bilyeler, bilezikteki yuvanın aynı noktasından defalarca geçer.', always],
      ['Yük sabitken bile o noktanın gerilmesi artıp azalır: bir çatlak büyür, sonunda yuvadan pul kopar.', always],
      ['Buna yuvarlanma yorulması denir.', always],
      ['Eş rulmanlar aynı yükte ve hızda bile aynı anda yorulmaz.', spread],
      ["L₁₀ ömrü bu yüzden bir bitiş tarihi değildir: 100 rulmandan 10'unun yorulmuş olmasının beklendiği andır.", tenth],
      ["%90'ı ona ulaşır ya da onu geçer.", tenth],
      ['Pano beklenen sayıyı gösterir; gerçek 100 rulmanda sayı biraz oynar.', expected],
      ['Katalog her rulmana bir dinamik yük sayısı (C) yazar: L₁₀ ömrünü tam 1 milyon devir yapan yük.', rating],
      ["Yük (P, şu an {load}) C'nin altına indikçe bilyalı rulmanın ömrü C/P oranının küpüyle uzar.", cube],
      ['C bir sınır değildir: ondan küçük yük de yorar, yalnızca daha geç.', notLimit],
      ['Ömür devirle sayılır, çünkü çatlağı süre değil, bilyelerin geçiş sayısı büyütür.', revolutions],
      ['Saate sonra çevrilir: devir sayısı n ise (şu an {speed}) rulman saatte 60·n devir yapar.', convert],
      ['Yük aynıyken hız artınca ömür devir olarak değişmez, saat olarak kısalır.', faster],
      ['Milyon devir olarak.', rating],
      ['Bilyalı rulman, değişmeyen yük, temiz ve iyi yağlanan yuva içindir.', always],
      ['n dakikadaki devir sayısıdır.', convert],
      ['Sondaki h, ömrün saat olarak yazıldığını söyler.', convert],
      ["L₁₀ bir bitiş tarihi değildir: 100 eş rulmandan 10'unun yorulmuş olmasının beklendiği andır.", tenth],
      ['Bilyalı rulmanda ömür yükün küpüyle ters orantılıdır: yükü beşte bir azaltmak ömrü yaklaşık iki katına çıkarır.', fifth],
      ['Ömür devirle sayılır: yük aynıyken hız artınca ömür devir olarak değişmez, saat olarak kısalır.', faster],
      ['L₁₀ ömrünü yeni dolduran bir rulmana neden "bozuldu" denmez?', tenth],
      ['Kendi kelimelerinle yaz.', always],
      ['Yük en az 5 kN, geçen süre en az 3000 saat iken en çok 10 rulman yorulmuş olsun.', always],
      ['P≥5; t≥3000; yorulmuş≤10', always],
      ['İmleç L₁₀ bayrağını geçmesin.', behindFlag],
      ['Yükü azaltamazsın; bayrağı sağa itmek için devir sayısını düşür.', faster],
      ['Yavaş dönen rulman aynı devri daha uzun sürede atar: bayrak sağa kayar.', faster],
      ['Devir sayısı en az 1440 d/dk iken L₁₀ ömrünü en az 25.000 saat yap.', always],
      ['n≥1440; L₁₀≥25.000 saat', always],
      ["Devir sayısını 1440 d/dk'dan yukarı çıkarma, yükü azalt.", faster],
      ["Ömür yükün küpüyle değişir: açılıştaki 2,5 kN'un biraz altı yeter.", bitLess],
      ["Yükü 2,5 kN'dan 2,3 kN'a indirmek yüzde 8'lik bir azalmadır; ömrü yüzde 28 uzatır.", eight],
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

  it('görevler: açılıştan ve gösteri sonundan tamamlayan değerler; koşul tablonun yazdığıyla aynı', () => {
    const at = (start: State, patch: SimParams) => sim.normalize(patch, { ...start });
    // 1. görev gösteri sonundan iki kontrol ister: ne yalnızca süre ne yalnızca devir sayısı yeter.
    for (const id of ['elapsed', 'speed', 'load'] as const) for (const start of [defaults, shown]) expect(grid(id).filter((value) => holds(at(start, { [id]: value }), slowTask)), id).toEqual([]);
    const speedsAt = (elapsed: number) => grid('speed').filter((speed) => holds(at(shown, { speed, elapsed }), slowTask));
    expect([3000, 4000, 5000, 6000, 6500].map(speedsAt)).toEqual([[600, 720, 840, 960, 1080, 1200], [600, 720, 840], [600, 720], [600], []]);
    expect(speedsAt(2500)).toEqual([]);
    // 2. görev ikisinden de yalnızca yükle tamamlanır.
    for (const start of [defaults, shown]) {
      expect(grid('load').filter((load) => holds(at(start, { load }), lightTask))).toEqual([2, 2.1, 2.2, 2.3]);
      for (const id of ['speed', 'elapsed'] as const) expect(grid(id).filter((value) => holds(at(start, { [id]: value }), lightTask)), id).toEqual([]);
    }
    const mismatched: string[] = [];
    for (const state of states) {
      const cells = Object.fromEntries(readoutRows(solve(state) as unknown as ReturnType<typeof sim.solve>, false).map((row) => [row.id, Number(row.value.replace(/[^\d,]/gu, '').replace(',', '.'))]));
      if (holds(state, slowTask) !== (state.load >= 5 && state.elapsed >= 3000 && cells.failed! <= 10)) mismatched.push(`yavaşlat ${JSON.stringify(state)}`);
      if (holds(state, lightTask) !== (state.speed >= 1440 && cells.lifeHours! >= 25_000)) mismatched.push(`hafiflet ${JSON.stringify(state)}`);
    }
    expect(mismatched).toEqual([]);
  });

  it('hazır ayarlar: üçü de L₁₀ anıdır, 10 rulman yorulmuştur; sayılar elle, hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['hafif', 'L₁₀ anı, hafif yük', { load: 2.5, speed: 1440, elapsed: 20_000 }],
      ['agir', 'L₁₀ anı, ağır yük', { load: 5, speed: 1440, elapsed: 2500 }],
      ['hizli', 'L₁₀ anı, iki kat hız', { load: 2.5, speed: 2880, elapsed: 10_000 }],
    ]);
    for (const { id, values } of config.presets) {
      const state = values as unknown as State;
      const q = solve(state);
      expect(q.lifeHours, id).toBeCloseTo(state.elapsed, 6);
      expect(hoursOf(state.load, state.speed), id).toBeCloseTo(state.elapsed, 6);
      expect([q.failed, failedOf(state)], id).toEqual([10, 10]);
      // Üç parametreyi de verir: başlangıç durumu sonucu değiştirmez. Yük C'nin yarısını aşmaz.
      expect(Object.keys(values).sort()).toEqual(['elapsed', 'load', 'speed']);
      expect(state.load).toBeLessThanOrEqual(30 / 2);
      for (const challenge of config.challenges) expect(holds(values, challenge), `${id} ${challenge.id}`).toBe(false);
    }
    const [light, , fast] = config.presets.map(({ values }) => solve(values)) as [Quantities, Quantities, Quantities];
    expect([fast.life === light.life, fast.lifeHours / light.lifeHours]).toEqual([true, 0.5]);
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      "Yük 2,5 kN: imleç bayrağın tam altında, 100 rulmandan 10'u yorulmuş.",
      'Yük 5 kN: bayrak da imleç de çok daha solda. Yorulmuş rulman yine 10.',
      'Devir sayısı 2880 d/dk: ömür devir olarak hafif yüktekiyle aynı, saat olarak yarısı. Yorulmuş rulman yine 10.',
    ]);
  });

  it('formüller ve türetim tam metniyle; modelle aynı sayıyı verir', () => {
    const hours = '\\frac{10^6\\,L_{10}}{60\\,n}';
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['omur', 'L_{10} = \\left(\\frac{C}{P}\\right)^{3}', false],
      ['saat', `L_{10\\mathrm{h}} = ${hours}`, false],
      ['saglam', 'R = 0{,}9^{\\,(t/L_{10\\mathrm{h}})^{1{,}5}}', true],
      ['esdeger', 'P = X\\,F_{\\mathrm{r}} + Y\\,F_{\\mathrm{a}}', true],
    ]);
    // Dört formülden üçü, gösteri sonunda: (30/5)³ = 216, 10⁶ · 216/(60 · 1440) = 2500, 0,9^(8^1,5) = 0,092.
    const q = solve(shown);
    expect([(30 / 5) ** 3, (1e6 * 216) / (60 * 1440)]).toEqual([q.life, q.lifeHours]);
    expect(100 - Math.round(100 * 0.9 ** ((20_000 / 2500) ** 1.5))).toBe(q.failed);
    expect(concept.data.derivation.map(({ title, latex }) => [title, latex])).toEqual([
      ["C'nin tanımı", 'P = C \\;\\Rightarrow\\; L_{10} = 1'],
      ['Deneyin söylediği', 'L_{10}\\,P^{3} = \\text{sabit}'],
      ['Sabiti bul', 'L_{10}\\,P^{3} = 1 \\cdot C^{3}'],
      ['Devirden saate', `L_{10\\mathrm{h}} = ${hours}`],
      ['Ömrü iki katına çıkaran yük', `P_2 = \\frac{P_1}{\\sqrt[3]{2}} \\approx ${comma(1 / Math.cbrt(2), 3).replace(',', '{,}')}\\,P_1`],
      ['Başka bir güvenilirlik', `0{,}99 = 0{,}9^{\\,k^{1{,}5}} \\;\\Rightarrow\\; k \\approx ${comma((Math.log(0.99) / Math.log(0.9)) ** (1 / 1.5), 2).replace(',', '{,}')}`],
    ]);
    for (const { load, speed } of [defaults, shown, { load: 9.9, speed: 600 }]) {
      const solved = solve({ load, speed });
      expect(solved.life * load ** 3).toBeCloseTo(30 ** 3, 6);
    }
    expect(concept.data.derivation.map((step) => squash(step.text))).toEqual([
      'Dinamik yük sayısı C, L₁₀ ömrünü tam 1 milyon devir yapan yüktür.',
      'Aynı bilyalı rulman farklı yüklerle denenir: ömür, yükün küpüyle ters orantılı çıkar.',
      "Sabit, P = C durumundan bulunur. İki yan P'nin küpüne bölününce ana formül çıkar.",
      'Rulman saatte 60·n devir yapar. Ömürdeki bütün devirler buna bölünür.',
      `Oranın küpü 2 olsun istenir. Yükü yaklaşık yüzde ${Math.round((1 - 1 / Math.cbrt(2)) * 100)} azaltmak yeter.`,
      "Rulmanların %90'ı değil %99'u sağlam varsın istenirse hesaba L₁₀'un k katı girer. Sayı, kabul edilen eğime bağlıdır.",
    ]);
    expect(concept.data.formulas.filter((formula) => formula.depth).map((formula) => squash(formula.note!))).toEqual([
      'R, t saat sonra hâlâ sağlam olması beklenen paydır (güvenilirlik). 1,5 bu sayfanın kabul ettiği dağılım eğimidir.',
      "Mile dik (radyal) ve mil boyunca (eksenel) kuvvet birlikte biniyorsa ikisi tek bir P'ye çevrilir. X ile Y katalogdan okunur.",
    ]);
    // Varsayımlar sabit tutulanı ve eğim kabulünü söyler: L₁₀ dışındaki sayılar eğimle değişir, L₁₀ anındaki 10 değişmez.
    const assumed = concept.data.assumptions.map(squash).join(' ');
    expect(assumed).toContain("C = 30 kN örnek bir değerdir ve yük C'nin yarısını aşmaz");
    expect(assumed).toContain('Dağılım Weibull, eğimi 1,5 kabul edildi: L₁₀ anındaki 10 rulman bu kabule bağlı değildir, öbür sayılar bağlıdır');
    const failed = (lives: number, slope: number) => Math.round(100 - 100 * 0.9 ** (lives ** slope));
    expect([failed(1, 1.5), failed(1, 10 / 9), failed(8, 1.5), failed(8, 10 / 9)]).toEqual([10, 10, 91, 65]);
  });

  it('tekrar kartları tam metniyle', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Rulmanın L₁₀ ömrü neyi söyler?', "Aynı yükte ve hızda dönen eş rulmanların onda birinin yorulmuş olmasının beklendiği ömrü. %90'ı ona ulaşır ya da onu geçer."],
      ['Rulmanın dinamik yük sayısı C nedir?', 'L₁₀ ömrünü tam 1 milyon devir yapan yük. Taşınabilecek en büyük yük değildir.'],
      ['Bilyalı rulmanda L₁₀ ömrü yükten nasıl bulunur, saate nasıl çevrilir?', "L₁₀ = (C/P)³, milyon devir olarak. Saat için ömürdeki bütün devirler 60·n'ye bölünür; n dakikadaki devir sayısıdır."],
      ['Rulmanın yükü aynı kalıp devir sayısı artarsa ömrü nasıl değişir?', 'Devir olarak değişmez. O kadar devri daha kısa sürede atar: saat olarak kısalır.'],
    ]);
  });

  it('quiz: doğru seçenekler elle hesapla; yerleri farklı, uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [share, pair, tenthLoad] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(quiz.map((item) => item.correct)).toEqual(['a', 'c', 'b']);

    expect(share.ask).toBe('Aynı yükte, aynı hızda dönen 200 eş rulmanın L₁₀ ömrü 30 bin saat. Bu süre dolunca kaçının yorulmuş olması beklenir?');
    const tired = (200 * 10) / 100;
    // Çeldiriciler: L₁₀'u ortanca ömür sanan ve bitiş tarihi sanan.
    expect(share.labels).toEqual([`${tired}'sinin`, `${200 / 2}'ünün`, "200'ünün"]);
    expect(share.right).toBe(`${tired}'sinin`);
    expect(share.why).toBe(`L₁₀ anında onda birinin yorulmuş olması beklenir: 200 rulmanda ${tired}. Öbür ${200 - tired}'inin hâlâ sağlam olması beklenir.`);

    expect(pair.ask).toBe("Bir mili iki eş bilyalı rulman taşıyor: A'nın yükü B'ninkinin 3 katı. B'nin L₁₀ ömrü A'nınkinin kaç katıdır?");
    // Eş rulman: C sadeleşir; ömürlerin oranı yüklerin oranının küpüdür. Çeldiriciler ters orantı ve kare.
    const times = lifeOf(2) / lifeOf(6);
    expect(pair.labels).toEqual(['3 katı', `${3 * 3} katı`, `${Math.round(times)} katı`]);
    expect(times).toBeCloseTo(27, 9);
    expect(pair.right).toBe('27 katı');
    expect(pair.why).toBe("Ömürlerin oranı, yüklerin oranının küpüdür: 3³ = 27. Tasarımı A belirler.");

    expect(tenthLoad.ask).toBe("Bir bilyalı rulmana C'sinin onda biri kadar yük biniyor. L₁₀ ömrü nedir?");
    expect(tenthLoad.labels).toEqual(['Sınırsız', '1000 milyon devir', '10 milyon devir']);
    expect(tenthLoad.right).toBe(`${Math.round(solve({ load: 3 }).life)} milyon devir`);
    expect(tenthLoad.why).toBe('C bir sınır değil, 1 milyon devirlik ömrün yüküdür. C/P = 10 ise ömür 10³ = 1000 milyon devirdir: uzun, ama sonlu.');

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
    expect(squash(worked.intro)).toBe('Bir vantilatörün bilyalı rulmanında C = 35 kN, yük P = 7 kN; mil 1000 d/dk ile dönüyor. L₁₀ ömrü kaç saattir? Makineden 4000 saat istenirse bu rulman yeter mi?');
    const [ratio, perHour] = [35 / 7, 60 * 1000];
    const life = ratio * ratio * ratio;
    const needed = (4000 * perHour) / 1e6;
    const root = Math.cbrt(needed);
    expect(life).toBeLessThan(needed);
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `C/P = 35 kN / 7 kN = ${ratio}`,
      `${ratio} × ${ratio} × ${ratio} = ${life}: ${life} milyon devir.`,
      `Saatte 60 × 1000 = ${perHour / 1000} bin devir. ${life} milyon / ${perHour / 1000} bin = ${Math.round((life * 1e6) / perHour)} saat.`,
      `4000 × ${perHour / 1000} bin = ${needed} milyon devir. Bu rulman ${life} milyonda kalır, yetmez.`,
      `${needed}'ın küpkökü ${comma(root, 2)}'dir: 7 kN × ${comma(root, 2)} = ${comma(7 * root, 1)} kN. Katalogdan C'si en az bu kadar olan rulman seçilir.`,
    ]);
    expect(worked.steps.map((step) => step.latex)).toEqual([undefined, concept.data.formulas[0]!.latex, concept.data.formulas[1]!.latex, undefined, 'C = P\\,\\sqrt[3]{L_{10}}']);
    const { faded } = worked;
    expect(squash(faded.prompt)).toBe('C = 30 kN olan bilyalı bir rulmana 4 kN yük biniyor; mil 750 d/dk ile dönüyor. L₁₀ ömrünü önce devir, sonra saat olarak bul.');
    expect(faded.given).toEqual({ load: 4, speed: 750, elapsed: 0 });
    // 7,5³ = 421,875 milyon devir; saatte 45 bin devirle 9375 saat. İkisi de artıdır: ondalık tuş takımında eksi yoktur.
    expect(faded.fields.map((field) => [field.id, field.unit, field.quantity])).toEqual([['devir', 'milyon devir', 'life'], ['saat', 'saat', 'lifeHours']]);
    expect(faded.fields.map((field) => solve(faded.given)[field.quantity as keyof Quantities])).toEqual([7.5 * 7.5 * 7.5, (421.875 * 1e6) / (60 * 750)]);
    expect((421.875 * 1e6) / (60 * 750)).toBe(9375);
    expect(faded.fields.map((field) => squash(field.hint))).toEqual(['C/P oranını bul, küpünü al.', 'Milyonu devre çevir. Saatte 60 × 750 devir var: ona böl.']);
  });

  it('gerçek dünya kartlarının, sınırların ve yanılgı kartlarının sayıları elle hesapla tutar', () => {
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    const year = 365 * 24;
    expect(card('motor')).toContain(`Bir yılda ${year} saat vardır: durmadan dönen makinede 20 bin saat yaklaşık ${comma(20_000 / year, 1)} yıl, her gün 8 saat çalışanda yaklaşık ${Math.round(20_000 / (365 * 8))} yıldır.`);
    const perKilometre = 1000 / 2;
    expect(card('tekerlek')).toContain(`Çevresi 2 m olan tekerlek kilometrede ${perKilometre} devir yapar: 100 milyon devir ${100e6 / perKilometre / 1000} bin kilometre eder, araba hızlı da gitse yavaş da.`);
    expect(card('bant')).toContain(`Birbirinden bağımsız yorulurlarsa o ana onunun birden sağlam varma olasılığı 0,9'un onuncu kuvvetidir: yaklaşık yüzde ${Math.round(100 * 0.9 ** 10)}.`);
    expect(concept.data.applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([
      ['motor', 'genuine', 'hafif'],
      ['tekerlek', 'partial', undefined],
      ['bant', 'genuine', undefined],
      ['kaykay', 'misattributed', undefined],
    ]);
    expect(config.challenges.map((challenge) => [challenge.id, challenge.unlocks])).toEqual([['yavaslat', 'tekerlek'], ['hafiflet', 'motor']]);
    const breaks = Object.fromEntries(concept.data.breaks.map(({ condition, why }) => [squash(condition), squash(why)]));
    expect(breaks['Rulman makaralı']).toContain(`üs 3 yerine 10/3 olur. C/P = 5 iken L₁₀ ${5 ** 3} değil, yaklaşık ${Math.round(5 ** (10 / 3))} milyon devirdir.`);
    // Yarı devirde 2, yarı devirde 6 kN: küplerle bulunan tek yük düz ortalamadan büyüktür, düz ortalama ömrü uzun gösterir.
    expect(breaks['Yük zamanla değişiyor']).toContain('Yüklerin düz ortalaması ömrü olduğundan uzun gösterir.');
    expect(lifeOf((2 + 6) / 2)).toBeGreaterThan(lifeOf(Math.cbrt((2 ** 3 + 6 ** 3) / 2)));

    // Ortalama ile ortanca, L₁₀'un katı olarak; iki eğimle de birkaç kattır. Γ(5/3) = 0,9027, Γ(1,9) = 0,9618.
    const median = (slope: number) => (Math.log(0.5) / Math.log(0.9)) ** (1 / slope);
    const mean = (slope: number, gamma: number) => gamma / (-Math.log(0.9)) ** (1 / slope);
    expect([median(1.5), mean(1.5, 0.9027), median(10 / 9), mean(10 / 9, 0.9618)].map((value) => comma(value, 1))).toEqual(['3,5', '4,0', '5,4', '7,3']);
    expect(cardText('l10-is-average-life')).toContain("L₁₀ anında yorulmuş olması beklenenler yarısı değil, onda biridir. Ortalama ömür de ortanca ömür de L₁₀'dan birkaç kat uzundur.");
    expect(cardText('double-load-halves-life')).toContain(`Yük yüzde 20 artınca ömür yüzde 20 değil, yaklaşık yüzde ${Math.round(100 * (1 - 1 / (1.2 * 1.2 * 1.2)))} azalır.`);
    expect(Object.fromEntries(concept.misconceptions.map(({ id, data }) => [id, squash(data.correct)]))).toEqual({
      'l10-is-average-life': "L₁₀ tek bir rulmanın değil, bir topluluğun ömrüdür: eş rulmanların %90'ı bu ömre ulaşır ya da onu geçer, %10'u ona varmadan yorulur. Tek bir rulmanın ne zaman yorulacağını söylemez.",
      'double-load-halves-life': 'Bilyalı rulmanda ömür yükün küpüyle ters orantılıdır. Yük yüzde 20 artınca ömür yüzde 20 değil, yaklaşık yüzde 42 azalır.',
      'below-rating-lasts-forever': 'C bir karşılaştırma yüküdür. Yük onun altına indikçe ömür uzar, ama bu hesapta hiçbir yük ömrü sonsuz yapmaz.',
    });
    expect(cardText('below-rating-lasts-forever')).toContain(`1440 d/dk ile dönen bir milde yaklaşık ${Math.round(1e6 / (60 * 1440))} saattir.`);
  });
});
