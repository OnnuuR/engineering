import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/balancing/text';
import type { BalancingParams, Method } from '@/lib/sim/balancing.sim';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { comma, gridOf, squash } from '../support/page';

/**
 * Dengeleme sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz, formüller ve çözümlü örnek,
 * ulaşılabilen 1209 durumda elle hesaba karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.theory-of-machines.machine-dynamics.balancing')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const sentencesOf = (text: string) =>
  squash(text.replaceAll('**', '').replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')).split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u).filter(Boolean);
const near = (a: number, b: number, slack = 1e-9) => Math.abs(a - b) <= slack;

type State = BalancingParams;
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const METHODS: Method[] = controls.has('method') ? ['none', 'one', 'two'] : [defaults.method];
const grid = (id: 'speed' | 'angle'): number[] => (controls.has(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
const states: State[] = METHODS.flatMap((method) => grid('angle').flatMap((angle) => grid('speed').map((speed) => ({ speed, angle, method }))));
const solve = (state: State) => sim.solve({ ...state });
const row = (state: State, id: string) => squash(readoutRows(solve(state), state, false).find((entry) => entry.id === id)!.value);

/**
 * Elle, ürünün fiziğini çağırmadan. Her diskte 50 g, eksenden 100 mm; diskler 600 mm'lik açıklığın 100 ve 500 mm'sinde.
 * Sol fazlalık +y yönündedir; vektörler [y, z]. Yatak çekişleri [N], çift [N·m], tek ağırlık [g].
 */
function hand({ speed, angle, method }: State) {
  const pull = 0.05 * 0.1 * ((2 * Math.PI * speed) / 60) ** 2;
  const phi = (angle * Math.PI) / 180;
  type Load = { at: number; share: readonly [number, number] };
  const excess: Load[] = [{ at: 0.1, share: [1, 0] }, { at: 0.5, share: [Math.cos(phi), Math.sin(phi)] }];
  const against = (share: readonly [number, number]) => [-share[0], -share[1]] as const;
  const total = (loads: Load[], factor: (at: number) => number) => [0, 1].map((axis) => loads.reduce((sum, { at, share }) => sum + share[axis]! * factor(at), 0)) as [number, number];
  const sum = total(excess, () => 1);
  const loads: Load[] = [...excess, ...(method === 'one' ? [{ at: 0.3, share: against(sum) }] : method === 'two' ? excess.map(({ at, share }) => ({ at, share: against(share) })) : [])];
  const size = (vector: readonly number[]) => Math.hypot(...vector);
  const left = total(loads, (at) => pull * (1 - at / 0.6));
  const right = total(loads, (at) => (pull * at) / 0.6);
  const [net, turn] = [size(total(loads, () => 1)), size(total(loads, (at) => at - 0.3))];
  return {
    pull,
    left,
    right,
    bearing: size(left),
    couple: pull * turn,
    /** İki yatağın çekişinin yönü: 1 aynı, −1 zıt */
    way: (left[0] * right[0] + left[1] * right[1]) / (size(left) * size(right)),
    single: 50 * size(sum),
    statically: net < 1e-9,
    dynamically: net < 1e-9 && turn < 1e-9,
    /** |Σ m·x·r|, bir fazlalığın m·r'si cinsinden; x'i kütlenin sol yataktan uzaklığından `place` verir. */
    moment: (place: (at: number) => number) => size(total(loads, place)),
  };
}

