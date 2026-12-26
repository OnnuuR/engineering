import { describe, expect, it } from 'vitest';
import { BUDGET } from '@/lib/content/reading-time';
import { liftCoefficient as attachedLift, upperSurfaceSpeeds } from '@/lib/physics/airfoil';
import type { StallParams } from '@/lib/sim/stall.sim';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, comma, conceptOf, gridOf, readingCore, simOf, squash } from '../support/page';

const PERDOVITES = 'me.fluid-mechanics.external-flow.stall';

/**
 * Perdövites ve Kritik Hücum Açısı sayfasına özgü iddialar: canlı anlatım, kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz,
 * kartlar, formüller ve çözümlü örnek, ulaşılabilen bütün durumların modeline ve elle hesaba karşı.
 */
describe('Perdövites ve kritik hücum açısı', () => {
  const concept = conceptOf(PERDOVITES);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults) as unknown as StallParams;
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as StallParams;
  type Solved = Record<'alpha' | 'v' | 'lift' | 'weight' | 'cl' | 'xa' | 'tufts' | 'carry' | 'stallSpeed' | 'q', number> & { stalled: boolean };
  const solve = (p: StallParams | SimParams) => sim.solve({ ...p }) as unknown as Solved;
  const angles = gridOf(sim.range('alpha', {}));
  const speeds = gridOf(sim.range('v', {}));
  const states: StallParams[] = angles.flatMap((alpha) => speeds.map((v) => ({ alpha, v })));
  type Challenge = (typeof config.challenges)[number];
  const holds = (p: StallParams | SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });
  const [slowFlight, fastStall] = config.challenges as [Challenge, Challenge];
  const near = (a: number, b: number, slack = 1e-6) => a === b || Math.abs(a - b) <= slack;

  /** Ürünün fiziğinden bağımsız ikinci yol: bağıntılar burada elle yazılır (ρ = 1,2 kg/m³, c = 1 m, W′ = 1000 N/m). */
  const point = (alpha: number) => (alpha <= 15 ? 1 - 0.3 * Math.exp((alpha - 15) / 3) : 0.04 + 0.66 * Math.exp((15 - alpha) / 2.3));
  const factor = (alpha: number) => ((1 + Math.sqrt(point(alpha))) / 2) ** 2;
  const coefficient = (alpha: number) => ((2 * Math.PI * Math.PI * alpha) / 180) * factor(alpha);
  const pressure = (v: number) => 0.5 * 1.2 * v ** 2;
  const lift = (alpha: number, v: number) => pressure(v) * coefficient(alpha);
  const raised = (alpha: number) => [5, 15, 25, 35, 45, 55, 65, 75, 85, 95].filter((x) => x / 100 > point(alpha)).length;
  const STALL_SPEED = Math.sqrt(2000 / (1.2 * coefficient(15)));
  const whole = (value: number) => value.toFixed(0);

  const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+/u).filter(Boolean);
  const story = concept.data.story!.map(({ say }) => say);
  /** Çekirdek formülün günlük cümlesi ve notu */
  const formulaTexts = concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => [entry.says ?? '', entry.note ?? '']);
  const paragraphs = concept.body.trim().split(/\n\s*\n/u).map((entry) => entry.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

  it('çekirdek süresi, canlı anlatım dışında en çok 420 s; kapının tek doğru seçeneği modelden: 18°\'den 12°\'ye inince taşıma artar', () => {
    expect(concept.time.core.seconds - readingCore(concept)).toBeLessThanOrEqual(BUDGET.story);
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
    expect([defaults, shown]).toEqual([{ alpha: 18, v: 38 }, { alpha: 12, v: 38 }]);
    const { options, prompt } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, label])).toEqual([['azalir', 'Azalır'], ['artar', 'Artar'], ['degismez', 'Değişmez']]);
    const [before, after] = [lift(defaults.alpha, defaults.v), lift(shown.alpha, shown.v)];
    const right = near(before, after, 0.02 * before) ? 'degismez' : after > before ? 'artar' : 'azalir';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    expect(squash(prompt)).toBe(`Uçak ${defaults.v} m/s ile gidiyor, kanadı gelen havaya göre ${defaults.alpha}° kalkık. Üstteki havanın çoğu kopmuş, taşıma ağırlığa yetmiyor. Hız aynı kalırken pilot burnu ${shown.alpha}°'ye indirirse taşıma ne olur?`);
    // Sorunun verisi: akışın yarıdan çoğu kopmuş, taşıma ağırlıktan küçük.
    expect([point(18) < 0.5, before < 1000, after > 1000]).toEqual([true, true, true]);
    for (const option of options) expect(squash(option.feedback), option.id).toContain(`${whole(before)} N/m'den ${whole(after)} N/m'ye çıkar`);
    expect([solve(defaults).lift, solve(shown).lift]).toEqual([expect.closeTo(before, 6), expect.closeTo(after, 6)]);
  });

  it('kilitli kapının altındaki metin cevabı yinelemez; onu yalnızca canlı anlatım gösterir', () => {
    // Kapı anlatımdan sonra gelir ve izleneni hatırlatır: kurtarmayı 6. adım gösterir, kapı onu sayılarla sorar. Öbür
    // kilitli cümlelerin hiçbiri açının küçülmesini, burnun indirilmesini ya da kapının iki açısını anmaz.
    expect(story.map((say) => /indir/u.test(say))).toEqual([false, false, false, false, false, true, false]);
    expect(story.join(' ')).not.toMatch(/921|1076|12°|18°|12 derece|18 derece/u);
    const locked = [
      concept.data.hook, bodyProse(concept.body), concept.cards.selfExplainPrompt,
      ...formulaTexts, ...concept.cards.sticky.map((entry) => entry.text),
    ].join(' ');
    expect(locked).not.toMatch(/indir|küçül|azal|geri yapış|921|1076|12°|18°/u);
    // Kilitliyken canlı değerler gösteri sonunu gösterir: taşıma, katsayı ve ayrılma noktası aralarında yoktur.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['alpha', 'q']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['more-nose-more-lift']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    const card = concept.misconceptions.find(({ id }) => id === 'more-nose-more-lift')!.data;
    expect(`${squash(card.whyWrong)} ${squash(card.correct)}`).not.toMatch(/indir|küçül|921|1076|12°|18°/u);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, p: StallParams) => boolean;
    const sabit: Check = () => true;
    const gate: Check = () => near(lift(18, 38), 921, 0.5) && near(lift(12, 38), 1076, 0.5) && point(12) > point(18);
    const rises: Check = (q, p) => p.alpha > 15 || (near(q.cl, coefficient(p.alpha)) && (p.alpha === 0 || solve({ ...p, alpha: p.alpha - 1 }).lift < q.lift));
    const walks: Check = (q, p) => near(q.xa, point(p.alpha)) && (p.alpha === 0 || solve({ ...p, alpha: p.alpha - 1 }).xa > q.xa);
    // İplikler: noktanın önündekiler yatık, ardındakiler ayaktadır.
    const tufts: Check = (q, p) => q.tufts === raised(p.alpha);
    const loses: Check = (_q, p) => factor(p.alpha) < 1;
    const peak: Check = (q, p) => (p.alpha === 15 ? near(q.cl, coefficient(15)) : q.cl < coefficient(15));
    const falls: Check = (q, p) => q.stalled === p.alpha > 15 && (p.alpha <= 15 || (q.lift < solve({ ...p, alpha: p.alpha - 1 }).lift && q.cl < coefficient(15)));
    const scales: Check = (q, p) => near(q.q, pressure(p.v)) && near(q.lift / q.q, coefficient(p.alpha)) && (p.alpha === 0 || p.v === 30 || solve({ ...p, v: p.v - 1 }).lift < q.lift);
    const speedless: Check = (q, p) => near(q.xa, solve({ ...p, v: 30 }).xa) && q.stalled === solve({ ...p, v: 30 }).stalled;
    // Yavaşladıkça ağırlığı taşıyan açı büyür (kritik açıya dek): taşıyan hız açıyla küçülür.
    const slower: Check = (q, p) => p.alpha === 0 || p.alpha > 15 || q.carry < solve({ ...p, alpha: p.alpha - 1 }).carry;
    const limit: Check = (q, p) => near(q.stallSpeed, STALL_SPEED) && q.carry >= q.stallSpeed - 1e-9 && (q.lift < 1000 || p.v >= STALL_SPEED) && comma(STALL_SPEED, 1) === '34,7';
    /** Bu yükü (ağırlığın katı) herhangi bir açıyla taşıyan en küçük hız, ikiye bölmeyle */
    const slowest = (load: number) => {
      let [low, high] = [10, 200];
      for (let i = 0; i < 50; i++) {
        const v = (low + high) / 2;
        if (angles.some((alpha) => lift(alpha, v) >= 1000 * load)) high = v;
        else low = v;
      }
      return high;
    };
    const [one, more, two] = [slowest(1), slowest(1.3), slowest(1 / Math.cos(Math.PI / 3))];
    const loaded: Check = () => near(one, STALL_SPEED) && more > one && two > more;
    const turn: Check = () => comma(1 / Math.cos(Math.PI / 3), 6) === '2,000000' && comma(two / one, 2) === '1,41';
    /** Üst yüzdeki basınç: hız en büyükken en düşüktür. Kanat sayfasının ideal akışı; 10°'ye dek yapışık akış */
    const profile = (alpha: number) => {
      const speed = upperSurfaceSpeeds('symmetric', alpha).filter(({ x }) => x > 0.001);
      const top = speed.reduce((best, entry) => (entry.speed > best.speed ? entry : best));
      const after = speed.filter(({ x }) => x > top.x);
      return { at: top.x, steep: (top.speed ** 2 - after.at(-1)!.speed ** 2) / (after.at(-1)!.x - top.x), falling: after.every(({ speed: s }, i) => i === 0 || s <= after[i - 1]!.speed + 1e-9) };
    };
    const profiles = Array.from({ length: 11 }, (_, alpha) => profile(alpha));
    const slope: Check = () => profiles.every(({ at, falling }) => at < 0.2 && falling);
    const steeper: Check = (q, p) => walks(q, p) && profiles.slice(1).every(({ steep }, i) => steep > profiles[i]!.steep);
    const done1 = (check: Check): Check => (q, p) => !holds(p, slowFlight) || check(q, p);
    const done2 = (check: Check): Check => (q, p) => !holds(p, fastStall) || check(q, p);

    const table: ReadonlyArray<[string, Check]> = [
      ['Uçak burnunu fazla kaldırırsa hava kanadın üstünden kopar, kanat uçağı taşıyamaz olur.', (q, p) => falls(q, p) && walks(q, p)],
      ['Buna perdövites denir.', sabit],
      // Canlı anlatım: adımların açısı ve hızı `src/components/story/scenes/perdovites.svelte` içindedir.
      ['Küçük bir uçak düz uçuyor.', () => near(lift(6, 50), 1000, 25)],
      ['Hava, kanadın üstünü de altını da izleyerek akıyor.', () => point(6) > 0.98],
      ['Pilot burnu kaldırıyor: kanadın gelen havayla açısı, yani hücum açısı büyüyor.', sabit],
      ['Havanın yukarı itmesi, yani taşıma da artıyor.', (q, p) => rises(q, p) && lift(13, 44) > lift(6, 50)],
      ['Açı sınırı geçince hava kanadın üstünü izleyemiyor, kopuyor.', (q, p) => walks(q, p) && point(18) < 0.5],
      ['Geride dönüp duran girdaplar kalıyor.', sabit],
      ['Taşıma düşüyor, ağırlığa yetmiyor ve uçak alçalıyor: bu perdövitestir.', () => lift(18, 36) < 1000 && lift(13, 44) > 1000],
      ['Motor durmadı, hava koptu.', sabit],
      ['Hızlanmak havayı geri yapıştırmaz.', speedless],
      ['Sınırı hız değil, açı koyar: bu kanatta 15 derece.', (q, p) => speedless(q, p) && peak(q, p)],
      ['Çözüm burnu indirmek.', gate],
      ['Açı küçülünce hava kanada yeniden yapışıyor, taşıma geri geliyor.', () => point(10) > 0.9 && lift(10, 44) > 1000],
      ['Formül bunu söyler: taşıma; açının payı, hızın payı ve kanat eninin çarpımıdır.', scales],
      ['Açının payı 15 dereceden sonra düşer.', (q, p) => peak(q, p) && falls(q, p)],
      // Kapı
      ['Uçak 38 m/s ile gidiyor, kanadı gelen havaya göre 18° kalkık.', sabit],
      ['Üstteki havanın çoğu kopmuş, taşıma ağırlığa yetmiyor.', () => point(18) < 0.5 && lift(18, 38) < 1000],
      ["Hız aynı kalırken pilot burnu 12°'ye indirirse taşıma ne olur?", sabit],
      // Kanat sayfasının ideal kanadında akış hiç kopmaz.
      ['Akış yapışık olsaydı azalırdı.', () => attachedLift('symmetric', 12) < attachedLift('symmetric', 18)],
      ["Burada küçülen açı akışı yüzeye geri yapıştırır: taşıma 921 N/m'den 1076 N/m'ye çıkar.", gate],
      ["Küçülen açı akışı yüzeye geri yapıştırır: taşıma 921 N/m'den 1076 N/m'ye çıkar, ağırlığı yeniden taşır.", (q, p) => gate(q, p) && lift(12, 38) > 1000],
      ["Hız aynı, akış değil: küçülen açı onu yüzeye geri yapıştırır, taşıma 921 N/m'den 1076 N/m'ye çıkar.", gate],
      // "Ne oluyor?"
      ['Kanadın gelen havayla yaptığı açıya hücum açısı denir ($\\alpha$, şu an {alpha}).', (q, p) => q.alpha === p.alpha],
      ['Arabanın camından uzattığın elini eğmek gibi: açı büyüdükçe taşıma artar.', rises],
      ['Ama kanadın üstünde hava, arkaya doğru artan bir basınca karşı ilerler; yokuş tırmanır gibi.', slope],
      ['Açı büyüdükçe yokuş dikleşir, hava buruna daha yakın bir yerde kopar.', steeper],
      ['Simülasyondaki yün iplikler yapışık havada yatar, kopuk havada çırpınır.', tufts],
      ['Aynı hızda en büyük taşıma kritik hücum açısındadır (bu kanatta 15°).', (q, p) => peak(q, p) && lift(p.alpha, p.v) <= lift(15, p.v)],
      ['Ötesinde taşıma düşer: perdövites, öbür adıyla tutunma kaybı.', falls],
      ['Adı Fransızca "hız kaybı"ndan gelir, oysa sınırı hız değil açı koyar.', speedless],
      ['Hız yalnızca itmenin gücünü belirler: $\\tfrac{1}{2}\\rho V^2$ şu an {q}.', scales],
      ['Yavaşlayan uçak, ağırlığını taşımak için burnunu kaldırır.', slower],
      ['Sınıra vardığı hıza perdövites hızı denir (Pitot sayfasındaki tutunma hızı); burada 34,7 m/s.', limit],
      ['Dönüşte kanat daha çok taşır, sınıra daha hızlıyken varır.', loaded],
      // Formülün cümlesi ve notu
      ['Taşıma; açının payı, havanın hızından gelen basınç ve kanat eninin çarpımıdır.', scales],
      ['Alttaki formül, uçağın düz uçabildiği en düşük hızı verir.', limit],
      ['L′ ve W′, kanadın bir metrelik dilimine düşen taşıma ve ağırlıktır.', sabit],
      ['c, kanadın önden arkaya enidir (veter).', sabit],
      ['Perdövites hızı V_s düz uçuşta geçerlidir; yük artarsa o da artar.', (q, p) => limit(q, p) && loaded(q, p)],
      // "Akılda kalsın"
      ['Hücum açısı büyüdükçe ayrılma noktası firar kenarından buruna yürür.', walks],
      ['Hız aynıyken taşıma kritik açıda en büyüktür, ötesinde düşer: perdövites.', (q, p) => peak(q, p) && falls(q, p)],
      ['Perdövitesi hız değil açı başlatır: kritik açıyı aşan kanat hızlıyken de perdövitese girer.', (q, p) => speedless(q, p) && falls(q, p)],
      ['Perdövites hızı, taşınan yükün kareköküyle büyür: 60° yatışlı düzgün dönüşte yük iki katına, hız 1,41 katına çıkar.', turn],
      ['Hızlı uçan bir uçak nasıl perdövitese girebilir?', falls],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler
      ['Ağırlığı en çok 36 m/s hızla taşı: taşıma en az 1000 N/m olsun.', done1((_q, p) => p.v <= 36 && lift(p.alpha, p.v) >= 1000)],
      ["≤ 36 m/s'de ağırlığı taşı", done1((_q, p) => p.v <= 36 && lift(p.alpha, p.v) >= 1000)],
      ['Hız düştükçe taşıma oku kısalır.', scales],
      ['Onu en uzun yapan açıyı katsayı eğrisinden oku.', (_q, p) => angles.every((alpha) => lift(alpha, p.v) <= lift(15, p.v))],
      ['Kritik açıya yaklaştın.', done1((_q, p) => Math.abs(p.alpha - 15) <= 2)],
      ["34 m/s'de bu ağırlığı hiçbir açı taşımaz; sınır perdövites hızıdır: 34,7 m/s.", (q, p) => limit(q, p) && angles.every((alpha) => lift(alpha, 34) < 1000)],
      ['En az 45 m/s hızda kanadı perdövitese sok.', done2((_q, p) => p.v >= 45 && p.alpha > 15)],
      ["≥ 45 m/s'de perdövites", done2((_q, p) => p.v >= 45 && p.alpha > 15)],
      ['Hız kaydırıcısı ayrılma noktasını oynatıyor mu?', speedless],
      ['Oynatan kontrolü bul.', walks],
      ['Taşıma ağırlıktan büyük kaldı, ama akış koptu ve taşıma katsayısı düştü.', done2((q, p) => lift(p.alpha, p.v) > 1000 && q.xa < 0.5 && q.cl < coefficient(15))],
      ['Kanadı perdövitese hız değil, açı soktu.', done2(speedless)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...story.flatMap(sentencesOf), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...paragraphs.flatMap(sentencesOf),
      ...formulaTexts.flatMap(sentencesOf),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(states).toHaveLength(21 * 21);
    const wrong = states.flatMap((p) => {
      const q = solve(p);
      return table.filter(([, check]) => check !== sabit && !check(q, p)).map(([sentence]) => `${sentence} ${JSON.stringify(p)}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
    // Hız nedeni diye yazılmaz; taşımayı hız değil açı düşürür.
    expect(core.join(' ')).not.toMatch(/hız(?:ı)? (?:azal|düş)\p{L}* için perdövites|yavaşladığı için/u);
  });

  it('görevler: çözümler sayıldı, koşul tabloyla aynı; açılış, gösteri sonu ve hazır ayarlar tamamlamaz', () => {
    const printed = (p: StallParams) => Number(formatById(sim, sim.solve({ ...p }), 'lift').replace(/[^\d]/gu, ''));
    expect(states.filter((p) => holds(p, slowFlight) !== (printed(p) >= 1000 && p.v <= 36) || holds(p, fastStall) !== (p.alpha > 15 && p.v >= 45))).toEqual([]);
    const done = (challenge: Challenge) => states.filter((p) => holds(p, challenge)).map(({ alpha, v }) => `${alpha}/${v}`);
    expect(done(slowFlight)).toEqual(['13/36', '14/35', '14/36', '15/35', '15/36']);
    expect(done(fastStall)).toEqual([16, 17, 18, 19, 20].flatMap((alpha) => [45, 46, 47, 48, 49, 50].map((v) => `${alpha}/${v}`)));
    // Gösteri sonundan ikisi de iki kontrolü birden ister.
    for (const challenge of config.challenges)
      for (const patch of [{}, ...angles.map((alpha) => ({ alpha })), ...speeds.map((v) => ({ v }))]) expect(holds(sim.normalize(patch, { ...shown }), challenge), JSON.stringify(patch)).toBe(false);
    const loaded = states.flatMap((start) => config.presets.flatMap((preset) => config.challenges.filter((challenge) => holds(sim.normalize(preset.values, { ...start }), challenge)).map(() => `${preset.id} ${JSON.stringify(start)}`)));
    expect(loaded).toEqual([]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['yavas-ucus', 'donus'], ['hizli-perdovites', 'dalis']]);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar elle hesaptan', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['hizli', 'Hızlı uçuş, küçük açı', { alpha: 7, v: 50 }],
      ['kritik', 'Kritik açı', { alpha: 15, v: 38 }],
      ['perdovites', 'Perdövites', { alpha: 18, v: 38 }],
    ]);
    const said = config.presets.map((preset) => squash(preset.description!));
    expect(raised(7)).toBe(0);
    expect(said).toEqual([
      `7°, 50 m/s: bütün iplikler yatar, taşıma ${whole(lift(7, 50))} N/m.`,
      `15°, 38 m/s: ${raised(15)} iplik ayakta, taşıma bu hızda en büyük: ${whole(Math.max(...angles.map((alpha) => lift(alpha, 38))))} N/m.`,
      `18°, 38 m/s: ${raised(18)} iplik ayakta, taşıma ${whole(lift(18, 38))} N/m.`,
    ]);
    // "Perdövites" kritik açının ötesinde, öbür ikisi ötesinde değildir.
    expect(config.presets.map(({ values }) => solve(values).stalled)).toEqual([false, false, true]);
  });

  it('quiz: doğru seçenek elle hesaptan; seçenekler benzer uzunlukta, doğru harf değişir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt), labels: item.options.map(({ label }) => squash(label)) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: 40 m/s, düz uçuşun 30 m/s'lik sınırının üstündedir; yük (40/30)² = 1,78 katını geçince sınır 40 m/s'yi aşar.
    expect(q1.ask).toBe('Düz uçuşta perdövites hızı 30 m/s olan bir uçak, 40 m/s ile dik bir dönüşe giriyor ve kanadının üstünde akış kopuyor. Neden?');
    expect(q1.labels).toEqual(["Gerçek hızı 30 m/s'nin altına inmiştir", 'Hız arttığı için kritik açı küçülmüştür', 'Kanat dönüşte kritik açıyı aşmıştır']);
    expect(30 * Math.sqrt(1 / Math.cos(Math.PI / 3))).toBeGreaterThan(40);
    expect([q1.right, q1.why]).toEqual(['Kanat dönüşte kritik açıyı aşmıştır', "Dönüşte taşıma ağırlıktan büyük olmalıdır. Kanat onu 40 m/s'de ancak açısını büyüterek verir ve kritik açıyı geçer."]);
    expect(q2.ask).toBe('Motoru olmayan bir planör perdövitese girebilir mi?');
    expect(q2.labels).toEqual(['Girebilir: kanadı kritik açıyı aşabilir', 'Giremez: duracak bir motoru yoktur', 'Motorsuz uçuş zaten perdövites demektir']);
    expect([q2.right, q2.why]).toEqual(['Girebilir: kanadı kritik açıyı aşabilir', 'Perdövites, kanadın üstündeki akışın kopmasıdır. Süzülen planörde de burun fazla kalkarsa kanat kritik açıyı aşar.']);
    // q3: iki açının taşıması aynı, eğimi zıttır. Doğru seçenek modelden türer.
    expect(q3.ask).toBe('Kritik açısı 15° olan bir kanat iki uçuşta da aynı hızda aynı taşımayı veriyor: birinde hücum açısı 10°, öbüründe 18°. Burnu 1° daha kaldırmak taşımayı hangisinde artırır?');
    expect(Math.abs(coefficient(10) / coefficient(18) - 1)).toBeLessThan(0.005);
    const grows = [10, 18].filter((alpha) => coefficient(alpha + 1) > coefficient(alpha));
    expect(q3.labels).toEqual(["Yalnızca 18°'de", "Yalnızca 10°'de", 'İkisinde de']);
    expect(q3.right).toBe(grows.length === 2 ? 'İkisinde de' : `Yalnızca ${grows[0]}°'de`);
    expect(q3.why).toBe('10° kritik açının altındadır, açı büyüyünce taşıma artar. 18° onun ötesindedir: burun kalktıkça kopma büyür, taşıma düşer.');
    expect(quiz.map(({ correct }) => correct)).toEqual(['c', 'a', 'b']);
    for (const item of quiz) {
      const others = item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length);
      expect(item.right.length, item.id).toBeLessThanOrEqual(Math.max(...others) + 5);
      for (const text of [...paragraphs, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
      expect(config.presets.map(({ label }) => label)).not.toEqual(expect.arrayContaining(item.labels));
    }
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['stall-only-when-slow', 'stall-means-engine-stops', 'more-nose-more-lift']);
    expect(concept.data.misconceptions.map((entry) => entry.id)).toEqual(['stall-only-when-slow', 'stall-means-engine-stops', 'more-nose-more-lift']);
  });

  it('formüller ve türetim: yazılan bağıntı elle hesapla modelin sayısını verir', () => {
    expect(concept.data.formulas.map(({ id, depth, latex }) => [id, depth, latex])).toEqual([
      ['tasima', false, "\\begin{gathered} L' = c_l(\\alpha)\\,\\tfrac{1}{2}\\rho V^2 c \\\\[6pt] V_s = \\sqrt{\\frac{2W'}{\\rho\\,c\\,c_{l,\\text{maks}}}} \\end{gathered}"],
      ['kirchhoff', true, 'c_l = 2\\pi\\alpha\\left(\\frac{1+\\sqrt{x_a/c}}{2}\\right)^{2}'],
      ['donus', true, 'n = \\frac{1}{\\cos\\varphi}, \\qquad V_{s,\\varphi} = V_s\\sqrt{n}'],
    ]);
    // Üst satır, elle: 1,2423 · 0,5 · 1,2 · 38² · 1 = 1076 N/m; alt satır: √(2 · 1000/(1,2 · 1 · 1,3872)) = 34,66 m/s
    expect(solve(shown).lift).toBeCloseTo(1.2423 * 0.5 * 1.2 * 38 ** 2 * 1, 0);
    expect(solve(shown).stallSpeed).toBeCloseTo(Math.sqrt((2 * 1000) / (1.2 * 1 * 1.3872)), 2);
    // Kirchhoff, elle, 18°: 2π · 0,314159 · ((1 + √0,2191)/2)² = 1,0636
    expect(solve(defaults).cl).toBeCloseTo(2 * Math.PI * 0.314159 * ((1 + Math.sqrt(0.2191)) / 2) ** 2, 3);
    expect(concept.data.derivation.map(({ title, latex }) => [title, latex])).toEqual([
      ['Yapışık akış', 'c_l = 2\\pi\\alpha'],
      ['Ayrılan akış', 'c_l = 2\\pi\\alpha\\left(\\frac{1+\\sqrt{x_a/c}}{2}\\right)^{2}'],
      ['Perdövites hızı', "\\tfrac{1}{2}\\rho V^2 c\\,c_l = W' \\;\\Rightarrow\\; V = \\sqrt{\\frac{2W'}{\\rho\\,c\\,c_l}}"],
      ['Dönüş', "L'\\cos\\varphi = W' \\;\\Rightarrow\\; L' = nW', \\quad n = \\frac{1}{\\cos\\varphi}"],
    ]);
    const [attached, separated, speed, turn] = concept.data.derivation.map(({ text }) => squash(text)) as [string, string, string, string];
    // 2πα yalnızca simetrik kanatta doğrudur: kamburlu kanat sıfır açıda da taşır.
    expect(attached).toBe('Simetrik ince kanat sonucu: akış firar kenarına dek yapışıkken taşıma katsayısı küçük açılarda açıyla (radyan) orantılıdır.');
    expect(separated).toBe(`Kirchhoff'un levha çözümü, ayrılma noktasının ardındaki basıncı serbest akımın basıncına eşit sayar. Nokta firar kenarındayken çarpan 1'dir; veterin ${comma(point(15), 2)}'indeyken (15°) ${comma(factor(15), 2)}'e, ${comma(point(18), 2)}'sindeyken (18°) ${comma(factor(18), 2)}'e iner.`);
    expect(speed).toBe(`Düz uçuşta taşıma ağırlığa eşittir. Gereken hız, taşıma katsayısı en büyükken en küçüktür: kritik açıda ${comma(STALL_SPEED, 1)} m/s.`);
    expect(turn).toBe(`Yatan kanatta ağırlığı taşımanın yalnızca düşey bileşeni karşılar. 60° yatışta n = 2'dir: perdövites hızı ${comma(STALL_SPEED, 1)} m/s'den ${comma(STALL_SPEED * Math.SQRT2, 1)} m/s'ye çıkar.`);
    expect(squash(concept.data.formulas[1]!.note!)).toBe("Simetrik kanat içindir; α radyan yazılır. Hava arka kenara dek yapışıksa parantez 1'dir, kopma noktası buruna yaklaştıkça 1'in altına düşer.");
    expect(squash(concept.data.formulas[2]!.note!)).toBe('φ, uçağın ne kadar yattığıdır; n, taşımanın ağırlığın kaç katı olduğudur. Yüksekliği değişmeyen düzgün dönüş içindir.');
    // Günlük cümleler: kopma buruna yaklaştıkça çarpan küçülür; yatan uçakta yük ve perdövites hızı büyür.
    expect(concept.data.formulas.slice(1).map(({ says }) => squash(says!))).toEqual([
      'Hava buruna ne kadar yakın koparsa kanat o kadar çok taşıma yitirir.',
      'Uçak yan yatıp dönerken kanat daha çok taşımak zorundadır; perdövites hızı da bu yüzden yükselir.',
    ]);
    expect([factor(18) < factor(15), factor(15) < factor(10), 1 / Math.cos(Math.PI / 3) > 1]).toEqual([true, true, true]);
  });

  it('varsayımların ve sınırların sayıları ve yön sözcükleri elle hesapla aynıdır', () => {
    const assumptions = concept.data.assumptions.map(squash);
    expect(assumptions[0]).toBe('Akış iki boyutlu, durağan ve sıkıştırılamaz; ρ = 1,2 kg/m³, veter 1 m, ağırlık açıklığın metresi başına 1000 N');
    expect([solve(shown).weight, solve(shown).lift / (solve(shown).cl * 0.5 * 1.2 * 38 ** 2)]).toEqual([1000, expect.closeTo(1, 9)]);
    expect(assumptions[1]).toContain('bağımsızlığı varsayımdır, sonuç değil');
    // Kanat sayfasının simetrik kanadı 4°'de 258 N/m verir: 258/540 = 0,478. Açılıştaki kamburlu kanadı 0°'de 0,48, 4°'de 0,96 okur.
    expect(assumptions[3]).toBe(`Kanat simetriktir: hücum açısı sıfırken taşımaz. Kalınlığının taşımaya katkısı yoktur: 4°'de taşıma katsayısı ${comma(coefficient(4), 2)}, Kanat sayfasının simetrik kanadında ${comma(258 / 540, 2)}'dir`);
    expect(states.filter((p) => (solve(p).lift === 0) !== (p.alpha === 0))).toEqual([]);
    expect((['symmetric', 'cambered'] as const).map((wing) => [0, 4].map((alpha) => comma(attachedLift(wing, alpha), 2)))).toEqual([['0,00', '0,48'], ['0,48', '0,96']]);
    const why = (condition: string) => squash(concept.data.breaks.find((entry) => entry.condition === condition)!.why);
    expect([30 / 1.5e-5 / 1e6, 50 / 1.5e-5 / 1e6].map((re) => comma(re, 1))).toEqual(['2,0', '3,3']);
    expect(why('Küçük ve yavaş kanat')).toBe('Burada Reynolds sayısı 2,0 ile 3,3 milyon arasındadır. Maket uçakta ya da kuşta çok daha küçüktür: akış daha küçük açıda kopar, en büyük taşıma katsayısı da azalır.');
    expect(why('Hızla kalkan burun')).toContain('Açı çabuk büyürse ayrılma geri kalır: kanat kısa bir süre kritik açının ötesinde de taşır, sonra taşıma birden düşer');
    // Yalnızca burnu küçük yarıçaplı kesit anılır: çok ince ya da sivri burunlu kesitte düşüş yumuşaktır.
    expect(why('Burnu küçük yarıçaplı kanat')).toBe('Ayrılma firar kenarından yürümek yerine burunda birden başlayabilir; o zaman taşıma ani düşer.');
    expect(why('Geri yapışma')).toBe('Kopmuş akış yüzeye geç dönebilir: aynı açıda taşıma, açı küçülürken açı büyürkenkinden az olabilir (histerezis). Modelde ikisi aynıdır.');
  });

  it('çözümlü örneğin sayıları elle hesaptan, "Sıra sende"nin cevapları modelden', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe("Ağırlığı 12 000 N olan bir uçağın kanat alanı 15 m², en büyük taşıma katsayısı 1,4. Hava 1,2 kg/m³. Perdövites hızı düz uçuşta ve 60° yatışlı düzgün dönüşte kaç m/s'dir?");
    const level = Math.sqrt((2 * 12000) / (1.2 * 15 * 1.4));
    const latex = (value: number, digits: number) => comma(value, digits).replace(',', '{,}');
    expect(worked.steps.map((step) => step.latex)).toEqual([
      'V_s = \\sqrt{\\frac{2W}{\\rho\\,S\\,C_{L,\\text{maks}}}}',
      `V_s = \\sqrt{\\frac{2 \\times 12\\,000}{1{,}2 \\times 15 \\times 1{,}4}} \\approx ${latex(level, 2)}\\ \\text{m/s}`,
      `n = \\frac{1}{\\cos 60^\\circ} = ${whole(1 / Math.cos(Math.PI / 3))}`,
      `V = ${latex(level, 2)}\\,\\sqrt{2} \\approx ${latex(level * Math.SQRT2, 1)}\\ \\text{m/s}`,
    ]);
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      'Kanadın tamamı için c yerine kanat alanı S, W′ yerine toplam ağırlık W yazılır.',
      `Yaklaşık ${whole(level * 3.6)} km/h.`,
      'Taşıma 24 000 N olmalıdır.',
      `Yaklaşık ${whole(level * Math.SQRT2 * 3.6)} km/h. Düz uçuşta güvenli olan 40 m/s, bu dönüşte sınırın altındadır.`,
    ]);
    expect([40 > level, 40 < level * Math.SQRT2]).toEqual([true, true]);
    // "Sıra sende", elle: 1,314 · 0,6 · 48² = 1816 N/m; √(2 · 1000/(1,2 · 1,314)) = 35,6 m/s. Taşıma katsayısı 1'den uzaktır: onu unutan iki alanda da tutturamaz.
    const { faded } = worked;
    expect(faded.given).toEqual({ alpha: 13, v: 48 });
    expect(squash(faded.prompt)).toContain('13° hücum açısında 48 m/s ile uçuyor: veter 1 m, hava 1,2 kg/m³, taşıma katsayısı 1,314.');
    expect(comma(coefficient(13), 3)).toBe('1,314');
    expect([solve(faded.given).lift, solve(faded.given).carry]).toEqual([expect.closeTo(1.31353 * 0.6 * 48 ** 2, 0), expect.closeTo(Math.sqrt(2000 / (1.2 * 1.31353)), 2)]);
    expect(faded.fields.map(({ id, quantity, unit }) => [id, unit, formatById(sim, sim.solve(faded.given), quantity!).replace(/\s/gu, ' ')])).toEqual([['tasima', 'N/m', '1816 N/m'], ['hiz', 'm/s', '35,6 m/s']]);
    expect(faded.fields.map(({ hint }) => squash(hint))).toEqual(['L′ = c_l · ½ρV² · c', "Taşımayı 1000 N/m yaz, V'yi çek; karekökü unutma."]);
  });

  it('tekrar kartları, gerçek dünya ve yanılgı kartları: cevaplar tam metniyle, sayılar elle hesaptan', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Perdövites nedir?', 'Hücum açısı kritik değeri aşınca üst yüzdeki akışın büyük bölümünün kopması ve taşımanın düşmesi.'],
      ['Hız, kritik hücum açısını değiştirir mi?', 'Çok az. Hız, açı aynıyken taşımayı V² ile büyütür; akışın hangi açıda koptuğunu belirgin biçimde değiştirmez.'],
      ['Düz uçuşta perdövites hızı neye bağlıdır?', 'Ağırlığa, kanat alanına, havanın yoğunluğuna ve en büyük taşıma katsayısına. Ağırlık dört katına çıkarsa perdövites hızı iki katına çıkar.'],
      ['60° yatışlı düzgün dönüşte perdövites hızı neden büyür?', 'Taşıma ağırlığın 1/cos 60° = 2 katı olmalıdır; bunun için hız √2 ≈ 1,41 katına çıkar.'],
    ]);
    expect(Math.sqrt(4)).toBe(2);
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    expect(concept.data.applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['donus', 'genuine', undefined, undefined],
      ['dalis', 'genuine', undefined, 'me.dynamics.particle-kinematics.curvilinear-components'],
      ['uyari', 'genuine', 'kritik', undefined],
      ['girdap', 'partial', undefined, 'me.fluid-mechanics.external-flow.boundary-layer-separation'],
      ['turbin', 'genuine', undefined, undefined],
    ]);
    expect(card('donus')).toContain(`perdövites hızı ${comma(Math.SQRT2, 2)} katına çıkar. Düz uçuşta sınırı ${comma(STALL_SPEED, 1)} m/s olan kanadın bu dönüşteki sınırı ${comma(STALL_SPEED * Math.SQRT2, 1)} m/s'dir.`);
    expect(card('girdap')).toContain('ayrılmayı geciktirir, kritik açı büyür');
    expect(card('turbin')).toContain('taşıma düşer, güç sınırlanır');
    const [slow, engine, nose] = concept.misconceptions.map(({ data }) => stringsIn(data).map((entry) => squash(entry.text)).join(' ')) as [string, string, string];
    expect(slow).toContain(`Simülasyondaki kanat 18°'de 50 m/s ile uçarken taşıması ${whole(lift(18, 50))} N/m'dir, 1000 N/m olan ağırlıktan büyüktür; on ipliğin ${raised(18)}'i yine ayaktadır.`);
    expect(lift(18, 50)).toBeGreaterThan(1000);
    expect(engine).toContain('hücum açısı kritik değerin altında kalır ve uçak süzülür');
    expect(nose).toContain(`40 m/s'de 17°'den 20°'ye çıkmak taşımayı ${whole(lift(17, 40))} N/m'den ${whole(lift(20, 40))} N/m'ye düşürür: kanat ağırlığını taşıyamaz olur.`);
    expect([lift(17, 40) > 1000, lift(20, 40) < 1000]).toEqual([true, true]);
  });
});
