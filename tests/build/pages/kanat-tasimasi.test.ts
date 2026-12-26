import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUDGET } from '@/lib/content/reading-time';
import { formatById } from '@/lib/sim/display';
import { evaluateConditions } from '@/lib/sim/conditions';
import { modelState } from '@/lib/sim/validity';
import { FLUIDS } from '@/lib/physics/fluids';
import {
  CHORD as AIRFOIL_CHORD,
  SPEED as AIRFOIL_SPEED,
  circulation as airfoilCirculation,
  equalTransitLiftCoefficient as airfoilEqualTransitCl,
  farArrivalGap as airfoilFarGap,
  pathRatio as airfoilPathRatio,
  pressureForce as airfoilPressureForce,
  rad as airfoilRad,
  surfaceArrivalGap as airfoilSurfaceGap,
  thicknessRatio as airfoilThickness,
  upperSurfaceSpeeds as airfoilUpperSurface,
  type ProfileId,
} from '@/lib/physics/airfoil';
import { readoutRows as airfoilReadoutRows } from '@/components/sims/airfoil/text';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { ROOT } from '../support/dist';
import { bodyProse, CARD_KEY, conceptOf, gridOf, PROSE_KEY, readingCore, simOf, squash } from '../support/page';

const BERNOULLI = 'me.fluid-mechanics.bernoulli.bernoulli-equation';
const EGRI = 'me.fluid-mechanics.bernoulli.normal-pressure-gradient';
const KANAT = 'me.fluid-mechanics.bernoulli.airfoil-lift';

/**
 * Kanat Nasıl Taşıma Üretir? Ulaşılabilen bütün durumlar hücum açısı ızgarası (−10..10°, adım 1) ile üç kanadın
 * (kamburlu, simetrik, sırtüstü) çarpımıdır: 21 × 3 = 63 (W25). Uyarı bölgesi yoktur. Taşıması aşağı olan 30 durum
 * ve üç sıfır taşıma durumu (kamburlu −4°, simetrik 0°, sırtüstü 4°) çekirdeğin koşullu cümlelerini sınar.
 */
