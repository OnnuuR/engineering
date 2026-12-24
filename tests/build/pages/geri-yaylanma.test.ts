import { describe, expect, it } from 'vitest';
import { springbackSim, type SpringbackParams } from '@/lib/sim/springback.sim';
import { MATERIALS } from '@/lib/physics/tensile';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, comma, conceptOf, gridOf, simOf, squash } from '../support/page';

const GERI_YAYLANMA = 'me.manufacturing.metal-forming.springback';

/**
 * Geri Yaylanma sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, formüller, quiz, kartlar ve
 * çözümlü örnek; hepsi ulaşılabilen bütün durumlarda, ürünün fiziğinden ayrı yazılmış bir hesaba karşı.
 */
describe('Geri Yaylanma', () => {
  const concept = conceptOf(GERI_YAYLANMA);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults) as unknown as SpringbackParams;
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as SpringbackParams;
  type Sheet = 'steel' | 'strong' | 'aluminium';
  const SHEETS: readonly Sheet[] = ['steel', 'strong', 'aluminium'];
  type Solved = Record<`${Sheet}${'Angle' | 'Back' | 'Radius' | 'Share' | 'Die' | 'Modulus' | 'Yield'}` | 'die' | 'radius' | 'thickness', number>;
  const solve = (p: SpringbackParams | SimParams) => sim.solve({ ...p }) as unknown as Solved;
  const [releases, radii, dies] = [gridOf(sim.range('release', {})), gridOf(sim.range('radius', {})), gridOf(sim.range('die', {}))];
  const tools = radii.flatMap((radius) => dies.map((die) => ({ radius, die })));
  const states: SpringbackParams[] = tools.flatMap((tool) => releases.map((release) => ({ release, ...tool })));
  type Challenge = (typeof config.challenges)[number];
  const [single, common] = config.challenges as [Challenge, Challenge];
  const holds = (p: SpringbackParams | SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });

  /** Elle: E ve σ_akma [MPa], kalınlık 2 mm; geri kalan bölüm 1 − 3x + 4x³. */
  const METALS: Readonly<Record<Sheet, readonly [e: number, y: number]>> = { steel: [200_000, 280], strong: [200_000, 560], aluminium: [70_000, 280] };
  const keptOf = (e: number, y: number, radius: number, t = 2) => {
    const x = ((y / e) * radius) / t;
    return 1 - 3 * x + 4 * x ** 3;
  };
  const kept = (sheet: Sheet, radius: number) => keptOf(...METALS[sheet], radius);
  /** Yükün tamamı kalkınca bükme açısı */
  const free = (sheet: Sheet, { radius, die }: { radius: number; die: number }) => die * kept(sheet, radius);
  /** Pekleşen sacın geri dönen bölümü: çekme deneyinin eğrisiyle toplanan moment, M·R_k/(E·I). */
  const hardenedBack = (sheet: Sheet, radius: number) => {
    const [e, y] = METALS[sheet];
    const n = sheet === 'strong' ? 0.1 : 0.15;
    const strength = (y * (1 + y / e)) / Math.log1p(y / e) ** n;
    let moment = 0;
    for (let i = 0; i < 4000; i++) {
      const at = (i + 0.5) / 4000;
      const strain = at / radius;
      moment += 2 * (strain <= y / e ? e * strain : strength * Math.log1p(strain) ** n) * at * (1 / 4000);
    }
    return (moment * radius * 12) / (e * 8);
  };
  const degrees = (value: number) => `${comma(value, 1)}°`;
  const near = (a: number, b: number, slack = 1e-6) => Math.abs(a - b) <= slack;
  const sentencesOf = (text: string) => squash(text.replaceAll('**', '').replace(/^- /gm, '')).split(/(?<=[.!?])\s+/u).filter(Boolean);
  const paragraphs = concept.body.trim().split(/\n\s*\n/u).map((entry) => entry.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

  it('çekirdek süresi en çok 420 s; kapının tek doğru seçeneği modelden çıkar', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    expect(defaults).toEqual({ release: 0, radius: 30, die: 90 });
    expect(shown).toEqual({ release: 100, radius: 30, die: 90 });
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toBe(
      'Aynı kalınlıkta iki sac: biri çelik, öbürü alüminyum. İkisinin de akma dayanımı 280 MPa. Aynı kalıpta düz durumdan 90° bükülüyorlar, sonra kalıp açılıyor. Hangisi daha çok geri açılır?',
    );
    // Malzemeler çekme deneyi sayfasındakilerdir; kapının iki metalinin akma dayanımı aynıdır.
    for (const sheet of SHEETS) expect([1000 * MATERIALS[sheet].e, MATERIALS[sheet].yield]).toEqual([...METALS[sheet]]);
    expect([METALS.steel[1], METALS.aluminium[1]]).toEqual([280, 280]);
    const [steel, aluminium] = [90 - free('steel', shown), 90 - free('aluminium', shown)];
    const right = aluminium > steel ? 'aluminyum' : aluminium < steel ? 'celik' : 'esit';
    expect(options.map(({ id, label }) => [id, label])).toEqual([['celik', 'Çelik'], ['aluminyum', 'Alüminyum'], ['esit', 'İkisi eşit']]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    expect(right).toBe('aluminyum');
    // Cevap yarıçapa bağlı değildir: soru yarıçapı söylemez.
    for (const radius of radii) expect((1 - kept('aluminium', radius)) / (1 - kept('steel', radius)), `${radius} mm`).toBeGreaterThan(2.8);
    for (const option of options) {
      expect(squash(option.feedback), option.id).toContain(`lik ${degrees(steel)}`.replace('lik', option.id === 'celik' ? 'Çelik' : 'çelik'));
      expect(squash(option.feedback), option.id).toContain(`${option.id === 'celik' ? 'alüminyum' : 'Alüminyum'} ${degrees(aluminium)}`);
    }
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [
      concept.data.hook, bodyProse(concept.body), concept.cards.selfExplainPrompt,
      ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text),
    ].map(squash);
    // Kapının iki metali çekirdekte karşılaştırılmaz: alüminyum hiç, çelik yalnızca kapıda olmayan türüyle geçer.
    for (const text of locked) {
      expect(text).not.toMatch(/alüminyum|rijit/iu);
      expect(text.replaceAll('yüksek dayanımlı çeliğinki', '')).not.toMatch(/çeli[kğ]/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['die', 'strongAngle']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['stiffer-springs-back-more']);
    expect(concept.data.misconceptions.map(({ id }) => id)).toEqual(['die-angle-is-part-angle', 'sharper-bend-springs-back-more', 'stiffer-springs-back-more']);
    const own = concept.misconceptions.find((entry) => gate.has(entry.id))!;
    for (const { text } of stringsIn(own.data)) expect(text).not.toMatch(/alüminyum|çeli[kğ]|280|üç kat/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, p: SpringbackParams) => boolean;
    const sabit: Check = () => true;
    const once = (fact: boolean): Check => () => fact;
    const [steelBack, aluminiumBack] = [90 - free('steel', shown), 90 - free('aluminium', shown)];
    /** Yük kalktıkça her sacın bükme açısı küçülür, yarıçapı büyür; hiçbiri düzleşmez. */
    const opens: Check = (q, p) => SHEETS.every((sheet) => (p.release === 0 ? near(q[`${sheet}Angle`], p.die) && near(q[`${sheet}Radius`], p.radius) : q[`${sheet}Angle`] < p.die && q[`${sheet}Radius`] > p.radius) && q[`${sheet}Angle`] > 0);
    /** Geri dönen bölüm σ_akma/E sırasıyla artar; R_k genişledikçe her sacda artar. */
    const byShare: Check = (q, p) => p.release === 0 || (q.steelBack < q.strongBack && q.strongBack < q.aluminiumBack && q.steelShare < q.strongShare && q.strongShare < q.aluminiumShare);
    const byRadius: Check = (_q, p) => p.radius === 40 || SHEETS.every((sheet) => kept(sheet, p.radius + 2) < kept(sheet, p.radius));
    /** Dış yüzün uzaması t/(2R_k); akmayan orta tabaka kalınlığın 2x'i. */
    const milder: Check = (_q, p) => SHEETS.every((sheet) => {
      const [strain, share] = [1 / p.radius, METALS[sheet][1] / METALS[sheet][0]];
      return strain > share && (p.radius === 40 || share / strain < share * (p.radius + 2));
    });
    const approx: Check = (_q, p) => SHEETS.every((sheet) => {
      const [e, y] = METALS[sheet];
      return near((3 * (y / e) * (p.radius / 2)) / (1 - kept(sheet, p.radius)), 1, 0.009);
    });
    const overbent: Check = (q) => SHEETS.every((sheet) => q[`${sheet}Die`] > 90 && near(q[`${sheet}Die`] * kept(sheet, q.radius), 90, 1e-6));
    const again: Check = (_q, p) => SHEETS.every((sheet) => {
      const back = p.die - free(sheet, p);
      return free(sheet, { radius: p.radius, die: p.die + back }) < p.die;
    });
    const done = (challenge: Challenge, check: Check): Check => (q, p) => !holds(p, challenge) || check(q, p);
    const hardened = SHEETS.every((sheet) => radii.every((radius) => hardenedBack(sheet, radius) > 1 - kept(sheet, radius)));
    const inRange = (sheets: readonly Sheet[], low: number, high: number): Check => (_q, p) => p.release === 100 && sheets.every((sheet) => free(sheet, p) >= low - 0.05 - 1e-9 && free(sheet, p) < high + 0.05);

    const table: ReadonlyArray<[string, Check]> = [
      ['Kalıp 90° der, sac kendi açısını söyler: kalıp açılınca biraz geri gelir.', opens],
      ['Ne kadar geri geleceğini ne belirler?', sabit],
      ['Aynı kalınlıkta iki sac: biri çelik, öbürü alüminyum.', sabit],
      ['İkisinin de akma dayanımı 280 MPa.', (q) => q.steelYield === 280 && q.aluminiumYield === 280],
      ['Aynı kalıpta düz durumdan 90° bükülüyorlar, sonra kalıp açılıyor.', once(shown.die === 90 && shown.release === 100)],
      ['Hangisi daha çok geri açılır?', sabit],
      ['Çelik 5,7°, alüminyum 16,1° geri açıldı.', once(degrees(steelBack) === '5,7°' && degrees(aluminiumBack) === '16,1°')],
      ['Çelik daha rijittir: aynı 280 MPa onu alüminyumun yaklaşık üçte biri kadar esnetir, geri dönen de o esnemedir.', (q) => near(q.steelShare / q.aluminiumShare, 1 / 3, 0.02)],
      ['Alüminyum 16,1°, çelik 5,7° geri açıldı.', once(degrees(steelBack) === '5,7°' && degrees(aluminiumBack) === '16,1°')],
      ["Elastik uzama gerilme bölü E'dir: 280 MPa, E'si 70 GPa olan alüminyumu 200 GPa olan çelikten yaklaşık üç kat çok esnetir.", (q) => q.aluminiumModulus === 70 && q.steelModulus === 200 && near(q.aluminiumShare / q.steelShare, 3, 0.15)],
      ['Akma dayanımları eşit, ama aynı 280 MPa daha az rijit olan alüminyumu daha çok esnetir; geri dönen o esnemedir.', (q) => q.aluminiumModulus < q.steelModulus && q.aluminiumShare > q.steelShare],
      // "Ne oluyor?"
      ['Bükme açısı (θ), sacın kolunun düz durumdan döndüğü açıdır; kolların arasındaki iç açı değildir.', sabit],
      ['Şu an kalıbınki {die}, yüksek dayanımlı çeliğinki {strongAngle}.', (q, p) => q.die === p.die && near(q.strongAngle, p.die - (p.release / 100) * (p.die - free('strong', p)))],
      ['Bükülen sacın dış yüzü uzar, iç yüzü kısalır.', sabit],
      ['Yüzler akar, kalıcı olarak şekil değiştirir.', milder],
      ['Ama akan lifte bile bir elastik pay vardır, yaklaşık σ_akma/E kadar.', (q) => SHEETS.every((sheet) => near(q[`${sheet}Share`], (100 * METALS[sheet][1]) / METALS[sheet][0]))],
      ['Yük kalkınca kalıcı bölüm kalır, elastik bölüm geri döner: bükme açısı küçülür, yarıçap büyür.', opens],
      ['Buna geri yaylanma denir.', (q, p) => SHEETS.every((sheet) => near(q[`${sheet}Back`], p.die - q[`${sheet}Angle`]))],
      ['Geri dönen bölümü iki oran belirler:', approx],
      ['σ_akma/E: akma dayanımı yükseldikçe ya da elastisite modülü (E) küçüldükçe elastik pay büyür.', byShare],
      ['R_k/t: kalıbın yarıçapı kalınlığa göre genişledikçe sac daha az zorlanır, uzamanın daha büyük bölümü elastik kalır.', (q, p) => byRadius(q, p) && milder(q, p)],
      ['Çare, kalıbı baştan düzeltmektir: sac istenen açıdan fazla bükülür (fazla bükme), geri yaylanınca istenen açıya gelir.', overbent],
      ['Her malzemenin ve yarıçapın kalıbı ayrıdır.', (q, p) => q.steelDie < q.strongDie && q.strongDie < q.aluminiumDie && byRadius(q, p)],
      // Formül notu
      ["θ_k kalıpta, θ_s yük kalkınca bükme açısı; R_k kalıbın yarıçapı, t sacın kalınlığı.", (q) => q.thickness === 2],
      ['Akınca pekleşmeyen metal içindir; gerçek sac daha çok geri yaylanır.', once(hardened)],
      // "Akılda kalsın"
      ['Yük kalkınca sacın yalnızca elastik payı geri döner: bükme açısı küçülür, yarıçap büyür.', opens],
      ["Geri dönen bölüm yaklaşık 3·(σ_akma/E)·(R_k/t)'dir: iki orandan biri iki katına çıkarsa o da yaklaşık iki katına çıkar.", (q, p) => approx(q, p) && near((1 - kept('strong', p.radius)) / (1 - kept('steel', p.radius)), 2, 0.01)],
      ['Sac istenen açıdan fazla bükülür.', overbent],
      ['Geri yaylanma kadar eklemek yetmez: eklenen açının bir bölümü de geri döner.', again],
      // Aralık bu üç sacındır, bütün metallerin değil: yumuşak çelikte %4, çok dayanımlı alüminyumda %31 olurdu.
      ["Bu sayfadaki 2 mm'lik üç sac 30 mm yarıçapla bükülünce açılarının %6 ile %18 arasında bir bölümü geri döner; pekleşen gerçek sacda bu bölüm daha büyüktür.", (q) => q.thickness === 2 && hardened && SHEETS.map((sheet) => Math.round(100 * (1 - kept(sheet, 30)))).join() === '6,13,18'],
      ['Kalıp açılınca sac neden biraz geri açılır da bütünüyle düzleşmez?', opens],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler
      ['Kalıbı düzelt: yükün tamamı kalkınca alüminyumun bükme açısı 88° ile 92° arasında olsun.', done(single, inRange(['aluminium'], 88, 92))],
      ['alüminyum 90° ± 2°, yük yok', done(single, inRange(['aluminium'], 90 - 2, 90 + 2))],
      ['Yükü kaldır, tablodaki geri yaylanmayı kalıbın açısına ekle, sonucu oku.', sabit],
      ['Eklediğin açının bir bölümü de geri döner.', again],
      ["Alüminyum kalıpta 90°'den fazla büküldü, geri yaylanınca istenen açıya geldi.", done(single, (_q, p) => p.die > 90 && Math.abs(free('aluminium', p) - 90) < 2.05)],
      ['Tek kalıp, üç sac: yükün tamamı kalkınca üçünün de bükme açısı 86° ile 94° arasında olsun.', done(common, inRange(SHEETS, 86, 94))],
      ['üçü de 90° ± 4°, yük yok', done(common, inRange(SHEETS, 90 - 4, 90 + 4))],
      ['Önce yarıçapla üç açıyı birbirine yaklaştır.', done(common, (_q, p) => p.radius < defaults.radius)],
      ["Sonra kalıbın açısıyla üçünü birden 90°'ye taşı.", done(common, (_q, p) => p.die > defaults.die)],
      ['Yarıçap daraldıkça üç sac da daha az geri yaylandı, aralarındaki fark küçüldü.', done(common, (_q, p) => byRadius(_q, p) && SHEETS.every((sheet) => kept(sheet, p.radius) > kept(sheet, defaults.radius)) && free('steel', p) - free('aluminium', p) < free('steel', shown) - free('aluminium', shown))],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...paragraphs.flatMap((entry) => (entry.startsWith('- ') ? entry.split('\n').flatMap(sentencesOf) : sentencesOf(entry))),
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(states).toHaveLength(101 * 16 * 41);
    const wrong = states.filter(({ release }) => release % 10 === 0 || release === 1 || release === 99).flatMap((p) => {
      const q = solve(p);
      return table.filter(([, check]) => check !== sabit && !check(q, p)).map(([sentence]) => `${sentence} ${JSON.stringify(p)}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu ve hazır ayar tamamlamaz; geri yaylanma kadar eklemek yetmez', () => {
    const printed = (p: SpringbackParams, id: string) => Number(formatById(sim, sim.solve({ ...p }), id).replace('°', '').replace(',', '.'));
    const mismatched = states.filter(({ release }) => release === 100 || release === 99).filter((p) => {
      const [steel, strong, aluminium] = SHEETS.map((sheet) => printed(p, `${sheet}Angle`)) as [number, number, number];
      const within = (angle: number, low: number, high: number) => angle >= low && angle <= high;
      const off = p.release === 100;
      return holds(p, single) !== (off && within(aluminium, 88, 92)) || holds(p, common) !== (off && [steel, strong, aluminium].every((angle) => within(angle, 86, 94)));
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
    const solutions = (challenge: Challenge) => tools.filter((tool) => holds({ release: 100, ...tool }, challenge));
    // Yük dururken ya da bir bölümü sacdayken hiçbir görev tamamlanmaz.
    expect(states.filter((p) => p.release < 100 && (holds(p, single) || holds(p, common)))).toEqual([]);
    // İlk görev: her yarıçapta dört ya da beş kalıp açısı; gösteri sonundan yalnızca kalıbın kaydırıcısıyla.
    for (const radius of radii) expect(solutions(single).filter((tool) => tool.radius === radius).length, `${radius} mm`).toBeGreaterThanOrEqual(4);
    expect(solutions(single).filter(({ radius }) => radius === 30).map(({ die }) => die)).toEqual([108, 109, 110, 111, 112]);
    // İkinci görev yalnızca dar yarıçaplarda ve 90°'den büyük kalıpla.
    expect(solutions(common).map(({ radius, die }) => `${radius}/${die}`)).toEqual([
      '10/92', '10/93', '10/94', '10/95', '10/96', '12/93', '12/94', '12/95', '12/96', '14/94', '14/95', '14/96', '16/96', '16/97', '18/97', '20/98',
    ]);
    for (const start of [defaults, shown]) for (const challenge of config.challenges) expect(holds(start, challenge)).toBe(false);
    // Gösteri sonundan tek kaydırıcı ikinci görevi tamamlamaz.
    for (const patch of [...radii.map((radius) => ({ radius })), ...dies.map((die) => ({ die }))]) expect(holds(sim.normalize(patch, { ...shown }), common), JSON.stringify(patch)).toBe(false);
    for (const preset of config.presets) {
      expect(Object.keys(preset.values).sort()).toEqual(['die', 'radius', 'release']);
      for (const challenge of config.challenges) expect(holds(sim.normalize(preset.values), challenge), preset.id).toBe(false);
    }
    // İpucunun yolu: geri yaylanma kadar (16°) eklenen kalıp 87,0° verir ve görevi tamamlamaz.
    const once = { release: 100, radius: 30, die: Math.round(90 + 90 - free('aluminium', shown)) };
    expect(once.die).toBe(106);
    expect(degrees(free('aluminium', once))).toBe('87,0°');
    expect(holds(once, single)).toBe(false);
  });

  it('hazır ayarlar: durum ve açıklamadaki açılar elle hesaptan; hepsinde yük kalkmıştır', () => {
    const of = (id: string) => config.presets.find((preset) => preset.id === id)!;
    expect(config.presets.map(({ id, label }) => [id, label])).toEqual([['dar', 'Dar büküm'], ['genis', 'Geniş büküm'], ['celige-gore', 'Çeliğe göre kalıp']]);
    expect([of('dar').values, of('genis').values, of('celige-gore').values]).toEqual([{ release: 100, radius: 10, die: 90 }, { release: 100, radius: 40, die: 90 }, { release: 100, radius: 30, die: 96 }]);
    const angles = (id: string) => SHEETS.map((sheet) => degrees(free(sheet, of(id).values as { radius: number; die: number }))) as [string, string, string];
    const [narrow, wide, tuned] = ['dar', 'genis', 'celige-gore'].map(angles) as [ReturnType<typeof angles>, ReturnType<typeof angles>, ReturnType<typeof angles>];
    expect(squash(of('dar').description!)).toBe(`10 mm yarıçap, 90°'lik kalıp: çelik ${narrow[0]}, yüksek dayanımlı çelik ${narrow[1]}, alüminyum ${narrow[2]}. Üç açı birbirine yakın.`);
    expect(squash(of('genis').description!)).toBe(`40 mm yarıçap, 90°'lik kalıp: çelik ${wide[0]}, yüksek dayanımlı çelik ${wide[1]}, alüminyum ${wide[2]}. Üç açı birbirinden uzak.`);
    expect(squash(of('celige-gore').description!)).toBe(`30 mm yarıçap, 96°'lik kalıp: çelik ${tuned[0]}'ye gelir; yüksek dayanımlı çelik ${tuned[1]}'de, alüminyum ${tuned[2]}'de kalır.`);
    expect([narrow, wide, tuned]).toEqual([['88,1°', '86,2°', '84,6°'], ['82,4°', '74,9°', '68,6°'], ['90,0°', '83,9°', '78,8°']]);
    // Aralığın bütününde model geçerlidir: dış yüz en çok %10 uzar, x en çok 0,08.
    expect(1 / radii[0]!).toBe(0.1);
    expect((METALS.aluminium[1] / METALS.aluminium[0]) * (radii.at(-1)! / 2)).toBeCloseTo(0.08, 12);
  });

  it('formüller ve türetim tam metinleriyle; türetimin adımları sayısal hesapla birbirini tutar', () => {
    expect(Object.fromEntries(concept.data.formulas.map((entry) => [entry.id, entry.latex]))).toEqual({
      pay: String.raw`\frac{\theta_k - \theta_s}{\theta_k} \approx 3\,\frac{\sigma_{\text{akma}}}{E}\,\frac{R_k}{t}`,
      tam: String.raw`\begin{gathered} \frac{\theta_s}{\theta_k} = \frac{R_k}{R_s} = 1 - 3x + 4x^3 \\[4pt] x = \frac{\sigma_{\text{akma}}}{E}\,\frac{R_k}{t} \end{gathered}`,
      kalip: String.raw`\theta_k = \frac{\theta_{\text{istenen}}}{1 - 3x + 4x^3}`,
    });
    expect(concept.data.formulas.filter((entry) => entry.depth).map((entry) => squash(entry.note ?? ''))).toEqual([
      'R_s yük kalkınca yarıçaptır. Simülasyon bu bağıntıyı kullanır. x küçükken 4x³ yok sayılır, yaklaşık bağıntı kalır; x = 0,5 olunca hiçbir lif akmaz ve sac düzleşir.',
      'İstenen bükme açısı, geri dönmeyen bölüme bölünür.',
    ]);
    expect(1 - 3 * 0.5 + 4 * 0.5 ** 3).toBe(0);
    expect(concept.data.derivation.map(({ latex }) => latex)).toEqual([
      String.raw`\varepsilon = \frac{y}{R_k}, \quad y_a = \frac{\sigma_{\text{akma}}}{E}\,R_k`,
      String.raw`M = \sigma_{\text{akma}}\,b\left(\frac{t^2}{4} - \frac{y_a^2}{3}\right)`,
      String.raw`\frac{1}{R_k} - \frac{1}{R_s} = \frac{M}{E\,I}, \quad I = \frac{b\,t^3}{12}`,
      String.raw`\frac{R_k}{R_s} = 1 - 3x + 4x^3`,
      String.raw`R_k\,\theta_k = R_s\,\theta_s`,
    ]);
    // Türetim adım adım: y_a, gerilmelerin toplamıyla bulunan moment, eğriliğin azalması, oran ve açı.
    for (const [e, y, radius, t, b] of [[200_000, 280, 30, 2, 7], [70_000, 280, 40, 2, 3], [110_000, 220, 25, 1, 11]] as const) {
      const elastic = (y / e) * radius;
      const [moment, n] = [y * b * (t ** 2 / 4 - elastic ** 2 / 3), 20_000];
      let summed = 0;
      for (let i = 0; i < n; i++) {
        const at = -t / 2 + ((i + 0.5) * t) / n;
        summed += Math.max(-y, Math.min(y, (e * at) / radius)) * at * b * (t / n);
      }
      expect(summed / moment).toBeCloseTo(1, 6);
      const unbent = moment / ((e * b * t ** 3) / 12);
      const looser = 1 / (1 / radius - unbent);
      // Artık gerilme: en dıştaki lif ters yönde, akma dayanımının yarısı kadar gerilir; dönüşte akma olmaz.
      const residual = (at: number) => Math.max(-y, Math.min(y, (e * at) / radius)) - e * at * unbent;
      expect(residual(t / 2) / y).toBeCloseTo(-0.5, 1);
      expect(Math.max(...Array.from({ length: 201 }, (_, i) => Math.abs(residual((t * (i - 100)) / 200))))).toBeLessThan(y);
      expect(radius / looser).toBeCloseTo(keptOf(e, y, radius, t), 9);
      expect(elastic / t).toBeCloseTo((y / e) * (radius / t), 12);
    }
    expect(squash(concept.data.derivation[0]!.text)).toContain("y_a bölü t, x'in kendisidir.");
    expect(squash(concept.data.derivation[2]!.text)).toContain('Moment sıfırlanır, gerilmeler sıfırlanmaz: sacın içinde artık gerilme kalır.');
  });

  it('"Nerede bozulur?": pekleşmenin payı çekme deneyinin eğrisiyle, serbest bükmenin yönleri üç nokta hesabıyla; varsayımlar sabit tutulanı söyler', () => {
    expect(squash(concept.data.assumptions[0]!)).toBe('Üç sac da 2 mm kalınlığında, düz ve dar şerittir; aynı kalıpta sırayla bükülür');
    const hardening = concept.data.breaks[0]!;
    const [, low, high] = /simülasyonun yarıçaplarında bu modelinkinin en az (\d,\d), en çok (\d,\d) katıdır; üç sacın sırası değişmez/u.exec(squash(hardening.why))!;
    const growth = radii.flatMap((radius) => {
      const [steel, strong, aluminium] = SHEETS.map((sheet) => hardenedBack(sheet, radius)) as [number, number, number];
      expect(steel < strong && strong < aluminium, `${radius} mm`).toBe(true);
      return SHEETS.map((sheet, i) => [steel, strong, aluminium][i]! / (1 - kept(sheet, radius)));
    });
    expect([comma(Math.min(...growth), 1), comma(Math.max(...growth), 1)]).toEqual([low, high]);
    // Geniş sac: gerilme 2/√3, rijitlik 1/(1 − ν²) katına çıkar; pay yüzde 3-5 büyür.
    for (const poisson of [0.3, 0.33]) expect((2 / Math.sqrt(3)) * (1 - poisson ** 2) - 1).toBeGreaterThan(0.02);
    expect(squash(concept.data.breaks[1]!.why)).toContain('geri yaylanma yüzde birkaç büyür');
    expect(squash(concept.data.breaks[2]!.why)).toBe('Dış yüzün uzaması metalin dayanabildiğini aşarsa sac çatlar. Çatlamasa da incelir ve boyu değişmeyen çizgi ortadan içe kayar; bağıntı yaklaşık olarak bile tutmaz.');
    // Serbest bükme: moment ağzın kenarında sıfır, zımbanın altında en büyüktür; eğrilik onun 1/n kuvvetiyle değişir (σ = K·εⁿ).
    const airBend = (gap: number, sharpest: number) => {
      const [parts, step] = [1000, gap / 2 / 1000];
      const slopes: number[] = [];
      let slope = 0;
      for (let i = 0; i < parts; i++) slopes.push((slope += (((i + 0.5) / parts) ** (1 / 0.15) * step) / sharpest));
      return { angle: (2 * slope * 180) / Math.PI, travel: slopes.reduce((sum, at) => sum + Math.sin(slope - at) * step, 0) };
    };
    const radiusAt = (gap: number, angle: number) => airBend(gap, 1).angle / angle;
    for (const gap of [12, 16, 24, 32]) {
      const bends = [60, 90, 120].map((angle) => airBend(gap, radiusAt(gap, angle)));
      expect(bends.map(({ angle }) => Math.round(angle))).toEqual([60, 90, 120]);
      expect(bends[0]!.travel < bends[1]!.travel && bends[1]!.travel < bends[2]!.travel, `${gap} mm`).toBe(true);
    }
    const wider = [60, 90, 120].every((angle) => radiusAt(32, angle) > 1.9 * radiusAt(16, angle)) ? 'büyür' : 'küçülür';
    expect(radiusAt(16, 90) / 16).toBeCloseTo(0.08, 2);
    expect(squash(concept.data.breaks[3]!.why)).toBe(
      `Serbest bükmede sac yalnızca zımbanın ucuna ve kalıp ağzının iki kenarına değer. Bükme açısını zımbanın ne kadar indiği, yarıçapını en çok kalıp ağzının genişliği belirler: ağız genişledikçe aynı açıda yarıçap ${wider}.`,
    );
  });

  it('quiz: doğru seçenek elle hesaptan; seçenekler benzer uzunlukta, doğru harf değişir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt), labels: item.options.map(({ label }) => squash(label)) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: 60° isteniyor. Üç kalıptan hangisi 60°'ye gelir?
    expect(q1.ask).toBe("2 mm'lik çelik sac, 22 mm yarıçaplı kalıpta bükülüyor. Kalıptan çıkınca bükme açısının 60° olması isteniyor. Hangi kalıbı seçersin?");
    const outcomes = q1.labels.map((label) => free('steel', { radius: 22, die: Number.parseInt(label, 10) }));
    const best = outcomes.map((angle) => Math.abs(angle - 60)).indexOf(Math.min(...outcomes.map((angle) => Math.abs(angle - 60))));
    expect(q1.labels).toEqual(["57°'lik kalıbı", "60°'lik kalıbı", "63°'lik kalıbı"]);
    expect(q1.right).toBe(q1.labels[best]);
    expect(Math.abs(outcomes[best]! - 60)).toBeLessThan(0.2);
    expect(q1.why).toBe(`Kalıp açılınca bükme açısı küçülür; kalıp istenen açıdan büyük olmalıdır. 60°'lik kalıptan yaklaşık ${outcomes[1]!.toFixed(0)}° çıkardı.`);
    // q2: rijitlik de dayanım da farklı, oranları aynı.
    const [, copperE, copperY, steelE, steelY] = /modülü (\d+) GPa, akma dayanımı (\d+) MPa; bir çeliğinki (\d+) GPa ve (\d+) MPa/u.exec(q2.ask)!.map(Number) as [number, number, number, number, number];
    const [copper, steel] = [copperY / (1000 * copperE), steelY / (1000 * steelE)];
    expect(q2.labels).toEqual(['Çelik sac', 'İkisi aynı kadar', 'Bakır alaşımı sac']);
    expect(q2.right).toBe(copper > steel ? 'Bakır alaşımı sac' : copper < steel ? 'Çelik sac' : 'İkisi aynı kadar');
    expect(copperE).toBeLessThan(steelE);
    expect(q2.why).toContain(`σ_akma/E ikisinde de ${String(copper).replace('.', ',')}'dir`);
    // q3: kalınlık yarıya inince R_k/t iki katına çıkar.
    const [thin, thick] = [1, 2].map((t) => 1 - keptOf(200_000, 280, 30, t)) as [number, number];
    expect(q3.labels).toEqual(["1 mm'lik sac", "2 mm'lik sac", 'Fark etmez']);
    expect(q3.right).toBe(thin > thick ? "1 mm'lik sac" : "2 mm'lik sac");
    for (const radius of radii) expect((1 - keptOf(200_000, 280, radius, 1)) / (1 - keptOf(200_000, 280, radius, 2))).toBeCloseTo(2, 1);
    expect(q3.why).toBe("İnce sac aynı yarıçapta daha az zorlanır: R_k/t iki katıdır, uzamanın daha büyük bölümü elastik kalır. Geri yaylanması yaklaşık iki katıdır.");
    expect(quiz.map(({ correct }) => correct)).toEqual(['c', 'b', 'a']);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...paragraphs, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
      // Aynı ad kapıda ve quizde iki ayrı düğme olmasın.
      for (const option of concept.data.predict.options) expect(item.labels, item.id).not.toContain(squash(option.label));
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('tekrar kartları tam metinleriyle; sayıları elle hesaptan', () => {
    expect(concept.cards.flashcards.map(({ back }) => squash(back))).toEqual([
      'Kalıp açılınca sacın elastik payının geri dönmesidir: bükme açısı küçülür, bükme yarıçapı büyür.',
      "Yaklaşık 3·(σ_akma/E)·(R_k/t)'ye. Akma dayanımı yüksek, elastisite modülü düşük, yarıçapı kalınlığına göre geniş sac daha çok geri yaylanır.",
      `90°, geri dönmeyen bölüme bölünür: %12'si geri dönüyorsa 90° / 0,88 = ${degrees(90 / (1 - 0.12))}.`,
      `${180 - 60}°: ikisinin toplamı 180°'dir. Geri yaylanma bükme açısını küçültür, iç açıyı büyütür.`,
    ]);
    expect((90 + 0.12 * 90) * 0.88).toBeLessThan(89);
    // Çok geniş yarıçapta x = 0,5'e varır: hiçbir lif akmaz, sac bütünüyle düzleşir.
    const card = concept.misconceptions.find((entry) => entry.id === 'sharper-bend-springs-back-more')!.data;
    expect(squash(card.correct)).toContain('Çok geniş bir yarıçapla hafifçe eğilen sac hiç akmaz ve bütünüyle düzleşir.');
    expect(springbackSim.solve({ release: 100, radius: 800, die: 5 }).steelAngle).toBe(0);
  });

  it('yanılgı ve gerçek dünya kartları tam metinleriyle; yön sözcükleri elle hesaptan', () => {
    type Pair = readonly [one: number, other: number];
    /** Geri dönen bölümü `one` olan, `other` olana göre; çiftler ayrı yön söylerse sözcük de bozulur. */
    const amount = (...pairs: Pair[]) => [...new Set(pairs.map(([one, other]) => (one > other ? 'daha çok' : one < other ? 'daha az' : 'aynı kadar')))].join(' ya da ');
    const back = (sheet: Sheet, radius: number) => 1 - kept(sheet, radius);
    const steps = radii.slice(1).map((wide, i) => [radii[i]!, wide] as const);
    const narrower = amount(...SHEETS.flatMap((sheet) => steps.map(([narrow, wide]): Pair => [back(sheet, narrow), back(sheet, wide)])));
    const wider = amount(...SHEETS.flatMap((sheet) => steps.map(([narrow, wide]): Pair => [back(sheet, wide), back(sheet, narrow)])));
    const share = (sheet: Sheet) => METALS[sheet][1] / METALS[sheet][0];
    const larger = amount(...SHEETS.flatMap((one) => SHEETS.filter((other) => share(one) > share(other)).flatMap((other) => radii.map((radius): Pair => [back(one, radius), back(other, radius)]))));
    // Dış yüzün uzaması t/(2R_k): yarıçap daralınca toplam ve kalıcı uzama büyür, elastik pay aynı kalır.
    const permanent = (sheet: Sheet, radius: number) => 1 / radius - share(sheet);
    expect(SHEETS.every((sheet) => permanent(sheet, 10) > permanent(sheet, 40) && share(sheet) * 10 < 0.05)).toBe(true);
    expect(tools.every((tool) => SHEETS.every((sheet) => free(sheet, tool) < tool.die))).toBe(true);
    expect(concept.misconceptions.map(({ id, data }) => [id, squash(data.whyWrong), squash(data.correct)])).toEqual([
      [
        'die-angle-is-part-angle',
        'Sac kalıpta yük altındadır. Kalıp açılınca uzamanın elastik bölümü geri döner ve kol açılır. Kalıp ne kadar düzgün işlenmiş olursa olsun bu olur.',
        'Kalıbın açısını parçanın açısı diye okuma, ona götüren ayar diye oku. Kalıptan çıkan sacı ölç, kalıbı ona göre düzelt.',
      ],
      [
        'sharper-bend-springs-back-more',
        'Zorlama arttıkça büyüyen, kalıcı uzamadır. Elastik pay akma dayanımıyla sınırlıdır: keskin bükümde toplam uzamanın küçük bir parçası olur.',
        `Aynı sac aynı kalıp açısında, yarıçap daraldıkça ${narrower}, genişledikçe ${wider} geri yaylanır. Çok geniş bir yarıçapla hafifçe eğilen sac hiç akmaz ve bütünüyle düzleşir.`,
      ],
      [
        'stiffer-springs-back-more',
        "Direnmek ile geri dönmek ayrı şeylerdir. Direnen gerilmedir; geri dönen, o gerilmenin yaptığı elastik uzamadır. Uzama gerilme bölü E'dir: rijitlik bölmenin altında durur.",
        `Rijitliğe tek başına bakma, akma dayanımını ona böl: σ_akma/E'si büyük olan metal ${larger} geri yaylanır.`,
      ],
    ]);
    // Kaput: çeliği 90°'ye getiren kalıptan alüminyum çok daha küçük açıyla çıkar.
    const tuned = { radius: 30, die: 96 };
    expect([degrees(free('steel', tuned)), degrees(free('aluminium', tuned))]).toEqual(['90,0°', '78,8°']);
    // Tel: çap iki katına çıkınca R_k/t yarıya iner. Yuvarlak kesitte 3'ün yerine 3,4 geçer, yön değişmez.
    const thin = amount(...radii.map((radius): Pair => [1 - keptOf(200_000, 280, radius, 1), 1 - keptOf(200_000, 280, radius, 2)]));
    // Sıcak basma: akma dayanımı beşte birine inerse, E yarıya düşse bile geri dönen bölüm yarıdan aza iner.
    const [hot, cold] = [1 - keptOf(200_000 / 2, 560 / 5, 30), back('strong', 30)];
    const change = hot < cold / 2 ? 'çok azalır' : hot > cold ? 'artar' : 'az değişir';
    expect(concept.data.applications.map(({ id, verdict, description }) => [id, verdict, squash(description)])).toEqual([
      ['kaput', 'genuine', 'Çeliğe göre düzeltilmiş kalıptan çıkan alüminyum kaput fazla açılır, yerine oturmaz. Kalıbın yüzeyi bu yüzden malzemeye göre yeniden hesaplanır ve parçanın çizimindeki biçimden bilerek farklı işlenir.'],
      ['tel', 'genuine', `Telden 90°'lik köşe yapan, teli biraz fazla büküp bırakır: kalıpsız fazla bükmedir. Aynı yarıçapta ince tel kalın telden ${thin} geri gelir.`],
      ['sicak', 'partial', `Yüksek dayanımlı çelik akkorken kalıba basılır, kalıbın içinde soğutulur. Sıcakken akma dayanımı düşüktür, geri yaylanma ${change}. Ama soğurken metalin iç yapısı da değişir; bu model onu içermez.`],
      ['gozluk', 'misattributed', 'Nikel-titanyum çerçeve, çeliği kalıcı olarak bükecek kadar eğilse de eski biçimine gelir. Geri dönen σ_akma/E kadarlık elastik pay değildir: metalin kristal yapısı yük altında değişir, yük kalkınca eski hâline döner.'],
    ]);
  });

  it('çözümlü örneğin sayıları elle hesaptan, "Sıra sende"nin cevapları modelden', () => {
    const { worked } = concept.data;
    const text = (i: number) => squash(worked.steps[i]!.text);
    expect(squash(worked.intro)).toBe('1 mm kalınlığında bakır alaşımı sac 25 mm yarıçaplı kalıpta bükülecek. Çizimde kolların arasındaki iç açı 120°. E = 110 GPa, σ_akma = 220 MPa. Kalıbın bükme açısı kaç derece olmalı?');
    expect(worked.steps.map((step) => step.latex ?? '')).toEqual([
      '',
      String.raw`\frac{\sigma_{\text{akma}}}{E} = \frac{220\ \text{MPa}}{110\,000\ \text{MPa}} = 0{,}002`,
      String.raw`3 \cdot 0{,}002 \cdot \frac{25\ \text{mm}}{1\ \text{mm}} = 0{,}15`,
      String.raw`\theta_k = \frac{60^\circ}{0{,}85} \approx 70{,}6^\circ`,
      '',
    ]);
    expect(text(0)).toContain(`180° − 120° = ${180 - 120}°`);
    expect(220 / 110_000).toBe(0.002);
    expect(3 * 0.002 * 25).toBeCloseTo(0.15, 12);
    expect(degrees(60 / 0.85)).toBe('70,6°');
    // Yaklaşık bağıntı tam bağıntıdan 0,1° ayrılır.
    expect(Math.abs(60 / 0.85 - 60 / keptOf(110_000, 220, 25, 1))).toBeLessThan(0.06);
    expect(text(4)).toBe(`60°'lik kalıptan sac ${0.15 * 60}° geri gelir. Kalıbı ${60 + 0.15 * 60}° yapmak yetmez: ${degrees(69 * keptOf(110_000, 220, 25, 1))} çıkar, çünkü eklenen açının da %15'i geri döner.`);
    // Sıra sende: x = 0,004·10 = 0,04; 1 − 0,12 + 0,000256 = 0,8803. 90° × 0,8803 = 79,2°; 90° / 0,8803 = 102,2°.
    const { given, fields } = worked.faded;
    expect(given).toEqual({ release: 100, radius: 20, die: 90 });
    expect(fields.map(({ quantity, tolerance }) => [quantity, tolerance])).toEqual([['aluminiumAngle', 0.01], ['aluminiumDie', 0.01]]);
    expect([solve(given).aluminiumAngle, solve(given).aluminiumDie].map(degrees)).toEqual(['79,2°', '102,2°']);
    expect([solve(given).aluminiumAngle, solve(given).aluminiumDie]).toEqual([expect.closeTo(90 * 0.880256, 6), expect.closeTo(90 / 0.880256, 6)]);
    // Yaklaşık bağıntıyla bulunan cevap kabul edilir, geri yaylanmayı ekleyen kestirme edilmez.
    expect(Math.abs(90 / 0.88 / (90 / 0.880256) - 1)).toBeLessThan(0.01);
    expect(Math.abs((90 + 10.8) / (90 / 0.880256) - 1)).toBeGreaterThan(0.01);
    expect(squash(fields[0]!.hint)).toContain('Elastik pay 0,004, R_k/t 10.');
  });
});
