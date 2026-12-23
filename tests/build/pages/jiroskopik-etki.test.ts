import { describe, expect, it } from 'vitest';
import { LEGEND, readoutRows } from '@/components/sims/gyroscope/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { GyroscopeParams } from '@/lib/sim/gyroscope.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, CARD_KEY, comma, conceptOf, gridOf, PROSE_KEY, simOf, squash } from '../support/page';

/**
 * Jiroskopik Etki sayfasına özgü iddialar. Beklenen sayılar elle yazılmış formüllerden (m = 2,5 kg, k = 0,28 m), yönler
 * burada yazılan vektörel çarpımdan gelir; ürünün fizik işlevleri kullanılmaz.
 */
const GYROSCOPE = 'me.dynamics.spatial-rotation.gyroscopic-effect';

type Vec = readonly [number, number, number];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const INERTIA = 2.5 * 0.28 * 0.28;
const WEIGHT = 2.5 * 9.81;
/** Teker mafsalın sağındayken (+x) ağırlığın momenti ve H oku; üstten bakışta y yukarı, z göze doğrudur. */
const momentAt = (d: number): Vec => cross([d, 0, 0], [0, 0, -WEIGHT]);
const spinAt = (omega: number, spin: string): Vec => [(spin === 'out' ? 1 : -1) * INERTIA * omega, 0, 0];
const near = (a: number, b: number, share = 1e-9) => Math.abs(a / b - 1) < share;