describe('Kanat taşıması', () => {
  const concept = conceptOf(KANAT);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults);
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
  const alphas = gridOf(sim.range('alpha', defaults));
  const profileMeta = sim.params.find((meta) => meta.id === 'profile');
  const profiles = (profileMeta?.kind === 'choice' ? profileMeta.options.map((option) => option.value) : []) as ProfileId[];
  const states = profiles.flatMap((profile) => alphas.map((alpha) => sim.normalize({ alpha, profile }, defaults)));
  type Solved = Record<'alpha' | 'cl' | 'lift' | 'liftAbs' | 'liftEqualTransit' | 'gapMs' | 'gapAbsMs' | 'peakMach', number> & {
    symmetric: boolean;
    inverted: boolean;
  };
  const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
  const profileOf = (params: SimParams) => params.profile as ProfileId;
  type Challenge = (typeof config.challenges)[number];
  const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
  const [down, zero] = config.challenges as [Challenge, Challenge];
  const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
  /** Tablonun satırı (görünümün `text.ts`i): "516 N/m yukarı", "259 N/m aşağı", "0 N/m" */
  const row = (params: SimParams, id: 'gap' | 'lift' | 'equalTransit') =>
    squash(airfoilReadoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.value);
  const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
  const bodySentences = concept.body
    .trim()
    .split(/\n\s*\n/u)
    .flatMap((paragraph) => sentencesOf(paragraph.replaceAll('**', '').replace(/<Canli id="(\w+)" \/>/gu, '{$1}')));
  const story = concept.data.story!.map(({ say }) => say);
  const choice = (id: string) => {
    const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
    if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
    return entry;
  };
  /** Aynı kanatta bir adım komşu açı (ızgaradaysa) */
  const neighbour = (params: SimParams, step: number) =>
    alphas.includes(Number(params.alpha) + step) ? { alpha: Number(params.alpha) + step, profile: profileOf(params) } : null;
  /**
   * Veter boyunca ortalama basınç farkı (alt − üst), yüzey basıncının integralinden: vetere dik kuvvet
   * c_n = c_l·cos α + c_d·sin α. Artıysa üst yüzeyde basınç ortalamada alttakinden düşüktür.
   */
  const chordwise = (params: SimParams) => {
    const { cl, cd } = airfoilPressureForce(profileOf(params), Number(params.alpha));
    const a = airfoilRad(Number(params.alpha));
    return cl * Math.cos(a) + cd * Math.sin(a);
  };
  const gate = n(defaults);

  it('çekirdek süresi, canlı anlatım dışında en çok 420 s (deponun okuma süresi işleviyle)', () => {
    expect(concept.time.core.seconds - readingCore(concept)).toBeLessThanOrEqual(BUDGET.story);
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
  });

  it('63 durum (21 açı × 3 kanat); uyarısız, her büyüklük bir sayı, yüzeyde Mach 0,3\'ün altında', () => {
    expect([alphas.length, profiles, states.length]).toEqual([21, ['cambered', 'symmetric', 'inverted'], 63]);
    expect([Math.min(...alphas), Math.max(...alphas)]).toEqual([-10, 10]);
    expect(sim.validity).toBeUndefined();
    for (const params of states) {
      const q = n(params);
      const where = JSON.stringify(params);
      expect(modelState(sim, q as never), where).toBe('ok');
      for (const id of ['lift', 'liftAbs', 'cl', 'gapAbsMs']) expect(show(params, id), `${where} ${id}`).toMatch(/^−?\d+(?:,\d+)?(?: \S+)?$/u);
      expect(q.peakMach, where).toBeLessThan(0.3);
    }
    // Taşıması aşağı 30 durum, sıfır taşıma 3 durum (W13'ün koşullu cümleleri bunlarda sınanır).
    expect(states.filter((params) => n(params).lift < 0)).toHaveLength(30);
    expect(states.filter((params) => n(params).lift === 0)).toEqual([
      { alpha: -4, profile: 'cambered' },
      { alpha: 0, profile: 'symmetric' },
      { alpha: 4, profile: 'inverted' },
    ]);
  });

  /**
   * Çekirdeğin her cümlesi (açılış, canlı anlatım, kapının sorusu ve açıklamaları, gövde, formülün cümlesi ve notu, "Akılda
   * kalsın", kendi kelimelerinle, görevler) ve 63 durumun her birinde sınanan iddiası. Tabloda olmayan bir cümle çekirdeğe
   * eklenirse ya da bir cümlenin tek sözcüğü değişirse test düşer. `sabit` cümleler durumdan bağımsızdır.
   * Kapının cümleleri kapının durumunu (kamburlu, 4°) anlatır; onlar o durumda sınanır.
   */
  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (params: SimParams, q: Solved) => boolean;
    const sabit: Check = () => true;
    // Kapı: kamburlu kanat 4°; üstteki 11,5 ms önce varır; üst yol daha uzundur.
    const gateUpperFirst: Check = () =>
      gate.gapMs > 0 && show(defaults, 'gapAbsMs') === '11,5 ms' && row(defaults, 'gap') === 'üstteki 11,5 ms önce';
    const gateUpperLonger: Check = () => airfoilPathRatio('cambered') > 1 && profileOf(defaults) === 'cambered';
    // Taşıma aşağıysa varış sırası ters: alttaki önce varır.
    const reversed: Check = (_p, q) => !(q.lift < 0) || q.gapMs < 0;
    const upLowPressure: Check = (p, q) => !(q.lift > 0) || chordwise(p) > 0;
    const downLowPressure: Check = (p, q) => !(q.lift < 0) || chordwise(p) < 0;
    // Basıncın integrali taşımayı verir (Bernoulli ile hız alanından hesaplanan basınç).
    const pressureSum: Check = (p, q) => Math.abs(airfoilPressureForce(profileOf(p), Number(p.alpha)).cl - q.cl) < 1e-3;
    const liveAbs: Check = (p, q) => show(p, 'liftAbs') === squash(row(p, 'lift').replace(/ (?:yukarı|aşağı)$/u, '')) && q.liftAbs >= 0;
    // Saptırma: bağlı girdabın kanadın arkasında indüklediği düşey hız taşımanın tersi yönündedir (Γ ile L′ aynı işaret).
    const deflects: Check = (p, q) => q.lift === 0 || Math.sign(airfoilCirculation(profileOf(p), Number(p.alpha))) === Math.sign(q.lift);
    // Kopukluk taşımayla birlikte büyür: aynı kanatta açı artınca ikisi de artar.
    const grows: Check = (p, q) => {
      const next = neighbour(p, 1);
      return next === null || (n(next).lift > q.lift && n(next).gapMs > q.gapMs);
    };
    // Taşıyan kanatta kopukluk taşımanın yönünde, sıfırdan büyük (en az 0,8 ms) ve tablonun yazdığı bir farktır; sıfır
    // taşımada kendiliğinden doğru sayılmaz: üç durumda da tablonun yazdığı en çok 0,4 ms (W35c). Kapanma ayrıca en büyüğün yüzde 3'ünden az.
    const maxGap = Math.max(...states.map((params) => n(params).gapAbsMs));
    const opens: Check = (p, q) =>
      q.lift === 0
        ? Number(show(p, 'gapAbsMs').replace(/ ms$/u, '').replace(',', '.')) <= 0.4
        : Math.sign(q.gapMs) === Math.sign(q.lift) && q.gapAbsMs >= 0.8 && !row(p, 'gap').startsWith('ikisi');
    const closes: Check = (_p, q) => q.lift !== 0 || (q.gapAbsMs <= 0.45 && q.gapAbsMs < 0.03 * maxGap);
    const sameDirection: Check = (_p, q) => q.lift === 0 || Math.sign(q.gapMs) === Math.sign(q.lift);
    // Eşit geçiş kuramı açıyı bilmez: aynı kanatta her açıda aynı sayı.
    const angleBlind: Check = (p, q) => alphas.every((alpha) => n({ alpha, profile: profileOf(p) }).liftEqualTransit === q.liftEqualTransit);
    // Uzaktaki kopukluk Γ/(V·c): dolaşım kopukluğun ölçüsüdür.
    const measure: Check = (p) =>
      Math.abs(airfoilFarGap(profileOf(p), Number(p.alpha)) - airfoilCirculation(profileOf(p), Number(p.alpha)) / (AIRFOIL_SPEED * AIRFOIL_CHORD)) < 1e-12;
    // "Yol farkından hesaplanan taşıma kamburlu kanatta 4°'de modelinkinin yüzde 3'ü": oranı modelden.
    const threePercent: Check = () =>
      Math.round((100 * n({ alpha: 4, profile: 'cambered' }).liftEqualTransit) / n({ alpha: 4, profile: 'cambered' }).lift) === 3;
    const symmetricZeroButLifts: Check = () =>
      alphas.every((alpha) => {
        const q = n({ alpha, profile: 'symmetric' });
        return q.liftEqualTransit === 0 && (alpha === 0 || q.liftAbs > 60);
      });
    const lowerAngleLess: Check = (p, q) => {
      const previous = neighbour(p, -1);
      return previous === null || n(previous).lift < q.lift;
    };
    const downDone: Check = (p, q) => !holds(p, down) || (q.gapMs < 0 && row(p, 'gap').startsWith('alttaki') && sameDirection(p, q));
    const zeroDone: Check = (p, q) =>
      !holds(p, zero) ||
      (Math.abs(airfoilPathRatio('symmetric') - 1) < 1e-9 &&
        alphas.every((alpha) => (n({ alpha, profile: 'symmetric' }).lift === 0) === (alpha === 0)) &&
        q.gapMs === 0 &&
        row(p, 'gap') === 'ikisi aynı anda');
    const onlyAtZero: Check = () => alphas.filter((alpha) => n({ alpha, profile: 'symmetric' }).lift === 0).length === 1;
    // Taşıma yukarıyken hava aşağı döner, aşağıyken yukarı (dolaşımın işareti taşımanınkidir).
    const turnsDown: Check = (p, q) => !(q.lift > 0) || airfoilCirculation(profileOf(p), Number(p.alpha)) > 0;
    const turnsUp: Check = (p, q) => !(q.lift < 0) || airfoilCirculation(profileOf(p), Number(p.alpha)) < 0;
    /** Düz el ve kâğıt: iki yüzü eşit bir kesit, burnu kalkınca yukarı taşır. */
    const flatLifts: Check = () => alphas.every((alpha) => alpha <= 0 || n({ alpha, profile: 'symmetric' }).lift > 0) && Math.abs(airfoilPathRatio('symmetric') - 1) < 1e-9;
    /** Kutta-Joukowski: L′ = ρVΓ */
    const product: Check = (p, q) => Math.abs(FLUIDS.air.density * AIRFOIL_SPEED * airfoilCirculation(profileOf(p), Number(p.alpha)) - q.lift) < 1e-6;
    const gateSetup: Check = () => gate.alpha === 4 && profileOf(defaults) === 'cambered' && AIRFOIL_SPEED === 30;
    const slowAir: Check = (_p, q) => q.peakMach < 0.3;
    const table: ReadonlyArray<[string, Check]> = [
      // Açılış
      ['Uçağın kanadı havayı aşağı çevirir, hava da kanadı yukarı iter.', turnsDown],
      ['Uçağı havada tutan bu itmeye taşıma denir.', sabit],
      // Canlı anlatım
      ['Arabanın camından uzanan bir el düşün.', sabit],
      ['Avucunun önü biraz kalkınca hava eli yukarı iter.', flatLifts],
      ['Uçağın kanadı da böyledir.', sabit],
      ['Burnu hafif kalkıktır; üstünden ve altından geçen havayı aşağı çevirir.', turnsDown],
      ['Kanat havayı aşağı iter, hava da kanadı yukarı iter.', turnsDown],
      ['Havanın bu itmesine taşıma denir.', sabit],
      ['Bu itme basınçtan gelir.', pressureSum],
      ['Kanadın üstünde basınç, altındakinden düşüktür; alttan gelen itme ağır basar.', upLowPressure],
      ['"Üst yol uzun olduğu için uçar" sözü yanlıştır.', (p, q) => threePercent(p, q) && symmetricZeroButLifts(p, q)],
      ['Kâğıt uçağın kanadı dümdüz, iki yolu eşit; yine de uçar.', flatLifts],
      ['Formül bunu söyler: taşıma; yoğunluk, hız ve dolaşımın çarpımıdır.', product],
      ['Dolaşım, kanadın havayı ne kadar döndürdüğünü anlatır.', (p, q) => turnsDown(p, q) && turnsUp(p, q)],
      // Kapı
      ['Rüzgâr tünelindeki kamburlu (sırtı kabarık) kanadın burnu 4° yukarıda, hava 30 m/s ile geliyor.', gateSetup],
      ['Burunda ayrılan iki duman zerresinden biri üstten, öbürü alttan geçiyor.', sabit],
      ['Arka kenara (firar kenarına) nasıl varırlar?', sabit],
      ['Böyle bir zorunluluk yok: üstteki zerre 11,5 ms önce varır ve alttakiyle bir daha buluşmaz.', gateUpperFirst],
      ['Üstteki 11,5 ms önce varır ve alttakiyle bir daha buluşmaz.', gateUpperFirst],
      ['Yolu daha uzun olsa da daha hızlıdır.', (p, q) => gateUpperLonger(p, q) && gateUpperFirst(p, q)],
      ['Üst yol daha uzun ama üstteki hava daha hızlıdır: 11,5 ms önce varır.', (p, q) => gateUpperLonger(p, q) && gateUpperFirst(p, q)],
      ['Taşıma aşağı dönünce sıra tersine döner.', reversed],
      // Gövde
      ['Kanat, çevresinden geçen havayı çevirir.', deflects],
      ['Uçakta kanat havayı aşağı iter, hava da kanadı yukarı iter; bu itmeye taşıma denir.', turnsDown],
      ['Yarış arabasının ters kanadında ikisi de tersine döner.', turnsUp],
      ['Simülasyondaki kanatta taşımanın büyüklüğü şu an {liftAbs}.', liveAbs],
      ['Hava kanadı basıncıyla iter.', pressureSum],
      ['Kıvrılan akışta basınç kıvrımın dışına doğru artar.', sabit],
      ['Taşıma yukarıyken bu, üst yüzeyde ortalamada alt yüzeydekinden düşük basınç demektir.', upLowPressure],
      ['Havayı hızlandıran da yolunu büken de basınç farkıdır; hız, düşük basıncın nedeni değildir.', sabit],
      ['Duman çizgisi kanatta ikiye ayrılır.', sabit],
      ['İki parça arasında açılan kopukluk, iki yolun hız farkının birikmiş hâlidir.', sameDirection],
      ['İki parçanın arkada buluşması gerektiği düşüncesine eşit geçiş süresi denir; böyle bir kural yoktur.', opens],
      ['Havanın yüzeyi neden izlediğini ise sınır tabaka belirler.', sabit],
      // Çekirdek formülün cümlesi ve notu
      ['Hava yoğunlaştıkça, hızlandıkça ve kanat onu daha çok döndürdükçe taşıma büyür.', (p, q) => product(p, q) && grows(p, q)],
      ['L′, kanadın bir metrelik diliminin taşımasıdır.', sabit],
      ['Duman çizgisinde açılan kopukluk dolaşımın (Γ) ölçüsüdür.', measure],
      ['Sürtünme önemsizse ve hava sesten çok yavaşsa geçerlidir.', slowAir],
      // "Akılda kalsın"
      ['Taşıyan kanat havayı saptırır; taşıma saptırmanın ters yönündedir.', deflects],
      ['Aynı kuvvet, yüzeydeki basınçların toplamıdır.', pressureSum],
      [
        'Taşıyan kanatta duman çizgisi kopar ve bir daha birleşmez; kopukluk taşımayla birlikte büyür, taşıma sıfırken neredeyse kapanır, taşıma aşağı dönünce ters döner.',
        (p, q) => opens(p, q) && grows(p, q) && closes(p, q) && reversed(p, q),
      ],
      [
        "Eşit geçiş süresi diye bir yasa yoktur: yol farkından hesaplanan taşıma kamburlu kanatta 4°'de modelinkinin yüzde 3'ü kadardır; simetrik kanatta sıfırdır, oysa simetrik kanat hücum açısıyla taşır.",
        (p, q) => threePercent(p, q) && symmetricZeroButLifts(p, q),
      ],
      // Kendi kelimelerinle
      ['Kopukluğun yönü neden taşımanın yönüyle birlikte değişiyor?', sameDirection],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler: hedefin ve kısa adın koşulu aynen anlattığı aşağıdaki görev testinde; ipuçları ve onaylar burada.
      ['Taşımayı aşağı çevir.', sabit],
      ['L′ aşağı', sabit],
      ['Hücum açısını azalt; kanadı da değiştirebilirsin.', lowerAngleLess],
      ['Taşıma aşağı döndü; duman çizgisinde artık alttaki parça önde.', downDone],
      ['Kopukluk taşımayla birlikte yön değiştirir.', (p, q) => downDone(p, q) && sameDirection(p, q)],
      ['Simetrik kanatta taşımayı sıfırla.', sabit],
      ['Simetrik, L′ = 0 N/m', sabit],
      ['Simetrik kanadı seç; taşıma hangi açıda kaybolur?', onlyAtZero],
      ['İki yüzün yolu her açıda eşitti; taşıma yalnızca açı sıfırken kayboldu ve duman parçaları hizalandı.', zeroDone],
      ['Taşımayı yol farkı değil, saptırılan hava belirler.', (p, q) => zeroDone(p, q) && symmetricZeroButLifts(p, q)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...story.flatMap(sentencesOf),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...bodySentences,
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => [formula.says ?? '', formula.note ?? ''].flatMap(sentencesOf)),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) =>
        [challenge.goal, challenge.short ?? '', challenge.hint ?? '', challenge.success].flatMap(sentencesOf),
      ),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong: string[] = [];
    for (const params of states) {
      const q = n(params);
      for (const [sentence, check] of checks) if (!check(params, q)) wrong.push(`${JSON.stringify(params)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
    // W34c: canlı anlatım, kilitli kapının altındaki gövde ve "Akılda kalsın" kapının cevabını vermez (kim önce varır).
    const lockedText = [bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text), ...story].map(squash);
    for (const text of lockedText) expect(text).not.toMatch(/(?<!\p{L})(?:önce|erken|üstteki|alttaki)(?!\p{L})|öne geç|üst parça|alt parça/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['liftAbs']);
    // W14: nedensellik ve ikilik. "Coanda", yarım Venturi, alttan çarpan hava, "doğru açıklama" yazılmaz.
    const page = [
      ...core,
      ...stringsIn(concept.data).filter((entry) => PROSE_KEY.test(entry.at)).map((entry) => entry.text),
      ...stringsIn(concept.cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => item.text)),
    ].join(' ');
    expect(page).not.toMatch(/Coanda|Venturi|çarpa|çarpt|doğru açıklama/u);
    for (const sentence of core) expect(sentence).not.toMatch(/hız basıncı düşürür|alt yüzeyde yüksek basınç|alt yüzeyde basınç yüksek/iu);
  });

  it('görevler: izgarayı sayar; açılıştan ve gösteri sonundan tamamlanır, tablonun yazdığıyla aynı koşulda (T31a)', () => {
    expect(squash(down.goal)).toBe('Taşımayı aşağı çevir.');
    expect(down.conditions).toEqual([{ quantity: 'lift', op: 'lt', value: -1 }]);
    expect(squash(zero.goal)).toBe('Simetrik kanatta taşımayı sıfırla.');
    expect(zero.conditions).toEqual([
      { quantity: 'symmetric', op: 'is', value: true },
      { quantity: 'lift', op: 'gt', value: -1 },
      { quantity: 'lift', op: 'lt', value: 1 },
    ]);
    expect([defaults, shown]).toEqual([
      { alpha: 4, profile: 'cambered' },
      { alpha: 8, profile: 'cambered' },
    ]);
    const alongAlpha = (start: SimParams, challenge: Challenge) =>
      alphas.filter((alpha) => holds(sim.normalize({ alpha }, start), challenge));
    const alongProfile = (start: SimParams, challenge: Challenge) =>
      profiles.filter((profile) => holds(sim.normalize({ profile }, start), challenge));
    // Görev 1, yalnızca kaydırıcıyla: iki başlangıçtan da altı değer (W26: −10..−5).
    const sixDown = [-10, -9, -8, -7, -6, -5];
    expect(alongAlpha(defaults, down)).toEqual(sixDown);
    expect(alongAlpha(shown, down)).toEqual(sixDown);
    expect([alongProfile(defaults, down), alongProfile(shown, down)]).toEqual([[], []]);
    // Görev 2: tek durum (simetrik, 0°). Kanat seçilip açı sıfırlanınca da, açı sıfırlanıp kanat seçilince de
    // tamamlanır; aradaki durumlar (simetrik 4° ya da 8°, kamburlu 0°) tamamlamaz.
    for (const start of [defaults, shown]) {
      expect(alongAlpha(start, zero)).toEqual([]);
      expect(alongProfile(start, zero)).toEqual([]);
      const symmetricFirst = sim.normalize({ profile: 'symmetric' }, start);
      const angleFirst = sim.normalize({ alpha: 0 }, start);
      expect([holds(symmetricFirst, zero), holds(angleFirst, zero)]).toEqual([false, false]);
      expect(alongAlpha(symmetricFirst, zero)).toEqual([0]);
      expect(alongProfile(angleFirst, zero)).toEqual(['symmetric']);
    }
    // Gösteri ve açılış bir görevi tamamlamaz.
    for (const challenge of config.challenges) for (const params of [defaults, shown]) expect(holds(params, challenge)).toBe(false);
    // Izgarada görev 1'i 30 durum (kamburlu 6, simetrik 10, sırtüstü 14), görev 2'yi 1 durum tamamlar.
    const done1 = states.filter((params) => holds(params, down));
    const perProfile: Record<string, number> = {};
    for (const params of done1) perProfile[String(params.profile)] = (perProfile[String(params.profile)] ?? 0) + 1;
    expect(done1).toHaveLength(30);
    expect(perProfile).toEqual({ cambered: 6, symmetric: 10, inverted: 14 });
    expect(states.filter((params) => holds(params, zero))).toEqual([{ alpha: 0, profile: 'symmetric' }]);
    // Sıfır olmayan en küçük |L′| 64,6 N/m: tablo yalnızca sıfır taşımada "0 N/m" yazar.
    const smallest = Math.min(...states.map((params) => n(params).liftAbs).filter((value) => value > 0));
    expect(comma(smallest, 1)).toBe('64,6');
    // T31a: öğrenci koşulu tabloda okur. Görev 1: tablonun taşıma satırı "… N/m aşağı"; görev 2: kanat simetrik ve
    // satır "0 N/m". Her durumda tablonun okunuşu ham koşulla aynı sonucu verir.
    const byTable: Record<string, (params: SimParams) => boolean> = {
      asagi: (params) => row(params, 'lift').endsWith(' aşağı'),
      sifirla: (params) => params.profile === 'symmetric' && row(params, 'lift') === '0 N/m',
    };
    const mismatched: string[] = [];
    for (const challenge of config.challenges) {
      for (const params of states) {
        const table = byTable[challenge.id]!(params);
        if (table !== holds(params, challenge)) mismatched.push(`${challenge.id} ${JSON.stringify(params)}: tablo ${table}`);
      }
    }
    expect(mismatched).toEqual([]);
    expect(Object.keys(byTable)).toEqual(config.challenges.map((challenge) => challenge.id));
  });

  it('üç hazır ayar; hiçbiri {simetrik, 0°} değil ve 63 durumun hiçbirinden bir görevi tamamlamaz', () => {
    expect(config.presets.map((preset) => [preset.id, preset.label, preset.values])).toEqual([
      ['simetrik', 'Simetrik kanat', { alpha: 4, profile: 'symmetric' }],
      ['sifir', 'Sıfır taşıma', { alpha: -4, profile: 'cambered' }],
      ['sirtustu', 'Sırtüstü kanat', { alpha: 8, profile: 'inverted' }],
    ]);
    const completed: string[] = [];
    let checked = 0;
    for (const preset of config.presets) {
      for (const start of states) {
        const after = sim.normalize(preset.values, start);
        expect(after, preset.id).not.toEqual({ alpha: 0, profile: 'symmetric' });
        for (const challenge of config.challenges) {
          checked += 1;
          if (holds(after, challenge)) completed.push(`${preset.id} ${JSON.stringify(start)} ${challenge.id}`);
        }
      }
    }
    expect(completed).toEqual([]);
    expect(checked).toBe(3 * 63 * 2);
    // Açıklamaların sayıları: simetrik 4° 258 N/m ve kuram 0 N/m; kamburlu −4° taşıma 0, kopukluk 0,4 ms;
    // sırtüstü 8° yine yukarı, 259 N/m.
    expect([row({ alpha: 4, profile: 'symmetric' }, 'lift'), row({ alpha: 4, profile: 'symmetric' }, 'equalTransit')]).toEqual([
      '258 N/m yukarı',
      '0 N/m',
    ]);
    expect([row({ alpha: -4, profile: 'cambered' }, 'lift'), show({ alpha: -4, profile: 'cambered' }, 'gapAbsMs')]).toEqual(['0 N/m', '0,4 ms']);
    expect(row({ alpha: 8, profile: 'inverted' }, 'lift')).toBe('259 N/m yukarı');
    expect(airfoilPathRatio('inverted')).toBeLessThan(1);
    // Kartın düğmesi sırtüstü uçuş kartına bağlı (betiğin çalıştırdığı düğme).
    expect(concept.data.applications.filter((app) => app.preset).map((app) => [app.id, app.preset])).toEqual([['sirtustu-ucus', 'sirtustu']]);
  });

  it('quiz maddeleri METİNLERİYLE modelden: yön sözcükleri ve sayılar; doğru seçenek en uzun değil (W34a, T31d)', () => {
    // W27: eşit geçiş kuramı ayna simetrik; sırtüstününki kamburlununkinin tam eksisi, tablo "17 N/m aşağı" yazar.
    const invertedEt = n({ alpha: 8, profile: 'inverted' }).liftEqualTransit;
    const camberedEt = n({ alpha: 8, profile: 'cambered' }).liftEqualTransit;
    expect(Math.abs(invertedEt + camberedEt)).toBeLessThan(1e-9);
    expect(row({ alpha: 8, profile: 'inverted' }, 'equalTransit')).toBe(`${row({ alpha: 8, profile: 'cambered' }, 'equalTransit').replace(/ yukarı$/u, '')} aşağı`);
    // Kuramın katsayısı modelde de (yol oranı)² − 1: q1 aynı tanımı başka bir kanada uygular.
    expect(Math.abs(airfoilEqualTransitCl('cambered') - (airfoilPathRatio('cambered') ** 2 - 1))).toBeLessThan(1e-12);
    // q1 (equal-transit-time): yeni bir kanat (W34b). Sorudaki sayılar ayrıştırılır; seçenek ve açıklama onlardan.
    const q1 = choice('q1');
    const q1Prompt = squash(q1.prompt);
    const longer = Number(/üst yolu alt yolundan %(\d+(?:,\d+)?) uzun/u.exec(q1Prompt)![1]!.replace(',', '.'));
    const realCl = Number(/(\d+(?:,\d+)?) taşıma katsayısıyla/u.exec(q1Prompt)![1]!.replace(',', '.'));
    const ratio = 1 + longer / 100;
    const theoryCl = ratio ** 2 - 1;
    const share = theoryCl / realCl;
    const shareWord = share < 0.1 ? 'Onda birinden azı' : share < 0.6 ? 'Yarısına yakın bir kısmı' : 'Tamamı';
    expect(q1.options.map((option) => squash(option.label))).toEqual(['Onda birinden azı', 'Yarısına yakın bir kısmı', 'Tamamı']);
    expect(squash(q1.options.find((option) => option.id === q1.correct)!.label)).toBe(shareWord);
    // Sorudaki kanadın yol farkı bu sayfanın kanadınınkinden büyük: payın küçüklüğü yalnızca bu kanadın özelliği değil.
    expect(ratio).toBeGreaterThan(airfoilPathRatio('cambered'));
    expect(squash(q1.explanation ?? '')).toBe(
      `Kurama göre üstteki hava %${longer} daha ${ratio > 1 ? 'hızlıdır' : 'yavaştır'}; Bernoulli ile c_l = ${comma(ratio, 2)}² − 1 ≈ ${comma(theoryCl, 2)} çıkar: ` +
        `${comma(realCl, 1)}'in ${shareWord.toLocaleLowerCase('tr')} (yaklaşık %${Math.round(share * 100)}). ` +
        'Yol farkı taşımayı açıklamaz; taşımanın tamamı havanın saptırılmasından gelir.',
    );
    // W35a: q1 taşımanın bir kısmını yol farkına bırakmaz ("geri kalanını" yazılmaz).
    for (const text of [q1.prompt, ...q1.options.map((option) => option.label), q1.explanation ?? '']) expect(squash(text)).not.toMatch(/geri kalan/iu);
    // q2 (bernoulli-vs-newton): taşıma yukarıyken (kamburlu 4°) üst yüzeyde basınç alttakinden düşük, akış aşağı saptırılır.
    const q2 = choice('q2');
    const up = n(defaults).lift > 0;
    const lowerUpper = chordwise(defaults) > 0 ? 'düşük' : 'yüksek';
    expect(up).toBe(true);
    expect(squash(q2.explanation ?? '')).toBe(
      `Taşıma yukarıyken havayı aşağı saptıran basınç alanı, üst yüzeyde alttakinden ${lowerUpper} basınç demektir. ` +
        'Yüzey basınçlarının toplamı da saptırılan havanın tepkisi de aynı taşımadır.',
    );
    expect(q2.options.find((option) => option.id === q2.correct)!.label).toBe('İkisi de geçerli');
    // q2'nin doğru seçeneği Derinleş'teki bernoulli-vs-newton kartının cümlesini tekrar etmez.
    const dichotomy = concept.misconceptions.find((entry) => entry.id === 'bernoulli-vs-newton')!;
    expect(stringsIn(dichotomy.data).some((item) => squash(item.text).includes('İkisi de geçerli'))).toBe(false);
    // q3 (velocity-causes-low-pressure, W35b): yukarı taşıyan kamburlu kanadın (14 durum) üst yüzeyinde hız, en büyük
    // değerinden firar kenarına dek azalır (öncül) ve orada basınç akış yönünde artar (cevap). Sözcükler modelden.
    const q3 = choice('q3');
    const lifting = alphas.filter((alpha) => n({ alpha, profile: 'cambered' }).lift > 0);
    expect(lifting).toHaveLength(14);
    const speedTrends = new Set<string>();
    const pressureTrends = new Set<string>();
    for (const alpha of lifting) {
      const surface = airfoilUpperSurface('cambered', alpha, 2000);
      const speeds = surface.map(({ speed }) => speed);
      const pressure = speeds.map((speed) => 0.5 * FLUIDS.air.density * AIRFOIL_SPEED ** 2 * (1 - speed ** 2));
      const fastest = speeds.indexOf(Math.max(...speeds));
      for (let k = fastest + 1; k < surface.length; k++) {
        speedTrends.add(speeds[k]! < speeds[k - 1]! ? 'yavaşlar' : speeds[k]! > speeds[k - 1]! ? 'hızlanır' : 'hızı değişmez');
        pressureTrends.add(pressure[k]! > pressure[k - 1]! ? 'artıyor' : pressure[k]! < pressure[k - 1]! ? 'azalıyor' : 'değişmiyor');
      }
    }
    expect([[...speedTrends], [...pressureTrends]]).toEqual([['yavaşlar'], ['artıyor']]);
    const [slows] = [...speedTrends] as [string];
    const [rises] = [...pressureTrends] as [string];
    // Akış yönünde artan basınç parçayı frenler; azalan basınç hızlandırırdı.
    const pushes = rises === 'artıyor' ? 'frenler' : 'hızlandırır';
    expect(squash(q3.prompt)).toBe(
      `Sürtünmesiz modelde, yukarı taşıyan kamburlu kanadın üst yüzeyinde hava en hızlı noktadan sonra firar kenarına doğru ${slows}. ` +
        'Onu ne yavaşlatır?',
    );
    expect(q3.options.map((option) => [option.id, squash(option.label)])).toEqual([
      ['a', `Basınç: akış yönünde ${rises}`],
      ['b', 'Hiçbir kuvvet: yavaşladığı için basınç artar'],
      ['c', 'Eğrilik: kıvrılan hava yavaşlar'],
    ]);
    expect(q3.correct).toBe('a');
    expect(squash(q3.explanation ?? '')).toBe(
      `Bu bölgede basınç akış yönünde ${rises.replace(/ıyor$/u, 'ar')}: parçanın önündeki basınç arkasındakinden yüksektir, net kuvvet onu ${pushes}. ` +
        'Neden basınç farkıdır; hız değişimi sonuçtur.',
    );
    // Her yanılgıyı bir madde sınar; kapının "Aynı anda" seçeneği equal-transit-time'a bağlıdır.
    expect(new Set(concept.cards.quiz.map((item) => item.misconception?.id))).toEqual(new Set(concept.data.misconceptions.map((entry) => entry.id)));
    const gateMisconceptions = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gateMisconceptions).toEqual(['equal-transit-time']);
    // Kilitli kapının altında açık duran "Derinleş" özetinin ilk yanılgısı kapının çeldiricisinin değildir.
    expect(concept.data.misconceptions[0]!.id).toBe('bernoulli-vs-newton');
    // W34c: kapının çeldiricisine bağlı kart kapının doğru seçeneğini (üstteki önce varır) yazmaz.
    const transit = concept.misconceptions.find((entry) => entry.id === 'equal-transit-time')!;
    for (const item of stringsIn(transit.data)) expect(squash(item.text), item.at).not.toMatch(/(?<!\p{L})(?:önce|erken|üstteki|alttaki)(?!\p{L})|öne geç/iu);
    // W29: paylaşılan kartın `correct` metni koşullu: taşıyan kanat, taşıma yukarıyken.
    expect(sentencesOf(transit.data.correct)[0]).toBe('Taşıyan kanat, akışı taşımanın ters yönüne saptırır.');
    expect(squash(transit.data.correct)).toContain('taşıma yukarıyken üst yüzeyde basınç ortalamada alttakinden düşüktür');
    // T31d: doğru seçenek tek başına en uzun değil; cevabı çekirdekte aynen yazmaz; kapı tekrar edilmez.
    const core = [squash(bodyProse(concept.body)), ...concept.cards.sticky.map((entry) => squash(entry.text))];
    for (const item of concept.cards.quiz) {
      if (item.type !== 'choice') continue;
      const lengths = item.options.map((option) => [...squash(option.label)].length);
      const longest = Math.max(...lengths);
      const correctLength = lengths[item.options.findIndex((option) => option.id === item.correct)]!;
      expect(correctLength < longest || lengths.filter((length) => length === longest).length > 1, item.id).toBe(true);
      const answer = squash(item.options.find((option) => option.id === item.correct)!.label).toLocaleLowerCase('tr');
      for (const text of core) expect(text.toLocaleLowerCase('tr'), item.id).not.toContain(answer);
      expect(squash(item.prompt)).not.toBe(squash(concept.data.predict.prompt));
    }
    // Kartlar: f1 (taşıma sıfırken uzakta kopukluk kapanır, kamburlu kanatta yakında 0,4 ms kalır), f2 (simetrik kanat).
    const f1 = squash(concept.cards.flashcards.find((card) => card.id === 'f1')!.back);
    const zeroLift = { alpha: -4, profile: 'cambered' };
    expect(airfoilFarGap('cambered', -4)).toBe(0);
    expect(f1).toContain(`Taşıma sıfırken uzaktaki kopukluk tamamen kapanır; kamburlu kanatta yüzeye yakın zerrelerde ${show(zeroLift, 'gapAbsMs')} kalır.`);
    const f2 = squash(concept.cards.flashcards.find((card) => card.id === 'f2')!.back);
    expect([row({ alpha: 5, profile: 'symmetric' }, 'equalTransit'), Math.abs(airfoilPathRatio('symmetric') - 1) < 1e-9]).toEqual(['0 N/m', true]);
    expect(f2).toBe('Sıfır: iki yüzün yolu eşittir. Oysa simetrik kanat hücum açısıyla taşır; taşımayı yol farkı değil, havanın saptırılması belirler.');
  });

  it('W3: terim "taşıma"; "kaldırma" yalnızca SEO başlığında; ön koşul sekizinci sayfa (W32)', () => {
    expect(concept.data.title).toBe('Kanat Nasıl Taşıma Üretir? Eşit Geçiş Süresi Yanılgısı');
    expect(concept.data.seo_title).toContain('(Kaldırma)');
    expect(concept.url).toBe('/makine/akiskanlar-mekanigi/bernoulli/kanat-tasimasi/');
    const texts = [
      ...stringsIn(concept.data)
        .filter((entry) => PROSE_KEY.test(entry.at) && entry.at !== 'seo_title')
        .map((entry) => entry.text),
      ...story,
      ...concept.data.formulas.map((formula) => formula.says ?? ''),
      bodyProse(concept.body),
      ...stringsIn(concept.cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => item.text)),
    ].map(squash);
    expect(texts.flatMap((text) => text.match(/kaldırm\p{L}*/giu) ?? [])).toEqual([]);
    expect(concept.data.requires).toEqual([BERNOULLI, EGRI]);
    // Konu dosyası ve Bernoulli sayfasının kanat kartı yeni sayfaya bağlanır.
    const topic = readFileSync(path.join(ROOT, 'src/content/topics/makine/akiskanlar-mekanigi/bernoulli.yaml'), 'utf8');
    expect(topic).toContain('title: Kanat Nasıl Taşıma Üretir? Eşit Geçiş Süresi Yanılgısı');
    expect(topic).not.toContain('Kaldırma');
    const wing = conceptOf(BERNOULLI).data.applications.find((app) => app.id === 'kanat')!;
    expect([wing.see, squash(wing.description).startsWith('Taşıyan bir kanadın')]).toEqual([KANAT, true]);
  });

  it('metindeki her sayı modelden, havanın sabitlerinden ya da kaydırıcının ızgarasından gelir (0,72 ve %10 dahil)', () => {
    const texts = [
      ...stringsIn(concept.data)
        .filter((entry) => PROSE_KEY.test(entry.at))
        .map((entry) => ({ at: entry.at, text: entry.text })),
      { at: 'body', text: bodyProse(concept.body) },
      ...stringsIn(concept.cards)
        .filter((entry) => !CARD_KEY.test(entry.at))
        .map((entry) => ({ at: `cards.${entry.at}`, text: entry.text })),
      ...concept.misconceptions.flatMap((entry) =>
        stringsIn(entry.data)
          .filter((item) => PROSE_KEY.test(item.at))
          .map((item) => ({ at: `${entry.id}.${item.at}`, text: item.text })),
      ),
    ];
    const cambered4 = { alpha: 4, profile: 'cambered' };
    // Yakın/uzak oranı kamburlu 4°'de 0,72 (yaklaşık dörtte üç); oran açıya ve kanada göre değişir (W29).
    const nearFar = (profile: ProfileId, alpha: number) => airfoilSurfaceGap(profile, alpha) / airfoilFarGap(profile, alpha);
    expect(comma(nearFar('cambered', 4), 2)).toBe('0,72');
    expect(Math.abs(nearFar('cambered', 4) - 0.75)).toBeLessThan(0.04);
    const ratios = states.filter((params) => n(params).lift !== 0).map((params) => nearFar(profileOf(params), Number(params.alpha)));
    expect(Math.max(...ratios) - Math.min(...ratios)).toBeGreaterThan(0.3);
    // Yol oranı 1,0155: kaba ve sık ayrıklaştırma aynı yuvarlanmış sayıyı verir (W21).
    expect([comma(airfoilPathRatio('cambered', 20), 4), comma(airfoilPathRatio('cambered', 20000), 4)]).toEqual(['1,0155', '1,0155']);
    // Kalınlığın payı: Joukowski kanadının katsayısı ince kanat formülünden yaklaşık %10 büyük (her açıda aynı oran).
    const thin = (alpha: number) => 2 * Math.PI * Math.sin(airfoilRad(alpha + 4));
    const factor = n({ alpha: 4, profile: 'cambered' }).cl / thin(4);
    expect(Math.abs((factor - 1) * 100 - 10)).toBeLessThan(1);
    expect(Math.abs(n({ alpha: 9, profile: 'cambered' }).cl / thin(9) - factor)).toBeLessThan(1e-9);
    const maxMach = Math.max(...states.map((params) => n(params).peakMach));
    const example = { c: 0.8, v: 25, cl: 0.9 };
    const exampleLift = example.cl * 0.5 * FLUIDS.air.density * example.v ** 2 * example.c;
    const exampleGamma = exampleLift / (FLUIDS.air.density * example.v);
    const known = new Map<string, string>([
      // Sabitler (fluids.ts, physics/airfoil.ts)
      [comma(FLUIDS.air.density, 1), 'ρ_hava'],
      [String(AIRFOIL_SPEED), 'V_∞'],
      [String(AIRFOIL_CHORD), 'veter [m]; "1 m"'],
      ['2', 'c_l = 2Γ/(Vc) içindeki 2; "İki boyutlu"'],
      ['0,3', 'sıkıştırılamazlık sınırı Mach 0,3'],
      [comma(airfoilThickness('cambered') * 100, 1), 'kalınlık / veter (%)'],
      [comma(maxMach, 2), 'en büyük Mach'],
      // Kapı, gösteri, hazır ayarlar
      [show(defaults, 'gapAbsMs').replace(/ ms$/u, ''), 'kapı: üstteki önce [ms]'],
      [show({ alpha: -4, profile: 'cambered' }, 'gapAbsMs').replace(/ ms$/u, ''), 'kamburlu sıfır taşımada yakın fark [ms]'],
      [show({ alpha: 4, profile: 'symmetric' }, 'liftAbs').replace(/ N\/m$/u, ''), '"Simetrik kanat": model'],
      [show({ alpha: 8, profile: 'inverted' }, 'liftAbs').replace(/ N\/m$/u, ''), '"Sırtüstü kanat": model'],
      // Eşit geçiş kuramı (W27) ve oranlar
      [show(cambered4, 'liftEqualTransit').replace(/ N\/m$/u, ''), 'eşit geçiş kuramı [N/m]'],
      [comma(airfoilEqualTransitCl('cambered'), 3), 'eşit geçiş kuramının katsayısı'],
      [comma(airfoilPathRatio('cambered'), 4), 'yol oranı'],
      [String(Math.round((100 * n(cambered4).liftEqualTransit) / n(cambered4).lift)), 'kuram / model, kamburlu 4° (%)'],
      [comma(nearFar('cambered', 4), 2), 'yakın / uzak, kamburlu 4°'],
      [String(Math.round((factor - 1) * 10) * 10), 'kalınlığın katsayıya payı (%)'],
      // q1: yolu %2 uzun bir kanat (soru metni; maddenin testi bu sayıları sorudan türetir)
      [comma(1.02, 2), 'q1: yol oranı'],
      [comma(1.02 ** 2 - 1, 2), 'q1: kuramın c_l'],
      // "Sıra sende": c_l 0,718 (kamburlu 2°)
      [comma(n({ alpha: 2, profile: 'cambered' }).cl, 3), '"Sıra sende": c_l'],
      // Çözümlü örnek: planör
      [comma(example.c, 1), 'örnek: veter'],
      [String(example.v), 'örnek: hız'],
      [comma(example.cl, 1), 'örnek: c_l'],
      [comma(0.5, 1), 'örnek: ½'],
      [String(0.5 * FLUIDS.air.density * example.v ** 2), 'örnek: dinamik basınç [Pa]'],
      [String(Math.round(exampleLift)), 'örnek: L′ [N/m]'],
      [comma(exampleGamma, 1), 'örnek: Γ [m²/s]'],
      [comma(exampleGamma / example.v, 2), 'örnek: Δx_∞ [m]'],
      [String(Math.round((100 * exampleGamma) / example.v / example.c)), 'örnek: Δx_∞ / c (%)'],
      // Kaynaklar
      ['1', 'NASA "Incorrect Lift Theory #1"'],
      ['2003', 'Babinsky, H. (2003)'],
      ['2012', 'University of Cambridge (2012)'],
      ['38', 'Physics Education, 38(6)'],
      ['6', 'Physics Education, 38(6)'],
      ['497', 'sayfa 497-503'],
      ['503', 'sayfa 497-503'],
    ]);
    expect(Math.round(exampleLift)).toBe(270);
    expect(comma(exampleGamma / example.v / example.c, 2)).toBe(comma(example.cl / 2, 2));
    // Kaydırıcının değerleri (α −10…10) ve görev sınırları.
    const sliders = new Set(alphas.map((value) => String(Math.abs(value))));
    const used = new Set<string>();
    const unknown: string[] = [];
    for (const { at: where, text } of texts) {
      for (const match of squash(text).matchAll(/\d+(?: \d{3})*(?:,\d+)?/gu)) {
        const token = match[0];
        if (known.has(token)) used.add(token);
        else if (!sliders.has(token)) unknown.push(`${where}: ${token}`);
      }
    }
    expect(unknown).toEqual([]);
    for (const token of ['11,5', '0,4', '258', '259', '17', '0,031', '1,0155', '3', '0,72', '10', '0,718', '11,8', '0,23', '270', '375', '9,0', '0,36', '45']) {
      expect(used.has(token) || sliders.has(token), token).toBe(true);
    }
    expect(used.has('0,72') && used.has('1,0155') && used.has('0,031') && used.has('11,8') && used.has('0,23')).toBe(true);
    // Sayı ile birim arasında dar bölünemez boşluk (U+202F): kapıda (ms), hazır ayarda ve görevin kısa adında (N/m).
    for (const text of [concept.data.predict.options[0]!.feedback, config.presets[0]!.description ?? '', zero.short ?? '']) {
      expect(text).toMatch(/\d\u202f(?:ms|N\/m)(?!\p{L})/u);
      expect(text).not.toMatch(/\d (?:ms|N\/m|m\/s)(?!\p{L})/u);
    }
  });
});
