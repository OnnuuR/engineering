import { describe, expect, it } from 'vitest';
import { formatById } from '@/lib/sim/display';
import { G } from '@/lib/physics/constants';
import { evaluateConditions } from '@/lib/sim/conditions';
import { modelState } from '@/lib/sim/validity';
import { FLUIDS } from '@/lib/physics/fluids';
import { ARC_LENGTH, JET_THICKNESS, JET_WIDTH, irrotationalProfileDrop, solveWallJet, uniformProfileDrop } from '@/lib/physics/walljet';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, CARD_KEY, conceptOf, gridOf, incomingCards, PROSE_KEY, simOf, squash, readingCore } from '../support/page';

const EGRI = 'me.fluid-mechanics.bernoulli.normal-pressure-gradient';

describe('Eğri akım çizgileri', () => {
  const concept = conceptOf(EGRI);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults);
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
  // Izgara yalnızca sayfada kontrolü olan parametrelerde döner (iki kaydırıcı: V ve R).
  const controls = new Set<string>([...config.primary, ...config.secondary]);
  const grid = (id: string) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);
  const states = grid('v').flatMap((v) => grid('r').map((r) => sim.normalize({ v, r }, defaults)));
  type Solved = Record<'v' | 'r' | 't' | 'thinRatio' | 'turn' | 'deltaP' | 'deltaPFine' | 'waterMm' | 'force', number>;
  const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
  type Challenge = (typeof config.challenges)[number];
  const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
  const [flat, sharp] = config.challenges as [Challenge, Challenge];
  // Tablonun, tuvalin ve özetin yazdığı metin (görünümün `text.ts`i de `formatById` kullanır).
  const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
  /** Tablodaki sayı: "68 Pa" → 68 */
  const read = (params: SimParams, id: string) => Number(show(params, id).replace(/\s.*$/u, '').replace(',', '.'));
  const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
  const rho = FLUIDS.air.density;
  const close = (a: number, b: number, digits = 9) => Math.abs(a - b) < 10 ** -digits;
  /** R → ∞: düz levha. Aynı jetin düz bölümdeki farkı (kapının cevabı). */
  const flatDrop = (v: number) => solveWallJet({ speed: v, radius: 1e9 }).deltaP;
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
  const bodySentences = concept.body
    .trim()
    .split(/\n\s*\n/u)
    .flatMap((paragraph) => sentencesOf(paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}')));
  const choice = (id: string) => {
    const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
    if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
    return entry;
  };

  it('çekirdek süresi en çok 420 s ve canlı anlatımın payı (deponun okuma süresi işleviyle)', () => {
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
  });

  it('714 durum (21 hız × 34 yarıçap); hepsi ince jet sınırında, uyarısız ve her büyüklük bir sayı', () => {
    expect([grid('v').length, grid('r').length, states.length]).toEqual([21, 34, 714]);
    expect([Math.min(...grid('r')), Math.max(...grid('r')), Math.min(...grid('v')), Math.max(...grid('v'))]).toEqual([35, 200, 10, 30]);
    for (const params of states) {
      const q = n(params);
      const where = JSON.stringify(params);
      // S3: aralık t/R ≤ 5/35'te kesilir; geçersiz bölge, "≈" ve "—" yolu yok.
      expect(q.thinRatio, where).toBeLessThanOrEqual(JET_THICKNESS / 0.035 + 1e-12);
      expect(modelState(sim, q as never), where).toBe('ok');
      for (const id of ['deltaP', 'force', 'turn', 'thinRatio']) expect(show(params, id), `${where} ${id}`).toMatch(/^\d+(?:,\d+)?(?: \S+|°)?$/u);
    }
    expect(sim.validity).toBeUndefined();
  });

  /**
   * Çekirdeğin her cümlesi (açılış, canlı anlatım, kapının sorusu ve açıklamaları, gövde, formülün cümlesi ve notu,
   * "Akılda kalsın", kendi kelimelerinle, görevler) ve 714 durumun her birinde sınanan iddiası. Tabloda olmayan bir
   * cümle çekirdeğe eklenirse test düşer. `sabit` cümleler durumdan bağımsızdır (gözlem, soru, tanım, modelin sınırı).
   */
  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (params: SimParams, q: Solved) => boolean;
    const sabit: Check = () => true;
    // Akım çizgileri düzse dik yönde fark yok: her hızda R → ∞ limiti sıfır (kapının doğru cevabı).
    const straight: Check = (_p, q) => flatDrop(q.v) < 1e-6;
    const lower: Check = (_p, q) => q.deltaP > 0;
    const formula: Check = (_p, q) => close(q.deltaP, (rho * q.v ** 2 * JET_THICKNESS) / (q.r / 1000));
    const pulled: Check = (_p, q) =>
      q.force > 0 && close(q.force, 2 * rho * q.v ** 2 * JET_THICKNESS * JET_WIDTH * Math.sin(ARC_LENGTH / (q.r / 1000) / 2) * 1000);
    const demoEnd: Check = () => show({ v: 25, r: 55 }, 'deltaP') === '68 Pa';
    // ρV²t/R, iki uç hız profilinin arasında ve ikisinden de en çok %7,2 uzakta.
    const thin: Check = (_p, q) => {
      const input = { speed: q.v, radius: q.r / 1000 };
      const [low, high] = [uniformProfileDrop(input), irrotationalProfileDrop(input)];
      return q.thinRatio <= 5 / 35 + 1e-12 && low < q.deltaP && q.deltaP < high && high / q.deltaP - 1 < 0.072 && 1 - low / q.deltaP < 0.072;
    };
    // Bir adım keskin kıvrım (R − 5) farkı büyütür, bir adım geniş (R + 5) küçültür; dönme açısı da öyle.
    const monotone: Check = (_p, q) =>
      [q.r - 5, q.r + 5]
        .filter((r) => grid('r').includes(r))
        .every((r) => (r < q.r ? n({ v: q.v, r }).deltaP > q.deltaP && n({ v: q.v, r }).turn > q.turn : n({ v: q.v, r }).deltaP < q.deltaP));
    const faster: Check = (_p, q) => !grid('v').includes(q.v + 1) || n({ v: q.v + 1, r: q.r }).deltaP > q.deltaP;
    const stronger: Check = (_p, q) => !grid('r').includes(q.r - 5) || n({ v: q.v, r: q.r - 5 }).force > q.force;
    const live: (id: string, unit: string) => Check = (id, unit) => (p) => new RegExp(`^\\d+ ${unit}$`, 'u').test(show(p, id));
    const table: ReadonlyArray<[string, Check]> = [
      // Açılış: konunun kendisi. Düz akışta ne olduğunu söylemez, onu kapı sorar.
      ['Akan su ya da hava kıvrılınca, dönüşün dış yanında basınç iç yanındakinden büyük olur.', lower],
      ['Musluktan akan suyun kaşığı kendine çekmesi bundandır.', pulled],
      // Canlı anlatım
      ['Akan suya bir kaşığın sırtını değdir.', sabit],
      ['Su dümdüz inmeyi bırakır, kaşığın yuvarlak sırtını izleyip yana döner.', sabit],
      ['Aynı kıvrımı bir viraj gibi düşün.', sabit],
      ['Arabayı içeri iten bir şey olmazsa dümdüz gider; su için de böyle.', straight],
      ['Basınç, yani havanın ve suyun itmesi, dış yanda yüksek, kaşık yanında düşük.', lower],
      ['Suyu içeri bu fark iter.', lower],
      ['Kaşığın öbür yüzünü hava itiyor, su yanında ise basınç düşük.', lower],
      ['Bu yüzden askıyı çeksen bile kaşık sudan ayrılmaz.', pulled],
      ['Kâğıt şeridin üstünden üfle: hava kıvrık kâğıdı izler ve üstünde basınç düşer.', lower],
      ['Alttaki hava da kâğıdı yukarı iter.', pulled],
      ['Akış ne kadar hızlı ve dönüş ne kadar keskinse basınç farkı o kadar büyür.', (p, q) => faster(p, q) && monotone(p, q)],
      ['Formül de bunu söyler: R küçülürse itme büyür.', monotone],
      // Kapı
      ['Düz bir masa boyunca 25 m/s hızla ince bir hava akımı, yani bir jet üfleniyor.', sabit],
      ['Masadaki küçük bir delik, çevredeki durgun havaya göre nasıl bir basınç okur?', sabit],
      ['Jet hızlı, akım çizgileri ise düz: masadaki delik çevre basıncını okur.', straight],
      ['Masa 55 mm yarıçapla kıvrılıp jet onu izlerse delik 68 Pa düşük okur.', demoEnd],
      ['Akım çizgileri düz: akışa dik yönde basınç değişmez.', straight],
      ['Jet masaya paralel akar, ona bastırmaz.', straight],
      [
        'Masa 55 mm yarıçapla kıvrılıp jet onu izlerse delik 68 Pa düşük okur: masa jete doğru çekilir.',
        (p) => demoEnd(p, n({ v: 25, r: 55 })) && pulled(p, n({ v: 25, r: 55 })),
      ],
      // Gövde
      ['Eğri yolda giden her şey dönüşün merkezine doğru ivmelenir.', sabit],
      ['Bunun için onu içeri iten bir kuvvet gerekir.', sabit],
      ['Suda da havada da bu kuvveti basınç farkı verir.', lower],
      ['Dönüşün dış yanında basınç iç yanındakinden büyüktür.', lower],
      ['Simülasyonda bir hava jeti kıvrık bir levhayı izliyor.', sabit],
      ['Levhanın yüzeyinde basınç çevredekinden {deltaP} düşük.', (p, q) => lower(p, q) && live('deltaP', 'Pa')(p, q)],
      ['Öbür yüzündeki durgun hava da levhayı jete doğru itiyor: şu an {force}.', (p, q) => pulled(p, q) && live('force', 'mN')(p, q)],
      ['Dönüş keskinleştikçe ikisi de büyür.', (p, q) => monotone(p, q) && stronger(p, q)],
      // S29c: düz masa karşılaştırması kapı kilitliyken görünen gövdede yok (kapı açıklamasında, görev 1'in onayında ve kâğıt kartında).
      ['Üflenen kâğıt da böyle kalkar.', pulled],
      ['Kanat da aynı kurala dayanır.', sabit],
      ['Jetin yakınındaki yüzeyi izleme eğilimine Coanda etkisi denir.', sabit],
      ['Model bunun nedenini hesaplamaz, jetin yüzeyi izlediğini varsayar.', sabit],
      // Çekirdek formülün cümlesi ve notu
      ['Dönüşün merkezinden dışarı gittikçe basınç artar.', lower],
      ['Akış hızlandıkça ve dönüş keskinleştikçe bu artış büyür.', (p, q) => faster(p, q) && monotone(p, q)],
      ['n yönü dönüşün merkezinden dışarı bakar.', sabit],
      ['Akış zamanla değişmiyorsa, sürtünme ve ağırlık da önemsizse geçerlidir.', sabit],
      // "Akılda kalsın"
      ['Akım çizgileri kıvrılıyorsa basınç kıvrımın dışına doğru artar: ∂p/∂n = ρV²/R.', (p, q) => lower(p, q) && straight(p, q)],
      ['Bernoulli akım çizgisi boyunca, bu bağıntı ona dik yönde konuşur.', sabit],
      [
        'Eğri yüzeyi izleyen ince jette yüzey basıncı çevreden yaklaşık ρV²t/R düşüktür; yüzey jete doğru çekilir.',
        (p, q) => formula(p, q) && thin(p, q) && pulled(p, q),
      ],
      [
        'Hız iki katına çıkınca fark dört katına çıkar, yarıçap iki katına çıkınca yarıya iner.',
        (_p, q) =>
          (!grid('v').includes(q.v * 2) || close(n({ v: q.v * 2, r: q.r }).deltaP, 4 * q.deltaP)) &&
          (!grid('r').includes(q.r * 2) || close(n({ v: q.v, r: q.r * 2 }).deltaP, q.deltaP / 2)),
      ],
      ['Model jetin yüzeyi neden izlediğini ve nerede ayrıldığını hesaplamaz; izlediği sürece ne olduğunu söyler.', sabit],
      ['ρV²t/R ancak jet yarıçapa göre inceyse geçerlidir.', thin],
      // Kendi kelimelerinle: fark R ile ters orantılı, R → ∞'da sıfır.
      ['Levha düzleşince yüzeydeki fark neden sıfıra gidiyor?', (p, q) => monotone(p, q) && straight(p, q)],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler: hedefin ve kısa adın koşulu aynen anlattığı aşağıdaki görev testinde; ipuçları ve onaylar burada.
      ["Jet en az 25 m/s iken yüzeydeki farkı 25 Pa'nın altına indir.", sabit],
      ['V ≥ 25 m/s, Δp < 25 Pa', sabit],
      ['Fark yarıçapla ters orantılı: levhayı düzleştir.', (_p, q) => close(q.deltaP * q.r, n({ v: q.v, r: 100 }).deltaP * 100) && monotone(_p, q)],
      // Onay: tablo 25'in altını yazar; "neredeyse düz": R ≥ 155 mm, jet en çok 15° döner.
      [
        "Jet hızlı, ama levha neredeyse düz: fark 25 Pa'nın altında ve düzleştikçe sıfıra gider.",
        (p, q) => !holds(p, flat) || (q.v >= 25 && read(p, 'deltaP') < 25 && q.r >= 155 && q.turn < 15 && straight(p, q)),
      ],
      ['Yüzeydeki farkı en az 70 Pa yap.', sabit],
      ['Δp ≥ 70 Pa', sabit],
      ['Δp ≈ ρV²t/R: yarıçapı küçült ya da jeti hızlandır.', (p, q) => formula(p, q) && monotone(p, q) && faster(p, q)],
      [
        'Fark en az 70 Pa; levhayı jete doğru çeken net kuvvet en az 136 mN.',
        (p, q) => !holds(p, sharp) || (q.deltaP >= 70 && read(p, 'deltaP') >= 70 && q.force >= 136 && read(p, 'force') >= 136 && pulled(p, q)),
      ],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...concept.data.story!.flatMap(({ say }) => sentencesOf(say)),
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
    // S7: kapının cevabı çekirdekte tekrarlanmaz: gövde ve "Akılda kalsın" düz bölümü çevre basıncıyla anlatmaz,
    // gövdede canlı yazılan iki değer eğri bölümün farkı ve kuvvettir. S19: "ve fark sıfıra gider" gövdede yok.
    const lockedText = [bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.story!.map(({ say }) => say)].map(squash);
    for (const text of lockedText) expect(text).not.toMatch(/çevre basıncında|çevre basıncını|fark yok|aynı basınç|sıfıra gider/u);
    // S29c: anlatım ve kilitli kapının altındaki metin kapının düz masasını anmaz (cevabı sonucuyla vermez).
    for (const text of lockedText) expect(text).not.toMatch(/masa/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['deltaP', 'force']);
    // S14: nedensellik dili; "hız basıncı düşürür" ve tek başına "düşük basınç kıvırır" yazılmaz.
    for (const sentence of core) expect(sentence).not.toMatch(/hız basıncı düşürür|düşük basınç (?:jeti )?kıvırır/iu);
  });

  it('görevler mutlak hedefli; ızgarada açılıştan ve gösteri sonundan en az dört değerle, tablonun yazdığıyla aynı koşulda tamamlanır', () => {
    expect(squash(flat.goal)).toBe("Jet en az 25 m/s iken yüzeydeki farkı 25 Pa'nın altına indir.");
    // S17: tablo tam sayı yazar; 24,5'in altı "24 Pa" ya da daha azdır, "25 Pa" yazan durum görevi tamamlamaz.
    expect(flat.conditions).toEqual([
      { quantity: 'v', op: 'gte', value: 25 },
      { quantity: 'deltaP', op: 'lt', value: 24.5 },
    ]);
    expect(squash(sharp.goal)).toBe('Yüzeydeki farkı en az 70 Pa yap.');
    expect(sharp.conditions).toEqual([{ quantity: 'deltaP', op: 'gte', value: 70 }]);
    expect([defaults, shown]).toEqual([
      { v: 25, r: 100 },
      { v: 25, r: 55 },
    ]);
    const along = (start: SimParams, id: 'v' | 'r', challenge: Challenge) =>
      grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    // Görev 1, yalnızca R ile: iki başlangıçtan da on değer (R 155…200); V tek başına tamamlamaz.
    const flatRadii = [155, 160, 165, 170, 175, 180, 185, 190, 195, 200];
    expect(along(defaults, 'r', flat)).toEqual(flatRadii);
    expect(along(shown, 'r', flat)).toEqual(flatRadii);
    expect([along(defaults, 'v', flat), along(shown, 'v', flat)]).toEqual([[], []]);
    // Görev 2: açılıştan R ile dört değer; gösteri sonundan R ile dört, V ile beş değer.
    expect(along(defaults, 'r', sharp)).toEqual([35, 40, 45, 50]);
    expect(along(defaults, 'v', sharp)).toEqual([]);
    expect(along(shown, 'r', sharp)).toEqual([35, 40, 45, 50]);
    expect(along(shown, 'v', sharp)).toEqual([26, 27, 28, 29, 30]);
    // Gösteri ve açılış bir görevi tamamlamaz.
    for (const challenge of config.challenges) for (const params of [defaults, shown]) expect(holds(params, challenge)).toBe(false);
    // Izgarada görev 1'i 24 durum (V 25: 10, V 26: 7, V 27: 5, V 28: 2), görev 2'yi 48 durum tamamlar.
    const done1 = states.filter((params) => holds(params, flat));
    const perSpeed: Record<number, number> = {};
    for (const params of done1) perSpeed[Number(params.v)] = (perSpeed[Number(params.v)] ?? 0) + 1;
    expect(done1).toHaveLength(24);
    expect(perSpeed).toEqual({ 25: 10, 26: 7, 27: 5, 28: 2 });
    expect(states.filter((params) => holds(params, sharp))).toHaveLength(48);
    // Tablonun "25 Pa" yazdığı üç durum (24,58, 24,99, 24,76 Pa) görev 1'i tamamlamaz.
    const rounded = states.filter((params) => Number(params.v) >= 25 && n(params).deltaP < 25 && n(params).deltaP >= 24.5);
    expect(rounded).toEqual([
      { v: 26, r: 165 },
      { v: 27, r: 175 },
      { v: 28, r: 190 },
    ]);
    for (const params of rounded) expect([show(params, 'deltaP'), holds(params, flat)]).toEqual(['25 Pa', false]);
    // Görev 2'nin sınırında tablo "70 Pa" yazıp görevi tamamlamayan durum yok (69,5 ≤ Δp < 70).
    expect(states.filter((params) => n(params).deltaP >= 69.5 && n(params).deltaP < 70)).toEqual([]);
    // Onay 2: tamamlayan durumlarda en küçük kuvvet V 23, R 45'te 136,5 mN; tablo "136 mN" yazar.
    const weakest = states.filter((params) => holds(params, sharp)).sort((a, b) => n(a).force - n(b).force)[0]!;
    expect([weakest, show(weakest, 'force')]).toEqual([{ v: 23, r: 45 }, '136 mN']);
    // Onay cümlesinin sınırı tam bu tablo değeridir: gevşek bir alt sınır (ör. "en az 135 mN") düşer.
    expect(squash(sharp.success)).toContain(`net kuvvet en az ${show(weakest, 'force')}.`);
    // T31a: öğrenci koşulu tabloda okur: her görev ve her durumda, tablonun yazdığı yuvarlanmış değer hedefi
    // ham değerle aynı biçimde karşılar ya da karşılamaz. Hedef cümlesi "25 Pa'nın altına" der: yuvarlanmış
    // değer 25'ten küçük olmalı; görev 2'de "en az 70 Pa".
    const compare = (op: string, a: number, b: number) => (op === 'lt' ? a < b : op === 'lte' ? a <= b : op === 'gt' ? a > b : a >= b);
    const sentence: Record<string, Record<string, number>> = { duzlestir: { v: 25, deltaP: 25 }, keskinlestir: { deltaP: 70 } };
    const mismatched: string[] = [];
    for (const challenge of config.challenges) {
      for (const params of states) {
        const byTable = challenge.conditions.every(
          (condition) => 'op' in condition && compare(condition.op, read(params, condition.quantity), condition.value as number),
        );
        const bySentence = challenge.conditions.every(
          (condition) => 'op' in condition && compare(condition.op, read(params, condition.quantity), sentence[challenge.id]![condition.quantity]!),
        );
        const raw = holds(params, challenge);
        if (byTable !== raw || bySentence !== raw) mismatched.push(`${challenge.id} ${JSON.stringify(params)}: tablo ${byTable}, cümle ${bySentence}, ham ${raw}`);
      }
    }
    expect(mismatched).toEqual([]);
  });

  it('iki hazır ayar; her biri 714 durumun her birinden başlatılınca hiçbir görevi tamamlamaz', () => {
    expect(config.presets.map((preset) => [preset.id, preset.label, preset.values])).toEqual([
      ['ufleme', 'Üflenen kâğıt', { v: 10, r: 60 }],
      ['duz-hizli', 'Hızlı jet, düz levha', { v: 30, r: 200 }],
    ]);
    const completed: string[] = [];
    let checked = 0;
    for (const preset of config.presets) {
      for (const start of states) {
        const after = sim.normalize(preset.values, start);
        for (const challenge of config.challenges) {
          checked += 1;
          if (holds(after, challenge)) completed.push(`${preset.id} ${JSON.stringify(start)} ${challenge.id}`);
        }
      }
    }
    expect(completed).toEqual([]);
    expect(checked).toBe(2 * 714 * 2);
    // Açıklamaların sayıları: 10 Pa ve 20 mN; en hızlı jet (V 30) neredeyse düz levhada 27 Pa.
    expect([show({ v: 10, r: 60 }, 'deltaP'), show({ v: 10, r: 60 }, 'force'), show({ v: 30, r: 200 }, 'deltaP')]).toEqual([
      '10 Pa',
      '20 mN',
      '27 Pa',
    ]);
    expect(Math.max(...grid('v'))).toBe(30);
    // Kartın düğmesi kâğıt kartına bağlı (betiğin çalıştırdığı düğme).
    expect(concept.data.applications.filter((app) => app.preset).map((app) => [app.id, app.preset])).toEqual([['uflenen-kagit', 'ufleme']]);
  });

  it('kapının, quizin, kartların ve çözümlü örneğin sayıları modelden; quizde doğru seçenek tek başına en uzun değil', () => {
    // Kapı: düz masa boyunca 25 m/s; masa 55 mm yarıçapla kıvrılınca (gösteri sonu) 68 Pa.
    expect([show(defaults, 'deltaP'), show(shown, 'deltaP'), show(shown, 'force')]).toEqual(['38 Pa', '68 Pa', '133 mN']);
    expect(concept.data.predict.options.map((option) => [option.id, option.label, option.correct])).toEqual([
      ['dusuk', 'Düşük', false],
      ['ayni', 'Aynı', true],
      ['yuksek', 'Yüksek', false],
    ]);
    // Bağlanan kartlar düz jetin basıncını söylemez.
    for (const text of incomingCards(concept.data.canonical_id)) expect(text).not.toMatch(/atmosfer basınc|çevre(?:nin)? basınc|basınç(?:ları)? (?:aynı|eşit)/iu);
    // S18: "Düşük" seçeneğinin açıklaması deliğin okuduğunu söyler, jetin içini değil.
    const low = squash(concept.data.predict.options[0]!.feedback);
    expect(low).toContain('masadaki delik çevre basıncını okur');
    expect(low).not.toContain('jetin içi');
    // Quiz: q1 içbükey oluk (doğru "Yüksek"), q2 kaşık, q3 iki düzenekte fark (S29a: seçenekler dengeli).
    expect(choice('q1').options.find((option) => option.id === choice('q1').correct)!.label).toBe('Yüksek');
    expect(squash(choice('q1').prompt)).toContain("25 m/s'lik jet içbükey bir oluğun iç yüzünü");
    // q1'in açıklaması: içbükey yüzey ince jet farkı kadar (katsayısız ρV²t/R) yüksek okur.
    expect(squash(choice('q1').explanation)).toContain('yüzey yaklaşık ρV²t/R yüksek okur');
    // q3 (S29a) yeni bir durumda sorar: iki düzenek, ikisi de ızgarada ama hiçbiri açılış, gösteri sonu, hazır ayar ya
    // da görev hedefi değil. Test maddenin METNİNİ okur: sorudaki dört sayıdan iki fark modelden hesaplanır, doğru
    // seçenek büyük farkı veren düzeneği söyler, açıklamadaki iki sayı tablonun yazdığıdır.
    const q3 = choice('q3');
    const setup = squash(q3.prompt).match(/A: (\d+) m\/s, yarıçap (\d+) mm\. B: (\d+) m\/s, yarıçap (\d+) mm\./u);
    expect(setup, 'q3 sorusunda iki düzenek').not.toBeNull();
    // S30c: "A:" ve "B:" değerlerinden satır sonunda kopmaz (bölünemez boşluk).
    expect(q3.prompt).toMatch(/A:\u00a0\d.*B:\u00a0\d/su);
    const [vA, rA, vB, rB] = setup!.slice(1).map(Number) as [number, number, number, number];
    const [caseA, caseB] = [sim.normalize({ v: vA, r: rA }, defaults), sim.normalize({ v: vB, r: rB }, defaults)];
    expect([caseA, caseB]).toEqual([
      { v: vA, r: rA },
      { v: vB, r: rB },
    ]);
    for (const params of [caseA, caseB]) {
      expect(grid('v').includes(Number(params.v)) && grid('r').includes(Number(params.r)), JSON.stringify(params)).toBe(true);
      expect([defaults, shown, ...config.presets.map((preset) => sim.normalize(preset.values, defaults))]).not.toContainEqual(params);
      for (const challenge of config.challenges) expect(holds(params, challenge), `${JSON.stringify(params)} ${challenge.id}`).toBe(false);
    }
    // Yanılgı (velocity-causes-low-pressure): hızlı jetin farkı daha küçük; hız ve kıvrım ters yönde.
    expect(vA > vB && rA > rB).toBe(true);
    const [dpA, dpB] = [n(caseA).deltaP, n(caseB).deltaP];
    const winner = close(dpA, dpB, 6) ? 'Eşit' : dpA > dpB ? "A'da" : "B'de";
    expect(q3.options.map((option) => squash(option.label).split(':')[0])).toEqual(["A'da", "B'de", 'Eşit']);
    expect(q3.correct).toBe(q3.options.find((option) => squash(option.label).startsWith(`${winner}:`))?.id);
    expect(squash(q3.explanation ?? '')).toContain(`Fark ρV²t/R ile büyür: A'da ${show(caseA, 'deltaP')}, B'de ${show(caseB, 'deltaP')}.`);
    // S30a: açıklamanın yön cümlesi ve üç seçeneğin TAM metni modelden. Hızlı düzenek (A) zayıf kıvrımlıdır; farkı
    // küçükse "küçük", değilse "büyük". a'nın gerekçesi hız karşılaştırması, b'ninki V²/R karşılaştırması.
    const sizeWord = dpA < dpB ? 'küçük' : 'büyük';
    expect(squash(q3.explanation ?? '')).toContain(`Hızlı jet, kıvrım zayıfsa ${sizeWord} fark verir.`);
    const sharpness = (params: { v: number; r: number }) => params.v ** 2 / (params.r / 1000);
    const ratioWord = sharpness({ v: vB, r: rB }) > sharpness({ v: vA, r: rA }) ? 'daha büyük' : 'daha küçük';
    const speedWord = vA > vB ? 'daha hızlı' : 'daha yavaş';
    expect(q3.options.map((option) => squash(option.label))).toEqual([
      `A'da: jet ${speedWord} akıyor`,
      `B'de: V²/R oranı ${ratioWord}`,
      'Eşit: hız farkı kıvrımı dengeler',
    ]);
    // Kapının düz masasını anmaz ("düzenek" sözcüğü düz yüzey değildir).
    expect(squash(q3.prompt)).not.toMatch(/düz(?!enek)|masa/u);
    // S29b: q1, s1 ve f1'deki yön modelden: yüzeydeki (iç yandaki) basınç çevreden (dış kenardan) düşükse basınç
    // kıvrımın dışına doğru artar; dış yandaki oluk o zaman yüksek okur.
    const outward = states.every((params) => n(params).deltaP > 0);
    const [rises, falls, level] = outward ? ['dışına', 'içine', 'yüksek'] : ['içine', 'dışına', 'düşük'];
    const q1Text = squash(choice('q1').explanation ?? '');
    expect(q1Text).toContain(`Basınç kıvrımın ${rises} doğru artar ve oluk dış yandadır`);
    expect(q1Text).toContain(`yüzey yaklaşık ρV²t/R ${level} okur`);
    expect(q1Text).not.toContain(`kıvrımın ${falls} doğru artar`);
    expect(choice('q1').options.find((option) => option.id === choice('q1').correct)!.label.toLocaleLowerCase('tr')).toBe(level);
    const s1 = squash(concept.cards.sticky.find((entry) => entry.id === 's1')!.text);
    expect(s1).toContain(`basınç kıvrımın ${rises} doğru artar: ∂p/∂n = ρV²/R.`);
    const f1 = concept.cards.flashcards.find((card) => card.id === 'f1')!;
    expect(squash(f1.front)).toContain('basınç hangi yöne doğru artar?');
    expect(squash(f1.back)).toMatch(new RegExp(`^Kıvrımın ${rises} doğru: .*Kıvrımın ${falls} doğru basınç düşer\\.$`, 'u'));
    expect(new Set(concept.cards.quiz.map((item) => item.misconception?.id))).toEqual(
      new Set(concept.data.misconceptions.map((entry) => entry.id)),
    );
    // T31d: doğru seçenek tek başına en uzun değil; quizin cevabı çekirdekte aynen yazmaz; kapı tekrar edilmez.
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
    // Kilitli kapının altında açık duran "Derinleş" özetinin ilk yanılgısı kapının bir çeldiricisinin değildir.
    const gateMisconceptions = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gateMisconceptions).toEqual(['free-jet-low-pressure', 'jet-presses-surface']);
    expect(gateMisconceptions).not.toContain(concept.data.misconceptions[0]!.id);
    // "Yaygın yanılgılar" kapı kilitliyken de açılabilir: "Jet yüzeye bastırır" kartı kapının düz masasını
    // (düz yüzeyde basıncın çevre basıncı olduğunu) yazmaz; kart dışbükey ve içbükey yüzeyi anlatır.
    const presses = concept.misconceptions.find((entry) => entry.id === 'jet-presses-surface')!;
    for (const item of stringsIn(presses.data)) expect(squash(item.text), item.at).not.toMatch(/düz|çevre basıncı|aynı/iu);
    // S29e/S30b: kart kapının "Yüksek" seçeneğine bağlıdır ve o seçeneği yanıtlar (cevabı, "aynı"yı yazmadan): yüzeye
    // paralel akan jet yüzeye çarpmaz; hızlı akması tek başına yüzeyi itmez (içbükey yüzeyin itildiğini kart söyler).
    expect(concept.data.predict.options.filter((option) => option.misconception?.id === presses.id).map((option) => option.label)).toEqual(['Yüksek']);
    expect(sentencesOf(presses.data.whyWrong)[0]).toBe('Yüzey boyunca ona paralel akan jet yüzeye çarpmaz; hızlı akması tek başına yüzeyi itmez.');
    // Çözümlü örnek: V 20 m/s, R 40 mm: 60 Pa ve 6,1 mm su; t/R = 0,125'te iki uç hız profili en çok %6,3 ayrılır (S21).
    const worked = [concept.data.worked.intro, ...concept.data.worked.steps.map((step) => step.text ?? '')].map(squash).join(' ');
    const example = { v: 20, r: 40 };
    expect([show(example, 'deltaP'), show(example, 'waterMm')]).toEqual(['60 Pa', '6,1 mm']);
    const deviation = (r: number) => {
      const input = { speed: 20, radius: r };
      const thinDrop = solveWallJet(input).deltaP;
      return [uniformProfileDrop(input) / thinDrop - 1, irrotationalProfileDrop(input) / thinDrop - 1] as const;
    };
    const percent = (x: number) => comma(Math.abs(x) * 100, 1);
    const [low40, high40] = deviation(0.04);
    expect(percent(Math.max(Math.abs(low40), Math.abs(high40)))).toBe('6,3');
    for (const text of [
      'iki uç hız profili bu değerde ρV²t/R\'den en çok yüzde 6,3 ayrılır',
      `1,2 kg/m³ × (20 m/s)² × 0,005 m / 0,040 m = ${show(example, 'deltaP')}`,
      `60 Pa / (1000 kg/m³ × 9,81 m/s²) = ${comma(n(example).waterMm / 1000, 4)} m ≈ ${show(example, 'waterMm')}`,
    ]) {
      expect(worked).toContain(text);
    }
    expect(worked).not.toContain('kesin model');
    // "Sıra sende": V 30, R 50: 1,2 × 900 × 5/50 = 108 Pa; θ = 40/50 = 0,8 rad, 2 × 0,27 N × sin 0,4 = 210 mN. Kıvrım
    // keskindir: farkı yüzeyin alanıyla çarpan yol (108 Pa × 40 mm × 50 mm = 216 mN) payın dışında kalır.
    const faded = sim.normalize(concept.data.worked.faded.given, defaults);
    expect(faded).toEqual({ v: 30, r: 50 });
    expect(squash(concept.data.worked.faded.prompt)).toContain('5 mm kalınlığında ve 50 mm genişliğinde, hızı 30 m/s. Jet, 40 mm uzunluğunda ve yarıçapı 50 mm olan eğri bir levhayı');
    expect([show(faded, 'deltaPFine'), show(faded, 'force')]).toEqual(['108,0 Pa', '210 mN']);
    expect(n(faded).force).toBeCloseTo(2 * 0.27 * Math.sin(0.4) * 1000, 9);
    // "Nerede bozulur?": en keskin kıvrımda t/R = 0,14; iki profil %6,5 aşağı, %7,1 yukarı.
    const [low35, high35] = deviation(0.035);
    expect([show({ v: 25, r: 35 }, 'thinRatio'), percent(low35), percent(high35)]).toEqual(['0,14', '6,5', '7,1']);
    const breaks = concept.data.breaks.map((entry) => squash(entry.why)).join(' ');
    expect(breaks).toContain("(R = 35 mm, t/R = 0,14) ikisi ρV²t/R'den yüzde 6,5 aşağı ve yüzde 7,1 yukarı ayrılır");
    // Kâğıt kartı (S21): 80 g/m² kâğıt metrekarede 0,785 N: 1 Pa'lık fark yeter.
    expect(comma(0.08 * G, 1)).toBe('0,8');
    expect(0.08 * G).toBeLessThan(1);
    const paper = squash(concept.data.applications.find((app) => app.id === 'uflenen-kagit')!.description);
    expect(paper).toContain("80 g/m²'lik kâğıdın ağırlığı metrekarede yaklaşık 0,8 N: 1 Pa'lık bir fark bile yeter.");
    expect(paper).not.toContain('birkaç pascal');
    // Kart f3: V ve R iki katına: fark iki katına (V² dört, 1/R yarı). Kartın cevabı modelden hesaplanan
    // oranların sözcüğüyle yazılır: oranı yanlış söyleyen bir kart burada düşer.
    const times: Record<number, string> = { 0.5: 'yarıya', 2: 'iki katına', 4: 'dört katına' };
    const base = { v: 15, r: 35 };
    const ratio = n({ v: 2 * base.v, r: 2 * base.r }).deltaP / n(base).deltaP;
    const vSquared = n({ v: 2 * base.v, r: base.r }).deltaP / n(base).deltaP;
    const inverseR = n({ v: base.v, r: 2 * base.r }).deltaP / n(base).deltaP;
    const word = (x: number) => times[Math.round(x * 1e9) / 1e9] ?? `oran ${x}`;
    const f3 = concept.cards.flashcards.find((card) => card.id === 'f3')!;
    expect(squash(f3.front)).toBe('Jetin hızı da yüzeyin yarıçapı da iki katına çıkarsa yüzeydeki fark ne olur?');
    const f3Sentence = `${word(ratio)} çıkar: V² ${word(vSquared)}, 1/R ${word(inverseR)}.`;
    expect(squash(f3.back)).toBe(f3Sentence.charAt(0).toLocaleUpperCase('tr') + f3Sentence.slice(1));
    // S22: kaynak listesi planın adlarıyla; Babinsky (2003) cilt ve sayfasız.
    expect(concept.data.sources.map((source) => source.title)).toContain('Babinsky, H. (2003). How do wings work?');
  });

  it('"Coanda" yalnızca başlıkta ve jetin yüzeyi izleme eğiliminin adı olarak geçer, basınç farkının adı olarak değil (S4)', () => {
    expect(concept.data.title).toBe('Eğri Akım Çizgileri ve Coanda Etkisi');
    expect(concept.data.seo_title).toBe('Akım Çizgisine Dik Basınç Gradyanı: Eğri Yüzeyi İzleyen Jet');
    expect(concept.url).toBe('/makine/akiskanlar-mekanigi/bernoulli/egri-akim-cizgileri/');
    const texts = [
      ...stringsIn(concept.data)
        .filter((entry) => PROSE_KEY.test(entry.at) && entry.at !== 'title')
        .map((entry) => entry.text),
      bodyProse(concept.body),
      ...stringsIn(concept.cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => item.text)),
    ];
    const sentences = texts.flatMap(sentencesOf).filter((sentence) => /Coanda/u.test(sentence));
    expect(sentences).toEqual([
      // Gövde; "Nerede bozulur?" ve kaşık kartı ("Derinleş")
      'Jetin yakınındaki yüzeyi izleme eğilimine Coanda etkisi denir.',
      'Jetin yakın bir yüzeyi izleme eğilimine Coanda etkisi denir; jetin çevre havasını sürüklemesi ve sürtünmeyle ilgilidir ve bu model onu hesaplamaz.',
      'Suyun kaşığa neden yapıştığında ıslatma ve yüzey gerilimi başroldedir (çaydanlık etkisi); buna Coanda etkisi demek tartışmalıdır.',
    ].sort((a, b) => texts.join(' ').indexOf(a) - texts.join(' ').indexOf(b)));
    for (const sentence of sentences) expect(sentence).not.toMatch(/basınç/u);
  });

  it('metindeki her sayı modelden, havanın ve suyun sabitlerinden ya da kaydırıcıların ızgarasından gelir', () => {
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
    const example = n({ v: 20, r: 40 });
    const known = new Map<string, string>([
      // Sabitler (fluids.ts, constants.ts, walljet.ts)
      [comma(rho, 1), 'ρ_hava'],
      [String(FLUIDS.water.density), 'ρ_su'],
      [comma(G, 2), 'g'],
      [String(JET_THICKNESS * 1000), 't [mm]'],
      [comma(JET_THICKNESS, 3), 't [m]'],
      [String(JET_WIDTH * 1000), 'b [mm]'],
      [String(ARC_LENGTH * 1000), 'L [mm]'],
      ['2', 'F = 2ρV²tb·sin(θ/2) içindeki 2'],
      ['1', 'ln(1 + t/R) ve (1 + t/R)² − 1 içindeki 1; "1 Pa\'lık bir fark"'],
      // Kapı, gösteri sonu, hazır ayarlar, görevler
      [show(shown, 'deltaP').replace(/ Pa$/u, ''), 'kapı: gösteri sonunda fark'],
      [show({ v: 30, r: 200 }, 'deltaP').replace(/ Pa$/u, ''), '"Hızlı jet, düz levha": fark'],
      [show({ v: 10, r: 60 }, 'force').replace(/ mN$/u, ''), '"Üflenen kâğıt": kuvvet'],
      ['136', 'görev 2: tamamlayan durumlarda en küçük kuvvet (136,5 mN), tablonun yazdığı tam sayı'],
      // q3: A (30 m/s, 150 mm) ve B (20 m/s, 50 mm) düzeneklerinin farkı
      [show({ v: 30, r: 150 }, 'deltaP').replace(/ Pa$/u, ''), 'q3: A düzeneğinde fark'],
      [show({ v: 20, r: 50 }, 'deltaP').replace(/ Pa$/u, ''), 'q3: B düzeneğinde fark'],
      // Çözümlü örnek ve "Nerede bozulur?"
      [comma(JET_THICKNESS / 0.04, 3), 'çözümlü örnek: t/R'],
      [comma(0.04, 3), 'çözümlü örnek: R [m]'],
      [comma(example.waterMm / 1000, 4), 'çözümlü örnek: su sütunu [m]'],
      [comma(example.waterMm, 1), 'çözümlü örnek: su sütunu [mm]'],
      ['6,3', 'çözümlü örnek: iki profilin en büyük sapması (%)'],
      [show({ v: 25, r: 35 }, 'thinRatio'), 'en keskin kıvrımda t/R'],
      ['6,5', 'R 35 mm: düzgün profil (%)'],
      ['7,1', 'R 35 mm: dönmesiz profil (%)'],
      // Kâğıt kartı
      ['80', 'kâğıdın yüzey kütlesi [g/m²]'],
      [comma(0.08 * G, 1), 'kâğıdın metrekaredeki ağırlığı [N]'],
      // Kaynak listesi
      ['2003', 'Babinsky, H. (2003)'],
    ]);
    // Kaydırıcıların değerleri (V 10…30, R 35…200) ve görev sınırları (25 m/s, 25 Pa, 70 Pa; hepsi ızgarada).
    const sliders = new Set([...grid('v'), ...grid('r')].map((value) => String(value)));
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
    for (const token of ['1,2', '1000', '9,81', '68', '27', '20', '136', '36', '48', '0,125', '0,0061', '6,1', '6,3', '0,14', '6,5', '7,1', '0,8']) {
      expect(used.has(token), token).toBe(true);
    }
    // Sayı ile birim arasında dar bölünemez boşluk (U+202F): kapıda, hazır ayarda, görevde ve gövdenin metninde.
    for (const text of [
      concept.data.predict.options[0]!.feedback,
      config.presets[0]!.description ?? '',
      flat.goal,
      sharp.success,
      concept.data.applications[0]!.description,
    ]) {
      expect(text).toMatch(/\d\u202f(?:Pa|mN|m\/s|mm|N)(?!\p{L})/u);
      expect(text).not.toMatch(/\d (?:Pa|mN|m\/s|mm|N)(?!\p{L})/u);
    }
  });
});
