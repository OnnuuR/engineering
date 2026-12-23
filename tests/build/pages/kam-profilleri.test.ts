import { describe, expect, it } from 'vitest';
import { profile } from '@/components/sims/cam/geometry';
import { jumpText, readoutRows } from '@/components/sims/cam/text';
import type { Law } from '@/lib/physics/cam';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';

/**
 * Kam Profilleri sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, kartlar ve çözümlü
 * örneğin sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir. Bütün sayfaların ortak kuralları
 * `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.theory-of-machines.cams.cam-profiles')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d“])/u).filter(Boolean);
const near = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) < tolerance;

interface State { law: Law; speed: number; theta: number }
const HARMONIC = Math.PI ** 2 / 2;
const CYCLOIDAL = 2 * Math.PI;
/** Fiziğin bağımsız karşılığı: 20 mm kalkış, çeyrek tur (90°) çıkış. Ortalama hız h/t ve h/t² */
const riseTime = (speed: number) => 60 / speed / 4;
const meanSpeed = (speed: number) => 0.02 / riseTime(speed);
const rate = (speed: number) => 0.02 / riseTime(speed) ** 2;
const peakSpeed = ({ law, speed }: State) => ({ constant: 1, harmonic: Math.PI / 2, cycloidal: 2 })[law] * meanSpeed(speed);
const peakAccel = ({ law, speed }: State) => ({ constant: Infinity, harmonic: HARMONIC, cycloidal: CYCLOIDAL })[law] * rate(speed);
/** Çıkışın `x` payında yol [mm] */
const pathAt = (law: Law, x: number) => 20 * { constant: x, harmonic: (1 - Math.cos(Math.PI * x)) / 2, cycloidal: x - Math.sin(2 * Math.PI * x) / (2 * Math.PI) }[law];

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const LAWS: readonly Law[] = ['constant', 'harmonic', 'cycloidal'];
const grid = (id: 'speed' | 'theta', stride = 1): number[] => {
  if (!controls.includes(id)) return [defaults[id]];
  const { min, max, step } = sim.range(id, { ...defaults });
  return Array.from({ length: Math.round((max - min) / step / stride) + 1 }, (_, i) => min + i * step * stride);
};
/** Her yasa, her hız ve üçer derece: bölüm sınırları (30, 120, 180, 270) ızgaradadır. */
const states: State[] = LAWS.flatMap((law) => grid('speed').flatMap((speed) => grid('theta', 3).map((theta): State => ({ law, speed, theta }))));
const solve = (params: SimParams | State) => sim.solve({ ...params }) as Record<string, number>;
const cell = (params: SimParams | State, id: 's' | 'v' | 'a', column: 'now' | 'peak') => squash(readoutRows(solve(params), false).find((row) => row.id === id)![column]);

