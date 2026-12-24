import { describe, expect, it } from 'vitest';
import { ratioCell, readoutRows } from '@/components/sims/planetary/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Planet Dişli Sistemleri sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, formüller, quiz,
 * tekrar kartları, çözümlü örnek ve gerçek dünya kartlarının sayıları. Beklenen değerler burada elle yazılmış
 * formüllerden gelir. Bütün sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.theory-of-machines.gear-trains.planetary-gears');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\dω])/u).filter(Boolean);

type Held = 'ring' | 'arm' | 'sun';
interface State { held: Held; turns: number; zs: number }
type Id = 'turns' | 'zs';
/** Fiziğin elle yazılmış karşılığı: çember 90 diş, planet (90 − zg)/2; turlar saat yönünün tersinde artı */
const planetTeeth = (zs: number) => (90 - zs) / 2;
const ratioOf = ({ held, zs }: Pick<State, 'held' | 'zs'>) => ({ ring: 1 + 90 / zs, arm: -90 / zs, sun: 90 / (zs + 90) })[held];
function turnsOf({ held, turns, zs }: State) {
  const arm = { ring: (turns * zs) / (zs + 90), arm: 0, sun: turns }[held];
  const sun = held === 'sun' ? 0 : turns;
  // Kola göre: planet güneşin −zg/zp, çember −zg/zç katı döner.
  return { sun, arm, ring: arm - ((sun - arm) * zs) / 90, planet: arm - ((sun - arm) * zs) / planetTeeth(zs) };
}

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const HELD: readonly Held[] = controls.includes('held') ? ['ring', 'arm', 'sun'] : [defaults.held];
const grid = (id: Id): number[] => (controls.includes(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
/** Turun cümle taramasındaki değerleri: baş, küçük adım, çeyrekler, ara değerler ve son */
const TURNS = controls.includes('turns') ? [0, 0.01, 0.25, 0.5, 0.75, 1, 1.37, 2, 3, 3.99, 4] : [defaults.turns];
const states: State[] = HELD.flatMap((held) => grid('zs').flatMap((zs) => TURNS.map((turns) => ({ held, turns, zs }))));
const solve = (params: SimParams | State) => sim.solve({ ...params });
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

type Challenge = (typeof config.challenges)[number];
const [slowTask, backTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const cardText = (id: string) => stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map(({ text }) => squash(text)).join(' ');

describe('Planet Dişli Sistemleri', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: eşit dişli çark sabit çarkın çevresinde bir kez dolanınca iki tur döner', () => {
    expect([defaults, shown]).toEqual([{ held: 'sun', turns: 0, zs: 30 }, { held: 'sun', turns: 1, zs: 30 }]);
    expect(squash(concept.data.predict.prompt)).toBe(
      'Masada diş sayıları eşit iki çark var. Biri sabit; öbürü, dişleri hiç ayrılmadan onun çevresinde bir kez dolanıp başladığı yere geliyor. Üstüne çizili ok, masanın başında duran sana göre kaç tur döner?',
    );
    // Sorunun düzeneği gösterinin sonudur: iki çark eş, güneş duruyor, planet bir kez dolandı.
    const q = solve(shown);
    expect([q.zs, q.zp, q.sun, q.arm]).toEqual([30, 30, 0, 1]);
    const { options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([['yarim', 'Yarım tur'], ['bir', 'Bir tur'], ['iki', 'İki tur'], ['uc', 'Üç tur']]);
    const answers: Record<string, number> = { yarim: 0.5, bir: 1, iki: 2, uc: 3 };
    // 1 (dolanma) + 30/30 (diş oranı)
    const right = 1 + 30 / 30;
    expect(q.planet).toBe(right);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(Object.keys(answers).filter((id) => answers[id] === right));
    // Dişlerin tek başına verdiği tur, yanılgının seçeneğidir; yarım dolanmada ok bir tam turu bitirir.
    expect(options.filter((option) => option.misconception).map(({ id, misconception }) => [answers[id], misconception!.id])).toEqual([[30 / 30, 'tooth-ratio-alone-sets-turns']]);
    expect(solve({ ...shown, turns: 0.5 }).planet).toBe(1);
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      yarim: 'Ok yarım dolanmada bile bir tam turu bitirir: yarısını dolanma, yarısını yuvarlanma verir. Dolanma bitince toplam iki turdur.',
      bir: 'Dişler çarkı, iki merkezi bağlayan kola göre bir tur döndürür. Dolanmanın kendisi bir tur daha ekler: toplam iki.',
      iki: 'Dişler çarkı, iki merkezi bağlayan kola göre bir tur döndürür; dolanma bir tur daha ekler. Sahnede sabit çark güneş, dolanan planettir.',
      uc: 'Dişler çarkı, iki merkezi bağlayan kola göre bir tur döndürür; dolanma bir tur daha ekler. Üçüncüsü yoktur: toplam iki.',
    });
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((formula) => !formula.depth).map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/iki tur|2 tur|2,00|eşit diş|diş sayıları eşit|bir kez dolan|bir tur daha|masa/iu);
    // Canlı değerler kolun turu (kapının verdiği) ve çevrim oranıdır; planetin turu canlı yazılmaz.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['arm', 'ratio']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['tooth-ratio-alone-sets-turns']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const id of gated) expect(cardText(id)).not.toMatch(/iki tur|2|toplam|bir tur daha/iu);
    // Kontrollerin altındaki metin kilitliyken de görünür.
    for (const param of sim.params) expect(param.hint ?? '').not.toMatch(/iki|toplam|dolan/iu);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(3 * 19 * TURNS.length);
    type Quantities = ReturnType<typeof solve>;
    type Check = (s: State, q: Quantities) => boolean;
    /** Tanım ya da soru */
    const always: Check = () => true;
    const gate: Check = () => near(solve(shown).planet as number, 2) && near(solve({ ...shown, turns: 0.5 }).planet as number, 1);
    const [sunOf, armOf, ringOf, planetOf] = (['sun', 'arm', 'ring', 'planet'] as const).map((id) => (q: Quantities) => q[id] as number) as [(q: Quantities) => number, (q: Quantities) => number, (q: Quantities) => number, (q: Quantities) => number];
    const armTurn: Check = (s, q) => near(armOf(q), turnsOf(s).arm);
    /** Dışarıdan görülen tur = kolun turu + diş oranının kola göre verdiği tur; dört üyede de */
    const sum: Check = (s, q) => {
      const hand = turnsOf(s);
      return (['sun', 'arm', 'ring', 'planet'] as const).every((id) => near(q[id] as number, hand[id]));
    };
    /** Kola göre güneş ile çember ters yönlere, dişleriyle ters orantılı döner; dışarıdan aynı oran yalnızca kol dururken çıkar. */
    const relative: Check = (s, q) => {
      const [g, c] = [sunOf(q) - armOf(q), ringOf(q) - armOf(q)];
      const outside = near(sunOf(q) * s.zs, -ringOf(q) * 90);
      return near(g * s.zs, -c * 90) && (s.turns === 0 || (g * c < 0 && Math.abs(g) > Math.abs(c) && outside === (s.held === 'arm')));
    };
    /** Tutulan üye durur, giriş verilen turu atar, öbür iki dönme bundan çıkar. */
    const single: Check = (s, q) => q[s.held] === 0 && near((s.held === 'sun' ? armOf : sunOf)(q), s.turns);
    const ratio: Check = (s, q) => {
      const [input, output] = s.held === 'sun' ? [armOf(q), ringOf(q)] : [sunOf(q), (s.held === 'ring' ? armOf : ringOf)(q)];
      return near(q.ratio as number, ratioOf(s)) && (s.turns === 0 || (near(input / output, q.ratio as number) && (q.ratio as number) < 0 === input * output < 0));
    };
    const kinds: Check = (s) => {
      const [slow, back, fast] = HELD.map((held) => solve({ ...s, held }).ratio as number) as [number, number, number];
      return slow > 1 && back < 0 && fast > 0 && fast < 1;
    };
    /** Planetin dişi orana girmez: aynı güneş ve çemberle bulunan oran elle formülden, planetsiz çıkar. */
    const noPlanet: Check = (s, q) => near(q.ratio as number, ratioOf(s)) && q.zp === planetTeeth(s.zs);
    const examples: Check = () => HELD.map((held) => comma(solve({ held, turns: 1, zs: 30 }).ratio as number, 2)).join() === '4,00,-3,00,0,75';
    const slowDone: Check = (s, q) => !holds(s, slowTask) || ((q.ratio as number) >= 4.5 && s.zs < 30 && s.held === 'ring');
    const backDone: Check = (s, q) => !holds(s, backTask) || (planetOf(q) <= 0 && armOf(q) === 0 && near(q.ratio as number, -90 / s.zs));
    /** Güneşin dişi artınca iki takımda da oranın büyüklüğü küçülür. */
    const smaller: Check = (s) =>
      s.zs === 54 || (['ring', 'arm'] as const).every((held) => Math.abs(solve({ ...s, held }).ratio as number) > Math.abs(solve({ ...s, held, zs: s.zs + 2 }).ratio as number));
    const table: ReadonlyArray<[string, Check]> = [
      ['Akülü matkapta, otomatik viteste, bisiklet göbeğinde aynı dört parça var; biri öbürünün çevresinde dolanır.', always],
      ['Dolanan dişlinin turunu nasıl sayarsın?', always],
      ['Masada diş sayıları eşit iki çark var.', always],
      ['Biri sabit; öbürü, dişleri hiç ayrılmadan onun çevresinde bir kez dolanıp başladığı yere geliyor.', always],
      ['Üstüne çizili ok, masanın başında duran sana göre kaç tur döner?', always],
      ['Ok yarım dolanmada bile bir tam turu bitirir: yarısını dolanma, yarısını yuvarlanma verir.', gate],
      ['Dolanma bitince toplam iki turdur.', gate],
      ['Dişler çarkı, iki merkezi bağlayan kola göre bir tur döndürür.', gate],
      ['Dolanmanın kendisi bir tur daha ekler: toplam iki.', gate],
      ['Dişler çarkı, iki merkezi bağlayan kola göre bir tur döndürür; dolanma bir tur daha ekler.', gate],
      ['Sahnede sabit çark güneş, dolanan planettir.', gate],
      ['Üçüncüsü yoktur: toplam iki.', gate],
      ['Ortadaki güneş, çevresindeki planet ve dıştaki içten dişli çember birbirine geçer; kol, planetin milini taşır (şu an {arm} attı).', armTurn],
      ['Gerçek kutuda yükü birkaç planet paylaşır, burada biri çizilidir.', always],
      ['Planetin turu iki parçadır: kolla dolanırken attığı tur ve kola göre, kendi milinde attığı tur.', sum],
      ['Dışarıdan gördüğün, ikisinin toplamıdır.', sum],
      ['Diş oranı yalnızca kola göre geçerlidir.', relative],
      ['Kolun üstüne otursan kol durur; güneş ile çember ters yönlere döner, dişi az olan daha hızlı.', relative],
      ['Kola göre bağıntı bu yüzden her hızdan kolunkini çıkarır.', relative],
      ['Güneş, çember ve kol dışarıya bağlanan üç üyedir.', always],
      ["İkisinin hızı verilmeden üçüncüsü belli olmaz: serbestlik derecesi 2'dir.", always],
      ['Birini gövdeye tutturursan tek motor yeter.', single],
      ['Çevrim oranı i, girişin hızının çıkışınkine oranıdır (şu an {ratio}); eksiyse çıkış ters döner.', ratio],
      ['Dişler aynı kalsa da tuttuğun üye oranı da yönü de değiştirir.', kinds],
      ['Giriş güneşken çemberi tutunca çıkış yavaşlar, kolu tutunca ters döner; güneşi tutup kolu döndürünce hızlanır.', kinds],
      ['ω açısal hız, z diş sayısıdır; g güneş, ç çember, k kol.', always],
      ['Dişler kaymadıkça hep geçerlidir.', relative],
      ['Giriş güneştir; güneş tutuluyken koldur.', single],
      ['Planetin dişi orana girmez.', noPlanet],
      ['Dışarıdan gördüğün tur, kolun turu ile kola göre turun toplamıdır.', sum],
      ['Diş oranı yalnızca kola göre geçerlidir: önce kolun hızını çıkar.', relative],
      ['Güneş 30, çember 90 diş: çemberi tut 4,00; kolu tut −3,00; güneşi tut, kolu döndür 0,75.', examples],
      ['Aynı dişliler neden üç ayrı çevrim oranı verir?', kinds],
      ['Kendi kelimelerinle yaz.', always],
      ['Güneşten kola en az 4,5 kat yavaşlatan bir takım kur.', always],
      ['güneşten kola i ≥ 4,50', always],
      ['Çıkışın kol olması için hangi üye durmalı?', always],
      ['Sonra diş sayısıyla i = 1 + z_ç/z_g oranını büyüt.', smaller],
      ['Güneş küçüldükçe z_ç/z_g büyür, kol daha yavaş döner.', slowDone],
      ['Çıkışı ters döndüren, ama en çok 2 kat yavaşlatan bir takım kur.', always],
      ['ters yön, i ≥ −2,00', always],
      ['Yönü, hangi üyenin durduğu belirler.', kinds],
      ['Oranın büyüklüğünü küçültmek için güneşin dişini artır.', smaller],
      ['Planet burada yalnızca yönü çevirir; oranı güneş ile çemberin dişleri belirler.', backDone],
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

  it('görevler: açılıştan ve gösteri sonundan iki kontrol ister; koşul tablonun yazdığıyla aynı', () => {
    const along = (held: Held, start: State, challenge: Challenge) => grid('zs').filter((zs) => holds(sim.normalize({ held, zs }, { ...start }), challenge));
    for (const start of [defaults, shown]) {
      expect(along('ring', start, slowTask)).toEqual([18, 20, 22, 24]);
      expect(along('arm', start, backTask)).toEqual([46, 48, 50, 52, 54]);
      for (const [challenge, held] of [[slowTask, 'ring'], [backTask, 'arm']] as const) {
        for (const other of HELD) if (other !== held) expect(along(other, start, challenge), other).toEqual([]);
        // Tek kontrol yetmez: ne yalnızca tutulan üye ne yalnızca diş sayısı ya da tur.
        expect(holds(sim.normalize({ held }, { ...start }), challenge), held).toBe(false);
        for (const turns of [0, 1, 4]) expect(holds(sim.normalize({ turns }, { ...start }), challenge)).toBe(false);
      }
    }
    const mismatched: string[] = [];
    for (const state of states) {
      const cell = Number(ratioCell(solve(state), false).replace('−', '-').replace(',', '.'));
      if (holds(state, slowTask) !== (state.held === 'ring' && cell >= 4.5)) mismatched.push(`yavaş ${JSON.stringify(state)}`);
      if (holds(state, backTask) !== (cell < 0 && cell >= -2)) mismatched.push(`ters ${JSON.stringify(state)}`);
    }
    expect(mismatched).toEqual([]);
    // Eşiklerin iki yanı: 24 ve 26, 44 ve 46 diş.
    const cellOf = (held: Held, zs: number) => ratioCell(solve({ held, turns: 1, zs }), false);
    expect([cellOf('ring', 24), cellOf('ring', 26), cellOf('arm', 44), cellOf('arm', 46)]).toEqual(['4,75', '4,46', '−2,05', '−1,96']);
  });

  it('hazır ayarlar: üç üye sırayla tutulur, durum ve sayılar elle; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['yavaslat', 'Çemberi tut: yavaşlatır', { held: 'ring', turns: 4, zs: 30 }],
      ['ters', 'Kolu tut: ters çevirir', { held: 'arm', turns: 3, zs: 30 }],
      ['hizlandir', 'Güneşi tut: hızlandırır', { held: 'sun', turns: 1, zs: 30 }],
    ]);
    const totals = config.presets.map(({ values }) => {
      const q = solve(values);
      const hand = turnsOf(values as unknown as State);
      for (const id of ['sun', 'arm', 'ring', 'planet'] as const) expect(q[id], id).toBeCloseTo(hand[id], 12);
      return [hand.sun, hand.arm, hand.ring, hand.planet].map((value) => comma(value, 2));
    });
    // Güneş, kol, çember, planet
    expect(totals).toEqual([['4,00', '1,00', '0,00', '-2,00'], ['3,00', '0,00', '-1,00', '-3,00'], ['0,00', '1,00', '1,33', '2,00']]);
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `Çevrim oranı ${comma(ratioOf({ held: 'ring', zs: 30 }), 2)}: güneş dört tur atar, kol bir. Planet ters yöne iki tur döner.`,
      'Güneş üç tur atar, çember ters yöne bir. Planet dolanmaz, olduğu yerde döner.',
      `Çevrim oranı ${comma(ratioOf({ held: 'sun', zs: 30 }), 2)}: kol bir tur atar, çember ondan üçte bir tur fazla.`,
    ]);
    for (const preset of config.presets) {
      // Üç parametreyi de verir: başlangıç durumu sonucu değiştirmez.
      expect(Object.keys(preset.values).sort()).toEqual(['held', 'turns', 'zs']);
      for (const challenge of config.challenges) expect(holds(preset.values, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('formüller, tekrar kartları ve "Akılda kalsın" tam metniyle; formüller modelle aynı sayıyı verir', () => {
    const [G, K, C, P] = ['\\mathrm{g}', '\\mathrm{k}', '\\text{ç}', '\\mathrm{p}'];
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['kola-gore', `\\frac{\\omega_${G} - \\omega_${K}}{\\omega_${C} - \\omega_${K}} = -\\frac{z_${C}}{z_${G}}`, false],
      ['oranlar', `\\begin{aligned} \\text{çember:}\\quad i &= 1 + \\frac{z_${C}}{z_${G}} \\\\[4pt] \\text{kol:}\\quad i &= -\\frac{z_${C}}{z_${G}} \\\\[4pt] \\text{güneş:}\\quad i &= \\frac{z_${C}}{z_${G} + z_${C}} \\end{aligned}`, false],
      ['planet', `\\omega_${P} = \\omega_${K} - (\\omega_${G} - \\omega_${K})\\,\\frac{z_${G}}{z_${P}}`, true],
      ['serbestlik', '\\begin{aligned} F &= 3(n - 1) - 2j - d \\\\ &= 3 \\cdot 4 - 2 \\cdot 4 - 2 = 2 \\end{aligned}', true],
    ]);
    // Ana bağıntı, dört formül: 24 dişli güneş, çember tutulu ve güneş tutulu.
    for (const state of [{ held: 'ring', turns: 3, zs: 24 }, { held: 'sun', turns: 2, zs: 24 }] as const) {
      const q = solve(state) as Record<'sun' | 'arm' | 'ring' | 'planet' | 'ratio', number>;
      expect((q.sun - q.arm) / (q.ring - q.arm)).toBeCloseTo(-90 / 24, 9);
      expect(q.planet).toBeCloseTo(q.arm - ((q.sun - q.arm) * 24) / 33, 9);
      expect(q.ratio).toBeCloseTo(state.held === 'ring' ? 1 + 90 / 24 : 90 / (24 + 90), 12);
    }
    // Grübler: 5 uzuv, 4 mafsal, 2 diş değmesi; bir üye gövdeye tutulunca uzuv ve mafsal birer azalır.
    expect([3 * (5 - 1) - 2 * 4 - 2, 3 * (4 - 1) - 2 * 3 - 2]).toEqual([2, 1]);
    expect(squash(concept.data.formulas[3]!.note!)).toBe('n uzuv sayısı (gövde dahil 5), j mafsal sayısı (4), d diş değmesi sayısıdır (2). Bir üye tutulunca F = 1 kalır.');
    expect(concept.data.derivation.at(-1)!.latex).toBe(`\\omega_${K} = \\frac{z_${G}\\,\\omega_${G} + z_${C}\\,\\omega_${C}}{z_${G} + z_${C}}`);

    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Planetin dışarıdan görülen turu nasıl bulunur?', 'Kolun turuna, planetin kola göre turu işaretiyle eklenir. Diş oranı yalnızca kola göre turu verir.'],
      [
        'Güneş 30, çember 90 dişli. Çember, kol ve güneş sırayla tutulunca çevrim oranı ne olur?',
        `Çember tutulu: 1 + 90/30 = ${comma(1 + 90 / 30, 2)}. Kol tutulu: −90/30 = −${comma(90 / 30, 2)}. Güneş tutulu, giriş kol: 90/(30 + 90) = ${comma(90 / 120, 2)}.`,
      ],
      ['Kutuya planet eklemek neyi değiştirir, neyi değiştirmez?', 'Yük daha çok dişe paylaşılır. Çevrim oranı değişmez; oranda planetin diş sayısı da yoktur.'],
    ]);
    // Varsayımlar sabit tutulanı söyler.
    const assumed = concept.data.assumptions.map(squash).join(' ');
    expect(assumed).toContain('Çember hep 90 dişlidir ve modül ortaktır; planetin dişi bu yüzden güneşinkiyle farkın yarısıdır');
    expect(assumed).toContain('Saat yönünün tersine dönme artı sayılır');
    for (const zs of grid('zs')) expect([solve({ zs }).zr, solve({ zs }).zp]).toEqual([90, planetTeeth(zs)]);
  });

  it('quiz: doğru seçenekler elle hesapla; yerleri farklı, uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [observer, held, more] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'a', 'c']);

    expect(observer.ask).toBe('Güneşin 40, planetin 20 dişi var. Önce kol tutulup güneş bir tur, sonra güneş tutulup kol bir tur döndürülüyor. Planet, yerden bakana göre hangisinde daha çok döner?');
    // Çember 80 dişlidir ve serbesttir; oran ondan bağımsızdır.
    const [armHeld, sunHeld] = [0 - ((1 - 0) * 40) / 20, 1 - ((0 - 1) * 40) / 20];
    expect([armHeld, sunHeld]).toEqual([-2, 3]);
    expect(observer.labels).toEqual(['Kol tutulunca', 'Güneş tutulunca', 'İkisinde eşit']);
    expect(observer.right).toBe(Math.abs(sunHeld) > Math.abs(armHeld) ? 'Güneş tutulunca' : 'Kol tutulunca');
    expect(observer.why).toBe(`Kola göre ikisinde de 40/20 = ${40 / 20} tur döner. Kol da dönünce onun turu eklenir: ${sunHeld} tur.`);

    expect(held.ask).toBe('Bir kutuda çember tutulu, giriş güneş, çıkış kol: çevrim oranı 5,00. Aynı kutuda kol tutulup çıkış çemberden alınırsa oran ne olur?');
    const teethRatio = 5 - 1;
    expect(held.labels).toEqual([`−${comma(teethRatio, 2)}`, '5,00', '−5,00']);
    expect(held.right).toBe(`−${comma(teethRatio, 2)}`);
    expect(held.why).toBe(`Çember tutuluyken 1 + z_ç/z_g = 5, yani z_ç/z_g = ${teethRatio}. Kol tutulunca i = −z_ç/z_g = −${teethRatio}: çember ters yöne, dört kat yavaş döner.`);

    expect(more.ask).toBe('Çemberi tutulu, üç planetli bir kutuda güneş 1500 d/dk, kol 300 d/dk ile dönüyor. Aynı planetten bir tane daha takılınca kol kaç d/dk döner?');
    // Kutu kurulabilir: 24, 36 ve 96 diş sorunun oranını verir; üç planet de dört planet de eşit aralıkla oturur. Komşu
    // planetlerin merkezleri arasındaki uzaklık, diş uçlarının çapından büyüktür (ikisi de modül cinsinden).
    const box = { sun: 24, planet: 36, ring: 96 };
    expect([1 + box.ring / box.sun, box.sun + 2 * box.planet]).toEqual([1500 / 300, box.ring]);
    for (const count of [3, 3 + 1]) {
      expect((box.sun + box.ring) % count, `${count} planet`).toBe(0);
      expect((box.sun + box.planet) * Math.sin(Math.PI / count), `${count} planet`).toBeGreaterThan(box.planet + 2);
    }
    // Çeldiriciler: hızı planet sayısıyla ters ya da doğru orantılı sanan.
    expect(more.labels).toEqual([`${(300 * 3) / 4} d/dk`, `${(300 * 4) / 3} d/dk`, '300 d/dk']);
    expect(more.right).toBe('300 d/dk');
    expect(more.why).toBe('Oranı güneş ile çemberin dişleri verir, onlar değişmedi. Yeni planet yalnızca yükü paylaşır.');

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
    expect(squash(worked.intro)).toBe('Güneşi 24, çemberi 66 dişli bir redüktörde çember gövdeye tutturulmuş. Motor güneşi 1500 d/dk ile döndürüyor, çıkış kol. Kol ve planet hangi hızla döner?');
    const ratio = 1 + 66 / 24;
    const arm = 1500 / ratio;
    const teeth = (66 - 24) / 2;
    const relative = ((1500 - arm) * 24) / teeth;
    const both = (24 * 1500 + 66 * 150) / (24 + 66);
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `i = 1 + 66/24 = ${comma(ratio, 2)}`,
      `1500 d/dk / ${comma(ratio, 2)} = ${arm} d/dk, motorla aynı yönde.`,
      `Çemberin içine güneş ile iki yanında birer planet sığar: (66 − 24)/2 = ${teeth} diş.`,
      `Kola göre ${1500 - arm} d/dk × 24/${teeth} = ${Math.round(relative)} d/dk, ters yönde. Dışarıdan: ${arm} d/dk − ${Math.round(relative)} d/dk = −${Math.round(relative - arm)} d/dk.`,
      `Çember serbest bırakılıp güneşle aynı yönde 150 d/dk ile döndürülürse: (24 × 1500 d/dk + 66 × 150 d/dk)/${24 + 66} = ${both} d/dk. İkinci bir motor kolun hızını böyle ayarlar.`,
    ]);
    const { faded } = worked;
    expect(squash(faded.prompt)).toBe('Güneşi 36, çemberi 90 dişli bir takımda çember tutulu, çıkış kol. Güneş 700 tur atıyor. Çevrim oranını ve kolun kaç tur attığını bul.');
    expect(faded.given).toEqual({ held: 'ring', turns: 700, zs: 36 });
    const answers = Object.fromEntries(faded.fields.map((field) => [field.id, solve(faded.given)[field.quantity!] as number]));
    // i = 1 + 90/36 = 3,5; 700/3,5 = 200. İkisi de artıdır: ondalık tuş takımında eksi yoktur.
    expect(answers.oran).toBeCloseTo(3.5, 12);
    expect(answers.kol).toBeCloseTo(200, 9);
  });

  it('gerçek dünya ve yanılgı kartlarının sayıları elle hesapla tutar', () => {
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    // Giriş kol, çıkış çember: kim kimi döndürüyor sorusu cümlede tek anlamlıdır.
    expect(card('gobek')).toContain(`Hızlı viteste zincir dişlisi kolu döndürür, çember de tekerleği: güneş 20, çember 60 dişliyse tekerlek, zincir dişlisinden ${comma(1 + 20 / 60, 2)} kat hızlı döner.`);
    // İki yandaki dişliler eşitse kolun hızı ikisinin ortalamasıdır.
    const [left, right] = [480, 520];
    expect((20 * left + 20 * right) / (20 + 20)).toBe((left + right) / 2);
    expect(card('diferansiyel')).toContain('Tekerlek hızlarının ortalaması hep kolun hızıdır; virajda biri ne kadar hızlanırsa öbürü o kadar yavaşlar.');
    expect(squash(concept.data.applications.find((entry) => entry.id === 'gun')!.title)).toBe('Dünya yılda bir tur fazla döner');
    expect(card('gun')).toContain(`Dünya bu kola göre yılda 365 kez döner: günler. Dolanma aynı yönde bir tur daha ekler; uzak yıldızlara göre ${365 + 1} tur atarız.`);
    expect(concept.data.applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([
      ['matkap', 'genuine', 'yavaslat'],
      ['vites', 'genuine', 'ters'],
      ['gobek', 'genuine', 'hizlandir'],
      ['diferansiyel', 'genuine', undefined],
      ['gun', 'partial', undefined],
    ]);
    const cells = (held: Held) => ratioCell(solve({ held, turns: 1, zs: 30 }), false);
    expect(cardText('train-ratio-is-fixed')).toContain(`çember tutulunca ${cells('ring')}, kol tutulunca ${cells('arm')}, güneş tutulup kol döndürülünce ${cells('sun')} verir`);
    expect(cardText('more-planets-change-ratio')).toContain('Planet eklemek yükü daha çok dişe paylaştırır, oranı değiştirmez.');
    expect(cardText('tooth-ratio-alone-sets-turns')).toContain('Önce kola göre turu diş oranından bul, sonra kolun turunu ekle.');
    // Tablonun üç sütunu kartın sırasını izler: kolun turu, kola göre tur, toplam.
    expect(readoutRows(solve(shown), false)[1]!.cells).toEqual(['1,00', '1,00', '2,00']);
  });
});
