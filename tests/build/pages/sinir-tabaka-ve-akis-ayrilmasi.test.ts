import { describe, expect, it } from 'vitest';
import { bottomState, reverseDepth, speedShare, type LayerKind } from '@/lib/physics/boundarylayer';
import type { BoundarylayerParams } from '@/lib/sim/boundarylayer.sim';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, comma, conceptOf, gridOf, incomingCards, simOf, squash, readingCore } from '../support/page';

const SINIR_TABAKA = 'me.fluid-mechanics.external-flow.boundary-layer-separation';

/**
 * Sınır Tabaka ve Akış Ayrılması sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz,
 * kartlar, formüller ve çözümlü örnek, ulaşılabilen bütün durumların modeline ve elle hesaba karşı.
 */
describe('Sınır tabaka ve akış ayrılması', () => {
  const concept = conceptOf(SINIR_TABAKA);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults) as unknown as BoundarylayerParams;
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as BoundarylayerParams;
  type Solved = Record<'k' | 'v' | 'xLam' | 'xTurb' | 'climbLam' | 'climbTurb' | 'lossLam' | 'lossTurb' | 'rise' | 're' | 'thickLam' | 'thickTurb', number> & Record<'lamSeparates' | 'turbSeparates', boolean>;
  const solve = (p: BoundarylayerParams | SimParams) => sim.solve({ ...p }) as unknown as Solved;
  const slopes = gridOf(sim.range('k', {}));
  const speeds = gridOf(sim.range('v', {}));
  const states: BoundarylayerParams[] = speeds.flatMap((v) => slopes.map((k) => ({ k, v })));
  type Challenge = (typeof config.challenges)[number];
  const holds = (p: BoundarylayerParams | SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });
  const [onlyLaminar, lowHill] = config.challenges as [Challenge, Challenge];
  const near = (a: number, b: number, slack = 1e-6) => a === b || Math.abs(a - b) <= slack;

  /** Ürünün fiziğinden bağımsız ikinci yol: formüller burada elle yazılır (L = 1 m, ν = 1,5·10⁻⁵ m²/s, ρ = 1,2 kg/m³). */
  const NU = 1.5e-5;
  const LAMINAR = 1 - 2.2 ** (-1 / 6);
  const stratford = (k: number, v: number, x: number) => {
    const share = (k / 100) * x;
    const cp = 1 - (1 - share) ** 2;
    return cp * Math.sqrt(x * 2 * (1 - share) * (k / 100)) - 0.35 * ((v * x) / NU / 1e6) ** 0.1;
  };
  /** Bağıntının kökü [m]; 1 m'yi aşan kök bu levhada ayrılma olmadığını söyler. */
  const rootOf = ({ k, v }: BoundarylayerParams) => {
    let [low, high] = [1e-6, 50 / k];
    for (let i = 0; i < 50; i++) {
      const middle = (low + high) / 2;
      if (stratford(k, v, middle) < 0) low = middle;
      else high = middle;
    }
    return low;
  };
  const cache = new Map<string, { lam: number; turb: number }>();
  /** Ayrılma noktaları [m]; levhada yoksa sonsuz */
  const own = (p: BoundarylayerParams) => {
    const key = `${p.k} ${p.v}`;
    if (!cache.has(key)) {
      const [lam, turb] = p.k === 0 ? [Infinity, Infinity] : [(LAMINAR * 100) / p.k, rootOf(p)];
      cache.set(key, { lam: lam <= 1 ? lam : Infinity, turb: turb <= 1 ? turb : Infinity });
    }
    return cache.get(key)!;
  };
  const risen = ({ k, v }: BoundarylayerParams, x: number) => 0.6 * v ** 2 * (1 - (1 - (k / 100) * x) ** 2);
  const thick = (v: number) => ({ lam: 5000 / Math.sqrt(v / NU), turb: 370 / (v / NU) ** 0.2 });

  const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+/u).filter(Boolean);
  const story = concept.data.story!.map(({ say }) => say);
  /** Çekirdek formülün günlük cümlesi ve notu */
  const formulaTexts = concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => [entry.says ?? '', entry.note ?? '']);
  const paragraphs = concept.body.trim().split(/\n\s*\n/u).map((entry) => entry.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

  it('çekirdek süresi, canlı anlatım dışında en çok 420 s; kapının tek doğru seçeneği modelden: laminer tabaka her durumda ön kenara daha yakın ayrılır', () => {
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
    expect([defaults, shown]).toEqual([{ k: 0, v: 7 }, { k: 50, v: 7 }]);
    const order = states.filter(({ k }) => k > 0).map((p) => Math.sign(own(p).turb - own(p).lam));
    // Levhada ayrılma olan her durumda türbülanslı nokta daha ileridedir (ya da yoktur); eşitlik yalnızca ikisi de yokken.
    expect([...new Set(states.filter((p) => own(p).lam < Infinity).map((p) => own(p).turb > own(p).lam))]).toEqual([true]);
    expect(order.filter((sign) => sign < 0)).toEqual([]);
    const { options, prompt } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, label])).toEqual([['duzgun', 'Düzgün akanda'], ['karisik', 'Karışık akanda'], ['ayni', 'İkisinde aynı yerde']]);
    expect(squash(prompt)).toContain('Akış yüzeyden hangisinde ön kenara daha yakın ayrılır?');
    const { lam, turb } = own(shown);
    const right = near(lam, turb, 0.005) ? 'ayni' : lam < turb ? 'duzgun' : 'karisik';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    for (const option of options) expect(squash(option.feedback), option.id).toContain(`Simülasyonda laminer tabaka ${comma(lam, 2)} m'de, türbülanslısı yaklaşık ${comma(turb, 2)} m'de ayrılır.`);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    // Hiçbir kilitli cümle türbülanslı tabakanın ayrılmasını anmaz; iki tabakanın sırasını da söylemez.
    const locked = [
      concept.data.hook, ...story, bodyProse(concept.body), concept.cards.selfExplainPrompt,
      ...formulaTexts, ...concept.cards.sticky.map((entry) => entry.text),
    ].flatMap(sentencesOf);
    for (const text of locked) if (/türbülans|karış|çevrinti/iu.test(text)) expect(text).not.toMatch(/ayrıl|kopar|yapış|dayan|erken|geç|bırak/u);
    expect(locked.join(' ')).not.toMatch(/zımpara|pürüzlü|gecik|daha (?:geç|erken|önde|ileri)/u);
    // Bağlanan kartlar da karışan havanın ayrılmaya ne yaptığını söylemez.
    for (const text of incomingCards(SINIR_TABAKA)) expect(text).not.toMatch(/türbülans|laminer|karış|pürüz/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['rise', 'thickLam', 'thickTurb']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['turbulent-separates-sooner']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    const card = concept.misconceptions.find(({ id }) => id === 'turbulent-separates-sooner')!.data;
    expect(`${squash(card.whyWrong)} ${squash(card.correct)}`).not.toMatch(/ayrıl|kopar|geç|erken|önce/u);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, p: BoundarylayerParams) => boolean;
    const sabit: Check = () => true;
    const KINDS: readonly LayerKind[] = ['laminar', 'turbulent'];
    const flow = ({ k, v }: BoundarylayerParams) => ({ speed: v, slope: k / 100 });
    const places = [0.1, 0.3, 0.5, 0.7, 0.9, 1];
    const pointOf = (kind: LayerKind, p: BoundarylayerParams) => (kind === 'laminar' ? own(p).lam : own(p).turb);
    const everyKind = (check: (kind: LayerKind) => boolean) => KINDS.every(check);
    const thickness: Check = (q, p) => near(q.thickLam, thick(p.v).lam) && near(q.thickTurb, thick(p.v).turb) && thick(p.v).lam < thick(p.v).turb;
    const slows: Check = (_q, p) => places.every((x) => (p.k === 0 ? risen(p, x) === 0 : risen(p, x) > risen(p, x - 0.1)));
    /** Dipteki hava, tabakanın üst kısmından yavaştır; geri dönen kısım da hep diptedir. */
    const bottomFirst: Check = (_q, p) =>
      everyKind((kind) => places.every((x) => {
        const state = bottomState(kind, flow(p), x);
        const back = reverseDepth(kind, state);
        return speedShare(kind, state, 0.1) < speedShare(kind, state, 0.6) && (state >= 0 || (speedShare(kind, state, back / 2) < 0 && speedShare(kind, state, (1 + back) / 2) > 0));
      }));
    const stops: Check = (_q, p) => everyKind((kind) => pointOf(kind, p) === Infinity || near(bottomState(kind, flow(p), pointOf(kind, p) - 1e-6), 0, 0.02));
    const returns: Check = (_q, p) =>
      everyKind((kind) => places.every((x) => near(x, pointOf(kind, p), 0.005) || reverseDepth(kind, bottomState(kind, flow(p), x)) > 0 === x > pointOf(kind, p)));
    const flat: Check = (q, p) => p.k > 0 || (!q.lamSeparates && !q.turbSeparates && own(p).lam === Infinity && own(p).turb === Infinity);
    const share: Check = (q, p) => !q.lamSeparates || (near(q.xLam, own({ ...p, v: 7 }).lam) && near(q.xLam, own(p).lam) && near(q.lossLam, 100 * LAMINAR));
    const mixing: Check = () => Math.round(100 * Math.sin(0.05 * Math.PI)) === 16 && Math.round(100 * 0.1 ** (1 / 7)) === 72 && near(speedShare('laminar', 1, 0.1), Math.sin(0.05 * Math.PI)) && near(speedShare('turbulent', 1, 0.1), 0.1 ** (1 / 7));
    const laminarPlate: Check = (q, p) => p.v / NU < 5e5 && Math.abs(q.re - p.v / NU) <= 500;
    const shownPoints: Check = () => near(own(shown).lam, 0.246, 5e-4) && near(own(shown).turb, 0.56, 5e-4);
    const sorted: Check = (_q, p) => own(p).lam === Infinity || own(p).lam < own(p).turb;
    const bernoulli: Check = (q, p) => near(q.rise, risen(p, 1));
    const wallSlope: Check = () => everyKind((kind) => speedShare(kind, 0, 1e-4) / 1e-4 < 1e-3);
    /** Yüzeyin kendisinde hız sıfırdır, ayrılmadan önce de sonra da. */
    const still: Check = (_q, p) => everyKind((kind) => places.every((x) => near(speedShare(kind, bottomState(kind, flow(p), x), 0), 0)));
    /** Basınç sabitken kalınlık [mm], elle */
    const layerDepth = (kind: LayerKind, v: number, x: number) => 1000 * x * (kind === 'laminar' ? 5 / Math.sqrt((v * x) / NU) : 0.37 / ((v * x) / NU) ** 0.2);
    const done1 = (check: Check): Check => (q, p) => !holds(p, onlyLaminar) || check(q, p);
    const done2 = (check: Check): Check => (q, p) => !holds(p, lowHill) || check(q, p);

    const table: ReadonlyArray<[string, Check]> = [
      ['Yüzeye değen hava durur, hemen üstünde ince ve yavaş bir katman kalır: sınır tabaka.', (q, p) => still(q, p) && bottomFirst(q, p)],
      ['Bu katman yüzeyden ayrılırsa cismin arkasında çalkantı oluşur.', returns],
      // Canlı anlatım
      ['Araba otoyolda hızla gidiyor, ama kaputundaki ince toz yerinden kıpırdamıyor.', still],
      ['Rüzgâr onu neden süpüremiyor?', sabit],
      ['Kaputa yaklaşalım: yüzeye değen hava durur, yukarı çıktıkça hava hızlanır.', (q, p) => still(q, p) && bottomFirst(q, p)],
      ['Yüzeydeki bu ince, yavaş katmana sınır tabaka denir.', sabit],
      ['Önde basınç yüksek, tavanda düşüktür.', sabit],
      ['Bu fark havayı ileri iter; yavaş katman da yüzeyi izleyerek akar.', flat],
      ['Tavandan sonra basınç yeniden artar ve havayı geri iter.', slows],
      ['Dipteki yavaş hava durur, geri döner: akış yüzeyden ayrılır.', (q, p) => bottomFirst(q, p) && stops(q, p) && returns(q, p)],
      ['Akış kopunca arkada basınç düşük kalır, çalkantı arabayı geri çeker.', sabit],
      // Yokuş yatıklaşınca laminer nokta geriye gider: arkası incelen biçimin yaptığı budur.
      ['Arkayı uzatıp inceltirsek basınç yavaş artar, çalkantı küçülür.', (_q, p) => p.k < 2 || own({ ...p, k: p.k - 1 }).lam >= own(p).lam],
      ['Dışarıdaki hava ne kadar yavaşlamışsa basınç o kadar artmıştır: formül bu artışı bulur.', (q, p) => bernoulli(q, p) && slows(q, p)],
      ['Dipteki havanın durduğu yerde akış ayrılır.', stops],
      // Kapı
      ['İki levhanın üstünden aynı hava akıyor, basınç da ikisinde aynı biçimde artıyor.', slows],
      ['Birinde dipteki hava düzgün katmanlarla akıyor (laminer), öbüründe baştaki zımpara şeridi onu karıştırıyor (türbülanslı).', sabit],
      ['Akış yüzeyden hangisinde ön kenara daha yakın ayrılır?', sorted],
      ['Düzgün katmanlarda dipteki hava çok yavaştır, basınca karşı ilk o durur.', (q, p) => mixing(q, p) && bottomFirst(q, p) && sorted(q, p)],
      ['Karışmak hızlı havayı dibe taşır, dip basınca daha uzun dayanır.', (q, p) => mixing(q, p) && sorted(q, p)],
      ['Basınç aynı, dipteki hız değil: karışan tabakada daha büyüktür.', mixing],
      ["Simülasyonda laminer tabaka 0,25 m'de, türbülanslısı yaklaşık 0,56 m'de ayrılır.", shownPoints],
      // "Ne oluyor?"
      ['Yüzeye değen hava durur (kaymazlık); kaputtaki toz bu yüzden uçmaz.', still],
      ['Yukarı doğru hız, ince bir katmanda sıfırdan dış hıza, yani dışarıdaki havanın hızına çıkar.', (q, p) => still(q, p) && everyKind((kind) => places.every((x) => near(speedShare(kind, bottomState(kind, flow(p), x), 1), 1)))],
      ['Bu katman sınır tabakadır, akış yönünde kalınlaşır.', (_q, p) => everyKind((kind) => places.slice(1).every((x, i) => layerDepth(kind, p.v, x) > layerDepth(kind, p.v, places[i]!)))],
      ['Basınç akış yönünde artıyorsa havayı geri iter.', slows],
      ['Buna ters basınç gradyanı, kısaca basınç yokuşu denir (şu an levhanın sonunda {rise}).', (q, p) => slows(q, p) && bernoulli(q, p)],
      ['Dipteki hava zaten yavaştır, önce o durur: burası ayrılma noktasıdır ($x_a$).', (q, p) => bottomFirst(q, p) && stops(q, p)],
      ['Ötesinde dipte geri akış başlar, akış yüzeyden kopar, arkada çalkantılı bir iz kalır.', returns],
      ['Düz levhada basınç artmıyorsa ayrılma olmaz.', flat],
      ['Laminer tabakada katmanlar karışmadan kayar, türbülanslı tabakada çevrintiler hızlı havayı dibe taşır.', mixing],
      ['Basınç sabitken levhanın sonunda ilki {thickLam}, ikincisi {thickTurb} kalındır.', thickness],
      ['Türü Reynolds sayısı söyler: $\\mathrm{Re} = Vx/\\nu$; x ön kenardan uzaklıktır.', laminarPlate],
      ["Pürüzsüz levhada tabaka yaklaşık $\\mathrm{Re} = 5\\cdot10^5$'e dek laminer kalır.", laminarPlate],
      ['Borudaki 2300, çapla yazılan sayının sınırıdır.', sabit],
      // Türetimde duran cümle: laminer noktayı hız değil, dış hızın yitirdiği pay belirler
      ['Laminer tabaka, dış hız %12,3 azalınca ayrılır (kx/L = 0,123); havanın hızı bunu değiştirmez.', share],
      // Formülün cümlesi ve notu
      ['Dışarıdaki hava ne kadar yavaşlamışsa basınç o kadar artmıştır.', (q, p) => bernoulli(q, p) && slows(q, p)],
      ['Yüzeyin hemen üstündeki hava da durunca akış ayrılır.', stops],
      ['Üst satır tabakanın dışı içindir: p₁ ve V ön kenardaki basınç ve hız, p ve U ilerideki değerlerdir.', bernoulli],
      ['Alt satır ayrılma noktasını tanımlar: orada yüzeyden yukarı çıkarken hız (u) önce hiç artmaz.', wallSlope],
      // "Akılda kalsın"
      ['Basınç yokuşunu önce dipteki yavaş akışkan bırakır; o geri dönünce akış yüzeyden kopar.', (q, p) => bottomFirst(q, p) && returns(q, p)],
      ['Akışı düz levhadan ancak akış yönünde artan basınç koparır; hız tek başına koparmaz.', flat],
      ["Ön kenardan 1 m sonra, 7 m/s'lik havada, basınç sabitken tabaka laminerse 7 mm, türbülanslıysa 27 mm kalındır.", () => Math.round(thick(7).lam) === 7 && Math.round(thick(7).turb) === 27],
      ['Basınç artarken neden önce yüzeyin dibindeki hava geri döner?', bottomFirst],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler
      ['Laminer tabaka ayrılsın, türbülanslısı levhanın sonuna dek yapışık kalsın.', done1((_q, p) => own(p).lam <= 1 && own(p).turb === Infinity)],
      ['Yalnız laminer ayrılsın', done1((_q, p) => own(p).lam <= 1 && own(p).turb === Infinity)],
      ['Yokuşu ayarla: geri akış bölgesi alt şeritte olmasın, üst şeritte olsun.', done1((_q, p) => bottomState('turbulent', flow(p), 1) > 0 && bottomState('laminar', flow(p), 1) < 0)],
      ['Aynı yokuşu karışan tabaka sonuna dek tırmandı, karışmayan tırmanamadı.', done1((q, p) => near(q.climbTurb, risen(p, 1)) && q.climbLam < risen(p, 1))],
      ['İki tabaka da ayrılsın, ama basınç artışı levhanın sonunda en çok 7 Pa olsun.', done2((q, p) => own(p).turb <= 1 && risen(p, 1) < 7.05)],
      ['İkisi de ayrılsın, ≤ 7 Pa', done2((q, p) => own(p).turb <= 1 && risen(p, 1) < 7.05)],
      ['Tepenin boyunu hız da büyütür.', (_q, p) => p.k === 0 || risen({ ...p, v: p.v + 0.5 }, 1) > risen(p, 1)],
      ['Hızı azaltırken ayrılma noktaları ne kadar oynuyor?', sabit],
      // Laminer nokta hızla hiç, türbülanslı nokta 4-7 m/s arasında %6'dan az oynar; tepe ise üç katından çok yükselir.
      ['Tepe alçak, akış yine ayrıldı: yeri tepenin boyuna değil, dış hızın yitirdiği paya bağlı.', done2((q, p) => risen(p, 1) < 0.35 * risen(shown, 1) && near(own(p).lam, own({ ...p, v: 7 }).lam) && rootOf({ ...p, v: 7 }) / rootOf(p) < 1.06)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...story.flatMap(sentencesOf), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...paragraphs.flatMap(sentencesOf),
      ...formulaTexts.flatMap(sentencesOf),
      ...sentencesOf(concept.data.derivation[3]!.text).filter((sentence) => sentence.startsWith('Laminer tabaka, dış hız')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(states).toHaveLength(61 * 7);
    const wrong = states.flatMap((p) => {
      const q = solve(p);
      return table.filter(([, check]) => check !== sabit && !check(q, p)).map(([sentence]) => `${sentence} ${JSON.stringify(p)}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu ve hazır ayarlar tamamlamaz', () => {
    const printed = (p: BoundarylayerParams) => Number(formatById(sim, sim.solve({ ...p }), 'rise').replace(/[^\d,]/gu, '').replace(',', '.'));
    const mismatched = states.filter(
      (p) => holds(p, onlyLaminar) !== (own(p).lam < Infinity && own(p).turb === Infinity) || holds(p, lowHill) !== (own(p).turb < Infinity && printed(p) <= 7),
    );
    expect(mismatched).toEqual([]);
    const at = (challenge: Challenge, v: number) => slopes.filter((k) => holds({ k, v }, challenge));
    // Birinci görev: açılıştaki ve gösteri sonundaki hızda (7 m/s) %13-%29; öbür hızlarda da en az on altı değer.
    expect([at(onlyLaminar, 7)[0], at(onlyLaminar, 7).at(-1), at(onlyLaminar, 7).length]).toEqual([13, 29, 17]);
    expect(Math.min(...speeds.map((v) => at(onlyLaminar, v).length))).toBe(16);
    // İkinci görev: tepeyi ancak yavaş hava alçaltır.
    expect(speeds.map((v) => at(lowHill, v).length)).toEqual([20, 7, 0, 0, 0, 0, 0]);
    expect([at(lowHill, 4)[0], at(lowHill, 4).at(-1)]).toEqual([29, 48]);
    // İki kontrolü de ister: gösteri sonundan ve açılıştan tek kaydırıcıyla tamamlanmaz.
    for (const start of [defaults, shown])
      for (const patch of [{}, ...slopes.map((k) => ({ k })), ...speeds.map((v) => ({ v }))]) expect(holds(sim.normalize(patch, { ...start }), lowHill), JSON.stringify({ start, patch })).toBe(false);
    for (const start of [defaults, shown]) for (const v of speeds) expect(holds({ ...start, v }, onlyLaminar)).toBe(false);
    const done = states.flatMap((start) => config.presets.flatMap((preset) => config.challenges.filter((challenge) => holds(sim.normalize(preset.values, { ...start }), challenge)).map(() => `${preset.id} ${JSON.stringify(start)}`)));
    expect(done).toEqual([]);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar elle hesaptan; hepsi levhanın laminer kalabildiği aralıktadır', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['duz', 'Yokuş yok', { k: 0, v: 7 }],
      ['hafif', 'Hafif yokuş', { k: 10, v: 7 }],
      ['dik', 'Dik yokuş', { k: 40, v: 7 }],
    ]);
    const [flat, gentle, steep] = config.presets.map((preset) => ({ said: squash(preset.description!), p: preset.values as unknown as BoundarylayerParams }));
    expect(flat!.said).toBe(`Basınç sabit. Levhanın sonunda laminer tabaka ${thick(7).lam.toFixed(0)} mm, türbülanslı tabaka ${thick(7).turb.toFixed(0)} mm kalın.`);
    expect([own(flat!.p), own(gentle!.p)]).toEqual([{ lam: Infinity, turb: Infinity }, { lam: Infinity, turb: Infinity }]);
    expect(gentle!.said).toBe(`Basınç ${comma(risen(gentle!.p, 1), 1)} Pa artar, iki tabaka da levhanın sonuna dek yapışık kalır.`);
    expect(steep!.said).toBe(`Laminer tabaka ${comma(own(steep!.p).lam, 2)} m'de, türbülanslı tabaka yaklaşık ${comma(own(steep!.p).turb, 2)} m'de ayrılır.`);
    for (const { p } of [flat!, gentle!, steep!]) expect(p.v / NU).toBeLessThan(5e5);
  });

  it('quiz: doğru seçenek elle hesaptan; seçenekler benzer uzunlukta, doğru harf değişir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: ayrılma basınç artışı ister; yanılgının cevabı (hızlı olan) seçeneklerdedir.
    expect(q1.ask).toBe("Aynı levha iki tünelde. A'da hava 3 m/s, basınç akış yönünde artıyor. B'de hava 30 m/s, basınç akış yönünde azalıyor. Akış levhadan hangisinde ayrılabilir?");
    expect([q1.right, ...q1.options.map(({ label }) => squash(label))]).toEqual(['Yalnızca A tünelinde', 'Yalnızca A tünelinde', 'Yalnızca B tünelinde', 'İki tünelde de']);
    expect(q1.why).toBe("Havayı geri iten basınç artışı yalnızca A'dadır; B'de basınç onu ileri iter.");
    // q2: Re = Vx/ν, x = 1 m
    const re = (3 * 1) / NU;
    expect(re).toBeCloseTo(200_000, 6);
    expect([re > 2300, re < 5e5]).toEqual([true, true]);
    expect(q2.ask).toBe('Hava (ν = 1,5·10⁻⁵ m²/s) pürüzsüz bir levhaya 3 m/s ile geliyor, basınç sabit. Ön kenardan 1 m sonra tabaka nasıldır?');
    expect([q2.right, ...q2.options.map(({ label }) => squash(label))]).toEqual(['Laminer: Re geçiş değerinin altında', "Türbülanslı: Re 2300'ün çok üstünde", 'Belirsiz: boru çapı verilmemiş', 'Laminer: Re geçiş değerinin altında']);
    expect(q2.why).toBe("Re = 3 × 1/(1,5·10⁻⁵) = 200 000; levhada geçiş yaklaşık 500 000'dedir.");
    // q3: model laminer, gerçeği türbülanslı; laminer nokta öndedir.
    const sooner = own(shown).lam < own(shown).turb ? 'Gerçeğinden daha önde' : 'Gerçeğinden daha arkada';
    expect(q3.ask).toContain('Küçük bir araba modelinin tabakası laminer, gerçek arabanınki türbülanslı.');
    expect([q3.right, ...q3.options.map(({ label }) => squash(label))]).toEqual([sooner, 'Gerçeğinden daha arkada', 'Gerçeğinden daha önde', 'Gerçeğiyle aynı yerde']);
    expect(q3.why).toContain('Laminer tabakanın dibi yavaştır, yokuşu erken bırakır.');
    expect(quiz.map(({ correct }) => correct)).toEqual(['a', 'c', 'b']);
    for (const item of quiz) {
      const others = item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length);
      expect(item.right.length, item.id).toBeLessThanOrEqual(Math.max(...others) + 1);
      for (const text of [...paragraphs, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('formüller ve türetim: yazılan bağıntı elle hesapla modelin sayısını verir', () => {
    const latexOf = (id: string) => concept.data.formulas.find((entry) => entry.id === id)!.latex;
    expect(concept.data.formulas.map(({ id, depth }) => [id, depth])).toEqual([['ayrilma', false], ['kalinlik', true], ['laminer', true], ['turbulansli', true]]);
    expect(latexOf('ayrilma')).toBe('\\begin{gathered} p - p_1 = \\tfrac{1}{2}\\rho\\,(V^2 - U^2) \\\\[6pt] \\left.\\frac{\\partial u}{\\partial y}\\right|_{y=0} = 0 \\quad (x = x_a) \\end{gathered}');
    // Üst satır, elle: ½ · 1,2 · (7² − 3,5²) = 22,05 Pa
    expect(solve(shown).rise).toBeCloseTo(0.5 * 1.2 * (7 ** 2 - 3.5 ** 2), 9);
    expect(latexOf('kalinlik')).toBe('\\begin{gathered} \\delta_{\\text{laminer}} \\approx \\frac{5x}{\\sqrt{\\mathrm{Re}}} \\\\[8pt] \\delta_{\\text{türbülanslı}} \\approx \\frac{0{,}37x}{\\mathrm{Re}^{1/5}} \\end{gathered}');
    expect([solve(defaults).thickLam, solve(defaults).thickTurb]).toEqual([expect.closeTo((1000 * 5) / Math.sqrt(7 / NU), 9), expect.closeTo((1000 * 0.37) / (7 / NU) ** 0.2, 9)]);
    expect(latexOf('laminer')).toBe('x_a \\approx \\frac{0{,}123\\,L}{k}');
    expect(solve(shown).xLam).toBeCloseTo((0.123 * 1) / 0.5, 3);
    expect(latexOf('turbulansli')).toBe('C_p \\sqrt{x\\,\\frac{dC_p}{dx}} = 0{,}35\\left(\\frac{\\mathrm{Re}}{10^6}\\right)^{0{,}1}');
    // Elle, x = 0,56 m, k = 0,5, V = 7 m/s: C_p = 1 − 0,72² = 0,4816; x·dC_p/dx = 0,56 · 2 · 0,72 · 0,5 = 0,4032.
    expect(0.4816 * Math.sqrt(0.4032)).toBeCloseTo(0.35 * ((7 * 0.56) / 1.5e-5 / 1e6) ** 0.1, 3);
    expect(solve(shown).xTurb).toBeCloseTo(0.56, 3);
    const steps = concept.data.derivation;
    expect(steps.map(({ latex }) => latex)).toEqual([
      '\\frac{dp}{dx} = -\\rho U\\,\\frac{dU}{dx}',
      '\\mu \\left.\\frac{\\partial^2 u}{\\partial y^2}\\right|_{y=0} = \\frac{dp}{dx}',
      '\\theta^2 = \\frac{0{,}45\\,\\nu}{U^6}\\int_0^x U^5\\,dx, \\qquad \\lambda = \\frac{\\theta^2}{\\nu}\\,\\frac{dU}{dx}',
      '\\begin{gathered} \\lambda = -0{,}075\\left[\\left(\\frac{V}{U}\\right)^{6} - 1\\right] \\\\[6pt] \\lambda = -0{,}09 \\;\\Rightarrow\\; \\left(\\frac{V}{U}\\right)^{6} = 2{,}2 \\\\[6pt] \\frac{U}{V} \\approx 0{,}877 \\end{gathered}',
    ]);
    // λ'nın kapalı biçimi, integralin elle alınmışıdır: 0,45/6 = 0,075; −0,09'a ulaştığı pay 0,123'tür.
    expect(0.45 / 6).toBeCloseTo(0.075, 12);
    expect(-0.075 * ((1 / (1 - LAMINAR)) ** 6 - 1)).toBeCloseTo(-0.09, 12);
    expect([(1 / (1 - LAMINAR)) ** 6, 1 - LAMINAR, LAMINAR]).toEqual([expect.closeTo(2.2, 9), expect.closeTo(0.877, 3), expect.closeTo(0.123, 3)]);
    expect(squash(steps[2]!.text)).toContain('λ yaklaşık −0,09 olunca sıfıra iner');
    expect(squash(steps[3]!.text)).toContain(`dış hız %${comma(100 * LAMINAR, 1)} azalınca ayrılır (kx/L = ${comma(LAMINAR, 3)}); havanın hızı bunu değiştirmez`);
  });

  it('türetimin, notların, varsayımların ve sınırların yön sözcükleri ve sayıları modelle aynıdır', () => {
    const steps = concept.data.derivation.map(({ text }) => squash(text));
    const noteOf = (id: string) => squash(concept.data.formulas.find((entry) => entry.id === id)!.note!);
    expect(steps[0]).toContain('dış hız akış yönünde azalıyorsa basınç artar');
    // Yokuşta duvardaki eğim, biraz yukarıdakinden küçüktür; basınç sabitken değildir.
    const slopeAt = (state: number, eta: number) => (speedShare('laminar', state, eta + 1e-4) - speedShare('laminar', state, eta)) / 1e-4;
    expect([slopeAt(0.5, 0) < slopeAt(0.5, 0.15), slopeAt(1, 0) < slopeAt(1, 0.15)]).toEqual([true, false]);
    expect(steps[1]).toContain('Basınç artıyorsa hız profili dipte içe çöker: hızın eğimi duvarda, biraz yukarıdakinden küçüktür.');
    // Momentum kalınlığının karesi, aynı yerde düz levhadakinin ((1 − ξ)^−6 − 1)/(6ξ) katıdır: her yokuşta büyüktür.
    for (const pay of [0.01, 0.05, 0.12]) expect(((1 - pay) ** -6 - 1) / (6 * pay)).toBeGreaterThan(1);
    expect(noteOf('kalinlik')).toBe('Basınç sabitken geçerlidir; ikincisi baştan türbülanslı tabaka içindir. Basınç yokuşunda tabaka bundan daha kalındır.');
    expect(noteOf('laminer')).toContain("Nokta L'nin ötesine düşerse tabaka levhada ayrılmaz.");
    expect(solve({ k: 12, v: 7 }).lamSeparates).toBe(LAMINAR / 0.12 <= 1);
    // Stratford: sol yan akış yönünde büyür.
    const left = (x: number) => stratford(50, 7, x) + 0.35 * ((7 * x) / NU / 1e6) ** 0.1;
    expect([left(0.2) < left(0.4), left(0.4) < left(0.56)]).toEqual([true, true]);
    expect(noteOf('turbulansli')).toContain('Sol yan akış yönünde büyür, sağ yana eşitlendiği x ayrılma noktasıdır. Yaklaşıktır.');
    const assumptions = concept.data.assumptions.map(squash);
    expect(assumptions[0]).toContain('hava için ρ = 1,2 kg/m³, ν = 1,5·10⁻⁵ m²/s');
    expect([solve({ k: 50, v: 6 }).rise, solve({ k: 0, v: 6 }).re]).toEqual([expect.closeTo(0.5 * 1.2 * (36 - 9), 9), Math.round(6 / 1.5e-5 / 1000) * 1000]);
    expect(assumptions[1]).toContain('Levha 1 m boyunda');
    expect(assumptions[3]).toContain('Başka yöntemler onu daha ileri koyar; iki tabakanın sırası değişmez');
    expect(squash(concept.data.breaks.find(({ condition }) => condition === 'Erken geçiş')!.why)).toContain('5·10⁵ pürüzsüz levha ve sakin hava içindir. Pürüz, titreşim ve basınç yokuşu geçişi öne çeker.');
  });

  it('çözümlü örneğin sayıları elle hesaptan, "Sıra sende"nin cevapları modelden', () => {
    const { worked } = concept.data;
    const text = (i: number) => squash(worked.steps[i]!.text);
    expect(squash(worked.intro)).toContain("1,5 m'lik pürüzsüz bir levhaya hava 4 m/s ile geliyor. Dış hız, levhanın sonuna dek doğrusal olarak %30 azalıyor.");
    expect((4 * 1.5) / NU).toBeCloseTo(400_000, 6);
    expect(worked.steps[0]!.latex).toBe('\\mathrm{Re} = \\frac{4 \\times 1{,}5}{1{,}5 \\times 10^{-5}} = 400\\,000');
    const at = (LAMINAR * 1.5) / 0.3;
    expect(worked.steps[1]!.latex).toBe(`x_a \\approx \\frac{0{,}123 \\times 1{,}5}{0{,}30} \\approx ${comma(at, 2).replace(',', '{,}')}\\ \\text{m}`);
    expect([at < 0.75, text(1)]).toEqual([true, 'Tabaka, levhanın ortasına varmadan ayrılır.']);
    const left = 4 * (1 - LAMINAR);
    const rise = (v: number) => 0.6 * v ** 2 * (1 - (1 - LAMINAR) ** 2);
    expect(text(2)).toBe(`Dış hız %${comma(100 * LAMINAR, 1)} azalıp ${comma(left, 2)} m/s olmuştur. Artış 0,5 × 1,2 kg/m³ × (4² − 3,51²) m²/s² ≈ ${comma(rise(4), 1)} Pa.`);
    expect(text(3)).toContain(`nokta yine ${comma(at, 2)} m'dedir. Basınç artışı dört katına, ${comma(rise(8), 1)} Pa'ya çıkar.`);
    expect(Math.round((8 * at) / NU / 10_000)).toBe(33);
    expect(text(3)).toContain("Ayrılma noktasında Re yaklaşık 330 000'dir");
    // "Sıra sende": 0,123·1/0,25 = 0,49 m; 0,6 · 25 · (1 − 0,877²) = 3,5 Pa.
    expect(worked.faded.given).toEqual({ k: 25, v: 5 });
    expect(squash(worked.faded.prompt)).toContain('hava 5 m/s ile geliyor; dış hız levhanın sonuna dek %25 azalıyor');
    expect([solve(worked.faded.given).xLam, solve(worked.faded.given).climbLam]).toEqual([expect.closeTo(0.4926, 4), expect.closeTo(0.6 * 25 * (1 - 0.87686 ** 2), 3)]);
    expect(worked.faded.fields.map(({ quantity }) => formatById(sim, sim.solve(worked.faded.given), quantity!).replace(/\s/gu, ' '))).toEqual(['0,49 m', '3,5 Pa']);
    expect(squash(worked.faded.fields[1]!.hint)).toContain(`%${comma(100 * (1 - LAMINAR), 1)}'sidir`);
  });

  it('tekrar kartları, gerçek dünya ve yanılgı kartları: cevaplar tam metniyle, sayılar elle hesaptan', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Sınır tabaka nedir?', 'Hızın yüzeyde sıfırdan dış hıza çıktığı ince tabaka. Akış yönünde kalınlaşır.'],
      ['Akış yüzeyden ne zaman ayrılır?', 'Basınç akış yönünde artarken, yüzeyin dibindeki akışkan durduğunda. Ayrılma noktasında hızın duvardaki eğimi sıfırdır; ötesinde dipte geri akış vardır.'],
      ['Aynı basınç yokuşunda türbülanslı tabaka neden daha geç ayrılır?', 'Çevrintiler hızlı akışkanı dibe taşır; daha hızlı olan dip, artan basınca daha uzun dayanır.'],
      ['Levhada Reynolds sayısı nasıl yazılır, tabaka ne zaman türbülansa geçer?', "Re = V·x/ν; V serbest akım hızı, x ön kenardan uzaklık, ν kinematik viskozite. Pürüzsüz levhada geçiş yaklaşık 5·10⁵'tedir."],
    ]);
    // Golf topu: çap 42,7 mm, 50 m/s, kütle 45,9 g
    const drag = (coefficient: number) => coefficient * 0.5 * 1.2 * 50 ** 2 * ((Math.PI * 0.0427 ** 2) / 4);
    const card = (id: string) => concept.data.applications.find((entry) => entry.id === id)!;
    expect(squash(card('golf').description)).toContain(`katsayısı 0,5'ten 0,25'e inerse topu yavaşlatan kuvvet ${comma(drag(0.5), 2)} N'dan ${comma(drag(0.25), 2)} N'a iner; topun ağırlığı ${comma(0.0459 * 9.81, 2)} N'dur.`);
    expect(squash(card('golf').description)).toContain('ayrılma gecikir, arkadaki iz daralır');
    expect(concept.data.applications.map(({ id, verdict }) => [id, verdict])).toEqual([['golf', 'genuine'], ['difuzor', 'genuine'], ['kanat', 'partial'], ['kamyon', 'partial']]);
    expect(config.challenges.map(({ unlocks }) => unlocks)).toEqual(['golf', 'difuzor']);
    // Yanılgı kartları: ilk santimetrenin sonunda Re = 7 · 0,01/ν ≈ 4700; dipteki hız payları metindekilerle aynı.
    const [speed, pipe, turbulent] = concept.misconceptions.map(({ data }) => stringsIn(data).map((entry) => squash(entry.text)).join(' ')) as [string, string, string];
    expect(Math.round((7 * 0.01) / NU / 100) * 100).toBe(4700);
    expect(pipe).toContain("7 m/s'lik havada levhanın ilk santimetresinin sonunda Re yaklaşık 4700'dür, tabaka yine de laminerdir.");
    expect(pipe).toContain("pürüzsüz levhada geçiş yaklaşık 500 000'dedir");
    expect(turbulent).toContain("kalınlığın onda birinde hız laminerde dış hızın %16'sı, türbülanslıda %72'sidir");
    // Hız türbülanslı noktayı 4-7 m/s arasında %6'dan az, laminer noktayı hiç oynatmaz.
    expect(speed).toContain('laminer ayrılma noktası yerinde kalır');
    expect(speed).toContain('Türbülanslı tabakada hız noktayı yalnızca biraz oynatır.');
    for (const k of [35, 45, 60]) expect(own({ k, v: 7 }).turb / own({ k, v: 4 }).turb, String(k)).toBeLessThan(1.06);
  });
});
