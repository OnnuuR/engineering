import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/doorcloser/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { comma, gridOf } from '../support/page';

/**
 * Sönüm Rejimleri sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, kartlar, çözümlü
 * örnek ve Derinleş'in sayıları, ulaşılabilen bütün durumların modeline karşı. Beklenen değerler burada elle yazılmış
 * formüllerden gelir. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.vibrations.free.damping-regimes')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}\dζω])/u).filter(Boolean);
const near = (a: number, b: number, tolerance = 1e-9) => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b));

type State = { zeta: number; wn: number };
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const controls = new Set([...config.primary, ...config.secondary]);
const grid = (id: keyof State): number[] => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const states: State[] = grid('zeta').flatMap((zeta) => grid('wn').map((wn) => ({ zeta, wn })));

/** Elle: yarım salınımın oranı e^(−πζ/√(1−ζ²)); öbür yana taşma [°] ve aynı yandaki tepelerin oranı onun karesi */
const HALF = (zeta: number) => (zeta < 1 ? Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta ** 2)) : 0);
const OVER = (zeta: number) => 90 * HALF(zeta);
const RATIO = (zeta: number) => HALF(zeta) ** 2;
/** Elle: üç rejimde açıklık [°]; s = ωₙt */
const THETA = (zeta: number, s: number): number => {
  if (zeta === 1) return 90 * (1 + s) * Math.exp(-s);
  const root = Math.sqrt(Math.abs(1 - zeta ** 2));
  if (zeta < 1) return 90 * Math.exp(-zeta * s) * (Math.cos(root * s) + (zeta / root) * Math.sin(root * s));
  return (90 * ((zeta + root) * Math.exp(-(zeta - root) * s) - (zeta - root) * Math.exp(-(zeta + root) * s))) / (2 * root);
};
/** Aynı girdiyi bir kez hesaplar: cümle tablosu her durumu onlarca kez sorar. */
const once = <K, V>(compute: (key: K) => V) => {
  const known = new Map<K, V>();
  return (key: K): V => {
    if (!known.has(key)) known.set(key, compute(key));
    return known.get(key)!;
  };
};
/** Elle: ωₙ × kapanma süresi, |θ| = 5°'nin son aşıldığı yer: geriye taranır, sonra aralık yarılanır */
const CLOSING = once((zeta: number): number => {
  let i = 3200;
  while (Math.abs(THETA(zeta, i / 100)) <= 5) i--;
  let [low, high] = [i / 100, (i + 1) / 100];
  for (let n = 0; n < 40; n++) {
    const mid = (low + high) / 2;
    if (Math.abs(THETA(zeta, mid)) > 5) low = mid;
    else high = mid;
  }
  return low;
});
/** Durgun bırakılan kapının 5°'nin altına ilk inişi, ωₙ × s */
const FIRST = once((zeta: number): number => {
  let i = 0;
  while (THETA(zeta, i / 1000) > 5) i++;
  return i / 1000;
});
const seconds = (zeta: number, wn = 2) => `${comma(CLOSING(zeta) / wn, 2)} s`;
const percent = (zeta: number) => `%${(100 * RATIO(zeta)).toFixed(0)}`;