type Challenge = (typeof config.challenges)[number];
const [single, speed] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve({ ...params }) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Dengeleme', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: karşılıklı fazlalıklar duran rotoru dengeler, dönen rotorun yataklarını zıt yönlere çeker', () => {
    const { prompt, options } = concept.data.predict;
    const asked = /^Rijit bir rotor: iki yatakta dönen mil, her yatağın yanında bir disk\. Soldaki diskin bir yanında, sağdakinin tam karşı yanında (\d+) g'lık birer fazlalık var, eksenden eşit uzakta\. Rotor dururken hangi konumda bırakılırsa orada kalıyor\. (\d+) d\/dk ile dönerken iki fazlalık yatakları nasıl çeker\?$/u.exec(squash(prompt))!;
    expect(asked.slice(1).map(Number)).toEqual([50, shown.speed]);
    expect([shown.angle, shown.method, defaults.speed]).toEqual([180, 'none', 0]);
    const { statically, bearing, way, pull, couple } = hand(shown);
    expect(statically).toBe(true);
    const claims: Record<string, [label: string, holds: boolean]> = {
      hic: ['Çekmez, birbirlerini götürürler', bearing < 0.05],
      ayni: ['İkisini aynı yöne çeker', bearing > 0.05 && near(way, 1, 1e-6)],
      zit: ['İkisini zıt yönlere çeker', bearing > 0.05 && near(way, -1, 1e-6)],
    };
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual(Object.entries(claims).map(([id, [label]]) => [id, label]));
    const right = Object.keys(claims).filter((id) => claims[id]![1]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(right);
    expect(right).toHaveLength(1);
    expect(options.map((option) => option.misconception?.id)).toEqual(['static-balance-is-enough', undefined, undefined]);
    // Açıklamaların sayıları gösteri sonundadır: her yatak yakınındaki fazlalığın yanına çekilir.
    const [nothing, same, opposite] = options.map((option) => squash(option.feedback)) as [string, string, string];
    expect(nothing).toBe(`Dururken öyledir. Dönerken her biri kendi diskini ${comma(pull, 1)} N ile dışa çeker; toplamları sıfırdır, ama ikisi milin ayrı yerlerindedir. Sol yatak bir yana, sağ yatak tam karşı yana ${comma(bearing, 1)} N ile çekilir.`);
    expect(same).toBe(`Fazlalıklar aynı yanda olsaydı öyle olurdu. Burada soldaki yukarı çekerken sağdaki aşağı çeker: her yatak ${comma(bearing, 1)} N ile, yakınındaki fazlalığın yanına çekilir.`);
    expect(opposite).toBe(`Çekişlerin toplamı sıfırdır, ama ikisi milin ayrı yerlerindedir: geriye ${comma(couple, 1)} N·m'lik bir kuvvet çifti kalır. Her yatak ${comma(bearing, 1)} N ile, yakınındaki fazlalığın yanına çekilir.`);
    expect([hand(shown).left[0] > 0, hand(shown).right[0] < 0]).toEqual([true, true]);
    expect(near(hand({ ...shown, angle: 0 }).way, 1)).toBe(true);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [
      ...body, ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt,
      ...config.presets.map((preset) => preset.description ?? ''), ...sim.params.map((param) => param.hint ?? ''), ...config.challenges.flatMap(({ goal, short = '' }) => [goal, short]),
    ].map(squash);
    // Yatakların birbirine göre nereye çekildiğini ya da statik dengenin yetmediğini söyleyen hiçbir kalıp yoktur.
    for (const text of locked) expect(text).not.toMatch(/zıt|ters yön|aynı yön|karşı yön|yatak\p{L}*[^.;:]*(?:yön|yana|savr|sars)|yetmez/iu);
    // Gövde yatağın çekişinden hiç söz etmez; canlı değer yalnızca bir fazlalığınkidir.
    for (const text of body) expect(text).not.toMatch(/yata[kğ]/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['pull']);
    for (const { label } of concept.data.formulas) expect(label).not.toMatch(/zıt|eşit/iu);
    const gate = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gate.includes(id)))
      for (const { at, text } of stringsIn(entry.data)) if (!/^(?:title|claim)$/.test(at)) expect(squash(text)).not.toMatch(/zıt|yatak/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (s: State) => boolean;
    const sabit: Check = () => true;
    const end = hand(shown);
    const alone = hand({ ...shown, angle: 0 });
    // Kapının rotoru: 180°, ağırlıksız.
    const balanced: Check = () => hand(defaults).statically && solve(defaults).statically === true;
    const opposite: Check = () => near(end.way, -1) && comma(end.bearing, 1) === '329,0' && end.left[0] > 0;
    const apart: Check = () => end.statically && !end.dynamically && comma(end.couple, 1) === '197,4';
    // İki toplam: x sol yataktan ölçülünce ikisi birden ancak dinamik dengede sıfırdır.
    const sums: Check = (s) => near(solve(s).pull as number, 0.05 * 0.1 * ((s.speed * Math.PI) / 30) ** 2, 1e-9) && solve(s).dynamically === (hand(s).statically && hand(s).moment((at) => at) < 1e-9);
    const live: Check = (s) => squash(formatById(sim, solve(s), 'pull')) === `${comma(hand(s).pull, 1)} N`;
    const square: Check = (s) => near(hand({ ...s, speed: 2 * s.speed }).pull, 4 * hand(s).pull, 1e-6) && near(sim.solve({ ...s, speed: 2 * s.speed }).bearing as number, 4 * hand(s).bearing, 1e-6);
    const statics: Check = (s) => solve(s).statically === hand(s).statically;
    const dynamics: Check = (s) => solve(s).dynamically === hand(s).dynamically && (hand(s).dynamically || s.speed === 0 || (solve(s).bearing as number) > 0);
    const leftover: Check = (s) => !(hand(s).statically && !hand(s).dynamically) || (hand({ ...s, speed: 1000 }).couple > 1 && near(solve(s).couple as number, hand(s).couple, 1e-6));
    const twoPlanes: Check = (s) => hand({ ...s, method: 'two' }).dynamically && solve({ ...s, method: 'two' }).dynamically === true && solve({ ...s, method: 'two' }).bearing === 0;
    // Tek ağırlık her açıda statik dengeyi kurar, dinamik dengeyi yalnızca fazlalıklar aynı yandayken.
    const oneWeight: Check = (s) => hand({ ...s, method: 'one' }).statically && solve({ ...s, method: 'one' }).dynamically === (s.angle === 0);
    const closer: Check = (s) => s.angle === 0 ? near(hand({ ...s, method: 'one' }).bearing, 0) : hand({ ...s, method: 'one', speed: 1000, angle: s.angle - 15 }).couple < hand({ ...s, method: 'one', speed: 1000 }).couple;
    const halves: Check = () => comma(alone.bearing, 1) === '493,5' && comma(hand({ ...shown, angle: 0, speed: 1500 }).bearing, 1) === '123,4';
    const magnitude: Check = () => Math.round(end.pull) === 493 && Math.round(end.pull / 9.81) === 50;
    const table: ReadonlyArray<[string, Check]> = [
      ['Rotoru yatay raylara koydun, nasıl bırakırsan öyle duruyor.', balanced],
      ['Hızla dönmesi için bu kadarı yeter mi?', sabit],
      ['Rijit bir rotor: iki yatakta dönen mil, her yatağın yanında bir disk.', sabit],
      ["Soldaki diskin bir yanında, sağdakinin tam karşı yanında 50 g'lık birer fazlalık var, eksenden eşit uzakta.", sabit],
      ['Rotor dururken hangi konumda bırakılırsa orada kalıyor.', balanced],
      ['3000 d/dk ile dönerken iki fazlalık yatakları nasıl çeker?', sabit],
      ['Dururken öyledir.', () => solve(defaults).bearing === 0],
      ['Dönerken her biri kendi diskini 493,5 N ile dışa çeker; toplamları sıfırdır, ama ikisi milin ayrı yerlerindedir.', (s) => apart(s) && comma(end.pull, 1) === '493,5'],
      ['Sol yatak bir yana, sağ yatak tam karşı yana 329,0 N ile çekilir.', opposite],
      ['Fazlalıklar aynı yanda olsaydı öyle olurdu.', () => near(alone.way, 1)],
      ['Burada soldaki yukarı çekerken sağdaki aşağı çeker: her yatak 329,0 N ile, yakınındaki fazlalığın yanına çekilir.', opposite],
      ["Çekişlerin toplamı sıfırdır, ama ikisi milin ayrı yerlerindedir: geriye 197,4 N·m'lik bir kuvvet çifti kalır.", apart],
      ['Her yatak 329,0 N ile, yakınındaki fazlalığın yanına çekilir.', opposite],
      ['Rotorun bir yanında fazlalık varsa mil onu çemberde tutmak için içe çeker; fazlalık da mili dışa, kendi yanına çeker: $F = mr\\omega^2$ (şu an {pull}).', live],
      ['Hız iki katına çıkınca çekiş dört katına çıkar.', square],
      ['Çekişin yönü rotorla birlikte döner; makineyi sarsan budur.', sabit],
      ['Statik denge, kütle merkezinin dönme ekseninde olmasıdır.', statics],
      ['Dururken anlaşılır: rotor yatay raylarda hangi konumda bırakılırsa orada kalır.', sabit],
      ['Denge yoksa ağır yanı alta döner.', sabit],
      ['Dinamik denge bir koşul daha ister: çekişlerin momentleri de birbirini götürmelidir.', dynamics],
      ['Yoksa toplam sıfır olsa da geriye bir kuvvet çifti kalır.', leftover],
      ['Fazlalıkların milin neresinde durduğu önemlidir.', sabit],
      ['Bisikletin pedal kolları, döndükleri milin ucundan bakınca karşılıklıdır; ama biri solda, öbürü sağdadır.', sabit],
      ['Rijit rotorda, milin seçtiğin iki yerine (düzeltme düzlemleri) hesaplanan birer dengeleme ağırlığı takmak iki koşulu da sağlar.', twoPlanes],
      ['Tek ağırlık genellikle yalnızca birincisini sağlar.', oneWeight],
      ["ω rad/s'dir; m fazlalığın kütlesi, r eksenden, x mil boyunca sol yataktan uzaklığıdır.", sums],
      ['Dinamik denge ikisini birden ister.', dynamics],
      ['Rijit rotor içindir.', sabit],
      ['Statik denge: kütle merkezi dönme eksenindedir.', statics],
      ['Dinamik denge: çekişlerin momentleri de birbirini götürür.', dynamics],
      ["Eksenden 100 mm uzaktaki 50 g, 3000 d/dk'da 493 N, yani 50 kg'lık bir yük gibi çeker.", magnitude],
      ['Çekiş hızın karesiyle büyür.', square],
      ['Rijit rotoru bütünüyle dengelemeye, iki ayrı düzleme takılan birer ağırlık yeter.', twoPlanes],
      ['Statik denge ile dinamik denge arasındaki farkı kendi kelimelerinle anlat.', sabit],
      ["Tek ağırlıkla, en az 2500 d/dk dönerken her yataktaki çekişi 50 N'un altına indir.", sabit],
      ['tek, ω ≥ 2500, R < 50 N', sabit],
      ['Ağırlık tek bir yana takılır.', sabit],
      ['Fazlalıklar birbirine göre nerede durursa ikisini birden karşılayabilir?', sabit],
      ['Fazlalıklar aynı yana yaklaştıkça geriye kalan kuvvet çifti küçülür; aynı yandayken tek ağırlık yeter.', closer],
      ["Ağırlık yok, fazlalıklar aynı yanda (0°): en az 1000 d/dk dönerken her yataktaki çekiş 120 N'u geçmesin.", sabit],
      ['0°, ω ≥ 1000, R ≤ 120 N', sabit],
      ["3000 d/dk'da çekiş 493,5 N'dur.", halves],
      ['Formülde hızın üssü kaç?', sabit],
      ['Hız yarıya inince çekiş kaçta kaçına iner?', sabit],
      ["Hız yarıya inince çekiş dörtte birine iner: 3000 d/dk'da 493,5 N, 1500 d/dk'da 123,4 N.", halves],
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
    expect(states).toHaveLength(31 * 13 * 3);
    const wrong: string[] = [];
    for (const [sentence, check] of checks) {
      const bad = check === sabit ? undefined : states.find((state) => !check(state));
      if (bad) wrong.push(`${JSON.stringify(bad)}: ${sentence}`);
    }
    expect(wrong).toEqual([]);
  });

  it('görevler: çözüm sayısı, tabloyla aynı koşul; açılış, gösteri sonu, tek dokunuş ve hazır ayarlar tamamlamaz', () => {
    const newtons = (state: State) => Number(row(state, 'bearing').replace(' N', '').replace(',', '.'));
    const mismatched = states.filter(
      (state) =>
        holds(state, single) !== (state.method === 'one' && state.speed >= 2500 && newtons(state) < 50) ||
        holds(state, speed) !== (state.method === 'none' && state.angle === 0 && state.speed >= 1000 && newtons(state) <= 120),
    );
    expect(mismatched).toEqual([]);
    const done = (challenge: Challenge) => states.filter((state) => holds(state, challenge));
    expect([done(single).length, [...new Set(done(single).map(({ angle }) => angle))]]).toEqual([12, [0, 15]]);
    expect(done(speed).map((state) => state.speed)).toEqual([1000, 1100, 1200, 1300, 1400]);
    const starts = [defaults, shown];
    for (const start of starts) expect(config.challenges.map((challenge) => holds(start, challenge))).toEqual([false, false]);
    /** Tek kontrolü değiştirerek varılan durumlar */
    const oneTouch = (start: State): State[] => [...grid('speed').map((value) => ({ ...start, speed: value })), ...grid('angle').map((value) => ({ ...start, angle: value })), ...METHODS.map((method) => ({ ...start, method }))];
    for (const start of starts) for (const challenge of config.challenges) expect(oneTouch(start).filter((state) => holds(state, challenge))).toEqual([]);
    // İkinci dokunuşta yeten değerler, gösteri sonundan.
    expect(grid('angle').filter((angle) => holds({ ...shown, method: 'one', angle }, single))).toEqual([0, 15]);
    expect(grid('speed').filter((value) => holds({ ...shown, angle: 0, speed: value }, speed))).toEqual([1000, 1100, 1200, 1300, 1400]);

    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['ayni-yan', 'Aynı yanda, ağırlıksız', { speed: 3000, angle: 0, method: 'none' }],
      ['dik-tek', 'Dik açıda, tek ağırlık', { speed: 3000, angle: 90, method: 'one' }],
      ['dik-iki', 'Dik açıda, iki ağırlık', { speed: 3000, angle: 90, method: 'two' }],
    ]);
    const said = config.presets.map((preset) => {
      // Hazır ayar üç kontrolü de yazar: sonuç başlangıca bağlı değildir.
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      const after = sim.normalize(preset.values, { ...shown }) as unknown as State;
      expect(after).toEqual(preset.values);
      for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
      const { bearing, single: grams } = hand(after);
      expect(row(after, 'bearing')).toBe(`${comma(bearing, 1)} N`);
      return [squash(preset.description!), `${after.angle}°, ${after.speed} d/dk`, comma(bearing, 1), grams.toFixed(0)] as const;
    });
    expect(said.map(([text]) => text)).toEqual([
      `${said[0]![1]}: her yatakta ${said[0]![2]} N.`,
      `${said[1]![1]}, ortada ${said[1]![3]} g: her yatakta yine ${said[1]![2]} N kalır.`,
      `${said[2]![1]}, her diskte 50 g'lık bir ağırlık: yataklarda ${said[2]![2]} N.`,
    ]);
    expect(said.map(([, , newton]) => newton)).toEqual(['493,5', '232,6', '0,0']);
  });

  it('formüller tam metniyle: çekiş, iki denge koşulu, yataklara paylaşım ve iki düzlem; modelin söylediğini verirler', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['denge', '\\begin{aligned} & F = m\\,r\\,\\omega^2 \\\\ \\text{statik:} & \\textstyle\\sum m_i \\vec r_i = 0 \\\\ \\text{dinamik:} & \\textstyle\\sum m_i x_i \\vec r_i = 0 \\end{aligned}', false],
      ['yatak', '\\begin{aligned} \\vec R_\\text{sağ} &= \\sum \\vec F_i\\,\\frac{x_i}{L} \\\\[0.5em] \\vec R_\\text{sol} &= \\sum \\vec F_i\\left(1 - \\frac{x_i}{L}\\right) \\end{aligned}', true],
      ['iki-duzlem', '\\begin{aligned} m_A &= m\\,\\frac{x_B - x}{x_B - x_A} \\\\[0.5em] m_B &= m\\,\\frac{x - x_A}{x_B - x_A} \\end{aligned}', true],
    ]);
    const off = states.filter((state) => {
      const { pull, bearing, couple } = hand(state);
      const q = solve(state);
      return !near(q.pull as number, pull, 1e-8) || !near(q.bearing as number, bearing, 1e-8) || !near(q.couple as number, couple, 1e-8);
    });
    expect(off).toEqual([]);
    // Kapının rotorunda x'in başlangıcı sonucu değiştirir: sol yataktan ölçülünce ikinci toplam sıfır değildir; milin
    // ortasından ölçülen (yönsüz) uzaklık iki fazlalıkta da 200 mm'dir ve rotoru yanlışlıkla dinamik dengede gösterirdi.
    expect([hand(shown).moment((at) => at), hand(shown).moment((at) => Math.abs(at - 0.3))]).toEqual([expect.closeTo(0.4, 9), expect.closeTo(0, 9)]);
    // Yatağa yakın fazlalık onu daha çok çeker: sol yatağın payı 1 − x/L, x büyüdükçe azalır.
    expect(squash(concept.data.formulas[1]!.note!)).toBe('x yine sol yataktan ölçülür, L iki yatağın arasıdır. Yatağa yakın fazlalık onu daha çok çeker.');
    expect([1 - 0.1 / 0.6 > 1 - 0.5 / 0.6, near(1 - 0.1 / 0.6, 5 / 6)]).toEqual([true, true]);
    // İki düzlem: pay formülleri iki koşulu (toplam ve moment) her yerde sağlar; yakın düzleme büyük pay düşer.
    for (const [xa, xb] of [[100, 500], [50, 260]] as const) {
      for (let x = xa; x <= xb; x += 10) {
        const [a, b] = [(60 * (xb - x)) / (xb - xa), (60 * (x - xa)) / (xb - xa)];
        expect([a + b, a * xa + b * xb, a >= 0 && b >= 0]).toEqual([expect.closeTo(60, 9), expect.closeTo(60 * x, 6), true]);
        if (x !== (xa + xb) / 2) expect(a > b).toBe(x - xa < xb - x);
      }
    }
    expect(squash(concept.data.formulas[2]!.note!)).toBe('A ve B düzeltme düzlemleridir, fazlalık ikisinin arasındadır. Ağırlıklar aynı yarıçapta, tam karşı yana takılır. Yakın düzleme büyük pay düşer.');
    expect(concept.data.derivation.map((step) => step.latex)).toEqual([
      'F = m\\,r\\,\\omega^2',
      '\\vec R_\\text{sol} + \\vec R_\\text{sağ} = \\sum \\vec F_i',
      '\\vec R_\\text{sağ}\\,L = \\sum x_i\\,\\vec F_i',
      '\\sum m_i \\vec r_i = 0, \\;\\; \\sum m_i x_i \\vec r_i = 0',
      '\\vec R_\\text{sol} = -\\vec R_\\text{sağ}, \\quad R = \\frac{M}{L}',
    ]);
    // Statik denge varken yalnızca çift kalır: R = M/L ve iki çekiş zıttır.
    const only = states.filter((state) => hand(state).statically && state.speed > 0 && !hand(state).dynamically);
    expect(only.length).toBeGreaterThan(300);
    expect(only.filter((state) => !near(hand(state).bearing, hand(state).couple / 0.6, 1e-8) || !near(hand(state).way, -1, 1e-6))).toEqual([]);
  });

  it('tekrar kartları tam metniyle', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Statik denge nedir, nasıl anlaşılır?', 'Kütle merkezinin dönme ekseninde olmasıdır. Rotor yatay raylarda hangi konumda bırakılırsa orada kalır.'],
      ['Dinamik denge için statik dengeye ek olarak ne gerekir?', 'Fazlalıkların çekişlerinin momentleri toplamı da sıfır olmalıdır; yoksa geriye bir kuvvet çifti kalır.'],
      ['Dönen bir fazlalığın çekişi neye bağlıdır?', 'Kütlesine, eksenden uzaklığına ve hızın karesine: F = m·r·ω².'],
      ['Rijit bir rotoru bütünüyle dengelemeye kaç ağırlık yeter?', 'İki: milin seçilen iki ayrı düzlemine birer tane.'],
    ]);
  });

  it('quizin sayıları ve doğru seçenekleri elle hesapla tutar; doğru seçenek yerinden, boyundan ve gövdeden seçilmez', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Birinci madde: çekiş hızın karesiyle büyür; doğru orantı sanan öğrenci 120 N der.
    const [slow, newtons, fast] = /^Dengesiz bir fan (\d+) d\/dk ile dönerken her yatağını (\d+) N ile çekiyor\. (\d+) d\/dk ile dönerken kaç N ile çeker\?$/u.exec(q1.ask)!.slice(1).map(Number) as [number, number, number];
    const ratio = (hand({ ...shown, speed: fast }).bearing as number) / hand({ ...shown, speed: slow }).bearing;
    expect(ratio).toBeCloseTo(9, 9);
    expect(q1.labels).toEqual([`${(newtons * fast) / slow} N`, `${Math.round(newtons * ratio)} N`, `${newtons * (fast / slow) ** 3} N`]);
    expect(q1.right).toBe(`${Math.round(newtons * ratio)} N`);
    expect(q1.why).toBe(`Hız ${fast / slow} katına çıkıyor, çekiş hızın karesiyle büyüyor: ${newtons} N × ${fast / slow}² = ${Math.round(newtons * ratio)} N.`);
    // İkinci madde: toplamı sıfır iki fazlalık; aynı düzlemdeyse çift yok, ayrı uçlardaysa var.
    const couple = (first: number, second: number) => Math.abs(1 * first - 1 * second);
    expect([couple(0.3, 0.3), couple(0.1, 0.5) > 0]).toEqual([0, true]);
    expect(q2.ask).toBe('İnce bir testere diski ile uzun bir silindir, yatay raylarda hangi konumda bırakılırsa orada kalıyor. Hızla dönünce hangisi yataklarını yine de sarsabilir?');
    expect(q2.labels).toEqual(['Yalnızca uzun silindir', 'Yalnızca ince disk', 'Hiçbiri, ikisi de dengeli']);
    expect(q2.right).toBe('Yalnızca uzun silindir');
    expect(q2.why).toBe('Raylar yalnızca toplamın sıfır olduğunu gösterir. İnce diskte fazlalıklar hemen hemen aynı düzlemdedir; uzun silindirde ayrı uçlarda olabilir, geriye kuvvet çifti kalır.');
    // Üçüncü madde: 40 g sol uçta; karşı yana takılan 40 g'ın bıraktığı çift, uçtan uzaklığıyla büyür.
    expect(q3.ask).toBe("Uzun bir silindirin yalnızca sol ucunda 40 g fazlalık var. Onu bütünüyle dengeleyecek 40 g'lık ağırlık, aynı yarıçapta nereye takılmalı?");
    const places: Record<string, number> = { 'Karşı yana, sağ uca': 1, 'Karşı yana, ortaya': 0.5, 'Karşı yana, sol uca': 0 };
    expect(q3.labels).toEqual(Object.keys(places));
    expect(q3.labels.filter((label) => couple(0, places[label]!) === 0)).toEqual([q3.right]);
    expect(q3.why).toBe('Üçü de toplamı sıfırlar. Momentleri de yalnızca sol uç sıfırlar: iki çekiş orada aynı çizgidedir.');
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text).toLocaleLowerCase('tr')).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'a', 'c']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['unbalance-pull-linear', 'static-balance-is-enough', 'opposite-weight-anywhere']);
    expect(concept.data.misconceptions.map((entry) => entry.id).sort()).toEqual(quiz.map((item) => item.misconception!.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked, assumptions } = concept.data;
    const [excess, x, near_, far] = [60, 200, 100, 500];
    expect(squash(worked.intro)).toBe(
      `Bir tamburda, sol yataktan ${x} mm uzakta ${excess} g'lık bir fazlalık var. Ağırlık yalnızca tamburun iki ucuna, sol yataktan ${near_} mm (A) ve ${far} mm (B) uzağa, fazlalıkla aynı yarıçapta takılabiliyor. İki uca kaçar gram takılmalı?`,
    );
    const b = (excess * (x - near_)) / (far - near_);
    const a = excess - b;
    expect([a, b]).toEqual([45, 15]);
    expect(worked.steps.map((step) => [step.latex, squash(step.text)])).toEqual([
      [undefined, 'İkisi de fazlalığın tam karşı yanına takılır. Yarıçap ve hız ortak olduğundan kütleleri karşılaştırmak yeter.'],
      ['m_B\\,(x_B - x_A) = m\\,(x - x_A)', `A'ya göre moment alınır: m_B × ${far - near_} mm = ${excess} g × ${x - near_} mm, buradan m_B = ${b} g.`],
      ['m_A + m_B = m', `m_A = ${excess} g − ${b} g = ${a} g. Büyük ağırlık fazlalığa yakın uca düşer.`],
      ['m_A\\,x_A + m_B\\,x_B = m\\,x', `Sol yatağa göre: ${a} g × ${near_} mm + ${b} g × ${far} mm = ${(a * near_ + b * far) / 1000}.000 g·mm. ${excess} g × ${x} mm de aynıdır.`],
    ]);
    expect(a * near_ + b * far).toBe(excess * x);

    const { faded } = worked;
    const given = faded.given as unknown as State;
    expect(given).toEqual({ speed: 1800, angle: 180, method: 'none' });
    expect(squash(faded.prompt)).toBe(
      'Simülasyondaki rotorda fazlalıklar karşılıklı (180°); her biri 50 g, eksenden 100 mm uzakta. Dengeleme ağırlığı takılı değil. Disklerin arası 400 mm, yatakların arası 600 mm. Rotor 1800 d/dk ile dönerken bir fazlalığın çekişini ve her yataktaki çekişi bul.',
    );
    // Cevap anahtarı, elle: ω = 60π rad/s; F = 0,005 × (60π)² = 18π²; R = F × 0,4 / 0,6 = 12π². İkisi de artıdır.
    expect(faded.fields.map(({ quantity }) => quantity)).toEqual(['pull', 'bearing']);
    const answers = faded.fields.map(({ quantity }) => solve(given)[quantity!] as number);
    expect(answers).toEqual([expect.closeTo(18 * Math.PI ** 2, 9), expect.closeTo(12 * Math.PI ** 2, 9)]);
    expect(faded.fields.map(({ quantity }) => squash(formatById(sim, solve(given), quantity!)))).toEqual(['177,7 N', '118,4 N']);
    // Çifti hesaba katmayan (0,4/0,6'yı unutan) ya da payı 5/6 alan cevap kabul payının dışındadır.
    for (const wrong of [answers[0]!, (answers[0]! * 5) / 6, answers[0]! / 2]) expect(Math.abs(wrong - answers[1]!)).toBeGreaterThan(answers[1]! * faded.fields[1]!.tolerance);
    expect(faded.fields.map((field) => squash(field.hint))).toEqual([
      `1800 d/dk = ${comma((1800 * Math.PI) / 30, 1)} rad/s. m·r·ω²'de kütle kilogram, uzaklık metre olmalı.`,
      "İki çekişin çifti F × 0,4 m'dir. İki yatak onu 0,6 m arayla karşılar.",
    ]);
    // Rotorun sabit tutulan ölçüleri öğrencinin okuduğu yerde de yazar.
    expect(assumptions.map(squash)).toEqual(expect.arrayContaining([
      "Disklerin fazlalık dışındaki kısmı kusursuz dengelidir; her fazlalık 50 g'dır ve eksenden 100 mm uzaktadır",
      "Yatak arası 600 mm'dir; diskler sol yataktan 100 mm ve 500 mm uzaktadır",
      'Rotor milin ortasına göre bakışıktır; iki yatağın çekişi bu yüzden hep eşit büyüklüktedir',
      'M, çekişler milin ortasına taşınınca geriye kalan kuvvet çiftidir',
      'Yandan bakışta ok, çekişin o andaki düşey parçasıdır; soluk şeridin yarısı ve yatakta yazan sayı çekişin tamamıdır',
    ]));
  });

  it('derinleşte yön ve koşul bildiren cümleler tam metniyledir', () => {
    const { applications, breaks, derivation } = concept.data;
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([['jant', 'genuine', 'dik-tek'], ['vantilator', 'genuine', undefined], ['kaplin', 'misattributed', undefined]]);
    expect(card('jant')).toMatch(/^Lastikçideki balans makinesi tekerleği döndürür ve jantın iç ile dış kenarına ayrı ayrı ağırlık ister: iki kenar iki düzeltme düzlemidir\./u);
    expect(card('jant')).toContain('Tek kenara takılan ağırlık tekerleğin zıplamasını giderse de geriye onu yalpalatan bir kuvvet çifti bırakabilir. Çekiş hızın karesiyle büyüdüğü için titreme şehir içinde değil, otoyolda duyulur.');
    expect(card('vantilator')).toMatch(/Kanatlar hemen hemen aynı düzlemdedir: ağırlık fazlalığı kendi düzleminde karşılar, geriye belirgin bir kuvvet çifti kalmaz\.$/u);
    expect(card('kaplin')).toMatch(/yük bir fazlalıktan gelmez\. Ağırlık takmak değil, eksenleri hizalamak gerekir\.$/u);
    expect(breaks.map(({ condition, why }) => [condition, squash(why)])).toEqual([
      ['Mil esniyorsa', 'Kritik hızına yaklaşan mil yay gibi eğilir ve yeni bir kaçıklık doğurur. Bu kaçıklığın büyüklüğü dönme hızına bağlıdır: iki düzlemde kurulan denge başka bir hızda bozulur.'],
      ['Rotor ince bir diskse', 'Bütün fazlalıklar hemen hemen aynı düzlemdedir. Statik denge çoğu zaman yeter, tek ağırlık da onu sağlar.'],
      ['Hız değişiyorsa', 'Hızlanan ya da yavaşlayan rotorda fazlalıklar mili dönme yönü boyunca da zorlar. Bu hesap sabit hız içindir.'],
      ['Fazlalık yer değiştiriyorsa', 'Kir tutan kanat, aşınan taş ya da gevşeyen parça dengeyi yeniden bozar. Dengeleme, yapıldığı andaki rotor içindir.'],
    ]);
    expect(derivation.map((step) => squash(step.text))).toEqual([
      "Çemberde dönen kütlenin ivmesi merkeze doğru r·ω²'dir; bu kuvveti ona mil uygular. Kütle de mili aynı büyüklükte, dışa, kendi bulunduğu yana çeker.",
      'Mil rijittir ve ekseni yer değiştirmez: çekişlerin toplamı bütünüyle yataklara geçer.',
      'Sol yatağa göre moment alındı: x sol yataktan uzaklıktır, L iki yatağın arasıdır.',
      'İki çekiş de sıfırsa iki toplam da sıfırdır. ω² her terimde ortaktır ve sadeleşir: bir hızda dengelenen rijit rotor her hızda dengededir.',
      'Geriye M momentli bir kuvvet çifti kalır; onu iki yatak eşit ve zıt çekişle karşılar. Tek ağırlık tek kuvvet verir ve bir çifti karşılayamaz.',
    ]);
    const mistake = (id: string) => Object.fromEntries(Object.entries(concept.misconceptions.find((entry) => entry.id === id)!.data).map(([key, value]) => [key, squash(String(value))]));
    expect(mistake('unbalance-pull-linear').whyWrong).toMatch(/Merkeze doğru ivmesi bu ikisinin çarpımıdır; o da, onu sağlayan kuvvet de dört katına çıkar\.$/u);
    expect(mistake('unbalance-pull-linear').correct).toMatch(/^Çekiş hızın karesiyle büyür: F = m·r·ω²\./u);
    expect(mistake('opposite-weight-anywhere').whyWrong).toMatch(/Toplamları sıfırlanır, momentleri sıfırlanmaz: yeni bir kuvvet çifti doğar\.$/u);
    expect(mistake('opposite-weight-anywhere').correct).toMatch(/^Tek fazlalığı tek ağırlık karşılar, ama ancak onunla aynı düzleme takılınca\. Oraya takılamıyorsa ya da fazlalıklar dağınıksa iki düzleme birer ağırlık gerekir\.$/u);
    expect(mistake('static-balance-is-enough').correct).toMatch(/Fazlalıklar aynı düzlemdeyse rotor dururken bakmak yeter; milin boyunca dağılmışsa rotoru döndürerek ölçmek gerekir\.$/u);
  });
});
