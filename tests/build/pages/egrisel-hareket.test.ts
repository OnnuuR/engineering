import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/curvilinear/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, presetStates, simOf, squash } from '../support/page';

/**
 * Eğrisel Hareket sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, çözümlü örnek
 * ve gerçek dünya kartlarının sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir: araba 80 m düz
 * yolda, sonra 40 m yarıçaplı virajdadır; radar (0; 20 m) noktasındadır. Bütün sayfaların ortak kuralları
 * `content.test.ts`tedir.
 */
const concept = conceptOf('me.dynamics.particle-kinematics.curvilinear-components');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u).filter(Boolean);

interface State { s: number; v: number; at: number }
const defaults = sim.normalize(config.defaults);
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
const grid = (id: string): number[] => (config.primary.includes(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);
const states: State[] = grid('s').flatMap((s) => grid('v').flatMap((v) => grid('at').map((at) => ({ s, v, at }))));

/** Ürün kodundan bağımsız: yer, r(t) ve onun merkezi farkla ikinci türevi */
const place = (s: number): [number, number] => (s <= 80 ? [s - 40, 0] : [40 + 40 * Math.sin((s - 80) / 40), 40 - 40 * Math.cos((s - 80) / 40)]);
const distance = (s: number) => Math.hypot(place(s)[0], place(s)[1] - 20);
const secondRate = ({ s, v, at }: State, h = 1e-3) => {
  const r = (t: number) => distance(s + v * t + (at * t * t) / 2);
  return (r(h) - 2 * r(0) + r(-h)) / (h * h);
};
const normal = ({ s, v }: { s: number; v: number }) => (s > 80 ? (v * v) / 40 : 0);
const total = (state: State) => Math.hypot(state.at, normal(state));

const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;
const solve = (params: SimParams | State) => sim.solve({ ...params });
const row = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((entry) => entry.id === id)!.value);
const number = (params: SimParams | State, id: string) => Number(row(params, id).split(' ')[0]!.replace('−', '-').replace(',', '.'));