/** Modelin durumdaki büyüklükleri ve tablonun satırları */
const solveKey = once((key: string) => sim.solve(JSON.parse(key) as SimParams));
const solved = (params: SimParams) => solveKey(JSON.stringify(params)) as Record<string, number>;
const rowsKey = once((key: string) => new Map(readoutRows(solveKey(key), false).map((entry) => [entry.id as string, squash(entry.value)])));
const row = (params: SimParams, id: string): string => rowsKey(JSON.stringify(params)).get(id)!;
type Challenge = (typeof config.challenges)[number];
const [sooner, peaks] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solved(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Sönüm Rejimleri', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    expect(states).toHaveLength(146 * 21);
    type Check = (s: State) => boolean;
    const always: Check = () => true;
    const smallest = grid('zeta').find((zeta) => OVER(zeta) === 0)!;
    // Kapı: "öbür yana geçirmeyen en küçük sönüm" ζ = 1'dir, üç katı gösterinin sonudur; ωₙ açılıştakidir.
    const gate: Check = () =>
      smallest === 1 && shown.zeta === 3 * smallest && shown.wn === defaults.wn && THETA(smallest, 0) === 90 &&
      comma(FIRST(smallest) / defaults.wn, 2) === '2,31' && comma(FIRST(shown.zeta) / shown.wn, 2) === '8,51' && comma(FIRST(shown.zeta) / FIRST(smallest), 1) === '3,7';
    // Daha çok sönüm, durgun bırakılan kapının dönüşünü her zaman daha baştan tutar.
    const resistsReturn: Check = ({ zeta }) => [0.1, 0.5, 1].every((s) => THETA(zeta + 0.02, s) > THETA(zeta, s));
    const crossing: Check = ({ zeta, wn }) => (OVER(zeta) > 0) === (zeta < 1) && near(solved({ zeta, wn }).over!, OVER(zeta));
    const smaller: Check = ({ zeta }) => zeta >= 1 || (RATIO(zeta) < 1 && RATIO(zeta) > 0);
    // Kapı çerçeveye hızla varıyorsa (θ = 0'da θ′ < 0) öbür yandadır; varmıyorsa hiç geçmez.
    const passes: Check = ({ zeta }) => {
      if (zeta >= 1) return [1, 5, 20].every((s) => THETA(zeta, s) > 0);
      const root = Math.sqrt(1 - zeta ** 2);
      const arrival = (Math.PI - Math.atan(root / zeta)) / root;
      return near(THETA(zeta, arrival), 0, 1e-9) && THETA(zeta, arrival + 1e-3) < 0;
    };
    const percentages: Check = () => percent(0.1) === '%53' && percent(0.2) === '%28';
    const constantRatio: Check = ({ zeta }) => {
      if (zeta > 0.5) return true;
      const turn = (2 * Math.PI) / Math.sqrt(1 - zeta ** 2);
      const tops = [0, 1, 2, 3].map((n) => THETA(zeta, n * turn));
      return [1, 2, 3].every((n) => near(tops[n]! / tops[n - 1]!, RATIO(zeta), 1e-9));
    };
    // Katsayılardan: 4 kat yay ζ'yı yarıya, 4 kat atalet de yarıya indirir; kritik sönüm ikisiyle de değişir.
    const byRatio: Check = ({ zeta, wn }) => {
      const J = 2;
      const k = J * wn ** 2;
      const c = zeta * 2 * Math.sqrt(k * J);
      const Z = (stiffness: number, inertia: number) => c / (2 * Math.sqrt(stiffness * inertia));
      return near(Z(k, J), zeta) && near(Z(4 * k, J), zeta / 2) && near(Z(k, 4 * J), zeta / 2);
    };
    const settled: Check = ({ zeta, wn }) => Math.abs(solved({ zeta, wn }).closing! * wn - CLOSING(zeta)) < 1e-6;
    const live: Check = ({ zeta, wn }) => solved({ zeta, wn }).zeta === zeta && sim.quantities.zeta!.digits === 2;
    // "ζ aynıyken" gereklidir: yalnız yay 4 kat sertleşirse ωₙ yine iki katına çıkar, ama ζ yarıya iner (`byRatio`) ve hareket değişir.
    const scaled: Check = ({ zeta, wn }) => {
      const [slow, fast, springOnly] = [solved({ zeta, wn }), solved({ zeta, wn: 2 * wn }), solved({ zeta: zeta / 2, wn: 2 * wn })];
      const same = near(fast.closing! * 2, slow.closing!, 1e-6) && fast.over === slow.over && row({ zeta, wn }, 'regime') === row({ zeta, wn: 2 * wn }, 'regime');
      return same && !(near(springOnly.closing!, fast.closing!, 1e-6) && springOnly.over === fast.over);
    };
    const keepsZeta: Check = ({ zeta, wn }) => grid('wn').every((other) => (sim.normalize({ wn: other }, { zeta, wn }) as State).zeta === zeta);
    const readsBack: Check = ({ zeta }) => {
      if (zeta >= 0.98) return true;
      const decrement = -Math.log(RATIO(zeta));
      return near(decrement / Math.sqrt(4 * Math.PI ** 2 + decrement ** 2), zeta, 1e-9);
    };
    const share: Check = (s) => holds(s, peaks) === (s.zeta < 1 && Math.round(100 * RATIO(s.zeta)) >= 10 && Math.round(100 * RATIO(s.zeta)) <= 20);
    const byZeta: Check = ({ zeta, wn }) => zeta >= 1 || near(solved({ zeta, wn }).ratio! / 100, RATIO(zeta), 1e-9);
    const quickest: Check = ({ zeta }) => zeta <= 1 || CLOSING(zeta) > CLOSING(1);
    const table: ReadonlyArray<[string, Check]> = [
      ['Lokantanın iki yana açılan kapısını itip geçiyorsun; kapı arkandan birkaç kez ileri geri sallanıyor.', always],
      ['Sallanmasın diye sönümleyicisini nasıl ayarlarsın?', always],
      ['Bu yaylı kapıyı 90° açıp durgun bırakıyorsun.', gate],
      ["Sönümleyicisi, onu öbür yana geçirmeyen en küçük sönüme ayarlı; kapı 2,31 s'de 5°'nin altına iniyor.", gate],
      ['Sönümü üç katına çıkarırsan bu süre ne olur?', gate],
      ['Sönümleyici taşmaya olduğu kadar dönüşe de karşı koyar.', resistsReturn],
      ["Üç kat sönümle kapı 5°'nin altına 2,31 s'de değil, 8,51 s'de iner.", gate],
      ['Süre 8,51 s olur, yaklaşık 3,7 katına çıkar.', gate],
      ['Önlenecek taşma kalmamıştı; eklenen sönüm yalnızca kapıyı çerçeveye döndüren yaya karşı koyar.', (s) => resistsReturn(s) && OVER(smallest) === 0],
      ['Yay aynı, ama süreyi tek başına belirlemez: sönümleyici dönüşe de karşı koyar.', resistsReturn],
      ["Süre 2,31 s'den 8,51 s'ye çıkar.", gate],
      ['Yay kapıyı çerçeveye döndürür; kapı oraya hızla varırsa durmaz, öbür yana geçer.', passes],
      ['Sönümleyici kapının açıklığına değil hareketine karşı koyar: momenti hızla orantılıdır ve kapı hangi yöne dönerse dönsün ona terstir.', resistsReturn],
      ['Kapının nasıl duracağını sönümün kendisi değil, kritik sönüme oranı belirler: sönüm oranı ζ, şu an {zeta}.', (s) => byRatio(s) && live(s) && crossing(s)],
      ['Kritik sönüm, kapıyı öbür yana geçirmeyen en küçük sönümdür; yay ya da kanat değişirse o da değişir.', (s) => byRatio(s) && smallest === 1],
      ['ζ 1\'den küçükse kapı az sönümlüdür: öbür yana geçer, küçülen salınımlarla durur.', (s) => crossing(s) && smaller(s) && (row(s, 'regime') === 'az sönümlü') === (s.zeta < 1)],
      ["ζ = 1'de kritik sönümlü, 1'den büyükse aşırı sönümlüdür; ikisinde de öbür yana hiç geçmez.",
        (s) => passes(s) && (row(s, 'regime') === 'kritik sönümlü') === (s.zeta === 1) && (row(s, 'regime') === 'aşırı sönümlü') === (s.zeta > 1)],
      ["Kapı, 5°'den az açık kaldığı andan sonra kapanmış sayılır.", settled],
      ["Az sönümlü kapıda açık yandaki her tepe öncekinin aynı yüzdesidir: ζ = 0,1'de %53'ü, ζ = 0,2'de %28'i.", (s) => constantRatio(s) && percentages(s)],
      ['Sönüm kayıttan böyle okunur.', readsBack],
      ["Bir salınımın süresi ise her turda aynıdır; ζ = 0,1'de sönümsüzünkinden yalnızca %0,5 uzundur.", (s) => constantRatio(s) && comma(100 * (1 / Math.sqrt(1 - 0.01) - 1), 1) === '0,5'],
      ['ζ aynıyken doğal açısal frekans (ωₙ) iki katına çıkarsa hareket aynı biçimde, yarı sürede olur.', (s) => byRatio(s) && scaled(s)],
      // Kaydırıcıların altındaki ipuçları; ikincisi aynı koşulu söyler: ωₙ kaydırıcısı ζ'ya dokunmaz, çünkü sönümleyici de ayarlanır.
      ['Sönümün kritik sönüme oranı.', byRatio],
      ['Yay sertleşince büyür; sönümleyici de ζ aynı kalacak biçimde ayarlanır.', (s) => byRatio(s) && keepsZeta(s)],
      ['c sönümleyicinin, k yayın katsayısı, J kanadın menteşeye göre kütle atalet momentidir; öteleyen kütlede J yerine m yazılır.', byRatio],
      ['Sönüm momenti hızla orantılıysa geçerlidir.', always],
      ["Sınır ζ = 1'dir: altında kapı öbür yana geçip salınır, 1'de ve üstünde hiç geçmez.", (s) => crossing(s) && passes(s)],
      ["Aynı yandaki her tepe öncekinin aynı yüzdesidir: ζ = 0,1'de %53'ü, ζ = 0,2'de %28'i.", (s) => constantRatio(s) && percentages(s)],
      ['Sönümleyici açıklığa değil harekete karşı koyar.', resistsReturn],
      ['Rejimi kritik sönüme oranı belirler: ζ = c/(2√(kJ)).', (s) => byRatio(s) && crossing(s)],
      ['Az sönümlü kapı öbür yana geçer de kritik sönümlü neden geçmez?', crossing],
      ['Kendi kelimelerinle yaz.', always],
      ['Kapıyı, kritik sönümdekinden daha kısa sürede kapat.', always],
      ['kritikten kısa sürede kapat', (s) => holds(s, sooner) === CLOSING(s.zeta) < CLOSING(1)],
      // Payın öbür yandaki yarısı: görevi bitiren her durumda kapı geçer ama 5°'yi aşmaz.
      ["Kapanmış sayılmak için 5°'den az açık kalmak yeter; kapı bu payı öbür yanda da kullanabilir.", (s) => settled(s) && (!holds(s, sooner) || (OVER(s.zeta) > 0 && OVER(s.zeta) < 5))],
      ['Kapı öbür yana en çok 5° taştı ve kritik sönümdekinden önce kapandı.', (s) => !holds(s, sooner) || (OVER(s.zeta) > 0 && OVER(s.zeta) < 5 && CLOSING(s.zeta) < CLOSING(1))],
      ["Hiç taşma istemezsen en çabuğu ζ = 1'dir.", quickest],
      ["Açık yandaki her tepeyi öncekinin %10'u ile %20'si arasına getir.", share],
      ['tepe oranı %10 ile %20 arası', share],
      ['Tablodaki "Art arda tepelerin oranı" satırına bak: iki kaydırıcıdan yalnızca biri onu değiştirir.', (s) => byZeta(s) && sim.quantities.ratio!.label === 'Art arda tepelerin oranı' && controls.size === 2],
      ['Oranı yalnızca ζ belirler: bu aralık için ζ 0,26 ile 0,34 arasıdır, ωₙ ne olursa olsun.', (s) => byZeta(s) && holds(s, peaks) === (s.zeta >= 0.26 && s.zeta <= 0.34)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf), ...sim.params.flatMap((param) => sentencesOf(param.hint ?? '')),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.short ?? '', c.hint, c.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong: string[] = [];
    for (const s of states) for (const [sentence, check] of table) if (!check(s)) wrong.push(`${JSON.stringify(s)}: ${sentence}`);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: en küçük geçirmeyen sönüm ile üç katının 5°\'ye inişi', () => {
    const { prompt, options } = concept.data.predict;
    expect([defaults, shown]).toEqual([{ zeta: 0.2, wn: 2 }, { zeta: 3, wn: 2 }]);
    // Sorudaki başlangıç durumu: öbür yana geçmeyen en küçük ζ ızgaradan bulunur, 1 diye yazılmaz.
    const least = grid('zeta').find((zeta) => ![...Array(2000).keys()].some((i) => THETA(zeta, i / 50) < 0))!;
    const [before, after] = [FIRST(least) / defaults.wn, FIRST(3 * least) / defaults.wn];
    expect(squash(prompt)).toContain(`kapı ${comma(before, 2)} s'de 5°'nin altına iniyor. Sönümü üç katına çıkarırsan bu süre ne olur?`);
    const right = Math.abs(after - before) < 0.05 ? 'degismez' : after > before ? 'uzar' : 'kisalir';
    expect(options.map(({ id, label, correct }) => [id, label, correct])).toEqual([
      ['kisalir', 'Kısalır', right === 'kisalir'], ['uzar', 'Uzar', right === 'uzar'], ['degismez', 'Değişmez', right === 'degismez'],
    ]);
    expect(right).toBe('uzar');
    expect(3 * least).toBe(shown.zeta);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [
      ...body, ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text),
      concept.cards.selfExplainPrompt, ...config.challenges.flatMap((c) => [c.goal, c.short ?? '', c.hint]), ...config.presets.map((preset) => preset.description ?? ''),
    ];
    for (const text of locked) expect(squash(text)).not.toMatch(/uzar|uzat|gecik|yavaşla|ağır|sürün|en çabuk|daha geç|fazla sönüm|sönüm\p{L}* art|8,51|2,31|üç kat/iu);
    // Canlı değer yalnızca sönüm oranıdır; süre ve taşma canlı yazılmaz.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['zeta']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['more-damping-stops-sooner']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/uzar|uzun sür|gecik|yavaş|daha geç|değişmez/iu);
  });

  it('görevler: açılıştan ve gösteri sonundan yalnızca ζ ile, en az beş değerle, ilk adımda değil; hazır ayar hiçbir durumdan tamamlamaz', () => {
    const along = (id: keyof State, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    const range = (from: number, to: number) => grid('zeta').filter((zeta) => zeta >= from && zeta <= to);
    for (const start of [defaults, shown]) {
      expect(along('zeta', start, sooner)).toEqual(range(0.68, 0.98));
      expect(along('zeta', start, peaks)).toEqual(range(0.26, 0.34));
      for (const challenge of config.challenges) expect(along('wn', start, challenge)).toEqual([]);
    }
    expect([range(0.68, 0.98).length, range(0.26, 0.34).length]).toEqual([16, 5]);
    // Kaydırıcının tek adımı ne açılıştan ne gösteri sonundan bir görevi bitirir.
    for (const start of [defaults, shown]) for (const step of [-0.02, 0.02]) for (const challenge of config.challenges) expect(holds(sim.normalize({ zeta: start.zeta + step }, start), challenge)).toBe(false);
    // Çözüm ωₙ'nin her değerinde aynıdır; ham koşul ile tablonun yazdığı değerler aynı kararı verir.
    const read = (s: State, id: string) => Number((/[\d,]+/.exec(row(s, id)) ?? ['NaN'])[0].replace(',', '.'));
    const mismatched = states.filter(
      (s) =>
        holds(s, sooner) !== read(s, 'closing') < read(s, 'critical') ||
        holds(s, peaks) !== (/^%\d+$/.test(row(s, 'ratio')) && read(s, 'ratio') >= 10 && read(s, 'ratio') <= 20) ||
        holds(s, sooner) !== (s.zeta >= 0.68 && s.zeta <= 0.98) || holds(s, peaks) !== (s.zeta >= 0.26 && s.zeta <= 0.34),
    );
    expect(mismatched).toEqual([]);
    for (const wn of grid('wn')) for (const preset of config.presets) for (const challenge of config.challenges) expect(holds(sim.normalize(preset.values, { zeta: 0.5, wn }), challenge), `${preset.id} ${wn}`).toBe(false);
  });

  it('hazır ayarlar: adı ve açıklaması varılan durumdur, ωₙ\'ye dokunmaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([['az', { zeta: 0.1 }], ['kritik', { zeta: 1 }], ['asiri', { zeta: 2 }]]);
    for (const { label, values } of config.presets) {
      const at = sim.normalize(values, { zeta: 0.5, wn: 1.7 }) as State;
      expect(at.wn).toBe(1.7);
      expect(label.toLocaleLowerCase('tr')).toBe(row(at, 'regime'));
    }
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `Sönüm oranı 0,1: kapı öbür yana ${OVER(0.1).toFixed(0)}° taşar, her tepe öncekinin ${percent(0.1)}'üdür.`,
      'Sönüm oranı 1: kapıyı öbür yana geçirmeyen en küçük sönüm.',
      'Sönüm oranı 2: kritik sönümün iki katı.',
    ]);
  });

  it('quiz: doğru seçenekler ve sayılar modelden; seçenekler benzer uzunlukta, doğru harf değişir, cevap metinde aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: kritik sönümlü kapının yayı 4 kat sertleşir: ζ = c/(2√(kJ)) yarıya iner, kapı geçer.
    const softened = 1 / Math.sqrt(4);
    expect(q1.ask).toBe('Kritik sönüme ayarlı bir kapının yayı dört kat sertleştiriliyor; kanat ve sönümleyici aynı. Açılıp bırakılan kapı ne yapar?');
    expect(q1.labels).toEqual(['Öbür yana geçmez: sönümleyici yerinde', 'Öbür yana geçer: ζ yarıya indi', 'Öbür yana geçmez: ζ iki katına çıktı']);
    expect(q1.right).toBe(OVER(softened) > 0 ? 'Öbür yana geçer: ζ yarıya indi' : 'Öbür yana geçmez');
    expect(q1.why).toBe(`k dört katına çıkınca kritik sönüm 2√(kJ) iki katına çıkar, ζ 1'den ${comma(softened, 1)}'e iner. 90°'den bırakılan kapı öbür yana yaklaşık ${OVER(softened).toFixed(0)}° geçer.`);
    // q2: ilk tepe 80°'den 40°'ye, 2 s'de. Aynı oran ve aynı süre bir kez daha.
    const [from, turn, first] = /(\d+)°'den durgun bırakılan bir kapının açık yandaki ilk tepesi (\d+) s sonra, (\d+)°'de\./u.exec(q2.ask)!.slice(1).map(Number) as [number, number, number];
    expect(q2.right).toBe(`${2 * turn} s'de, ${(first * first) / from}°`);
    expect(q2.labels).toEqual(["4 s'de, 20°", `4 s'de, ${first - (from - first)}°`, "5 s'de, 20°"]);
    expect(q2.why).toBe("Oran her turda aynıdır: 80'den 40'a inen tepe sonra 20'ye iner. Süre değişmez: küçük salınım yavaştır, ama yolu kısadır.");
    // q3: seçeneklerdeki üç ζ'dan öbür yana geçmeyen en çabuğu.
    expect(q3.ask).toBe('Bir tartının ibresi ζ = 2,5 ile ağır ağır yerleşiyor. Öbür yana hiç geçmeden en çabuk yerleşsin diye sönümü ne yaparsın?');
    const offered = q3.labels.map((label) => Number(/ζ ([\d,]+) olana dek/u.exec(label)![1]!.replace(',', '.')));
    expect(offered).toEqual([5, 0.1, 1]);
    expect(q3.labels.map((label) => label.split(',')[0])).toEqual(offered.map((zeta) => (zeta > 2.5 ? 'Artırırım' : 'Azaltırım')));
    const best = offered.filter((zeta) => OVER(zeta) === 0).sort((a, b) => FIRST(a) - FIRST(b))[0]!;
    expect(q3.right).toBe(`Azaltırım, ζ ${best} olana dek`);
    expect(q3.why).toBe("ζ = 2,5'te önlenecek taşma yoktur; fazla sönüm yalnızca dönüşe karşı koyar. ζ = 1'de süre yaklaşık üçte bire iner; 0,1'de ibre salınır.");
    expect([OVER(2.5), Math.round(CLOSING(2.5) / CLOSING(1)), OVER(0.1) > 60]).toEqual([0, 3, true]);
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'a', 'c']);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('formüller: ana bağıntı ve Derinleş\'in formülleri harfi harfine; verdikleri sayılar modelin sayılarıdır', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['oran', '\\begin{aligned} \\zeta &= \\frac{c}{c_\\text{kr}} = \\frac{c}{2\\sqrt{kJ}} \\\\ \\omega_n &= \\sqrt{\\frac{k}{J}} \\end{aligned}', false],
      ['tepe', '\\frac{\\theta_{i+1}}{\\theta_i} = e^{-2\\pi\\zeta/\\sqrt{1-\\zeta^2}}', true],
      ['azalma', '\\ln\\frac{\\theta_i}{\\theta_{i+1}} = \\frac{2\\pi\\zeta}{\\sqrt{1-\\zeta^2}} \\approx 2\\pi\\zeta', true],
      ['tempo', '\\omega_d = \\omega_n\\sqrt{1-\\zeta^2}', true],
      [
        'hareket',
        '\\begin{aligned} \\zeta < 1:\\quad & \\theta = \\theta_0\\, e^{-\\zeta\\omega_n t}\\bigl(\\cos\\omega_d t \\\\ & \\qquad + \\tfrac{\\zeta}{\\sqrt{1-\\zeta^2}}\\sin\\omega_d t\\bigr) \\\\ ' +
          '\\zeta = 1:\\quad & \\theta = \\theta_0\\,(1+\\omega_n t)\\, e^{-\\omega_n t} \\\\ ' +
          '\\zeta > 1:\\quad & \\theta = \\theta_0\\,\\frac{\\lambda_2 e^{-\\lambda_1 t} - \\lambda_1 e^{-\\lambda_2 t}}{\\lambda_2 - \\lambda_1} \\end{aligned}',
        true,
      ],
    ]);
    const note = (id: string) => squash(concept.data.formulas.find((entry) => entry.id === id)!.note!);
    expect(note('azalma')).toContain(`ζ = 0,1'de ${comma(-Math.log(RATIO(0.1)), 3)}'dir.`);
    const slower = (zeta: number) => 100 * (1 - Math.sqrt(1 - zeta ** 2));
    expect(note('tempo')).toBe(`Az sönümlü kapının salındığı tempo. ζ = 0,1'de ωₙ'den %${comma(slower(0.1), 1)}, ζ = 0,5'te %${slower(0.5).toFixed(0)} küçüktür.`);
    expect(note('hareket')).toBe('Kapı θ₀ açıklığından durgun bırakılmıştır. λ₁ = ωₙ(ζ − √(ζ² − 1)) ve λ₂ = ωₙ(ζ + √(ζ² − 1)).');
    // Türetim aynı kökleri kullanır; yavaş kök ζ ile küçülür.
    const steps = concept.data.derivation.map(({ latex }) => latex);
    expect(steps).toEqual([
      'J\\ddot{\\theta} + c\\,\\dot{\\theta} + k\\theta = 0',
      '\\ddot{\\theta} + 2\\zeta\\omega_n\\dot{\\theta} + \\omega_n^2\\theta = 0',
      '\\theta = e^{-\\lambda t} \\;\\Rightarrow\\; \\lambda = \\omega_n\\left(\\zeta \\pm \\sqrt{\\zeta^2 - 1}\\right)',
      '\\lambda_1 = \\omega_n\\left(\\zeta - \\sqrt{\\zeta^2 - 1}\\right) \\approx \\frac{\\omega_n}{2\\zeta}',
      '\\frac{\\theta_{i+1}}{\\theta_i} = e^{-\\zeta\\omega_n \\cdot 2\\pi/\\omega_d} = e^{-2\\pi\\zeta/\\sqrt{1-\\zeta^2}}',
    ]);
    const slow = (zeta: number) => zeta - Math.sqrt(zeta ** 2 - 1);
    expect(squash(concept.data.derivation[3]!.text)).toBe(
      `ζ büyüdükçe λ₁ küçülür: bu kökün terimi daha geç söner. Yaklaşık yazım büyük ζ içindir; ζ = 3'te ${comma(slow(3), 3)}ωₙ yerine ${comma(1 / 6, 3)}ωₙ verir.`,
    );
    expect(slow(3)).toBeLessThan(slow(2));
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    const [J, turn, top] = /momenti ([\d,]+) kg·m² olan yaylı bir kapı 90° açılıp durgun bırakılıyor\. Açık yandaki ilk tepe ([\d,]+) s sonra, (\d+)°'de\./u
      .exec(squash(worked.intro))!.slice(1).map((value) => Number(value.replace(',', '.'))) as [number, number, number];
    const steps = worked.steps.map((step) => squash(step.text));
    const decrement = Math.log(90 / top);
    expect(steps[0]).toBe(`ln(90/${top}) = ${comma(decrement, 3)}`);
    const zeta = decrement / Math.sqrt(4 * Math.PI ** 2 + decrement ** 2);
    expect(steps[1]).toBe(`ζ = ${comma(decrement, 3)}/√(${comma(4 * Math.PI ** 2, 1)} + ${comma(decrement ** 2, 2)}) = ${comma(zeta, 2)}`);
    // Öğrenci yazılı ara değerlerle de aynı sonuca varır.
    const [z, wd] = [Number(zeta.toFixed(2)), Number(((2 * Math.PI) / turn).toFixed(2))];
    const wn = Number((wd / Math.sqrt(1 - z ** 2)).toFixed(2));
    expect(((2 * Math.PI) / turn / Math.sqrt(1 - zeta ** 2)).toFixed(2)).toBe(wn.toFixed(2));
    expect(steps[2]).toBe(`Sönümlü tempo 2π/${comma(turn, 1)} s = ${comma(wd, 2)} rad/s; ωₙ = ${comma(wd, 2)}/√(1 − ${comma(z, 2)}²) = ${comma(wn, 2)} rad/s`);
    const critical = Number((2 * J * wn).toFixed(1));
    expect(steps[3]).toBe(
      `Kritik sönüm 2 × ${comma(J, 1)} kg·m² × ${comma(wn, 2)} rad/s = ${comma(critical, 1)} N·m·s/rad. Şimdiki sönüm bunun ${comma(z, 2)}'i, yani ${comma(z * critical, 1)} N·m·s/rad: ` +
        `kapı öbür yana geçmesin istenirse yaklaşık ${(1 / zeta).toFixed(0)} katına çıkmalıdır.`,
    );
    // Okunan ζ'nın kapısı gerçekten bu kaydı verir.
    expect(90 * RATIO(zeta)).toBeCloseTo(top, 9);

    const { faded } = worked;
    const [inertia, stiffness, damper] = /momenti (\d+) kg·m² olan bir kapağın yay katsayısı (\d+) N·m\/rad, sönümleyici katsayısı ([\d,]+) N·m·s\/rad\./u
      .exec(squash(faded.prompt))!.slice(1).map((value) => Number(value.replace(',', '.'))) as [number, number, number];
    const answer = { zeta: damper / (2 * Math.sqrt(stiffness * inertia)), wn: Math.sqrt(stiffness / inertia) };
    expect(faded.given).toEqual({ zeta: Number(answer.zeta.toFixed(9)), wn: answer.wn });
    expect(squash(faded.prompt)).toContain('Kapak 90° açılıp durgun bırakılıyor. Sönüm oranını ve öbür yana kaç derece taştığını bul.');
    const solution = solved(faded.given);
    expect(faded.fields.map((field) => [squash(field.label), field.quantity, field.unit, Number(solution[field.quantity!]!.toFixed(2))])).toEqual([
      ['Sönüm oranı ζ', 'zeta', undefined, 0.28], ['Öbür yana taşma', 'over', '°', 36],
    ]);
    expect(OVER(answer.zeta)).toBeCloseTo(36, 2);
    expect(faded.fields.map((field) => squash(field.hint))).toEqual([
      `Önce kritik sönümü bul: 2√(kJ) = 2√${stiffness * inertia}.`,
      `Taşma yarım salınım sonraki tepedir: üstteki 2π yerine π yaz. √(1 − ζ²) = ${comma(Math.sqrt(1 - answer.zeta ** 2), 2)}.`,
    ]);
  });

  it('tekrar kartları, yanılgı kartları ve Derinleş\'in kalan sayıları modelden', () => {
    expect(concept.cards.flashcards.map((card) => [squash(card.front), squash(card.back)])).toEqual([
      ['Sönüm oranı ζ nedir?', 'Sönümün kritik sönüme oranı: dönen kapıda c/(2√(kJ)), öteleyen kütlede c/(2√(km)).'],
      ['Durgun bırakılan bir sistemi öbür yana hiç geçirmeden en çabuk döndüren sönüm hangisidir?', 'Kritik sönüm, ζ = 1. Daha azı öbür yana geçirir, daha çoğu geciktirir.'],
      ['ζ = 0,1 iken aynı yandaki bir tepe öncekinin yüzde kaçıdır? ζ = 0,2 iken?', `${percent(0.1)}'ü; ζ = 0,2'de ${percent(0.2)}'i. Oran her turda aynıdır.`],
      ["ζ = 0,1'lik sönüm bir salınımın süresini ne kadar uzatır?", 'Yalnızca %0,5. Hafif sönümün işi tepeleri küçültmektir; tempo neredeyse aynı kalır.'],
    ]);
    const longer = (zeta: number) => 100 * (1 / Math.sqrt(1 - zeta ** 2) - 1);
    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    expect(comma(longer(0.1), 1)).toBe('0,5');
    // Küçük ζ'nın adı "hafif sönüm"dür. "Az sönümlü" ζ < 1'in tamamıdır: orada süre çok da uzayabilir (ζ = 0,7'de %40).
    expect(squash(card('damping-slows-the-tempo').correct)).toContain(`Sönüm bu süreyi uzatır, ama hafif sönümde pek az: ζ = 0,1'de %${comma(longer(0.1), 1)}, ζ = 0,2'de %${longer(0.2).toFixed(0)}.`);
    expect(squash(card('damped-means-no-swing').correct)).toContain("Sönüm oranı 1'in altındaysa kapı sönümleyiciye rağmen salınır; tepeleri her turda aynı oranda küçülür.");
    // "Uzun uzun sallanıyorsa sönüm eklemek işe yarar": açılıştan 0,42'ye dek her adım kapanmayı öne alır.
    const swinging = grid('zeta').filter((zeta) => zeta <= 0.42);
    expect(swinging.slice(1).every((zeta, i) => CLOSING(zeta) < CLOSING(swinging[i]!))).toBe(true);
    expect(squash(card('more-damping-stops-sooner').correct)).toContain('Kapı uzun uzun sallanıyorsa sönüm eklemek işe yarar.');
    // Köprü: ζ = 0,01
    expect(squash(concept.data.applications.find((entry) => entry.id === 'olcum')!.description)).toContain(`Köprülerde ζ 0,01 dolayındadır: her tepe öncekinin ${percent(0.01)}'üdür.`);
    // İbre: 1'in biraz altındaki ζ daha çabuk yerleşir, küçük bir taşmayla.
    expect(squash(concept.data.applications.find((entry) => entry.id === 'ibre')!.description)).toContain("sönüm oranı 1'in biraz altında seçilirse ibre küçük bir taşmayla daha çabuk okunur hâle gelir.");
    expect([CLOSING(0.7) < CLOSING(1), OVER(0.7) > 0 && OVER(0.7) < 5]).toEqual([true, true]);
    // İterek bırakma: sınır ωₙθ₀ = 2 × 90°/s. Hız sınırı aşınca (θ₀ + (v + ωₙθ₀)t)e^(−ωₙt) işaret değiştirir.
    expect(squash(concept.data.breaks[0]!.why)).toContain(`90°'de ve ωₙ = 2 rad/s iken bu sınır saniyede ${2 * 90}°'dir.`);
  });
});