type Challenge = (typeof config.challenges)[number];
const [fastTask, smoothTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const coreFormulas = concept.data.formulas.filter((formula) => !formula.depth);

describe('Kam Profilleri', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: hep aynı hızla çıkan izleyicinin hızı iki uçta aniden değişir', () => {
    expect([defaults, shown]).toEqual([{ law: 'constant', speed: 300, theta: 0 }, { law: 'constant', speed: 300, theta: 150 }]);
    // Sorudaki istek: yolun başından sonuna aynı hız. Bunu veren yasa sabit hızdır, açılışın yasası.
    const speeds = grid('theta').filter((theta) => theta > 30 && theta < 120).map((theta) => solve({ ...defaults, theta }).v!);
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeLessThan(1e-9);
    // Uçların hemen önü ve arkası: hız sıçrıyorsa darbe vardır; sıçramayan bir yasa bulunuyorsa her kam aynı değildir.
    const leap = (law: Law, corner: number) => Math.abs(solve({ ...defaults, law, theta: corner + 0.001 }).v! - solve({ ...defaults, law, theta: corner - 0.001 }).v!);
    const jumps = near(leap('constant', 30), 0.4, 1e-3) && near(leap('constant', 120), 0.4, 1e-3);
    const others = LAWS.slice(1).every((law) => leap(law, 30) < 1e-3 && leap(law, 120) < 1e-3);
    const verdict = jumps && others ? 'darbeli' : jumps ? 'farksiz' : 'yumusak';
    const { prompt, options } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([verdict]);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['yumusak', 'Yumuşak: sabit hızda ivme yoktur'],
      ['darbeli', 'Darbeli: hız iki uçta aniden değişir'],
      ['farksiz', 'Her kam gibi: yükseklik ve süre aynı'],
    ]);
    expect(squash(prompt)).toBe(
      `${defaults.speed} d/dk ile dönen bir kam, duran izleyiciyi ${solve(shown).s} mm kaldırıp yukarıda bekletecek. Tasarımcı, izleyicinin yol boyunca hep aynı hızla çıkmasını istiyor. Kam nasıl çalışır?`,
    );
    const speed = `${comma(meanSpeed(300), 2)} m/s`;
    expect(speed).toBe('0,40 m/s');
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      yumusak: `İvme yalnızca yol boyunca sıfır. Duran izleyici ${speed} hızı başta bir anda alıyor, sonda bir anda bırakıyor: iki uçta darbe olur.`,
      darbeli: `Hız iki uçta sıfır sürede ${speed} değişir: sınırsız ivme. Başta kam izleyiciye vurur, sonda izleyici kamdan kopar ve üstüne düşer.`,
      farksiz: `Hızın nasıl kurulduğu fark eder. Burada ${speed} bir anda başlıyor, bir anda bitiyor: iki uçta darbe olur.`,
    });
    // Baştaki iğne yukarı (kam vurur), sondaki aşağıdır (izleyici kopar).
    expect([cell({ ...defaults, theta: 30 }, 'a', 'now'), cell({ ...defaults, theta: 120 }, 'a', 'now')]).toEqual(['yukarı iğne', 'aşağı iğne']);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...coreFormulas.map((formula) => formula.note ?? '')];
    for (const sentence of locked.flatMap(sentencesOf)) {
      expect(sentence).not.toMatch(/darbe|aniden|iki uçta/iu);
      // Sorudaki istek (hep aynı hızla çıkmak) ile sonucu aynı cümlede geçmez.
      if (/sabit hız|aynı hız|hep aynı|değişmeyen hız/iu.test(sentence)) expect(sentence).not.toMatch(/vur|çekiç|kop|iğne|köşe|sınırsız/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['s']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['constant-lift-speed-is-smooth']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/darbe|vur|çekiç|kop|iğne|aniden|\d/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(3 * 11 * 121);
    type Check = (s: State) => boolean;
    /** Tanım, soru, istek ya da ölçülmeyen bir makine bilgisi */
    const always: Check = () => true;
    const twice = (s: State): State => ({ ...s, speed: 2 * s.speed });
    const at = (theta: number, patch: Partial<State> = {}): State => ({ ...defaults, theta, ...patch });
    /** Yasa ve hız aynı, açı `theta`: sıçramanın iki yanındaki değer */
    const sides = (s: State, theta: number, id: 'v' | 'a') => [solve({ ...s, theta: theta - 1e-6 })[id]!, solve({ ...s, theta: theta + 1e-6 })[id]!] as const;
    const jumpsBy = (s: State, theta: number, id: 'v' | 'a') => sides(s, theta, id)[1] - sides(s, theta, id)[0];
    const gate: Check = () => cell(at(75), 'v', 'now') === '0,400 m/s' && near(jumpsBy(defaults, 30, 'v'), 0.4, 1e-4) && near(jumpsBy(defaults, 120, 'v'), -0.4, 1e-4);
    const strikes: Check = () => [30, 270].every((corner) => solve(at(corner)).a === Infinity) && [120, 180].every((corner) => solve(at(corner)).a === -Infinity);
    /** Köşe: yol eğrisinin eğimi (d/dθ) sınırın iki yanında farklı */
    const slope = (s: State, from: number, to: number) => (solve({ ...s, theta: to }).s! - solve({ ...s, theta: from }).s!) / (to - from);
    const hasCorner = (s: State, corner: number) => Math.abs(slope(s, corner, corner + 0.01) - slope(s, corner - 0.01, corner)) > 0.05;
    const corner: Check = (s) => [30, 120, 180, 270].every((angle) => hasCorner(s, angle) === (Math.abs(jumpsBy(s, angle, 'v')) > 1e-3) && hasCorner(s, angle) === !Number.isFinite(solve({ ...s, theta: angle }).a));
    const inside = (s: State) => ![30, 120, 180, 270].includes(s.theta);
    const quadruple: Check = (s) => (inside(s) ? near(solve(twice(s)).a!, 4 * solve(s).a!, 1e-6) : Object.is(solve(twice(s)).a! / solve(s).a!, Number.NaN) || near(solve(twice(s)).a!, 4 * solve(s).a!, 1e-6)) && (s.law === 'constant' || near(solve(twice(s)).aMax! / solve(s).aMax!, 4));
    const lower: Check = (s) => near(solve({ ...s, law: 'cycloidal' }).aMax! / solve({ ...s, law: 'harmonic' }).aMax!, 1.27, 0.005);
    const radius: Check = (s) => {
      const top = profile(s.law, s.theta).reduce((a, b) => (Math.abs(b[0]) < Math.abs(a[0]) && b[1] > 0 ? b : a), [1e3, 1] as const);
      return near(Math.hypot(top[0], top[1]), 40 + solve(s).s!, 0.6);
    };
    const smooth: Check = (s) => [30, 120, 180, 270].every((angle) => Math.abs(jumpsBy({ ...s, law: 'cycloidal' }, angle, 'a')) < 1e-3);
    const stepped: Check = (s) => near(jumpsBy({ ...s, law: 'harmonic' }, 30, 'a'), peakAccel({ ...s, law: 'harmonic' }), 1e-3) && near(jumpsBy({ ...s, law: 'harmonic' }, 120, 'a'), peakAccel({ ...s, law: 'harmonic' }), 1e-3);
    /** Açıya göre sayısal türev, zamana çevrilmiş */
    const derivative = (s: State, id: 's' | 'v') => (solve({ ...s, theta: s.theta + 0.01 })[id]! - solve({ ...s, theta: s.theta - 0.01 })[id]!) / (0.02 / 360 / (s.speed / 60));
    const table: ReadonlyArray<[string, Check]> = [
      ['Motorda supabı, dikiş makinesinde zikzağı kam yönetir.', always],
      ['Dönen bir parçanın biçimine hareket nasıl yazılır?', always],
      ['300 d/dk ile dönen bir kam, duran izleyiciyi 20 mm kaldırıp yukarıda bekletecek.', () => solve(at(0)).s === 0 && solve(at(150)).s === 20 && solve(at(150)).v === 0 && defaults.speed === 300],
      ['Tasarımcı, izleyicinin yol boyunca hep aynı hızla çıkmasını istiyor.', () => near(solve(at(31)).v!, solve(at(119)).v!)],
      ['Kam nasıl çalışır?', always],
      ['İvme yalnızca yol boyunca sıfır.', () => solve(at(75)).a === 0 && !Number.isFinite(solve(at(30)).a) && !Number.isFinite(solve(at(120)).a)],
      ['Duran izleyici 0,40 m/s hızı başta bir anda alıyor, sonda bir anda bırakıyor: iki uçta darbe olur.', gate],
      ['Hız iki uçta sıfır sürede 0,40 m/s değişir: sınırsız ivme.', gate],
      ['Başta kam izleyiciye vurur, sonda izleyici kamdan kopar ve üstüne düşer.', strikes],
      ['Hızın nasıl kurulduğu fark eder.', (s) => cell({ ...s, law: 'constant' }, 'a', 'peak') === 'sınırsız' && Number.isFinite(solve({ ...s, law: 'harmonic' }).aMax)],
      ['Burada 0,40 m/s bir anda başlıyor, bir anda bitiyor: iki uçta darbe olur.', gate],
      ['Kam, dönerken izleyiciyi iten profilli bir parçadır.', always],
      ['İzleyicinin en alttaki yerinden uzaklığı yoldur (s, şu an {s}).', (s) => solve(s).s! >= 0 && solve({ ...s, theta: 0 }).s === 0],
      ['Kamın merkezinden profile uzaklık, temel daire yarıçapı ile yolun toplamıdır: kam, çevresine sarılmış bir yol eğrisidir.', radius],
      ['Önce hareket seçilir, kamın biçimi ondan çıkar.', always],
      ['Hareket yasası, kam yükselme açısı β kadar dönerken izleyicinin nasıl çıkacağını söyler; sabit hız yasasında yol eğrisi düz bir çizgidir.', (s) => solve({ ...s, theta: 30 }).s === 0 && near(solve({ ...s, theta: 120 }).s!, 20) && [40, 60, 100].every((theta) => near(solve({ ...s, law: 'constant', theta }).s!, (20 * (theta - 30)) / 90))],
      ['Yol eğrisinin eğimi hızı, hız eğrisinin eğimi ivmeyi verir.', (s) => !inside(s) || s.theta === 0 || s.theta === 360 || (near(derivative(s, 's') / 1000, solve(s).v!, 1e-3) && near(derivative(s, 'v'), solve(s).a!, 0.02))],
      ['Yol eğrisindeki köşe hızda basamak demektir: hız sıfır sürede değişir, ivme sınırsız bir iğne olur.', corner],
      ['İğne yukarıysa kam izleyiciye vurur; aşağıysa izleyici kamdan kopar, sonra üstüne düşer.', strikes],
      ['Köşenin olmaması yetmeyebilir.', (s) => s.law !== 'harmonic' || (![30, 120, 180, 270].some((angle) => hasCorner(s, angle)) && solve(s).jump! > 0)],
      ['Harmonik yasada ivme, bekleme ile çıkışın birleştiği yerde sıçrar; hızlı kamda bu basamak, parçaları titretir.', stepped],
      ['Sikloid yasada ivme sıfırdan başlar, sıfırda biter ve hiç sıçramaz.', smooth],
      ['Bedeli, aynı hızda harmoniğinkinden %27 yüksek bir tepedir.', lower],
      ['Aynı kam iki kat hızlı dönerse ivme her açıda dört katına çıkar; izleyiciyi hızlandıran kuvvet de.', quadruple],
      ['r merkezden profile uzaklık, r_b temel daire yarıçapıdır.', radius],
      ['Sivri uçlu, ekseni merkezden geçen izleyicide geçerlidir.', always],
      ['ω kamın açısal hızıdır (rad/s) ve sabittir; θ radyan yazılır.', always],
      ['Kam, çevresine sarılmış bir grafiktir: grafikte köşe varsa makinede çekiç vardır.', (s) => radius(s) && corner(s)],
      ['Yola değil ivmeye bak: köşe hızda basamak, ivmede sınırsız iğnedir.', corner],
      ['Aynı kam iki kat hızlı dönerse ivme dört katına çıkar.', quadruple],
      ['Yolu düzgün görünen bir kam neden izleyiciye vurabilir?', always],
      ['Kendi kelimelerinle yaz.', always],
      ['Kam en az 360 d/dk dönsün, ivme hiçbir açıda 75 m/s²\'yi geçmesin.', always],
      ['Tepesi sınırsız olan yasayla olmaz: önce yasayı değiştir.', (s) => s.law !== 'constant' || (!holds(s, fastTask) && cell(s, 'a', 'peak') === 'sınırsız')],
      ['Sonra kamın açısal hızını artır ve ivme şeridinin üstündeki tepeyi izle.', always],
      ['Aynı hızda harmoniğin tepesi sikloidinkinden alçaktır; ikisi de ω² ile büyür.', (s) => lower(s) && quadruple(s)],
      ['İvmede iğne de basamak da kalmasın, tepesi 40 m/s²\'yi geçmesin.', always],
      ['Kam açısını 30°\'ye getir ve yasaları dene: hangisinde ivme çıkışa sıfırdan başlıyor?', (s) => LAWS.filter((law) => near(solve({ ...s, law, theta: 30 }).a!, 0)).join() === 'cycloidal'],
      ['Tepe yüksek kalırsa kamı yavaşlat.', (s) => s.law === 'constant' || peakAccel({ ...s, speed: s.speed - 20 }) < solve(s).aMax!],
      ['Sıçramasızlığın bedeli tepedir: harmonik daha alçak kalırdı, ama basamaklı olurdu.', (s) => !holds(s, smoothTask) || (solve({ ...s, law: 'harmonic' }).aMax! < solve(s).aMax! && solve({ ...s, law: 'harmonic' }).jump! > 0)],
      ['ω ≥ 360 d/dk, tepe ≤ 75 m/s²', always],
      ['sıçrama yok, tepe ≤ 40 m/s²', always],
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
  }, 60_000);

  it('formüller: sayfanın yazdığı her bağıntı beklenen metindir; değerleri modelin yolu, hızı ve ivmesiyle tutar', () => {
    /** Bağıntının iki yanı; `x` çıkışın payı, `n` d/dk, yol m, zaman s */
    type Sides = (x: number, n: number) => ReadonlyArray<readonly [number, number]>;
    const [h, beta] = [0.02, Math.PI / 2];
    const omega = (n: number) => (2 * Math.PI * n) / 60;
    const [cos, sin, pi] = [Math.cos, Math.sin, Math.PI];
    const model = (law: Law, x: number, n: number) => {
      const { s, v, a, vMax, aMax } = solve({ law, speed: n, theta: 30 + 90 * x });
      return { s: s! / 1000, v: v!, a: a!, vMax: vMax!, aMax: aMax! };
    };
    const step = 1e-4;
    const slopes = (law: Law, x: number) => {
      const [before, now, after] = [-step, 0, step].map((d) => pathAt(law, x + d) / 1000) as [number, number, number];
      return { first: (after - before) / (2 * step * beta), second: (after - 2 * now + before) / (step * beta) ** 2 };
    };
    const speeds: Sides = (x, n) => LAWS.map((law) => [omega(n) * slopes(law, x).first, model(law, x, n).v] as const);
    const accels: Sides = (x, n) => LAWS.map((law) => [omega(n) ** 2 * slopes(law, x).second, model(law, x, n).a] as const);
    const scale = (n: number) => (h * omega(n) ** 2) / beta ** 2;
    const table: ReadonlyArray<readonly [latex: string, sides: Sides]> = [
      [String.raw`r = r_\mathrm{b} + s(\theta)`, (x) => LAWS.map((law) => {
        const theta = 30 + 90 * x;
        const under = profile(law, theta).reduce((a, b) => (Math.abs(b[0]) < Math.abs(a[0]) && b[1] > 0 ? b : a), [1e3, 1] as const);
        return [Math.hypot(under[0], under[1]) / 1000, 0.04 + model(law, x, 300).s] as const;
      })],
      [String.raw`v = \omega\,\frac{ds}{d\theta}, \qquad a = \omega^2\,\frac{d^2 s}{d\theta^2}`, (x, n) => [...speeds(x, n), ...accels(x, n)]],
      [String.raw`\begin{aligned} \text{sabit hız:}\quad s &= h\,x \\[4pt] \text{harmonik:}\quad s &= \frac{h}{2}\,(1 - \cos \pi x) \\[4pt] \text{sikloid:}\quad s &= h\left(x - \frac{\sin 2\pi x}{2\pi}\right) \end{aligned}`,
        (x, n) => [[model('constant', x, n).s, h * x], [model('harmonic', x, n).s, (h / 2) * (1 - cos(pi * x))], [model('cycloidal', x, n).s, h * (x - sin(2 * pi * x) / (2 * pi))]]],
      [String.raw`\begin{aligned} \text{harmonik:}\quad a_\text{tepe} &= \frac{\pi^2}{2}\,\frac{h\,\omega^2}{\beta^2} \\[4pt] \text{sikloid:}\quad a_\text{tepe} &= 2\pi\,\frac{h\,\omega^2}{\beta^2} \end{aligned}`,
        (x, n) => [[model('harmonic', x, n).aMax, (pi ** 2 / 2) * scale(n)], [model('cycloidal', x, n).aMax, 2 * pi * scale(n)]]],
      // Türetim
      [String.raw`a = \frac{d}{dt}\left(\omega\,\frac{ds}{d\theta}\right) = \omega^2\,\frac{d^2 s}{d\theta^2}`, accels],
      // Köşe yuvarlanırken süre yarılandıkça ivme iki katına çıkar.
      [String.raw`a = \frac{\Delta v}{\Delta t}, \qquad \Delta t \to 0`, (_, n) => [[(meanSpeed(n) / 5e-4) / (meanSpeed(n) / 1e-3), 2]]],
      [String.raw`a = \frac{\pi^2}{2}\,\frac{h\,\omega^2}{\beta^2}\,\cos \pi x`, (x, n) => [[model('harmonic', x, n).a, (pi ** 2 / 2) * scale(n) * cos(pi * x)]]],
      [String.raw`a = 2\pi\,\frac{h\,\omega^2}{\beta^2}\,\sin 2\pi x`, (x, n) => [[model('cycloidal', x, n).a, 2 * pi * scale(n) * sin(2 * pi * x)]]],
      // Hızlan (p), sabit git (1 − 2p), yavaşla (p): alınan yol h'dir.
      [String.raw`a = \frac{h\,\omega^2}{\beta^2}\cdot\frac{1}{p\,(1 - p)}`, (x, n) => {
        const p = 0.45 * x + 0.01;
        const [t, a] = [beta / omega(n), scale(n) / (p * (1 - p))];
        const top = a * p * t;
        return [[2 * (top / 2) * p * t + top * (1 - 2 * p) * t, h]];
      }],
      // Çözümlü örnek: 30 mm, 120°, 200 d/dk, 0,5 kg
      [String.raw`t = \frac{\beta}{\omega}`, () => [[(2 * pi) / 3 / omega(200), 0.1]]],
      [String.raw`a_\text{tepe} = \frac{\pi^2}{2}\cdot\frac{h}{t^2}`, () => [[((pi ** 2 / 2) * 0.03) / 0.1 ** 2, ((pi ** 2 / 2) * 0.03 * omega(200) ** 2) / ((2 * pi) / 3) ** 2]]],
      [String.raw`F = m\,a_\text{tepe}`, () => [[0.5 * 14.8, 7.4]]],
    ];
    const { formulas, derivation, worked } = concept.data;
    expect([...formulas, ...derivation, ...worked.steps].flatMap((entry) => ('latex' in entry && entry.latex ? [entry.latex] : []))).toEqual(table.map(([latex]) => latex));
    const wrong: string[] = [];
    for (const [latex, sides] of table)
      for (const n of [200, 300, 400])
        for (const x of [0.1, 0.25, 0.4, 0.6, 0.75, 0.9])
          sides(x, n).forEach(([left, right], i) => {
            const size = Math.max(Math.abs(left), Math.abs(right), 1e-3);
            if (Math.abs(left - right) / size > 2e-3) wrong.push(`${latex} [${i}] x = ${x}, ${n} d/dk: ${left} ≠ ${right}`);
          });
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(formulas.map(({ id, note }) => [id, squash(note ?? '')]).slice(2)).toEqual([
      ['yasalar', "h kalkış, x yükselme açısı β'nın dönülen payıdır: çıkışın başında 0, sonunda 1. İniş aynı eğrinin aynasıdır."],
      ['tepeler', 'β radyan yazılır. Sabit hız yasasında tepe yoktur, iki uçta iğne vardır. β/ω çıkışın süresidir.'],
    ]);
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const done = (challenge: Challenge) => LAWS.flatMap((law) => grid('speed').filter((speed) => holds({ law, speed, theta: 150 }, challenge)).map((speed) => `${law} ${speed}`));
    expect(done(fastTask)).toEqual(['harmonic 360', 'harmonic 380', 'harmonic 400', 'cycloidal 360']);
    expect(done(smoothTask)).toEqual(['cycloidal 200', 'cycloidal 220', 'cycloidal 240', 'cycloidal 260']);
    // Kam açısı sonuca girmez; tek kontrolle hiçbir görev bitmez: yasa da hız da değişmelidir.
    expect(states.filter((s) => config.challenges.some((c) => holds(s, c) !== holds({ ...s, theta: 0 }, c)))).toEqual([]);
    for (const start of [defaults, shown])
      for (const challenge of config.challenges) {
        const single = [...LAWS.map((law) => ({ ...start, law })), ...grid('speed').map((speed) => ({ ...start, speed })), ...grid('theta').map((theta) => ({ ...start, theta }))];
        expect(single.filter((s) => holds(s, challenge))).toEqual([]);
      }
    const peak = (s: State) => Number(cell(s, 'a', 'peak').split(' ')[0]!.replace(',', '.'));
    const mismatched = states.filter((s) => holds(s, fastTask) !== (s.speed >= 360 && peak(s) <= 75) || holds(s, smoothTask) !== (jumpText(solve(s), false) === 'yok' && peak(s) <= 40));
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: üçü de 300 d/dk ve çıkışın başı, yalnızca yasa değişir; açıklamanın sayıları elle; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['sabit', 'Sabit hız, açı 30°', { law: 'constant', speed: 300, theta: 30 }],
      ['harmonik', 'Harmonik, açı 30°', { law: 'harmonic', speed: 300, theta: 30 }],
      ['sikloid', 'Sikloid, açı 30°', { law: 'cycloidal', speed: 300, theta: 30 }],
    ]);
    expect(config.presets.map(({ description }) => squash(description!))).toEqual([
      `Kam 300 d/dk, çıkışın başı. İzleyici ${comma(meanSpeed(300), 3)} m/s hızla çıkmaya başlıyor.`,
      `Kam 300 d/dk, çıkışın başı. Hız sıfır, ama ivme bir anda ${comma(HARMONIC * rate(300), 1)} m/s² oldu.`,
      `Kam 300 d/dk, çıkışın başı. Hız da ivme de sıfırdan başlıyor; ivme ${comma(CYCLOIDAL * rate(300), 1)} m/s²'ye varacak.`,
    ]);
    const now = config.presets.map(({ values }) => (['v', 'a'] as const).map((id) => cell(values as unknown as State, id, 'now')));
    expect(now).toEqual([['0,400 m/s', 'yukarı iğne'], ['0,000 m/s', '39,5 m/s²'], ['0,000 m/s', '0,0 m/s²']]);
    const solved = config.presets.flatMap((preset) =>
      states.flatMap((state) => {
        const after = sim.normalize(preset.values, { ...state });
        return config.challenges.filter((c) => holds(after, c)).map((c) => `${preset.id} ${c.id}`);
      }),
    );
    expect(solved.slice(0, 5)).toEqual([]);
    const card = (id: string) => concept.data.applications.find((entry) => entry.id === id)!;
    expect(config.challenges.map((c) => c.unlocks)).toEqual(['supap', 'kasis']);
    expect(concept.data.applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([
      ['supap', 'genuine', 'sikloid'],
      ['zikzak', 'genuine', undefined],
      ['kasis', 'partial', 'harmonik'],
      ['muzik', 'misattributed', undefined],
    ]);
    // Aynı eğriyi iki kat hızlı geçmek: kamda ve kasiste dört kat ivme.
    expect(squash(card('kasis').description)).toContain('aynı kasisi iki kat hızlı geçmek dört kat ivme ister');
    expect(solve({ law: 'harmonic', speed: 400, theta: 50 }).a! / solve({ law: 'harmonic', speed: 200, theta: 50 }).a!).toBeCloseTo(4, 9);
    expect(squash(card('supap').description)).toContain('gereken ivme hızın karesiyle büyür, yay yetişemez ve supap kamdan ayrılır');
  });

  it('quiz: doğru seçenekler elle hesapla; uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [corner, similar, peak] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    // Hız 60°'de 0,2'den 0,5'e geçer: sıçrama artı, süresi sıfır.
    expect(corner.ask).toBe("İzleyici 0,2 m/s ile çıkarken 60°'de hızı bir anda 0,5 m/s oluyor. İki parçada da hız sabit. İvme nasıldır?");
    expect(corner.labels).toEqual(['Her açıda sıfırdır', "60°'de sınırsızdır", "60°'den sonra büyüktür"]);
    expect(corner.right).toBe((0.5 - 0.2) / 0 === Infinity ? "60°'de sınırsızdır" : 'Her açıda sıfırdır');
    expect(corner.why).toBe("İki parçada ivme sıfırdır, ama 60°'de hız sıfır sürede değişir: yukarı bir iğne.");
    // İki kam: sikloid ve ona 1 mm'den yakın, dar bir aralıkta eğimi değişen eğri. Küçük çıkıntı (0,2 mm, 1°) yeter.
    expect(similar.ask).toBe("İki kam aynı hızla dönüyor; yol eğrileri hiçbir açıda 1 mm'den çok ayrılmıyor. Birinin tepe ivmesi öbürünün yirmi katı olabilir mi?");
    const seconds = 1 / 360 / (300 / 60);
    const bump = (0.2e-3 / seconds ** 2) * HARMONIC;
    expect(bump).toBeGreaterThan(20 * CYCLOIDAL * rate(300));
    expect(similar.labels).toEqual(['Evet, izleyicisi ağırsa', 'Hayır, yolları çok yakın', 'Evet, eğimi ani değişirse']);
    expect(similar.right).toBe('Evet, eğimi ani değişirse');
    expect(similar.why).toBe("İvme, eğimin değişme hızıdır. 1 mm'lik farkın içinde küçük bir köşe saklanabilir; ivmede o köşe bir iğnedir.");
    // A harmonik, B sikloid gibidir: tepesi alçak olan basamaklıdır.
    expect(peak.ask).toBe("Bekleyen izleyici çıkmaya başlıyor. A yasasında ivme bir anda 40 m/s² oluyor; B yasasında sıfırdan kesintisiz artıp 50 m/s²'ye varıyor. Hızlı kamda hangisi daha az titretir?");
    expect([HARMONIC * rate(300), CYCLOIDAL * rate(300)].map((value) => Math.round(value / 10) * 10)).toEqual([40, 50]);
    expect(peak.labels).toEqual(['B, ivmesi kesintisiz', 'A, tepe ivmesi küçük', 'Eşit, kalkışları aynı']);
    expect(peak.right).toBe('B, ivmesi kesintisiz');
    expect(peak.why).toBe("A'da kuvvet bir anda biner, esneyen parçalar titrer. B'nin tepesi yüksektir, ama kuvveti sıfırdan artar.");
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const others = item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length);
      expect([...item.right].length, item.id).toBeLessThanOrEqual(Math.max(...others) + 1);
      expect([...item.right].length, item.id).toBeGreaterThanOrEqual(Math.min(...others) - 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'c', 'a']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['constant-lift-speed-is-smooth', 'similar-lift-curves-similar-forces', 'lowest-peak-acceleration-is-best']);
  });

  it('tekrar kartları aynen beklenen metindir; sayıları elle', () => {
    const harmonic = (speed: number) => `${comma(HARMONIC * rate(speed), 1)} m/s²`;
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Kamın profili yol eğrisinden nasıl çizilir?', 'İzleyici sivri uçlu, ekseni merkezden geçiyorsa her açıda r = r_b + s(θ): temel daire yarıçapı ile yolun toplamı. Eğri, dönme yönünün tersine sarılır.'],
      ['Yol eğrisindeki köşe hızda ve ivmede ne yapar?', 'Hızda basamak, ivmede sınırsız iğne. Yukarı iğnede kam izleyiciye vurur; aşağı iğnede izleyici kopar, sonra kama düşer.'],
      ['Kamın açısal hızı iki katına çıkarsa izleyicinin ivmesi ne olur?', `Dört katına çıkar: a = ω²·d²s/dθ². Örnek: 90°'de 20 mm kaldıran harmonik kamda tepe 200 d/dk'da ${harmonic(200)}, 400 d/dk'da ${harmonic(400)}'dir.`],
      ['Harmonik yasa ile sikloid yasanın farkı nedir?', `Aynı kalkış, açı ve hızda harmoniğin tepe ivmesi daha alçaktır, ama bekleme ile birleştiği yerde ivmesi sıçrar. Sikloidin tepesi %${Math.round((CYCLOIDAL / HARMONIC - 1) * 100)} yüksektir, ivmesi hiç sıçramaz.`],
    ]);
    expect([harmonic(200), harmonic(400)]).toEqual(['17,5 m/s²', '70,2 m/s²']);
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe(
      'Dolum makinesinde 200 d/dk ile dönen bir kam, kütlesi şişeyle birlikte 0,5 kg olan izleyiciyi 120° dönerken 30 mm kaldırıyor. Yasa harmonik; izleyici çıkıştan önce ve sonra bekliyor. Onu hızlandırmak için en çok ne kadar kuvvet gerekir?',
    );
    const turn = 60 / 200;
    const time = turn * (120 / 360);
    const accel = (seconds: number) => (HARMONIC * 0.03) / seconds ** 2;
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `Bir tur 60 s / 200 = ${comma(turn, 2)} s sürer; 120° bunun üçte biridir: ${comma(time, 2)} s`,
      `${comma(HARMONIC, 3)} × 0,030 m / (${comma(time, 2)} s)² = ${comma(accel(time), 1)} m/s²`,
      `0,5 kg × ${comma(accel(time), 1)} m/s² = ${comma(0.5 * accel(time), 1)} N; yayın kuvveti ve ağırlık ayrıca eklenir`,
      `Çıkış ${comma(time / 2, 2)} s sürer, ivme dört katına çıkar: ${comma(accel(time / 2), 1)} m/s². Kuvvet ${comma(0.5 * accel(time / 2), 1)} N olur.`,
    ]);
    expect(accel(time / 2) / accel(time)).toBeCloseTo(4, 9);

    expect(squash(worked.faded.prompt)).toBe('Bu sayfadaki kam (h = 20 mm, β = 90°) sikloid yasayla, 240 d/dk ile dönüyor. Tepe hızı ve tepe ivmeyi bul.');
    expect(worked.faded.given).toEqual({ law: 'cycloidal', speed: 240 });
    const given = solve(worked.faded.given);
    expect(worked.faded.fields.map(({ id, unit, quantity }) => [id, unit, quantity])).toEqual([['hiz', 'm/s', 'vMax'], ['ivme', 'm/s²', 'aMax']]);
    // 2 × 0,020/0,0625 ve 2π × 0,020/0,0625²
    expect([given.vMax, given.aMax]).toEqual([expect.closeTo(0.64, 9), expect.closeTo(32.17, 2)]);
    expect(squash(worked.faded.fields[0]!.hint)).toBe(`Çıkış çeyrek tur sürer: 60 s / 240 / 4 = ${comma(60 / 240 / 4, 4)} s. Sikloidde tepe hız ortalama hızın (h/t) iki katıdır.`);
    expect(squash(worked.faded.fields[1]!.hint)).toBe("Sikloidde tepe ivme 2π·h/t²'dir. h'yi metre yaz: 0,020 m.");
  });

  it('türetim, varsayımlar ve yanılgı kartlarının sayıları ve yönleri elle hesapla tutar', () => {
    const { derivation, assumptions } = concept.data;
    const rounded = (p: number) => rate(300) / (p * (1 - p));
    expect(squash(derivation.at(-1)!.text)).toBe(
      `Sabit hızın iki ucuna, yükselme açısının p payı boyunca sabit ivme konur. 300 d/dk'da p = 0,10 için ${comma(rounded(0.1), 1)} m/s², p = 0,01 için ${rounded(0.01).toFixed(0)} m/s² çıkar: yuvarlatma küçüldükçe iğneye dönülür.`,
    );
    expect([comma(rounded(0.1), 1), rounded(0.01).toFixed(0)]).toEqual(['88,9', '808']);
    expect(squash(derivation[2]!.text)).toContain("çıkışın başında 1'dir, yani ivme tepesinden başlar");
    expect(solve({ law: 'harmonic', speed: 300, theta: 30 }).a).toBeCloseTo(HARMONIC * rate(300), 9);

    // Sıra gelmemiş açı izleyicinin sağındadır: eğri kama saat yönünde sarılıdır.
    expect(squash(assumptions[2]!)).toBe('Kamın açısal hızı değişmez. Kam saat yönünün tersine döner; yol eğrisi bu yüzden kama saat yönünde sarılır');
    const lobe = (theta: number) => profile('constant', theta).reduce((sum, [x]) => sum + Math.sign(x) * Number(Math.abs(x) > 41), 0);
    expect(lobe(0)).toBeGreaterThan(0);
    expect(squash(assumptions[3]!)).toBe("Kalkış 20 mm, temel daire yarıçapı 40 mm, çıkış ve iniş 90°'dir; izleyici üstte 60°, altta 120° bekler");
    const rests = grid('theta').slice(0, -1).filter((theta) => solve({ law: 'harmonic', theta }).v === 0 && solve({ law: 'harmonic', theta: theta + 1 }).v === 0);
    expect([rests.filter((theta) => solve({ theta }).s === 20).length, rests.filter((theta) => solve({ theta }).s === 0).length]).toEqual([60, 120]);
    // Basınç açısı: tan φ = (ds/dθ)/(r_b + s)
    const pressure = LAWS.map((law) => Math.max(...Array.from({ length: 899 }, (_, i) => {
      const x = (i + 1) / 900;
      const slope = (pathAt(law, x + 1e-5) - pathAt(law, x - 1e-5)) / (2e-5 * (Math.PI / 2));
      return (Math.atan(slope / (40 + pathAt(law, x))) * 180) / Math.PI;
    })));
    expect(squash(assumptions[4]!)).toContain(`en çok ${comma(Math.max(...pressure), 1)}°'dir; alışılmış 30° sınırının altında kalır`);
    expect(comma(Math.max(...pressure), 1)).toBe('27,4');

    const similar = concept.misconceptions.find(({ id }) => id === 'similar-lift-curves-similar-forces')!;
    const gap = Math.max(...Array.from({ length: 1001 }, (_, i) => Math.abs(pathAt('harmonic', i / 1000) - pathAt('cycloidal', i / 1000))));
    expect(squash(similar.data.correct)).toBe(
      `Karşılaştırmayı ivme eğrisinde yap. Bu sayfada harmonik ile sikloidin yolları en çok ${comma(gap, 1)} mm ayrılır; 300 d/dk'da tepe ivmeleri ise ${comma(HARMONIC * rate(300), 1)} m/s² ve ${comma(CYCLOIDAL * rate(300), 1)} m/s²'dir, üstelik yalnızca birininki sıçrar.`,
    );
    expect(LAWS.slice(1).map((law) => jumpText(solve({ law, speed: 300 }), false) === 'yok')).toEqual([false, true]);
    // Kart listenin başındadır ve kapı kilitliyken de açılır: sorudaki yasayı anmaz.
    for (const { text } of stringsIn(similar.data)) expect(squash(text)).not.toMatch(/sabit hız|aynı hız/iu);
  });

  it('tepe hız ve tepe ivme bütün ızgarada elle yazılmış bağıntılarla aynıdır', () => {
    const wrong = states.filter((s) => {
      const q = solve(s);
      return !near(q.vMax!, peakSpeed(s)) || (s.law === 'constant' ? q.aMax !== Infinity : !near(q.aMax!, peakAccel(s)));
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});