type Challenge = (typeof config.challenges)[number];
const [brake, quiet] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Eğrisel Hareket', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: ivme sıfırken radarın önünde r̈ artıdır, 11,25 m/s²', () => {
    expect(defaults).toEqual({ s: 0, v: 15, at: 0, axes: 'polar' });
    expect(shown).toEqual({ s: 40, v: 15, at: 0, axes: 'polar' });
    const end = shown as unknown as State;
    expect(solve(shown).total).toBe(0);
    // Radarın tam önü: uzaklık orada en küçüktür.
    for (const s of [30, 38, 42, 50]) expect(distance(s)).toBeGreaterThan(distance(end.s));
    const rate = secondRate(end);
    expect(solve(shown).rDotDot as number).toBeCloseTo(rate, 4);
    const verdict = Math.abs(rate) < 0.005 ? 'sifir' : rate > 0 ? 'arti' : 'eksi';
    const { options, prompt } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([verdict]);
    expect(options.map(({ id, label }) => [id, label])).toEqual([['sifir', 'Sıfır'], ['eksi', 'Eksi'], ['arti', 'Artı']]);
    for (const { feedback, id } of options) expect(squash(feedback), id).toContain(`${comma(rate, 2)} m/s²`);
    expect(squash(prompt)).toContain(`sabit ${end.v} m/s (${end.v * 3.6} km/h)`);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((formula) => formula.note ?? '')];
    for (const sentence of locked.flatMap(sentencesOf)) {
      expect(sentence).not.toMatch(/(?<!\p{L})(?:artı|eksi)(?!\p{L})|pozitif|negatif|11,25|en yakın|en küçük/iu);
      // Kapının durumu (düz yol, sabit sürat, radarın önü) ile r̈ aynı cümlede anılmaz.
      if (/r̈|\\ddot r|ikinci türev/u.test(sentence)) expect(sentence).not.toMatch(/düz|sabit|önün|sıfır/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['r', 'omega']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['r-double-dot-is-radial-acceleration']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/(?<!\p{L})(?:artı|eksi)(?!\p{L})|büyür|düz yol|en küçük/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(72 * 21 * 17);
    type Check = (state: State, q: ReturnType<typeof solve>) => boolean;
    const always: Check = () => true;
    const once = (value: boolean): Check => () => value;
    const onBend = (state: State): State => ({ ...state, s: Math.max(state.s, 82) });
    const steady = (state: State): State => ({ ...state, at: 0 });
    const gate = once(row(shown, 'rDotDot') === '11,25 m/s²' && row(shown, 'total') === '0,00 m/s²');
    /** r önce azalır, sonra artar ve en küçük olduğu yerde ikinci türevi artıdır */
    const dip = once(distance(20) > distance(40) && distance(60) > distance(40) && secondRate({ s: 40, v: 15, at: 0 }) > 0);
    const speedOnly: Check = (state, q) => near(q.at as number, state.at) && near(q.an as number, normal(state));
    // Normal parça süratin değişmesinden bağımsızdır, merkeze bakar (hiç eksi olmaz) ve virajda hep vardır.
    const inward: Check = (state, q) => (q.an as number) >= 0 && normal(onBend(state)) > 0 && near(solve(steady(state)).an as number, q.an as number);
    const bendAlways: Check = (state) => total(steady(onBend(state))) > 0;
    const oneArrow: Check = (state, q) =>
      near(state.at ** 2 + (q.an as number) ** 2, (q.radial as number) ** 2 + (q.transverse as number) ** 2) && near(q.total as number, total(state));
    const corrected: Check = (_, q) => near((q.rDotDot as number) - (q.r as number) * (q.omega as number) ** 2, q.radial as number);
    const notAlone: Check = (_, q) => (q.spin as number) > 0 && !near(q.rDotDot as number, q.radial as number, 1e-3);
    const turning: Check = (_, q) => (q.omega as number) > 0;
    const live: Check = ({ s }, q) => near(q.r as number, distance(s));
    const brakeHint: Check = (state) => !holds(state, brake) || total({ ...state, v: state.v - 0.5 }) < total(state);
    const quietHint: Check = (state) => secondRate(steady(onBend(state))) < 0 && (solve({ ...onBend(state), at: 1 }).rDotDot as number) > (solve(steady(onBend(state))).rDotDot as number);
    const table: ReadonlyArray<[string, Check]> = [
      ['Arabanın sürat göstergesi içeriden, yol kıyısındaki radar dışarıdan ölçer; ikisi de doğru söyler.', always],
      ['Arabanın ivmesini hangisinden okursun?', always],
      ['Araba dümdüz yolda sabit 15 m/s (54 km/h) ile gidiyor; ivmesi sıfır.', once(total(shown as unknown as State) === 0 && (shown.s as number) < 80)],
      ['Yol kıyısındaki radar arabanın uzaklığını (r) ölçüyor.', always],
      ["Araba radarın tam önünden geçerken r'nin ikinci türevi r̈ nedir?", once(place(shown.s as number)[0] === 0)],
      ['r̈ = 11,25 m/s².', gate],
      ["Arabanın ivmesi gerçekten sıfır, ama onu izleyen radarın baktığı yön dönüyor; r̈'yi bu dönme verir.", once(near(solve(shown).spin as number, solve(shown).rDotDot as number) && (solve(shown).omega as number) > 0)],
      ['r̈ artı: 11,25 m/s².', gate],
      ['r önce azalır, sonra artar; en küçük olduğu yerde ikinci türevi artıdır.', dip],
      ['Arabanın ivmesi hâlâ sıfır.', gate],
      ['İvme, hızın ne kadar çabuk değiştiğidir ve tek bir oktur.', always],
      ['Hızın büyüklüğü (sürat) ya da yönü değişiyorsa ivme vardır.', (state, q) => (q.total as number) > 0 === (state.at !== 0 || state.s > 80)],
      ['Oku iki dik parçaya bölmek hesabı kolaylaştırır; parçalar seçtiğin eksenlere bağlıdır, ok bağlı değildir.', oneArrow],
      ['Yola göre (n‑t).', always],
      ['t ekseni gidiş yönüne, n ekseni virajın içine bakar.', inward],
      ['Teğetsel ivme $a_t = \\dot v$ sürati değiştirir: gaz ve fren.', speedOnly],
      ['Normal ivme $a_n = v^2/\\rho$ yönü değiştirir: direksiyon.', speedOnly],
      ['$\\rho$, yolun o noktadaki eğrilik yarıçapıdır.', always],
      ['Sürat göstergesi yalnızca teğetsel parçayı görür; sabit süratle dönen araba da ivmelenir.', bendAlways],
      ['Gözlemciye göre (r‑θ).', always],
      ['Radar arabanın uzaklığını (r, şu an {r}) ve yönünü (θ) ölçer.', live],
      ['r ekseni radardan dışa, θ ekseni açının arttığı yöne bakar; araba ilerledikçe ikisi de döner ($\\omega = \\dot\\theta$, şu an {omega}).', turning],
      ['Bu yüzden uzaklığın ikinci türevi $\\ddot r$ tek başına radyal ivme değildir: ondan $r\\,\\omega^2$ çıkarılır.', (state, q) => corrected(state, q) && notAlone(state, q)],
      ['Işına dik parçaya enine ivme denir.', always],
      ['İki bölme de aynı oku verir: ${a_t^2 + a_n^2} = {a_r^2 + a_\\theta^2}$.', oneArrow],
      ['Yolu biliyorsan n‑t, uzaktan izliyorsan r‑θ kolaydır.', always],
      ['Düzlemdeki her yolda geçerlidir.', always],
      ['Düz yolda ρ sonsuz, normal ivme sıfırdır.', (state, q) => state.s > 80 || q.an === 0],
      ['r, gözlemciden uzaklıktır; θ, onun baktığı yönün açısıdır.', live],
      ['Teğetsel ivme sürati, normal ivme yönü değiştirir; normal ivme hep virajın içine bakar.', inward],
      ['Aynı virajda sürat iki katına çıkarsa normal ivme dört katına çıkar.', (state, q) => near(solve({ ...state, v: 2 * state.v }).an as number, 4 * (q.an as number))],
      ['40 m yarıçaplı virajı 15 m/s (54 km/h) ile dönen araba içe 5,6 m/s² ivmelenir.', once(comma(225 / 40 - 0.001, 1) === '5,6' && 15 * 3.6 === 54)],
      ["Radarın r̈'si tek başına ivme değildir; radyal ivme r̈ − r·ω²'dir.", (state, q) => corrected(state, q) && notAlone(state, q)],
      ['Sabit süratle viraj dönen arabanın ivmesi neden sıfır değildir?', bendAlways],
      ['Kendi kelimelerinle yaz.', always],
      ["Virajda en az 3,00 m/s² ile frenle, ama toplam ivmeyi 4,00 m/s²'nin üstüne çıkarma.", always],
      ['Oku yola göre böl: toplam, iki dik parçanın hipotenüsüdür.', oneArrow],
      ['Fren parçası sabitken öbürünü ne küçültür?', brakeHint],
      ['Parçalar dik toplanır.', oneArrow],
      ['Sürati düşürmek normal parçayı (v²/ρ) küçültür, fren parçasına dokunmaz.', (state) => normal(onBend({ ...state, v: state.v - 0.5 })) < normal(onBend(state)) && solve({ ...state, v: state.v - 0.5 }).at === state.at],
      ['Toplam ivme en az 5,00 m/s² iken radarın r̈ okumasını −0,50 ile 0,50 m/s² arasına getir.', always],
      ['Virajda sabit süratle r̈ eksidir.', quietHint],
      ['Onu gaz mı fren mi yukarı çeker?', quietHint],
      ['Radar neredeyse sıfır okuyor, araba en az 5 m/s² ivmeleniyor: r̈ ivmenin yerini tutmaz.', (state, q) => !holds(state, quiet) || (Math.abs(q.rDotDot as number) < 0.505 && total(state) >= 4.995)],
      ['v̇ ≤ −3,00; a ≤ 4,00', always],
      ['a ≥ 5,00; |r̈| ≤ 0,50', always],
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
    const active = [...checks].filter(([, check]) => check !== always);
    const wrong: string[] = [];
    for (const state of states) {
      const q = solve(state);
      for (const [sentence, check] of active) if (!check(state, q)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: string, start: SimParams, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    // Tek kaydırıcı hiçbirini bitirmez: ikisi de arabanın virajda olmasını ister.
    for (const start of [defaults, shown]) for (const challenge of [brake, quiet]) for (const id of ['s', 'v', 'at']) expect(along(id, start, challenge), id).toEqual([]);
    const from = (start: SimParams, patch: SimParams) => sim.normalize(patch, start);
    for (const start of [defaults, shown]) {
      expect(along('v', from(start, { s: 110, at: -3 }), brake)).toEqual(gridOf({ min: 6, max: 10, step: 0.5 }));
      expect(along('v', from(start, { s: 110, at: -3.5 }), brake)).toEqual(gridOf({ min: 6, max: 8.5, step: 0.5 }));
      expect(along('v', from(start, { s: 110, at: -4 }), brake)).toEqual([]);
      expect(along('s', from(start, { v: 10, at: -3 }), brake)).toEqual(gridOf({ min: 82, max: 142, step: 2 }));
      // Gaz, açılıştaki 15 m/s ile: r̈ sıfıra yaklaşırken toplam büyür.
      expect(along('s', from(start, { at: 2.5 }), quiet)).toEqual(gridOf({ min: 86, max: 104, step: 2 }));
      expect(along('at', from(start, { s: 100 }), quiet)).toEqual([2.5, 3, 3.5]);
      expect(along('at', from(start, { s: 110 }), quiet)).toEqual([3, 3.5, 4]);
    }
    expect(states.filter((state) => holds(state, brake))).toHaveLength(465);
    expect(states.filter((state) => holds(state, quiet)).length).toBeGreaterThan(300);
    const mismatched = states.filter((state) => {
      const [sum, rate] = [number(state, 'total'), number(state, 'rDotDot')];
      return holds(state, brake) !== (state.s > 80 && state.at <= -3 && sum <= 4) || holds(state, quiet) !== (sum >= 5 && Math.abs(rate) <= 0.5);
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: durum, açıklamadaki sayılar ve yönler elle; hiçbiri hiçbir durumdan görev tamamlamaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['radar', { s: 40, v: 15, at: 0, axes: 'polar' }],
      ['viraj', { s: 110, v: 15, at: 0, axes: 'nt' }],
      ['fren', { s: 110, v: 12, at: -4, axes: 'nt' }],
    ]);
    const [front, bend, braking] = config.presets.map((preset) => squash(preset.description!)) as [string, string, string];
    expect(front).toBe(`Düz yol, sabit sürat: arabanın ivmesi 0,00 m/s², radarın r̈ okuması ${comma(225 / 20, 2)} m/s².`);
    expect(bend).toBe(`Sürat göstergesinde v̇ = 0,00 m/s²; normal ivme ${comma(225 / 40 + 1e-9, 2)} m/s², ok virajın içine bakar.`);
    expect(braking).toBe(`Normal ivme ${comma(144 / 40, 2)} m/s², toplam ${comma(Math.hypot(4, 3.6), 2)} m/s²: ok içe ve geriye bakar.`);
    for (const preset of config.presets) {
      const reached = [defaults, shown, ...states.filter((_, i) => i % 997 === 0)].flatMap((start) => presetStates(sim, sim.normalize({ ...start }, defaults), preset));
      expect(new Set(reached.map((state) => JSON.stringify(state))).size, preset.id).toBe(1);
      for (const challenge of config.challenges) expect(holds(reached[0]!, challenge), `${preset.id} ${challenge.id}`).toBe(false);
      // Sayfanın sınırı: bütün aralıkta en çok 7,55 m/s².
      expect(solve(preset.values).total as number).toBeLessThan(7.6);
    }
  });

  it('quiz: doğru seçenekler elle hesapla; uzunluğuyla ayrılmaz, yeri değişir, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [tram, tower, ball] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    const labels = (item: (typeof quiz)[number]) => item.options.map(({ label }) => squash(label));
    expect(tram.ask).toContain('200 m yarıçaplı virajı sabit 10 m/s ile dönüyor');
    expect(tram.right).toBe(`${comma(10 ** 2 / 200, 1)} m/s²`);
    // "Sürat sabitse ivme sıfır" diyenin ve v/ρ hesaplayanın cevapları seçeneklerdedir.
    expect(labels(tram)).toEqual(expect.arrayContaining(['0 m/s²', `${comma(10 / 200, 2)} m/s²`]));
    expect(tram.why).toContain('v²/ρ = 10²/200 = 0,5 m/s², virajın içine doğru');
    expect(tower.ask).toContain('teğetsel ivmesi 3 m/s², normal ivmesi 4 m/s²');
    expect(tower.ask).toContain('radyal ivmesini sıfır buluyor');
    expect(tower.right).toBe(`${Math.hypot(3, 4)} m/s²`);
    expect(labels(tower)).toEqual(expect.arrayContaining([`${3 + 4} m/s²`, 'Bu verilerle bulunamaz']));
    expect(tower.why).toContain('√(3² + 4²) = 5 m/s²');
    expect(ball.ask).toContain('2 m yarıçaplı çemberde 3 rad/s ile dönüyor');
    expect(0 - 2 * 3 ** 2).toBe(-18);
    expect(ball.right).toBe('Merkeze doğru 18 m/s²');
    expect(labels(ball)).toEqual(expect.arrayContaining(['Sıfır, çünkü r değişmiyor', 'Dışa doğru 18 m/s²']));
    expect(ball.why).toContain('0 − 2 × 3² = −18 m/s². Eksi, merkeze doğru demektir.');
    expect(quiz.map((item) => item.correct)).toEqual(['a', 'b', 'c']);
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toMatch(new RegExp(`(?<![\\d,])${item.right.toLocaleLowerCase('tr')}`, 'u'));
    }
    expect(quiz.map((item) => item.misconception?.id)).toEqual(concept.data.misconceptions.map((entry) => entry.id));
  });

  it('bağıntılar harfi harfine: r·ω² formülde, türetimde, çözümlü örnekte, kartta ve yanılgıda r̈ değerinden çıkarılır', () => {
    // İşaretleri sayısal türevle birim testi doğrular (`tests/unit/curvilinear.test.ts`); burada sayfanın yazdığı ifade okunur.
    const { formulas, derivation, worked } = concept.data;
    expect(formulas.map(({ id, latex }) => [id, latex])).toEqual([
      ['nt', String.raw`a_t = \dot v, \qquad a_n = \frac{v^2}{\rho}`],
      ['polar', String.raw`\begin{gathered} a_r = \ddot r - r\,\dot\theta^2 \\ a_\theta = r\,\ddot\theta + 2\,\dot r\,\dot\theta \end{gathered}`],
    ]);
    expect(derivation.map(({ latex, latexNarrow }) => [latex, latexNarrow])).toEqual([
      [String.raw`\mathbf{v} = v\,\mathbf{e}_t`, undefined],
      [
        String.raw`\mathbf{a} = \dot v\,\mathbf{e}_t + v\,\dot{\mathbf{e}}_t, \qquad \dot{\mathbf{e}}_t = \frac{v}{\rho}\,\mathbf{e}_n`,
        String.raw`\begin{gathered} \mathbf{a} = \dot v\,\mathbf{e}_t + v\,\dot{\mathbf{e}}_t \\ \dot{\mathbf{e}}_t = \frac{v}{\rho}\,\mathbf{e}_n \end{gathered}`,
      ],
      [String.raw`\mathbf{v} = \dot r\,\mathbf{e}_r + r\,\omega\,\mathbf{e}_\theta, \qquad \omega = \dot\theta`, undefined],
      // Eksinin kaynağı: enine birim vektör dönerken ucu radara doğru kayar.
      [String.raw`\dot{\mathbf{e}}_r = \omega\,\mathbf{e}_\theta, \qquad \dot{\mathbf{e}}_\theta = -\omega\,\mathbf{e}_r`, undefined],
      [
        String.raw`\mathbf{a} = (\ddot r - r\,\omega^2)\,\mathbf{e}_r + (r\,\dot\omega + 2\,\dot r\,\omega)\,\mathbf{e}_\theta`,
        String.raw`\begin{aligned} \mathbf{a} &= (\ddot r - r\,\omega^2)\,\mathbf{e}_r \\ &+ (r\,\dot\omega + 2\,\dot r\,\omega)\,\mathbf{e}_\theta \end{aligned}`,
      ],
    ]);
    expect(worked.steps.map(({ latex }) => latex)).toEqual([String.raw`a_r = \ddot r - r\,\omega^2`, String.raw`a_\theta = r\,\alpha + 2\,\dot r\,\omega`, undefined, undefined]);
    expect(squash(concept.cards.flashcards.find(({ id }) => id === 'f3')!.back)).toContain('Radyal: r̈ − r·ω². Enine: r·α + 2·ṙ·ω.');
    const radarOnly = concept.misconceptions.find(({ id }) => id === 'r-double-dot-is-radial-acceleration')!;
    expect(squash(radarOnly.data.correct)).toContain("Radyal ivme r̈ − r·ω²'dir");
  });

  it('çözümlü örnek, "Sıra sende" ve gerçek dünya kartlarının sayıları elle hesapla tutar', () => {
    const { worked, applications } = concept.data;
    const minus = (value: number, digits: number) => comma(value, digits).replace('-', '−');
    const [r, rRate, rBend, turn, turnBend] = [100, 8, 3, 0.2, -0.01];
    expect(squash(worked.intro)).toContain(`r = ${r} m, ṙ = ${rRate} m/s, r̈ = ${rBend} m/s². Bakış yönünün açısal hızı ω = ${comma(turn, 1)} rad/s, açısal ivmesi α = ${minus(turnBend, 2)} rad/s²`);
    const radial = rBend - r * turn ** 2;
    const across = r * turnBend + 2 * rRate * turn;
    const speed = Math.hypot(rRate, r * turn);
    const along = (radial * rRate + across * r * turn) / speed;
    const size = Math.hypot(radial, across);
    // Radara doğru olan radyal parçadır, ivmenin kendisi değil: enine parça ondan büyüktür.
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `3 m/s² − 100 m × (0,2 rad/s)² = 3 − 4 = ${minus(radial, 0)} m/s². r̈ artı olduğu hâlde radyal ivme ${radial < 0 ? 'radara' : 'radardan dışa'} doğrudur.`,
      `100 m × (−0,01 rad/s²) + 2 × 8 m/s × 0,2 rad/s = −1 + 3,2 = ${comma(across, 1)} m/s²`,
      `a = √(1² + 2,2²) = ${comma(size, 2)} m/s²`,
      `Hızın parçaları ṙ = 8 m/s ve r·ω = ${comma(r * turn, 0)} m/s, sürat ${comma(speed, 1)} m/s'dir. Teğetsel ivme, ivmenin hız yönündeki payıdır: (−1 × 8 + 2,2 × 20)/21,5 = ${comma(along, 2)} m/s². Normal ivme √(2,42² − 1,67²) = ${comma(Math.sqrt(size ** 2 - along ** 2), 2)} m/s².`,
    ]);
    const given = solve(worked.faded.given);
    expect(squash(worked.faded.prompt)).toContain('Yarıçapı 40 m olan virajda 14 m/s ile giden araba 3 m/s² ile yavaşlıyor.');
    expect(given.an).toBeCloseTo(14 ** 2 / 40, 12);
    expect(given.total).toBeCloseTo(Math.hypot(4.9, 3), 12);
    expect(worked.faded.fields.map(({ quantity }) => quantity)).toEqual(['an', 'total']);
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(card('viraj-fren')).toContain(`içe doğru 3,2 m/s² ivmelenen araba 2,4 m/s² ile de frenlerse toplam ivmesi ${comma(Math.hypot(3.2, 2.4), 1)} m/s² olur`);
    // Tutunma sınırındaki frenin kuvveti (F = μmg) İş-Enerji sayfasındadır; Sürtünme sayfası kayışı, kamayı ve vidayı anlatır.
    expect(card('viraj-fren')).toContain('Lastiğin en çok ne kadar ivme verebileceğini sürtünme katsayısı belirler.');
    expect(applications.find((entry) => entry.id === 'viraj-fren')!.see).toBe('me.dynamics.work-energy.work-energy-principle');
    expect(card('izleme')).toContain('r̈ sıfır değildir');
    expect(applications.find((entry) => entry.id === 'tabla')!.see).toBe('me.dynamics.relative-motion.coriolis-acceleration');
    // Tabladaki blok: ikinci türevler sıfırken kalan terimler Coriolis sayfasının ω²r ve 2ωv ivmeleridir.
    expect(card('tabla')).toContain('r·ω² ile yana doğru 2·ṙ·ω kalır: merkezcil ivme ve Coriolis ivmesi');
  });
});