describe('Jiroskopik Etki', () => {
  const concept = conceptOf(GYROSCOPE);
  const config = concept.data.sim!;
  const sim = simOf(concept);
  const controls = new Set([...config.primary, ...config.secondary]);
  const open = sim.normalize(config.defaults) as unknown as GyroscopeParams;
  const demoEnd = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...open }) as unknown as GyroscopeParams;
  const values = (id: 'omega' | 'd'): number[] => (controls.has(id) ? gridOf(sim.range(id, { ...open })) : [open[id]]);
  const spins = controls.has('spin') ? (['out', 'in'] as const) : [open.spin];
  /** Sayfadaki kontrollerin ulaşabildiği bütün durumlar */
  const grid: GyroscopeParams[] = values('omega').flatMap((omega) => values('d').flatMap((d) => spins.map((spin) => ({ omega, d, spin }))));
  const solve = (params: SimParams | GyroscopeParams) => sim.solve({ ...params }) as Record<string, number> & { clockwise: boolean };
  const met = (id: string, params: SimParams | GyroscopeParams): boolean =>
    evaluateConditions(config.challenges.find((task) => task.id === id)!.conditions, { ...params, ...sim.solve({ ...params }) });
  const shown = (params: SimParams | GyroscopeParams, id: string) => squash(readoutRows(sim.solve({ ...params }), false).find((row) => row.id === id)!.value);
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
  const rate = (omega: number, d: number) => (WEIGHT * d) / (INERTIA * omega);
  const turn = (omega: number, d: number) => (2 * Math.PI) / rate(omega, d);

  it('kapının tek doğru seçeneği, gösteri sonundaki dolanma hızının açılıştakine oranıdır; açıklamalar modelin sayılarını yazar', () => {
    const { options, prompt } = concept.data.predict;
    // Gösteri yalnızca tekeri iki kat hızlandırır: kapının sorduğu değişiklik.
    expect(demoEnd).toEqual({ ...open, omega: 2 * open.omega });
    const ratio = solve(demoEnd).rate! / solve(open).rate!;
    expect(ratio).toBeCloseTo(rate(60, 0.15) / rate(30, 0.15), 12);
    const right = near(ratio, 2) ? 'iki-kat' : near(ratio, 0.5) ? 'yari' : near(ratio, 1) ? 'ayni' : 'hiçbiri';
    expect(options.filter((option) => option.correct).map((option) => option.id)).toEqual([right]);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['iki-kat', 'İki katına çıkardı'],
      ['yari', 'Yarıya inerdi'],
      ['ayni', 'Aynı kalırdı'],
    ]);
    expect(squash(prompt)).toBe(
      'Hızla dönen bir teker, milinin bir ucundan direğin tepesindeki mafsala oturuyor. Düşmüyor: mil yatay kalıyor ve direğin çevresinde yavaşça dolanıyor. ' +
        'Teker iki kat hızlı dönseydi, başka her şey aynı olsaydı, dolanma hızı ne olurdu?',
    );
    const numbers = `Dolanma ${comma(rate(30, 0.15), 2)} rad/s'den ${comma(rate(60, 0.15), 2)} rad/s'ye iner`;
    const turns = `bir tur ${comma(turn(30, 0.15), 1)} s yerine ${comma(turn(60, 0.15), 1)} s sürer.`;
    expect(numbers).toBe("Dolanma 0,63 rad/s'den 0,31 rad/s'ye iner");
    expect(turns).toBe('bir tur 10,0 s yerine 20,1 s sürer.');
    expect(options.map((option) => squash(option.feedback))).toEqual([
      `${numbers}; ${turns} Mili dolandıran, tekerin dönmesi değil ağırlığın momentidir.`,
      `${numbers}; ${turns} Ağırlığın momenti aynı, çevirdiği açısal momentum iki katıdır.`,
      `Aynı kalan, ağırlığın momentidir. Çevirdiği açısal momentum ise iki katına çıkar: d${numbers.slice(1)}.`,
    ]);
  });

  it('hazır ayarlar: durumları ve sayıları elle; adları aralığın gerçek uçlarıdır; hiçbiri hiçbir durumdan görev bitirmez', () => {
    expect(config.presets.map(({ label, values: state }) => [label, state])).toEqual([
      ['En yavaş dolanma', { omega: 60, d: 0.05, spin: 'out' }],
      ['En hızlı dolanma', { omega: 20, d: 0.2, spin: 'out' }],
      ['Ters yönde dönen teker', { omega: 30, d: 0.15, spin: 'in' }],
    ]);
    const [slow, fast, reverse] = config.presets.map((preset) => preset.values) as [SimParams, SimParams, SimParams];
    const rates = grid.map((state) => solve(state).rate!);
    expect(solve(slow).rate).toBe(Math.min(...rates));
    expect(solve(fast).rate).toBe(Math.max(...rates));
    expect({ ...reverse, spin: 'out' }).toEqual({ ...open });
    const m = (d: number) => comma(WEIGHT * d + 1e-12, 2);
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `Moment ${m(0.05)} N·m, teker 60 rad/s: bir tur ${comma(turn(60, 0.05), 1)} s, saatin saniye ibresi kadar.`,
      `Moment ${m(0.2)} N·m, teker 20 rad/s: bir tur ${comma(turn(20, 0.2), 1)} s.`,
      `Açılıştaki teker, ters yönde döner. H oku tekerin tersine bakar; bir tur yine ${comma(turn(30, 0.15), 1)} s, ama saat yönünde.`,
    ]);
    // "tekerin tersine": teker +x'te, ters dönen tekerin oku −x'e bakar.
    expect(spinAt(30, reverse.spin as string)[0]).toBeLessThan(0);
    // "saniye ibresi kadar": bir turu bir dakikadır.
    expect(turn(60, 0.05) / 60).toBeCloseTo(1, 2);
    expect([shown(reverse, 'turn'), shown(reverse, 'direction'), shown(open, 'direction')]).toEqual([shown(open, 'turn'), 'saat yönünde', 'saat yönünün tersine']);
    for (const start of grid) {
      for (const preset of config.presets) {
        const after = sim.normalize(preset.values, { ...start });
        expect(after).toEqual(preset.values);
        for (const task of config.challenges) expect(met(task.id, after), `${preset.id} ${task.id}`).toBe(false);
      }
    }
  });

  it('görevler: tamamlayan durumlar sayılır; açılıştan da gösteri sonundan da tek kontrolle bitmez; tablo aynı kararı verir', () => {
    expect(grid).toHaveLength(41 * 16 * 2);
    const done = (id: string) => grid.filter((state) => met(id, state));
    expect(done('ters-yon')).toHaveLength(96);
    expect(new Set(done('ters-yon').map(({ spin }) => spin))).toEqual(new Set(['in']));
    expect(done('hizli-teker')).toHaveLength(2 * 22);
    expect([Math.min(...done('hizli-teker').map(({ d }) => d)), Math.max(...done('hizli-teker').map(({ omega }) => omega))]).toEqual([0.17, 59]);
    for (const start of [open, demoEnd]) {
      for (const task of config.challenges) {
        expect(met(task.id, start), task.id).toBe(false);
        for (const id of ['omega', 'd'] as const) for (const value of values(id)) expect(met(task.id, { ...start, [id]: value }), `${task.id} ${id} ${value}`).toBe(false);
        expect(met(task.id, { ...start, spin: 'in' }), task.id).toBe(false);
      }
    }
    // Yönü çevirdikten sonra: açılışta yalnızca en yakın yer, gösteri sonunda altı uzaklık bitirir.
    expect(values('d').filter((d) => met('ters-yon', { ...open, spin: 'in', d }))).toEqual([0.05]);
    expect(values('d').filter((d) => met('ters-yon', { ...demoEnd, spin: 'in', d }))).toEqual([0.05, 0.06, 0.07, 0.08, 0.09, 0.1]);
    expect(values('d').filter((d) => met('hizli-teker', { ...open, omega: 50, d }))).toEqual([0.17, 0.18, 0.19, 0.2]);
    const mismatched = grid.filter((state) => {
      const seconds = Number(shown(state, 'turn').replace(' s', '').replace(',', '.'));
      return met('ters-yon', state) !== (shown(state, 'direction') === 'saat yönünde' && seconds >= 30) || met('hizli-teker', state) !== (state.omega >= 50 && seconds <= 15);
    });
    expect(mismatched).toEqual([]);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; kilitli metin kapının cevabını söylemez', () => {
    type Check = () => boolean;
    const sabit: Check = () => true;
    const every = (test: (state: GyroscopeParams, q: Record<string, number> & { clockwise: boolean }) => boolean): Check => () => grid.every((state) => test(state, solve(state)));
    const gate: Check = () => near(solve(demoEnd).moment!, solve(open).moment!) && shown(open, 'rate') === '0,63 rad/s' && shown(demoEnd, 'rate') === '0,31 rad/s' && shown(open, 'turn') === '10,0 s' && shown(demoEnd, 'turn') === '20,1 s';
    // Duran teker momentin ekseni çevresinde dönmeye başlar: tekerin hızı M × r, aşağı.
    const falls = every(({ d }) => cross(momentAt(d), [d, 0, 0])[2] < 0);
    // Moment yatay ve mile diktir; H okunun ucunu yatay düzlemde yana iter, boyunu değiştirmez.
    const sideways = every(({ omega, d, spin }) => {
      const [m, h] = [momentAt(d), spinAt(omega, spin)];
      return m[2] === 0 && Math.abs(m[0]) < 1e-12 && m[1] > 0 && h[2] === 0 && m[0] * h[0] + m[1] * h[1] === 0;
    });
    const live = every(({ d }, q) => near(q.moment!, WEIGHT * d));
    const ratio = every(({ omega, d }, q) => near(q.rate! * INERTIA * omega, WEIGHT * d));
    // Yay = açı × yarıçap = M × 1 s
    const wedge = every(({ omega, d }, q) => near(((q.sweep! * Math.PI) / 180) * INERTIA * omega, WEIGHT * d * 1));
    const direction = every(({ omega, d, spin }, q) => cross(spinAt(omega, spin), momentAt(d))[2] < 0 === q.clockwise && q.clockwise === (spin === 'in'));
    const support: Check = () => comma(WEIGHT, 1) === '24,5' && grid.every((state) => near(solve(state).weight!, WEIGHT));
    const doubles: Check = () => values('omega').every((omega) => values('d').filter((d) => d <= 0.1).every((d) => near(solve({ omega, d: 2 * d }).rate! / solve({ omega, d }).rate!, 2) && near(solve({ omega, d: 2 * d }).moment! / solve({ omega, d }).moment!, 2)));
    /** Ω düşey, H yatay: |Ω × H| = I·ω·Ω; geminin baş vurmasında Ω enine, H boyunadır. */
    const reversed: Check = () => near(Math.hypot(...cross([0, 0, 0.2], [0, 20 * 300, 0])), 20 * 300 * 0.2) && near(Math.hypot(...cross([0.2, 0, 0], [0, 20 * 300, 0])), 20 * 300 * 0.2);
    /** Sağ el: +x'e bakan eksen çevresinde dönen teker, +x'ten bakana saat yönünün tersine döner (y'den z'ye). */
    const rightHand: Check = () => cross([1, 0, 0], [0, 1, 0])[2] === 1 && cross([1, 0, 0], [0, 0, 1])[1] === -1;
    const longer = every(({ omega, d }) => (omega === 60 || turn(omega + 1, d) > turn(omega, d)) && (d <= 0.05 || turn(omega, d - 0.01) > turn(omega, d)));
    const reversedTask: Check = () => direction() && momentAt(0.1)[1] > 0;
    const bigger = every(({ d }) => d >= 0.2 || solve({ ...open, d: Math.round((d + 0.01) * 100) / 100 }).moment! > solve({ ...open, d }).moment!);
    const onlyDistance: Check = () => bigger() && grid.every(({ omega, d, spin }) => solve({ omega, d, spin }).moment === solve({ omega: 30, d, spin: 'out' }).moment);

    const table: Array<[string, Check]> = [
      ['Bir tekeri milinin tek ucundan direğin tepesine oturtup bırak: devrilir.', falls],
      ['Aynı teker hızla dönüyorsa devrilmez, direğin çevresinde dolanır.', sideways],
      ['Ağırlığı yerinde duruyor; öyleyse tekeri neden indiremiyor?', support],
      // Kapı
      ['Hızla dönen bir teker, milinin bir ucundan direğin tepesindeki mafsala oturuyor.', sabit],
      ['Düşmüyor: mil yatay kalıyor ve direğin çevresinde yavaşça dolanıyor.', () => sideways() && solve(open).turn! >= 10],
      ['Teker iki kat hızlı dönseydi, başka her şey aynı olsaydı, dolanma hızı ne olurdu?', () => demoEnd.omega === 2 * open.omega],
      ["Dolanma 0,63 rad/s'den 0,31 rad/s'ye iner; bir tur 10,0 s yerine 20,1 s sürer.", gate],
      ['Mili dolandıran, tekerin dönmesi değil ağırlığın momentidir.', () => doubles() && gate()],
      ['Ağırlığın momenti aynı, çevirdiği açısal momentum iki katıdır.', gate],
      ['Aynı kalan, ağırlığın momentidir.', gate],
      ["Çevirdiği açısal momentum ise iki katına çıkar: dolanma 0,63 rad/s'den 0,31 rad/s'ye iner.", gate],
      // "Ne oluyor?"
      ['Dönen tekerin açısal momentumu H bir oktur: mil boyunca uzanır, boyu kütle atalet momenti çarpı dönme hızıdır (I·ω; ω şu an ).', () => ratio() && every((state, q) => q.omega === state.omega)()],
      ['Yönünü sağ el kuralı verir: parmakların tekerin döndüğü yönde kıvrılınca başparmağın oku gösterir.', rightHand],
      ['Moment de bir oktur ve H okunun ucunu kendi yönünde iter.', direction],
      ['Ağırlığın mafsala göre momenti (M, şu an ) yataydır ve mile diktir.', () => sideways() && live()],
      ['Dönmeyen tekerde itiş sıfırdan bir dönme kurar: teker devrilir.', falls],
      ['Hızla dönen tekerde H oku uzundur: aynı itiş onu yana çevirir, mil de onunla döner.', sideways],
      ['Teker düşmez, mafsalın çevresinde dolanır (presesyon).', sideways],
      ["Ağırlık yok olmamıştır: 24,5 N'un hepsini mafsal taşır.", support],
      ['Üstten bakışta boyalı dilimin yayı momentin bir saniyelik itişi, yarıçapı H okudur.', wedge],
      ['Açısı ikisinin oranıdır: Ω = M/H.', () => wedge() && ratio()],
      ['Tersi de geçerlidir: dönen bir parçanın eksenini, ona dik bir eksen çevresinde Ω hızıyla çevirirsen yataklar I·ω·Ω kadar jiroskopik moment uygular; yatay dönüş yapan uçağın motorunda olduğu gibi.', reversed],
      // Formülün notu
      ['Ω dolanma, ω dönme hızı; I kütle atalet momenti; d mafsaldan tekere uzaklık.', sabit],
      ['Teker hızlı dönüyor, mil yatay kalıyorsa geçerlidir.', every(({ omega }, q) => q.rate! / omega < 0.07)],
      // "Akılda kalsın"
      ['Moment, açısal momentum okunun ucunu iter.', direction],
      ['Ağırlığın momenti yatay ve mile diktir: ok aşağı değil, yana döner.', sideways],
      ['Dolanma hızı Ω = M/(I·ω).', ratio],
      ['Aynı teker aynı hızla dönerken moment iki katına çıkarsa dolanma da iki kat hızlanır.', doubles],
      ['Dalgada baş vuran gemi türbininin eksenini de çevirir; yataklar bunun için I·ω·Ω kadar moment uygular.', reversed],
      ['Hızla dönen teker neden düşmek yerine yana dolanır?', sideways],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler
      ['Mili üstten bakınca saat yönünde dolandır; bir tur en az 30 s sürsün.', reversedTask],
      ['saat yönünde, tur ≥ 30 s', reversedTask],
      ['Yönü H oku belirler.', direction],
      ['Turu iki şey uzatır: daha uzun bir ok ya da ucunu daha az iten bir moment.', longer],
      ['Ağırlık okun ucunu yine aynı yana itti; ok ters baktığı için mil ters yöne dolandı.', reversedTask],
      ["Teker en az 50 rad/s ile dönsün; mil yine de bir turu en çok 15 s'de bitirsin.", sabit],
      ['ω ≥ 50, tur ≤ 15 s', sabit],
      ['Uzun oku çabuk çevirmek için ucunu daha çok itmelisin.', doubles],
      ['Ağırlık aynıyken momenti ne büyütür?', onlyDistance],
      ['Uzaktaki tekerin ağırlığı daha büyük moment verir; bu moment uzun oku da çabuk çevirir.', () => bigger() && grid.filter((state) => met('hizli-teker', state)).every(({ d }) => d > open.d)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...sentencesOf(bodyProse(concept.body).replaceAll('**', '')),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((task) => [task.goal, task.short ?? '', task.hint, task.success].flatMap(sentencesOf)),
    ].map(squash);
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect([...checks].filter(([, check]) => !check()).map(([sentence]) => sentence)).toEqual([]);

    // Kapının cevabı dolanma hızının değişimidir: canlı yazılmaz, kilidin altındaki metin söylemez.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['omega', 'moment']);
    const lockedText = [squash(bodyProse(concept.body)), ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].join(' ');
    expect(lockedText).not.toMatch(/yarıya|yavaş|ters orantı|0,63|0,31|10,0|20,1|dönme hızı (?:art|büyü|iki)|daha az/iu);
    // Kapıya bağlı yanılgı listenin başında (kapalı kapının özetinde) durmaz ve kartı cevabı yazmaz.
    const own = predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(own).toEqual(['fast-spin-fast-precession']);
    expect(concept.data.misconceptions.map((ref) => ref.id)).toEqual(['spinning-cancels-weight', 'moment-tips-its-own-way', own[0]]);
    const card = concept.misconceptions.find((entry) => entry.id === own[0])!.data;
    expect(`${card.whyWrong} ${card.correct}`).not.toMatch(/yarı|yavaş|azal|ters orantı|küçül|\d/iu);
    expect(concept.time.core.seconds, 'çekirdek süresi en çok 420 s').toBeLessThanOrEqual(420);
  });

  it('quiz: doğru seçenekler elle hesaptan ve vektörel çarpımdan; yerleri değişir, biçimleriyle ayrılmaz; yanılgının cevabı seçeneklerdedir', () => {
    type Item = { id: string; prompt: string; options: Array<{ id: string; label: string }>; correct: string; explanation: string; misconception?: { id: string } };
    const items = concept.cards.quiz as Item[];
    const [hung, pushed, twins] = items as [Item, Item, Item];
    expect(items.map((item) => item.correct)).toEqual(['a', 'b', 'c']);
    expect(items.map((item) => item.misconception!.id)).toEqual(concept.data.misconceptions.map((ref) => ref.id));
    const labels = (item: Item) => item.options.map((option) => squash(option.label));
    const right = (item: Item) => squash(item.options.find((option) => option.id === item.correct)!.label);

    // İpe asılı teker: ip bütün ağırlığı taşır; yanılgının cevabı sıfırdır.
    expect(squash(hung.prompt)).toBe("Hızla dönen 3 kg'lık bir tekeri milinin tek ucundan ipe asıyorsun; mil yatay kalıp yavaşça dolanıyor. İpin üst ucundaki yaylı terazi yaklaşık ne gösterir?");
    expect(labels(hung)).toEqual([`${Math.round(3 * 9.81)} N`, `${Math.round((3 * 9.81) / 2)} N`, '0 N']);
    expect(right(hung)).toBe('29 N');
    expect(squash(hung.explanation)).toBe(`Teker ne yükseliyor ne alçalıyor: ipin kuvveti ağırlığa eşittir, 3 × 9,81 = ${comma(3 * 9.81, 1)} N. Dönmek ağırlığı azaltmaz.`);

    // İki elle tutulan mil: x sağa, y ileri, z yukarı. Sağ uç ileri, sol uç geri: moment tavana bakar, H okunun (sağa) ucu yukarı gider.
    const couple = ([1, -1] as const).map((side) => cross([side, 0, 0], [0, side, 0])).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
    expect(couple).toEqual([0, 0, 2]);
    const named = (v: Vec) => (v[2] > 0 ? 'Yukarı' : v[2] < 0 ? 'Aşağı' : v[1] > 0 ? 'İleri' : 'Geri');
    expect(right(pushed)).toBe(named(couple));
    // Dönmeyen teker momentin ekseni çevresinde döner: sağ uç M × x yönünde gider.
    expect(labels(pushed)).toContain(named(cross(couple, [1, 0, 0])));
    expect(labels(pushed)).toEqual(['İleri', 'Yukarı', 'Aşağı']);
    expect(squash(pushed.prompt)).toBe('Dönen bir tekerin milini iki ucundan tutuyorsun; H oku sağ eline bakıyor. Sağ ucu ileri itip sol ucu kendine çekiyorsun; bu çiftin moment oku tavanı gösterir. Sağ uç hangi yöne kayar?');
    expect(squash(pushed.explanation)).toBe('H okunun ucu moment okunun gösterdiği yöne gider. Teker dönmeseydi sağ uç ileri giderdi.');

    // Özdeş iki jiroskop: moment aynı, hızlı dolananın tekeri daha yavaş döner.
    const spinOf = (precession: number) => (WEIGHT * 0.1) / (INERTIA * precession);
    expect(labels(twins)).toEqual(['Hızlı dolananın', 'İkisinin de aynı', 'Yavaş dolananın']);
    expect(right(twins)).toBe(spinOf(0.2) > spinOf(0.4) ? 'Yavaş dolananın' : 'Hızlı dolananın');
    expect(squash(twins.prompt)).toBe('Milleri yatay, özdeş iki oyuncak jiroskoptan biri öbüründen hızlı dolanıyor. Hangisinin tekeri daha hızlı dönüyor?');
    expect(squash(twins.explanation)).toBe('Momentleri aynı; yavaş dolananın açısal momentumu, yani dönme hızı daha büyüktür. Sürtünme tekeri yavaşlattıkça dolanma bu yüzden hızlanır.');
    expect(rate(20, 0.1)).toBeGreaterThan(rate(30, 0.1));

    for (const item of items) {
      const lengths = item.options.map((option) => option.label.length);
      expect(Math.max(...lengths) - Math.min(...lengths), item.id).toBeLessThanOrEqual(2);
    }
    // Doğru seçenek çekirdekte yazmaz; seçenek bir hazır ayar düğmesinin adını taşımaz.
    const coreText = squash([bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text)].join(' ')).toLocaleLowerCase('tr');
    for (const item of items) expect(coreText).not.toContain(right(item).toLocaleLowerCase('tr'));
    const names = config.presets.map((preset) => preset.label);
    for (const option of items.flatMap((item) => item.options)) expect(names).not.toContain(option.label);
  });

  it('ana formül, öbür formül, tekrar kartları ve türetim tam metinle; bağıntılar elle hesapla doğrulanır', () => {
    const [main, moment] = concept.data.formulas as [(typeof concept.data.formulas)[number], (typeof concept.data.formulas)[number]];
    expect([main.id, main.latex, main.depth]).toEqual(['presesyon', '\\Omega = \\frac{M}{H} = \\frac{m\\,g\\,d}{I\\,\\omega}', false]);
    expect((2.5 * 9.81 * 0.15) / (INERTIA * 30)).toBeCloseTo(solve(open).rate!, 12);
    expect([moment.id, moment.latex, moment.depth]).toEqual(['jiroskopik-moment', '\\vec{M} = \\vec{\\Omega} \\times \\vec{H}, \\qquad M = I\\,\\omega\\,\\Omega', true]);
    expect(squash(moment.note!)).toBe('Ω, dönme eksenini çevirdiğin hızdır. İkinci yazım, çevirme ekseni dönme eksenine dikken geçerlidir.');
    // Ω × H = M, iki dönme yönünde de: tekere doğru bakan okta Ω yukarı, tekerin tersine bakanda aşağıdır.
    for (const spin of ['out', 'in'] as const) {
      const signed = (spin === 'out' ? 1 : -1) * rate(30, 0.15);
      cross([0, 0, signed], spinAt(30, spin)).forEach((value, i) => expect(value).toBeCloseTo(momentAt(0.15)[i]!, 12));
    }

    expect(Object.fromEntries(concept.cards.flashcards.map((entry) => [entry.id, squash(entry.back)]))).toEqual({
      f1: "Mil boyunca uzanır; yönünü sağ el kuralı verir. Boyu H = I·ω'dır.",
      f2: 'Ağırlığın momenti yatay ve mile diktir. Açısal momentum okunun ucunu yana iter; teker devrilmek yerine yana dolanır.',
      f3: 'Ω = M/(I·ω): ağırlığın momentiyle artar, tekerin dönme hızıyla ve atalet momentiyle azalır.',
      f4: 'I·ω·Ω: jiroskopik moment. Bunu parçanın yatakları uygular.',
    });
    expect([rate(30, 0.16) > rate(30, 0.15), rate(31, 0.15) < rate(30, 0.15)]).toEqual([true, true]);

    const { derivation } = concept.data;
    expect(derivation.map((step) => step.latex)).toEqual([
      'H = I\\,\\omega, \\qquad I = m\\,k^2',
      '\\vec{M} = \\frac{d\\vec{H}}{dt}',
      '\\left|\\frac{d\\vec{H}}{dt}\\right| = H\\,\\Omega',
      'm\\,g\\,d = m\\,k^2\\,\\omega\\,\\Omega \\quad\\Rightarrow\\quad \\Omega = \\frac{g\\,d}{k^2\\,\\omega}',
      '\\vec{M} = \\vec{r} \\times \\vec{W}: \\quad \\hat{x} \\times (-\\hat{z}) = \\hat{y}',
    ]);
    const parts = (latex: string) => latex.replace(/\\(?:begin|end)\{gathered\}|\\\\|\\quad|\\Rightarrow|[,\s]/gu, '');
    for (const step of derivation) if (step.latexNarrow) expect(parts(step.latexNarrow), step.title).toBe(parts(step.latex!));
    // Kütle sadeleşir; yön: x × (−z) = y.
    expect((9.81 * 0.15) / (0.28 ** 2 * 30)).toBeCloseTo(rate(30, 0.15), 12);
    expect(cross([1, 0, 0], [0, 0, -1])).toEqual([-0, 1, 0]);
    expect(squash(derivation[0]!.text)).toBe('Teker kendi ekseni çevresinde döner; açısal momentumu mil boyuncadır. k atalet yarıçapıdır; bu tekerde çemberin yarıçapı, 0,28 m.');
    expect(squash(derivation[3]!.text)).toBe('Kütle sadeleşir: yarıçapı, mafsala uzaklığı ve dönme hızı aynıysa ağır teker de hafif teker de aynı hızla dolanır.');
    expect(squash(derivation[4]!.text)).toBe(
      'Üstten bakışta x sağa, y yukarı, z göze doğrudur; r mafsaldan tekere uzanır. Teker sağdayken ağırlık W, −z yönünde çeker; momentin oku y yönündedir. ' +
        'Sağa bakan H okunun ucu o yana gider: mil saat yönünün tersine dolanır.',
    );
    // Sabitler, geçerlilik sınırı ve çizimin yanındaki açıklama aynı tekeri anlatır.
    expect(squash(concept.data.assumptions[0]!)).toBe(`Teker 2,5 kg'dır; kütlesi 0,28 m yarıçaplı çemberindedir (atalet yarıçapı k). I = m·k² = ${comma(INERTIA, 3)} kg·m²`);
    expect(squash(LEGEND[0].text)).toContain('Teker: 2,5 kg, yarıçapı 0,28 m');
    const share = Math.max(...grid.map(({ omega, d }) => rate(omega, d) / omega));
    expect([share < 0.07, share > 0.06]).toEqual([true, true]);
    expect(squash(concept.data.assumptions[4]!)).toBe("Teker hızlı döner: simülasyonda dolanma hızı dönme hızının %7'sini geçmez");
    // Dolanan tekerin merkezcil kuvveti m·Ω²·d, bütün ızgarada
    const inward = Math.max(...grid.map(({ omega, d }) => 2.5 * rate(omega, d) ** 2 * d));
    expect(squash(concept.data.assumptions[3]!)).toBe(`Çizimdeki mafsal tepkisi düşeydir; tekeri çember üstünde tutan küçük yatay kuvvet (en çok ${comma(inward, 1)} N) çizilmez`);
  });

  it('çözümlü örnek (uçağın motoru) ve "Sıra sende" elle hesapla ve vektörel çarpımla aynıdır', () => {
    const { worked } = concept.data;
    const omega = (2 * Math.PI * 3000) / 60;
    const moment = 20 * omega * 0.2;
    expect([comma(omega, 2), comma(moment, 1), (moment / 1.2).toFixed(0)]).toEqual(['314,16', '1256,6', '1047']);
    expect(squash(worked.intro)).toBe(
      "Motorun dönen parçasının (rotor) kütle atalet momenti 20 kg·m², hızı 3000 d/dk. Uçak yatay bir dönüşte rotorun eksenini 0,2 rad/s ile çeviriyor. Rotoru taşıyan iki yatağın arası 1,2 m. Dönüş her yatağa ne kadar kuvvet ekler?",
    );
    expect(worked.steps.map((step) => [step.title, step.latex ?? '', squash(step.text)])).toEqual([
      ['Dönme hızı', '', 'ω = 2π × 3000/60 = 314,16 rad/s'],
      ['Jiroskopik moment', 'M = I\\,\\omega\\,\\Omega', '20 kg·m² × 314,16 rad/s × 0,2 rad/s = 1256,6 N·m'],
      ['Yataklardaki çift', '', 'Bu momenti 1,2 m arayla etkiyen eşit ve zıt iki kuvvet verir: 1256,6 N·m / 1,2 m = 1047 N.'],
      ['Yönü', '', 'H oku ileri bakıyor ve uçak sola dönüyorsa okun ucu sola gider; momentin oku da sola bakar. Bu çiftin kuvvetleri düşeydir: ön yatak rotoru aşağı, arka yatak yukarı iter.'],
    ]);
    // x sağa, y ileri, z yukarı. Sola dönüş +z; H ileri: rotora uygulanan moment −x (sol).
    const applied = cross([0, 0, 0.2], [0, 20 * omega, 0]);
    expect([Math.sign(applied[0]), applied[1], applied[2]]).toEqual([-1, 0, 0]);
    // Ön yatağın (y = +0,6 m) aşağı, arka yatağın yukarı ittiği çift tam bu momenttir.
    const force = moment / 1.2;
    const couple = cross([0, 0.6, 0], [0, 0, -force])[0] + cross([0, -0.6, 0], [0, 0, force])[0];
    expect(couple).toBeCloseTo(applied[0], 9);

    const { faded } = worked;
    expect(faded.given).toEqual({ omega: 25, d: 0.08, spin: 'out' });
    expect(squash(faded.prompt)).toBe(
      "2,5 kg'lık tekerin kütle atalet momenti 0,196 kg·m². Teker mafsaldan 0,08 m uzakta, 25 rad/s ile dönüyor; mil yatay. Ağırlığın mafsala göre momentini ve milin dolanma hızını bul.",
    );
    const answers = solve(faded.given);
    expect(faded.fields.map((field) => [squash(field.label), field.unit, Number(answers[field.quantity!]!.toFixed(3))])).toEqual([
      ['Ağırlığın momenti M', 'N·m', 1.962],
      ['Dolanma hızı Ω', 'rad/s', 0.4],
    ]);
    expect([2.5 * 9.81 * 0.08, (2.5 * 9.81 * 0.08) / (0.196 * 25)].map((value) => Number(value.toFixed(3)))).toEqual([1.962, 0.4]);
    expect(faded.fields.map((field) => squash(field.hint))).toEqual(["Kuvvet m·g'dir, kolu mafsaldan tekere uzaklıktır.", 'Önce açısal momentumu bul: H = I·ω. Sonra momenti ona böl.']);
  });

  it('gerçek dünya kartları, sınırlar ve yanılgılar: yönler vektörel çarpımdan; sayfadaki her sayının kaynağı vardır', () => {
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    expect(concept.data.applications.map(({ id, verdict }) => [id, verdict])).toEqual([['topac', 'genuine'], ['ucak', 'genuine'], ['dunya', 'genuine'], ['frizbi', 'partial']]);
    // Yatay dönüş: moment yatay (−x), rotor boyunca dizilen yatakların kuvvetleri ona dik, yani düşeydir.
    expect(card('ucak')).toContain('Yatay dönüşte bu momentin kuvvetleri yatay değil, düşeydir.');
    const [bearing, moment] = [[0, 1, 0], cross([0, 0, 1], [0, 1, 0])] as [Vec, Vec];
    expect(cross(moment, bearing).map(Math.abs)).toEqual([0, 0, 1]);
    expect(card('dunya')).toContain("Dünya'nın açısal momentumu çok büyüktür: ekseni bir turu yaklaşık 26 bin yılda bitirir.");
    expect(concept.data.applications.find((entry) => entry.preset)!.id).toBe('dunya');
    expect(card('topac')).toContain('Topaç devrilmez; ekseni düşeyin çevresinde bir koni çizer.');
    expect(card('frizbi')).toContain('Frizbiyi havada tutan dönmesi değil, havanın kaldırmasıdır.');
    // Eğik milde (düşeyden θ) moment de okun yatay parçası da sin θ ile küçülür; oranları aynı kalır.
    expect(squash(concept.data.breaks[1]!.why)).toContain('aynı oranda küçülür');
    for (const angle of [0.3, 0.8, 1.2]) {
      const axis: Vec = [Math.sin(angle), 0, Math.cos(angle)];
      const m = cross([0.15 * axis[0], 0, 0.15 * axis[2]], [0, 0, -WEIGHT]);
      expect(Math.hypot(...m) / (INERTIA * 60 * axis[0])).toBeCloseTo(rate(60, 0.15), 9);
    }
    const mistake = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    expect(squash(mistake('spinning-cancels-weight').correct)).toBe('Mafsal tekerin bütün ağırlığını taşır. Moment ise tekeri devirmek yerine açısal momentum okunu yana çevirir.');
    expect(squash(mistake('moment-tips-its-own-way').correct)).toBe('Moment, açısal momentum okunun ucunu moment okunun gösterdiği yöne iter. Hızla dönen cismin ekseni bu yüzden devrilmeye çalıştığı yöne değil, ona dik yöne gider.');
    expect(squash(mistake('fast-spin-fast-precession').correct)).toBe('Dolanma hızı bir orandır: ağırlığın momenti bölü açısal momentum, Ω = M/(I·ω).');

    const known = new Map([
      ['2', '2π'],
      ['3', 'q1: tekerin kütlesi [kg]'],
      ['5,0', 'en hızlı dolanmanın turu [s]'],
      ['7', 'dolanma hızının dönme hızına oranı [%]'],
      ['15', 'görev 2: tur [s]; q1 çeldiricisi [N]'],
      ['20', 'en hızlı dolanma: ω [rad/s]; örnek: atalet momenti'],
      ['25', '"Sıra sende": ω [rad/s]'],
      ['26', "Dünya'nın ekseni [bin yıl]"],
      ['29', 'q1: terazinin gösterdiği [N]'],
      ['30', 'görev 1: tur [s]'],
      ['50', 'görev 2: ω [rad/s]'],
      ['60', 'en yavaş dolanma: ω [rad/s]; dakika'],
      ['1047', 'örnek: yatak kuvveti [N]'],
      ['3000', 'örnek: devir sayısı [d/dk]'],
      ['0', 'q1 çeldiricisi [N]'],
      ['0,08', '"Sıra sende": uzaklık [m]'],
      ['0,196', 'kütle atalet momenti [kg·m²]'],
      ['0,2', 'örnek: eksenin çevrilme hızı [rad/s]'],
      ['0,28', 'atalet yarıçapı [m]'],
      ['0,31', 'gösteri sonunda dolanma [rad/s]'],
      ['0,63', 'açılışta dolanma [rad/s]'],
      ['0,8', 'dolanan tekerin en büyük merkezcil kuvveti [N]'],
      ['1,2', 'örnek: yatakların arası [m]'],
      ['1,23', 'en yavaş dolanma: moment [N·m]'],
      ['2,5', 'tekerin kütlesi [kg]'],
      ['4,91', 'en hızlı dolanma: moment [N·m]'],
      ['9,81', 'q1: yerçekimi ivmesi'],
      ['10,0', 'açılışta tur [s]'],
      ['20,1', 'gösteri sonunda tur [s]'],
      ['24,5', 'tekerin ağırlığı [N]'],
      ['29,4', 'q1: ağırlık [N]'],
      ['60,3', 'en yavaş dolanmanın turu [s]'],
      ['314,16', 'örnek: dönme hızı [rad/s]'],
      ['1256,6', 'örnek: moment [N·m]'],
    ]);
    const texts = [
      ...stringsIn(concept.data).filter((entry) => PROSE_KEY.test(entry.at)),
      ...stringsIn(concept.cards).filter((entry) => !CARD_KEY.test(entry.at)),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)),
      { at: 'gövde', text: bodyProse(concept.body) },
    ];
    const seen = texts.flatMap(({ at, text }) => [...squash(text).matchAll(/\d+(?:,\d+)?/gu)].map((match) => ({ at, number: match[0] })));
    expect(seen.filter(({ number }) => !known.has(number)).map(({ at, number }) => `${at}: ${number}`)).toEqual([]);
    expect([...known.keys()].filter((number) => !seen.some((entry) => entry.number === number))).toEqual([]);
  });
});
