import { describe, expect, it } from 'vitest';
import { G, P_ATM } from '@/lib/physics/constants';
import { evaluateConditions } from '@/lib/sim/conditions';
import { modelState } from '@/lib/sim/validity';
import { limitHeight, solveSiphon, torricelliSpeed } from '@/lib/physics/siphon';
import { FLUIDS } from '@/lib/physics/fluids';
import { SIPHON_NOTICES, siphonText } from '@/lib/sim/siphon.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, CARD_KEY, conceptOf, gridOf, PROSE_KEY, readingCore, simOf, squash } from '../support/page';

const SIFON = 'me.fluid-mechanics.bernoulli.torricelli-and-siphon';

/**
 * Torricelli Yasası ve Sifon. Ulaşılabilen bütün durumlar iki kaydırıcının ızgarasıdır: h −0,5..2,5 ve
 * H 1..10, adım 0,1 (31 × 91 = 2821). Akışkan sudur, başka kontrol yoktur. Modelin dört bölgesi: akıyor,
 * sınıra yakın (şüpheli), geçersiz (formül tepeyi buhar basıncının altına indiriyor) ve akış yok (h ≤ 0).
 */
describe('Torricelli ve sifon', () => {
  const concept = conceptOf(SIFON);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults);
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
  // Izgara yalnızca sayfada kontrolü olan parametrelerde döner; kontrolü olmayan parametre açılış
  // değerinde kalır. Bir kaydırıcı sayfadan kalkarsa görev pencereleri ve sayımlar buna göre düşer.
  const controls = new Set<string>([...config.primary, ...config.secondary]);
  const grid = (id: string) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);
  const states = grid('drop').flatMap((drop) => grid('crest').map((crest) => sim.normalize({ drop, crest }, defaults)));
  type Solved = Record<'crest' | 'drop' | 'vHole' | 'vSiphon' | 'pCrest' | 'pCrestGauge' | 'crestAboveOutlet', number> & {
    flowing: boolean;
    running: boolean;
    vaporAtCrest: boolean;
    nearLimit: boolean;
  };
  const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
  type Challenge = (typeof config.challenges)[number];
  const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
  const [fast, high] = config.challenges as [Challenge, Challenge];
  // Tablonun, tuvalin ve özetin yazdığı metin: sayı yoksa birimsiz "—".
  const show = (params: SimParams, id: string) => squash(siphonText(sim.solve(params), id));
  const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
  const limit = limitHeight();
  const rho = FLUIDS.water.density;
  const pv = FLUIDS.water.vaporPressure!;
  const region = (q: Solved) => (!q.flowing ? 'yok' : q.vaporAtCrest ? 'geçersiz' : q.nearLimit ? 'yakın' : 'akıyor');
  const close = (a: number, b: number, digits = 9) => Math.abs(a - b) < 10 ** -digits;
  /** Metnin cümleleri; gövdede formüller ($…$) yerinde, canlı değer etiketi `{id}` yer tutucusuna iner. */
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
  const bodySentences = concept.body
    .trim()
    .split(/\n\s*\n/u)
    .flatMap((paragraph) => sentencesOf(paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}')));

  it('çekirdek süresi, canlı anlatım dışında en çok 420 s (deponun okuma süresi işleviyle)', () => {
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
  });

  it('canlı anlatımın sözleri modelle tutar; kapının sorduğu tepeyi anmaz', () => {
    const says = (concept.data.story ?? []).map(({ say }) => squash(say));
    expect(says).toHaveLength(6);
    // Kapı tepeyi yükseltmenin hıza etkisini sorar.
    expect(says.join(' ')).not.toMatch(/tepe|değişmez/iu);
    // "En alttaki en hızlısı", "hortumun ucunu indir: su hızlanır": hız yüzeyden çıkışa düşüyle büyür.
    const drops = grid('drop').filter((drop) => drop > 0);
    const speeds = drops.map((drop) => n({ drop, crest: 1 }));
    for (const [i, now] of speeds.entries()) {
      if (i > 0) expect(now.vHole).toBeGreaterThan(speeds[i - 1]!.vHole);
      // "Delikte de hortumda da kural budur": aynı düşüde iki çıkış aynı hızdadır.
      expect(now.vSiphon).toBe(now.vHole);
    }
    // "Ucu yüzeyin hizasına gelince durur"
    expect([n({ drop: 0, crest: 1 }).vSiphon, n({ drop: 0, crest: 1 }).flowing]).toEqual([0, false]);
    // "Yüzeyden bırakılan bir taş da h kadar düşünce bu hıza varır": v² = 2gh
    expect(says[5]).toContain('V = √(2gh)');
    for (const drop of drops) expect((torricelliSpeed(drop) ** 2) / (2 * G)).toBeCloseTo(drop, 9);
  });

  it('dört bölge: 2821 durum (1700 akıyor, 250 sınıra yakın, 325 geçersiz, 546 akış yok); geçersizde ve akış yokken kesin sayı yok', () => {
    const count: Record<string, number> = {};
    for (const params of states) {
      const q = n(params);
      const key = region(q);
      count[key] = (count[key] ?? 0) + 1;
      const where = JSON.stringify(params);
      const written = ['vHole', 'vSiphon', 'pCrest'].map((id) => show(params, id));
      // Akış yok: iki hız 0 (doğru), tepe basıncı yok. Geçersiz: sifonun hızı ve tepe basıncı yok, delik akar.
      if (key === 'yok') expect(written, where).toEqual(['0,00 m/s', '0,00 m/s', '—']);
      if (key === 'geçersiz') {
        expect(written.slice(1), where).toEqual(['—', '—']);
        expect(q.vHole, where).toBeGreaterThan(0);
      }
      if (key === 'akıyor' || key === 'yakın') expect(written.every((text) => /\d/.test(text)), where).toBe(true);
      expect(q.running, where).toBe(key === 'akıyor' || key === 'yakın');
      expect(modelState(sim, q as never), where).toBe(key === 'geçersiz' ? 'invalid' : key === 'yakın' ? 'doubtful' : 'ok');
      // Uyarıların iddiaları kendi bölgelerinde: sınıra 1 m'den yakın; çıkış yüzeyden aşağıda değil.
      if (key === 'yakın') expect(q.pCrest - pv, where).toBeLessThan(rho * G * 1);
      if (key === 'yok') expect(Number(params.drop), where).toBeLessThanOrEqual(0);
    }
    expect(states).toHaveLength(2821);
    expect(count).toEqual({ akıyor: 1700, yakın: 250, geçersiz: 325, yok: 546 });
    // Geçersiz bölgenin uyarısı kesin olgu yazmaz ("0 m/s", "koptu"): T3 metni.
    expect(SIPHON_NOTICES.invalid).toBe(
      'Tepede basınç suyun buhar basıncına indi: √(2gh) hesabı burada geçerli değil. Gerçek sifon yavaşlar ya da kopar; ' +
        'model bu bölgeyi hesaplamaz. Delik akmayı sürdürür.',
    );
  });

  /**
   * Çekirdeğin her cümlesi (açılış, gövde, formül notları, "Akılda kalsın", kendi kelimelerinle, görevler) ve
   * her ulaşılabilen durumda sınanan iddiası. Tabloda olmayan bir cümle çekirdeğe eklenirse test düşer: yeni
   * cümle dört bölgede sınanmadan sayfaya girmez. `sabit` cümleler durumdan bağımsızdır (soru, tanım, varsayım).
   */
  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur (dört bölge)', () => {
    type Check = (params: SimParams, q: Solved, h: number, H: number) => boolean;
    const sabit: Check = () => true;
    const torricelli: Check = (_p, q, h) => !q.flowing || close(q.vHole, Math.sqrt(2 * G * h));
    // Sifonun hızı: akarken delikle aynı ve √(2gh); geçersizde sayı yok; akış yokken 0.
    const siphonSpeed: Check = (_p, q, h) =>
      q.running ? q.vSiphon === q.vHole && close(q.vSiphon, Math.sqrt(2 * G * h)) : q.flowing ? Number.isNaN(q.vSiphon) : q.vSiphon === 0;
    const crestPressure: Check = (_p, q, h, H) =>
      q.running ? close(q.pCrest, P_ATM - rho * G * (H + h), 6) && q.pCrestGauge < 0 : Number.isNaN(q.pCrest);
    const limitClaim: Check = (_p, q, h, H) =>
      !q.flowing || (q.vaporAtCrest === H + h > limit && (!q.vaporAtCrest || (Number.isNaN(q.vSiphon) && Number.isNaN(q.pCrest))));
    // Çıkış ne kadar aşağıdaysa su o kadar hızlı: 10 cm yukarıdaki çıkışın hızı daha küçüktür.
    const faster: Check = (_p, q, h) => !q.flowing || torricelliSpeed(h - 0.1) < q.vHole;
    // Tepe hıza girmez: aynı h'de en alçak tepe aynı hızı verir.
    const crestFree: Check = (_p, q, h) => !q.running || n({ drop: h, crest: 1 }).vSiphon === q.vSiphon;
    const table: ReadonlyArray<[string, Check]> = [
      ['Su dolu şişeyi yandan delersen su fışkırır; delik aşağıdaysa daha hızlı.', faster],
      ['Yüzeydeki su da çıkan su da havaya açıktır, basınçları aynıdır.', sabit],
      ['Geriye bir takas kalır, su yükseklik verip hız alır: $\\tfrac{1}{2}\\rho V^2 = \\rho g h$, yani $V = \\sqrt{2gh}$.', torricelli],
      [
        'Deliğin genişliği ve sıvının yoğunluğu hesaba girmez.',
        (_p, q, h, H) => q.drop === h && solveSiphon({ drop: h, crest: H, density: 800 }).vHole === q.vHole,
      ],
      ['**Sifon**, kabın duvarını aşan su dolu hortumdur.', sabit],
      [
        'Dolu akarken ucu da bir deliktir: yüzeyden $h$ kadar aşağıdaysa su yine $\\sqrt{2gh}$ hızıyla çıkar.',
        (...args) => siphonSpeed(...args) && crestFree(...args),
      ],
      // Tepedeki hız çıkıştakidir: tepe basıncı p_atm − ρgH − ½ρV², V çıkış hızı.
      [
        'Akarken hortumun tepesinde basınç havanınkinden düşüktür.',
        (...args) => {
          const [, q, , H] = args;
          return crestPressure(...args) && (!q.running || close(q.pCrest, P_ATM - rho * G * H - 0.5 * rho * q.vSiphon * q.vSiphon, 6));
        },
      ],
      [
        'Tepe çıkıştan ne kadar yukarıdaysa o kadar düşer; aradaki uzaklık şu an {crestAboveOutlet}.',
        (...args) => {
          const [, q, h, H] = args;
          return crestPressure(...args) && close(q.crestAboveOutlet, H + h);
        },
      ],
      [
        "Bu uzaklık yaklaşık 10 m'yi bulunca basınç **buhar basıncına** iner: tepedeki su kaynar.",
        (_p, q, h, H) => Math.round(limit) === 10 && q.vaporAtCrest === (q.flowing && P_ATM - rho * G * (H + h) < pv),
      ],
      ['Gerçek sifon orada yavaşlar ya da kopar.', limitClaim],
      // "Akılda kalsın"
      [
        'Delikten de dolu akan sifondan da çıkış hızı V = √(2gh): h kadar serbest düşen bir taşın hızı.',
        (...args) => torricelli(...args) && siphonSpeed(...args),
      ],
      ['h, yüzeyden çıkışa düşüdür.', (_p, q, h) => q.drop === h],
      [
        'Hortum dolu akarken tepe hızın değil basıncın hesabına girer: tepedeki basınç, tepe ile çıkış arasındaki su sütunu kadar atmosferin altındadır.',
        (...args) => crestFree(...args) && crestPressure(...args),
      ],
      [
        'Su için tepe çıkıştan yaklaşık 10 m yukarıda buhar basıncına iner; orada hesap geçerliliğini yitirir, sifon yavaşlar ya da kopar.',
        (...args) => Math.round(limit) === 10 && limitClaim(...args),
      ],
      ['Çıkış yüzeyden aşağıda değilse akış olmaz.', (_p, q, h) => h > 0 || (!q.flowing && q.vHole === 0 && q.vSiphon === 0)],
      // Açılış: hızı yüzeyden çıkışa düşü belirler, delikte de sifonda da.
      ['Bir delikten fışkıran suyun hızını, deliğin su yüzeyinden ne kadar aşağıda olduğu belirler.', (...args) => torricelli(...args) && faster(...args)],
      ['Kabın duvarını aşan su dolu hortumda, yani sifonda da kural budur.', siphonSpeed],
      // Çekirdek formüllerin günlük dilde cümlesi ve notu
      [
        'Çıkış, su yüzeyinden ne kadar aşağıdaysa su o kadar hızlı çıkar: h kadar yüksekten düşen bir taşın hızıyla.',
        (...args) => {
          const [, q, h] = args;
          return torricelli(...args) && faster(...args) && (!q.flowing || close((q.vHole * q.vHole) / (2 * G), h));
        },
      ],
      ['Kap delikten çok genişse ve sürtünme azsa geçerlidir.', sabit],
      ['Hortumun tepesinde basınç havanınkinden düşüktür; tepe çıkıştan ne kadar yukarıdaysa o kadar düşer.', crestPressure],
      ['Hortum dolu akarken geçerlidir.', crestPressure],
      // Kendi kelimelerinle: soru, hortum doluyken
      ['Hortum doluyken tepe neden hızı değil, basıncı değiştiriyor?', crestFree],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler: hedefin ve kısa adın koşulu aynen anlattığı aşağıdaki görev testinde; ipuçları ve onaylar burada.
      ['Sifonun çıkış hızını en az 5,5 m/s yap.', sabit],
      ['V ≥ 5,5 m/s', sabit],
      ['V = √(2gh): hangi yükseklik h?', sabit],
      // "Uyarı çıkarsa tepeyi indir": uyarılı her durumda tepe en alta inince uyarı kalkar.
      ['Uyarı çıkarsa tepeyi indir.', (_p, q, h) => !q.flowing || (q.running && !q.nearLimit) || region(n({ drop: h, crest: 1 })) === 'akıyor'],
      [
        'Delikteki jet de aynı hızda: ikisinin hızını da aynı düşü belirliyor.',
        (p, q, h, H) => !holds(p, fast) || (q.vHole === q.vSiphon && crestFree(p, q, h, H)),
      ],
      // Görevi tamamlayan durumların bir kısmı sınıra yakın bölgededir; onay, aynı ekrandaki sarı uyarıyla
      // çelişmez: uyarı varsa onay da gerçek sifonun yavaşlayabileceğini söyler (bulgu: başarı ve uyarı).
      [
        'Uyarı varsa gerçek sifon yavaşlayabilir.',
        (p, q) => !holds(p, fast) || (q.running && (!q.nearLimit || SIPHON_NOTICES.nearLimit.includes('yavaşlayabilir'))),
      ],
      ["Tepeyi en az 8,5 m'ye çıkar; sifon akmayı sürdürsün.", sabit],
      ['H ≥ 8,5 m, akış var', sabit],
      // "Uyarı çıkarsa çıkışı biraz yükselt": aynı tepede yüzeyin altındaki daha küçük bir h uyarıyı kaldırır
      // (tepe en küçük h ile bile sınıra 1 m'den yakın değilse). Sınır tepe ile çıkış arasının (H + h) en büyük değeridir.
      [
        'Uyarı çıkarsa çıkışı biraz yükselt: tepe ile çıkış arası en çok yaklaşık 10 m olabilir.',
        (_p, q, h, H) =>
          Math.round(limit) === 10 &&
          (!(q.vaporAtCrest || q.nearLimit) ||
          region(n({ drop: 0.1, crest: H })) !== 'akıyor' ||
          grid('drop').some((lower) => lower > 0 && lower < h && region(n({ drop: lower, crest: H })) === 'akıyor')),
      ],
      [
        "Tepe en az 8,5 m; tepede basınç atmosferin 84 kPa'dan fazla altında.",
        (p, q) => !holds(p, high) || (q.crest >= 8.5 && q.pCrestGauge < -84_000),
      ],
      [
        'Uyarı varsa gerçek sifon kopabilir.',
        (p, q) => !holds(p, high) || (q.running && (!q.nearLimit || SIPHON_NOTICES.nearLimit.includes('kopabilir'))),
      ],
    ];
    const core = [
      ...sentencesOf(concept.data.hook),
      ...bodySentences,
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => [...sentencesOf(formula.says ?? ''), ...sentencesOf(formula.note ?? '')]),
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
    const regions = new Set<string>();
    for (const params of states) {
      const q = n(params);
      regions.add(region(q));
      for (const [sentence, check] of checks) {
        if (!check(params, q, Number(params.drop), Number(params.crest))) wrong.push(`${region(q)} ${JSON.stringify(params)}: ${sentence}`);
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
    expect(regions).toEqual(new Set(['akıyor', 'yakın', 'geçersiz', 'yok']));
    // Kapının doğru seçeneği ("Değişmez") ve "hızı değiştirmez" kalıbı çekirdekte yok; "koptu" hiç yok.
    for (const sentence of core) {
      expect(sentence.toLocaleLowerCase('tr')).not.toContain('değişmez');
      expect(sentence).not.toMatch(/hızı değiştirmez|koptu/u);
    }
    // "Sifon akarken" yerine "Hortum dolu akarken": gövde, s2 ve yanılgı kaydının doğrusu (T21).
    const everything = [
      concept.body,
      ...stringsIn(concept.cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => item.text)),
    ].join('\n');
    expect(everything).not.toMatch(/Sifon akarken/u);
    expect(squash(concept.misconceptions.find((entry) => entry.id === 'siphon-crest-slows')!.data.correct)).toBe(
      'Hortum dolu akarken tepe hızın hesabına girmez; yükseldikçe yalnızca tepedeki basıncı düşürür.',
    );
    // Yanılgı kartı "derinlikle orantılı hız": dört katına çıkan gösterge basıncıdır; basınç farkı ½ρV²'ye
    // dönüşür, hız onun kareköküyle artar (hız ile enerji birbirinin seçeneği gibi sunulmaz).
    const proportional = concept.misconceptions.find((entry) => entry.id === 'speed-proportional-to-depth')!.data;
    expect(squash(proportional.claim)).toContain('oradaki gösterge basıncı dört katıdır');
    expect(squash(proportional.whyWrong)).toBe(
      "Dört katına çıkan şey gösterge basıncıdır (ρgh). Bu basınç farkı hareket enerjisine (½ρV²) dönüşür: ½ρV² de dört katına çıkar, hız ise bunun kareköküyle artar, yalnızca iki katına.",
    );
    expect(squash(proportional.whyWrong)).not.toMatch(/hızını değil|hızı değil/u);
    // Kilitli kapının altında açık duran metin kapının cevabını söylemez: "Derinleş"teki yanılgı özetinin
    // ilk satırı kapının bir çeldiricisinin yanılgısı değildir, sayfa açıklaması cevabı yazmaz, gövde "hortumun
    // nereden geçtiği" (q3'ün cevabı) demez.
    const gateMisconceptions = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gateMisconceptions.length).toBeGreaterThan(0);
    expect(gateMisconceptions).not.toContain(concept.data.misconceptions[0]!.id);
    expect(squash(concept.data.description)).not.toMatch(/hızı değil/u);
    expect(squash(concept.body)).not.toMatch(/nereden geçtiği/u);
    // Gövdede hız canlı yazılmaz (kilitli kapının altında cevap olurdu); tek canlı değer tepe ile çıkış arası.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['crestAboveOutlet']);
  });

  it('görevler mutlak hedefli; ızgarada açılıştan ve gösteri sonundan, tablonun yazdığıyla aynı koşulda tamamlanır', () => {
    expect(squash(fast.goal)).toBe('Sifonun çıkış hızını en az 5,5 m/s yap.');
    expect(squash(fast.hint ?? '')).toBe('V = √(2gh): hangi yükseklik h? Uyarı çıkarsa tepeyi indir.');
    expect(fast.conditions).toEqual([
      { quantity: 'vSiphon', op: 'gte', value: 5.5 },
      { quantity: 'running', op: 'is', value: true },
    ]);
    expect(squash(high.goal)).toBe("Tepeyi en az 8,5 m'ye çıkar; sifon akmayı sürdürsün.");
    expect(high.conditions).toEqual([
      { quantity: 'crest', op: 'gte', value: 8.5 },
      { quantity: 'running', op: 'is', value: true },
    ]);
    expect([defaults, shown]).toEqual([
      { drop: 1, crest: 2 },
      { drop: 1, crest: 8 },
    ]);
    // Görev 1, yalnızca h ile: açılıştan on değer, gösteri sonundan beş. V(1,5) = 5,42 tamamlamaz, V(1,6) = 5,60 tamamlar.
    const dropsFrom = (start: SimParams) => grid('drop').filter((drop) => holds(sim.normalize({ drop }, start), fast));
    const crestsFrom = (start: SimParams) => grid('crest').filter((crest) => holds(sim.normalize({ crest }, start), high));
    expect(dropsFrom(defaults)).toEqual([1.6, 1.7, 1.8, 1.9, 2, 2.1, 2.2, 2.3, 2.4, 2.5]);
    expect(dropsFrom(shown)).toEqual([1.6, 1.7, 1.8, 1.9, 2]);
    expect([comma(torricelliSpeed(1.5), 2), comma(torricelliSpeed(1.6), 2)]).toEqual(['5,42', '5,60']);
    // Görev 2, yalnızca H ile: iki başlangıçta da altı değer (h = 1: H + h ≤ 10,09).
    expect(crestsFrom(defaults)).toEqual([8.5, 8.6, 8.7, 8.8, 8.9, 9]);
    expect(crestsFrom(shown)).toEqual([8.5, 8.6, 8.7, 8.8, 8.9, 9]);
    // Izgarada görev 1'i 705, görev 2'yi 120 durum tamamlar. Görev 1, H'nin 91 değerinin 75'inde (H ≤ 8,4)
    // ulaşılır; H ≥ 8,5'te fiziksel olarak ulaşılamaz: h ≥ 5,5²/(2g) = 1,54 m gerekir, 8,5 + 1,6 > 10,09.
    expect(states.filter((params) => holds(params, fast))).toHaveLength(705);
    expect(states.filter((params) => holds(params, high))).toHaveLength(120);
    const crestsWithFast = grid('crest').filter((crest) => grid('drop').some((drop) => holds({ drop, crest }, fast)));
    expect([crestsWithFast.length, Math.max(...crestsWithFast)]).toEqual([75, 8.4]);
    expect(8.5 + 1.6).toBeGreaterThan(limit);
    expect(grid('drop').filter((drop) => grid('crest').some((crest) => holds({ drop, crest }, high)))).toHaveLength(15);
    // Gösteri bir görevi tamamlamaz.
    for (const challenge of config.challenges) for (const params of [defaults, shown]) expect(holds(params, challenge)).toBe(false);
    // Öğrenci koşulu tabloda okur: her durumda, tablonun yazdığı yuvarlanmış değer hedefi ham değerle aynı
    // biçimde karşılar ya da karşılamaz ("—" bir sayı değildir, karşılamaz).
    const compare = (op: string, a: number, b: number) => (op === 'lt' ? a < b : op === 'lte' ? a <= b : op === 'gt' ? a > b : a >= b);
    const numeric = (condition: Challenge['conditions'][number]) =>
      'op' in condition && typeof condition.value === 'number' && ['lt', 'lte', 'gt', 'gte'].includes(condition.op);
    const mismatched: string[] = [];
    for (const challenge of config.challenges) {
      expect(challenge.conditions.some(numeric), challenge.id).toBe(true);
      for (const params of states) {
        const read = challenge.conditions.every((condition) =>
          numeric(condition)
            ? compare(
                condition.op,
                Number(show(params, condition.quantity).replace(/\s.*$/u, '').replace(',', '.')),
                condition.value as number,
              )
            : evaluateConditions([condition], { ...params, ...sim.solve(params) }),
        );
        if (read !== holds(params, challenge)) mismatched.push(`${challenge.id} ${JSON.stringify(params)}: tabloya göre ${read}`);
      }
    }
    expect(mismatched).toEqual([]);
  });

  it('iki hazır ayar; her biri 2821 durumun her birinden başlatılınca hiçbir görevi tamamlamaz', () => {
    expect(config.presets.map((preset) => [preset.id, preset.label])).toEqual([
      ['sinirda', 'Sınıra yakın'],
      ['yuzey-ustu', 'Çıkış yüzeyin üstünde'],
    ]);
    const completed: string[] = [];
    for (const preset of config.presets) {
      for (const start of states) {
        const after = sim.normalize(preset.values, start);
        for (const challenge of config.challenges) {
          if (holds(after, challenge)) completed.push(`${preset.id} ${JSON.stringify(start)} ${challenge.id}`);
        }
      }
    }
    expect(completed).toEqual([]);
    // "Sınıra yakın": 9,1 kPa ve şüpheli bölge; "Çıkış yüzeyin üstünde": akış yok, tepe basıncı yok.
    const near = sim.normalize(config.presets[0]!.values, defaults);
    expect(near).toEqual({ drop: 1, crest: 8.4 });
    expect([show(near, 'pCrest'), region(n(near))]).toEqual(['9,1 kPa', 'yakın']);
    const above = sim.normalize(config.presets[1]!.values, shown);
    expect([region(n(above)), show(above, 'vSiphon'), show(above, 'pCrest')]).toEqual(['yok', '0,00 m/s', '—']);
    // Kartın düğmesi akvaryum kartına bağlı (betiğin çalıştırdığı düğme); kartın adında sayı yok (T28).
    expect(concept.data.applications.filter((app) => app.preset).map((app) => [app.id, app.title, app.preset])).toEqual([
      ['akvaryum', 'Akvaryum sifonu', 'yuzey-ustu'],
    ]);
  });

  it('10 m kartı, bağlandığı Kavitasyon sayfasıyla aynı şeyi söyler: pompa suyu çekmez, sınır emmededir', () => {
    const card = concept.data.applications.find((app) => app.id === 'sifon-10m')!;
    expect(card.see).toBe('me.fluid-mechanics.pumps.cavitation-npsh');
    expect(squash(conceptOf(card.see!).body)).toContain('Pompa suyu çekmez: girişindeki basıncı düşürür, suyu ona dışarıdaki hava iter.');
    expect(squash(card.description)).toContain(`Hiçbir pompa suyu yaklaşık ${Math.round(limit)} m'den yukarı ememez;`);
    expect(squash(card.description)).not.toMatch(/(?<!\p{L})çek/iu);
  });

  it('kapının, quizin, kartların ve çözümlü örneğin sayıları modelden; quizde doğru seçenek tek başına en uzun değil', () => {
    expect([show(defaults, 'vSiphon'), show(defaults, 'pCrest'), show(shown, 'vSiphon'), show(shown, 'pCrest')]).toEqual([
      '4,43 m/s',
      '71,9 kPa',
      '4,43 m/s',
      '13,0 kPa',
    ]);
    expect(region(n(shown))).toBe('akıyor');
    const choice = (id: string) => {
      const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
      if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
      return entry;
    };
    // q1: 10 → 5 m/s, h = V²/(2g): 5,1 m → 1,3 m (dörtte bir)
    expect([comma(100 / (2 * G), 1), comma(25 / (2 * G), 1)]).toEqual(['5,1', '1,3']);
    expect(squash(choice('q1').explanation ?? '')).toContain("yaklaşık 5,1 m'den 1,3 m'ye");
    // q2: tepe 3 m, uç 1,25 m: doğru 4,95; tepenin yüksekliği (3 m) 7,67; tepeden uca (4,25 m) 9,13
    const q2 = choice('q2');
    expect(q2.options.map((option) => squash(option.label))).toEqual(
      [torricelliSpeed(1.25), torricelliSpeed(3), torricelliSpeed(4.25)].map((v) => `${comma(v, 2)} m/s`),
    );
    expect(q2.correct).toBe('a');
    // q3 (T22): tepe sınırdan uzak (1 m); doğru cevap ucu indirmek.
    const q3 = choice('q3');
    expect(squash(q3.prompt)).toBe(
      'Bir duvarın üstünden aşan sifon yavaş akıyor; tepe yüzeyin yalnızca 1 m üstünde. Hızlandırmak için ne yaparsın?',
    );
    expect(q3.options.map((option) => [option.id, squash(option.label)])).toEqual([
      ['a', 'Hortumu daha alçaktan geçiririm'],
      ['b', 'Ucunu daha aşağı indiririm'],
      ['c', 'Daha ince hortum kullanırım'],
    ]);
    expect(q3.correct).toBe('b');
    // Sürtünmeli gerçek hortumda "a" (daha kısa hortum) hızı biraz artırır: açıklama bunu saklamaz.
    expect(squash(q3.explanation ?? '')).toContain('kısa hortumda sürtünme biraz azalır, ama asıl kazanç ucu indirmekten gelir');
    expect(new Set(concept.cards.quiz.map((item) => item.misconception?.id))).toEqual(
      new Set(concept.data.misconceptions.map((entry) => entry.id)),
    );
    // Doğru seçenek tek başına en uzun değil; quizin cevabı çekirdekte aynen yazmaz; kapı tekrar edilmez.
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
    // Kartlar: 10,1 m, 10,3 m su, 2,3 kPa, 0,24 m
    const back = (id: string) => squash(concept.cards.flashcards.find((entry) => entry.id === id)!.back);
    expect(back('f3')).toContain(`≈ ${comma(limit, 1)} m`);
    expect(comma(P_ATM / (rho * G), 1)).toBe('10,3');
    expect(back('f5')).toContain(`yaklaşık ${comma(pv / 1000, 1)} kPa, ${comma(pv / (rho * G), 2)} m su`);
    // Çözümlü örnek: H 2,5 m, h 1,5 m (T30: rapordaki "tepe 3 m, 57 180 Pa" değil)
    const worked = [concept.data.worked.intro, ...concept.data.worked.steps.map((step) => step.text ?? '')].map(squash).join(' ');
    const example = { crest: 2.5, drop: 1.5 };
    for (const text of [
      'yüzeyden 2,5 m yükseklikteki',
      'yüzeyin 1,5 m altında',
      `= ${show(example, 'vSiphon')}`,
      `101,3 kPa − 1000 kg/m³ × 9,81 m/s² × 4,0 m = 101,3 kPa − ${comma((rho * G * 4) / 1000, 1)} kPa = ${show(example, 'pCrest')} (mutlak)`,
      `½ρV² = ρgh = ${comma((0.5 * rho * n(example).vSiphon ** 2) / 1000, 1)} kPa`,
      // S28: her çarpan birimiyle; bölüm 99,0 kPa ve ρg = 9,81 kPa/m, sonuç metre.
      `(101,3 − 2,3) kPa / (1000 kg/m³ × 9,81 m/s²) = ${comma((P_ATM - pv) / 1000, 1)} kPa / (${comma((rho * G) / 1000, 2)} kPa/m) = ${comma(limit, 2)} m`,
      `⇒ H ≤ ${comma(limit, 2)} m − 1,5 m = ${comma(limit - 1.5, 2)} m`,
    ]) {
      expect(worked).toContain(text);
    }
    expect([show(example, 'vSiphon'), show(example, 'pCrest')]).toEqual(['5,42 m/s', '62,1 kPa']);
    expect(worked).not.toMatch(/57 ?180|tepe 3 m/u);
    // "Sıra sende": h 1,8 m, H 3,0 m: 5,94 m/s ve 54,2 kPa
    const faded = sim.normalize(concept.data.worked.faded.given, defaults);
    expect(faded).toEqual({ drop: 1.8, crest: 3 });
    expect([show(faded, 'vSiphon'), show(faded, 'pCrestKpa')]).toEqual(['5,94 m/s', '54,2 kPa']);
    // "Derinleş": ideal sıvıda buhar cebiyle hız √(2g(10,09 − H))
    const breaks = concept.data.breaks.map((entry) => squash(entry.why)).join(' ');
    expect(breaks).toContain(`√(2g(${comma(limit, 2)} − H))`);
    expect(breaks).toContain(`${comma(limit, 2)} m'den fazla üstündeyse akış durur`);
  });

  it('metindeki her sayı modelden, suyun sabitlerinden ya da kaydırıcıların ızgarasından gelir', () => {
    const texts = [
      ...stringsIn(concept.data)
        .filter((entry) => PROSE_KEY.test(entry.at))
        .map((entry) => ({ at: entry.at, text: entry.text })),
      { at: 'body', text: bodyProse(concept.body) },
      ...stringsIn(concept.cards)
        .filter((entry) => !CARD_KEY.test(entry.at))
        .map((entry) => ({ at: `cards.${entry.at}`, text: entry.text })),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => ({ at: `${entry.id}.${item.at}`, text: item.text }))),
    ];
    const example = n({ crest: 2.5, drop: 1.5 });
    const known = new Map<string, string>([
      // Suyun ve atmosferin sabitleri (constants.ts, fluids.ts) ve sınır
      [comma(G, 2), 'g'],
      [String(rho), 'ρ'],
      [comma(P_ATM / 1000, 1), 'p_atm [kPa]'],
      [comma(pv / 1000, 1), 'p_v [kPa]'],
      [comma(pv / (rho * G), 2), 'p_v [m su]'],
      [comma(P_ATM / (rho * G), 1), '1 atm [m su]'],
      [comma(limit, 2), 'sınır'],
      [comma(limit, 1), 'sınır'],
      [String(Math.round(limit)), 'sınır (yaklaşık 10 m)'],
      ['2', 'V = √(2gh) içindeki 2'],
      ['20', 'buhar basıncının sıcaklığı (20 °C)'],
      ['60', 'keskin kenarlı deliğin debisi (yüzde 60)'],
      // Kapı (açılış ve gösteri sonu), hazır ayar, görev 2'nin onayı
      [show(defaults, 'vSiphon').replace(/ m\/s$/u, ''), 'kapı: hız'],
      [show(defaults, 'pCrest').replace(/ kPa$/u, ''), 'açılışta tepe basıncı'],
      [show(shown, 'pCrest').replace(/ kPa$/u, ''), 'gösteri sonunda tepe basıncı'],
      [show({ crest: 8.4, drop: 1 }, 'pCrest').replace(/ kPa$/u, ''), '"Sınıra yakın": tepe basıncı'],
      [String(Math.floor((rho * G * (8.5 + 0.1)) / 1000)), 'görev 2: tamamlayan durumlarda en küçük basınç düşüşü [kPa]'],
      // Quiz, çözümlü örnek ve "Sıra sende"
      ['10', 'q1: 10 m/s'],
      ['5', 'q1: 5 m/s'],
      [comma(100 / (2 * G), 1), 'q1: 10 m/s için yükseklik'],
      [comma(25 / (2 * G), 1), 'q1: 5 m/s için yükseklik'],
      ['1,25', 'q2: çıkış derinliği'],
      [comma(torricelliSpeed(1.25), 2), 'q2'],
      [comma(torricelliSpeed(3), 2), 'q2: çeldirici'],
      [comma(torricelliSpeed(4.25), 2), 'q2: çeldirici'],
      [comma(example.vSiphon, 2), 'çözümlü örnek: hız'],
      [comma(2.5 + 1.5, 1), 'çözümlü örnek: H + h'],
      [comma(example.pCrest / 1000, 1), 'çözümlü örnek: tepe basıncı'],
      [comma((rho * G * 4) / 1000, 1), 'çözümlü örnek: ρg(H + h)'],
      [comma((0.5 * rho * example.vSiphon ** 2) / 1000, 1), 'çözümlü örnek: hız yükü'],
      [comma(limit - 1.5, 2), 'çözümlü örnek: en yüksek tepe'],
      [comma((P_ATM - pv) / 1000, 1), 'çözümlü örnek: p_atm − p_v [kPa]'],
      ['3,0', '"Sıra sende": tepe'],
    ]);
    // Kaydırıcıların değerleri ve görev sınırları (hepsi ızgarada)
    const sliders = new Set([...grid('drop'), ...grid('crest')].map((value) => comma(value, Number.isInteger(value) ? 0 : 1)));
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
    for (const token of ['9,81', '101,3', '2,3', '0,24', '10,3', '10,09', '10,1', '4,43', '71,9', '13,0', '9,1', '84', '5,1', '1,3']) {
      expect(used.has(token), token).toBe(true);
    }
    for (const token of ['4,95', '7,67', '9,13', '5,42', '39,2', '62,1', '14,7', '8,59']) expect(used.has(token), token).toBe(true);
  });
});
