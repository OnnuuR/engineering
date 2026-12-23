import { describe, expect, it } from 'vitest';
import { computeLayout, castingOf, hollowsOf, liquidOf } from '@/components/sims/casting/geometry';
import { sceneState } from '@/components/sims/casting/text';
import { type CastingParams } from '@/lib/sim/casting.sim';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, comma, conceptOf, gridOf, simOf, squash } from '../support/page';

const KATILASMA = 'me.manufacturing.casting.chvorinov-rule';

/**
 * Katılaşma sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, formüller, quiz, kartlar ve
 * çözümlü örnek; hepsi ulaşılabilen bütün durumlarda, ürünün fiziğinden ayrı yazılmış bir hesaba karşı.
 */
describe('Katılaşma: Chvorinov kuralı ve besleyici', () => {
  const concept = conceptOf(KATILASMA);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults) as unknown as CastingParams;
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as CastingParams;
  type Solved = Record<'plateTime' | 'riserTime' | 'plateModulus' | 'riserModulus' | 'plateVolume' | 'riserVolume' | 'plateSolid' | 'riserSolid' | 'ratio' | 'timeRatio' | 'gap' | 'shrink' | 'needed' | 'time', number> & Record<'done' | 'sound', boolean>;
  const solve = (p: CastingParams | SimParams) => sim.solve({ ...p }) as unknown as Solved;
  const [times, diameters, thicknesses] = [gridOf(sim.range('time', {})), gridOf(sim.range('d', {})), gridOf(sim.range('t', {}))];
  const designs = thicknesses.flatMap((t) => diameters.map((d) => ({ t, d })));
  const states: CastingParams[] = designs.flatMap((design) => times.map((time) => ({ ...design, time })));
  type Challenge = (typeof config.challenges)[number];
  const [equal, rescue] = config.challenges as [Challenge, Challenge];
  const holds = (p: CastingParams | SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });

  /** Elle: B = 3 dk/cm², M = V/A, t_s = B·M². */
  const body = (V: number, A: number) => ({ V, A, M: A > 0 ? V / A : 0, ts: A > 0 ? 3 * (V / A) ** 2 : 0 });
  const slab = (t: number) => body(20 * 20 * t, 2 * 20 * 20 + 4 * 20 * t);
  const round = (d: number, h = d) => body((Math.PI * d * d * h) / 4, (Math.PI * d * d) / 2 + Math.PI * d * h);
  const cube = (a: number) => body(a ** 3, 6 * a * a);
  const minutes = (ts: number) => `${comma(ts, 1)} dk`;
  const last = ({ t, d }: { t: number; d: number }) => Math.max(slab(t).ts, round(d).ts);
  /** Son sıvının kaldığı parça; modüller 1,2 kattan yakınsa kesin değildir. */
  const placeOf = ({ t, d }: { t: number; d: number }) => {
    const ratio = Math.round((round(d).M / slab(t).M) * 1e9) / 1e9;
    return ratio < 1 ? 'plate' : ratio < 1.2 ? 'unsure' : 'riser';
  };
  const near = (a: number, b: number, slack = 1e-6) => Math.abs(a - b) <= slack;
  const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+/u).filter(Boolean);
  const paragraphs = concept.body.trim().split(/\n\s*\n/u).map((entry) => entry.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

  it('çekirdek süresi en çok 420 s; kapının tek doğru seçeneği iki süreden çıkar', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    // Kapının iki parçası açılıştaki levha ile besleyicidir; adı kapıda "silindir"dir.
    expect(defaults).toEqual({ time: 0, d: 8, t: 2 });
    const [flat, bar] = [slab(2), round(8)];
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toContain("20 × 20 × 2 cm'lik levha ile çapı da boyu da 8 cm olan silindir");
    expect(squash(prompt)).not.toMatch(/besleyici/iu);
    expect([solve(defaults).plateVolume, solve(defaults).riserVolume]).toEqual([flat.V, expect.closeTo(bar.V, 6)]);
    expect(flat.V / bar.V).toBeCloseTo(2, 1);
    const right = bar.ts > flat.ts ? 'silindir' : bar.ts < flat.ts ? 'levha' : 'ayni';
    expect(options.map(({ id, label }) => [id, label])).toEqual([['levha', 'Levha'], ['silindir', 'Silindir'], ['ayni', 'İkisi aynı anda']]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    expect(right).toBe('silindir');
    // Süreler birbirine yakın değildir: üs 2 yerine 1,5 alınsa da silindir iki kat geç kalır.
    expect(bar.ts / flat.ts).toBeCloseTo(2.56, 9);
    expect((bar.M / flat.M) ** 1.5).toBeGreaterThan(2);
    for (const option of options) for (const part of [flat, bar]) expect(squash(option.feedback), option.id).toContain(`${minutes(part.ts)}'da`);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [
      concept.data.hook, bodyProse(concept.body), concept.cards.selfExplainPrompt,
      ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text),
    ].map(squash);
    // Kapının parçaları adıyla geçmez; ince parça ile toplu parça karşılaştırılmaz.
    for (const text of locked) expect(text).not.toMatch(/silindir|(?<!\p{L})ince|toplu|kalın(?! duvarlı)|erken|geç(?! *ti| *en)/iu);
    // Levha yalnızca küçülen hacmin örneğidir; süresi yazmaz.
    expect(locked.join(' ').match(/[^.!?]*levha[^.!?]*/giu)).toEqual([" Çelik katılaşırken yaklaşık %3 küçülür: 20 × 20 × 2 cm'lik levhada 24 cm³"]);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['time']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['more-metal-freezes-later']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    const own = concept.misconceptions.find((entry) => gate.has(entry.id))!;
    for (const { text } of stringsIn(own.data)) expect(text).not.toMatch(/silindir|levha|ince|küre|küp/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, p: CastingParams) => boolean;
    const sabit: Check = () => true;
    const l = computeLayout(330, 412);
    const once = (fact: boolean): Check => () => fact;
    const [flat, bar] = [slab(2), round(8)];
    const scene = (p: CastingParams) => sceneState(p, sim.solve({ ...p }), false);
    /** Kabuk içeri yürür: sıvı süre ilerledikçe küçülür, her yüzeyden aynı kalınlıkta. */
    const inward: Check = (_q, p) => {
      const [now, later] = [p, { ...p, time: p.time + 0.1 }].map((state) => liquidOf(l, scene(state)).plate);
      if (!now) return !later;
      const whole = castingOf(l, p.t, p.d).plate;
      const shell = now.left - whole.left;
      return near(now.top - whole.top, shell) && near(whole.bottom - now.bottom, shell) && (!later || later.right - later.left < now.right - now.left);
    };
    /** Boşluk bütün metal katılaşınca, süresi uzun olan parçada açılır; süreler yakınsa ikisi de olabilir. */
    const lastPlace: Check = (_q, p) => {
      const found = hollowsOf(l, scene(p));
      if (p.time < last(p) - 0.05) return found.length === 0;
      if (p.time < last(p) + 0.05) return true;
      const place = placeOf(p);
      return found.map(({ piece }) => piece).join() === (place === 'unsure' ? 'plate,riser' : place) && found.every(({ sure }) => sure === (place !== 'unsure'));
    };
    const shrinks: Check = (q, p) => near(q.shrink, 0.03 * slab(p.t).V);
    const modulusOf: Check = (q, p) => near(q.plateModulus, slab(p.t).M) && near(q.riserModulus, round(p.d).M);
    const square: Check = (q, p) => near(q.plateTime, slab(p.t).ts) && near(q.riserTime, round(p.d).ts) && (p.d === 0 || near(q.riserTime / q.plateTime, (q.riserModulus / q.plateModulus) ** 2, 1e-6));
    const margin: Check = (q, p) => q.sound === (placeOf(p) === 'riser') && (!q.sound || round(p.d).ts > slab(p.t).ts);
    const done1 = (check: Check): Check => (q, p) => !holds(p, equal) || check(q, p);
    const done2 = (check: Check): Check => (q, p) => !holds(p, rescue) || check(q, p);
    /** Kapıdan sonra: iki parçanın kabuğu 2 dk boyunca en çok yüzde 15 ayrılır. */
    const sameSpeed = [0.5, 1, 1.5, 2].every((time) => {
      const f = (ts: number) => Math.sqrt(time / ts);
      const thin = (() => {
        let [lo, hi] = [0, 1];
        for (let i = 0; i < 50; i++) {
          const x = (lo + hi) / 2;
          if ((20 - 2 * x) ** 2 * (2 - 2 * x) > (1 - f(flat.ts)) * 800) lo = x;
          else hi = x;
        }
        return lo;
      })();
      const thick = 4 * (1 - Math.cbrt(1 - f(bar.ts)));
      return Math.abs(thick / thin - 1) < 0.15;
    });

    const table: ReadonlyArray<[string, Check]> = [
      ['Kalıp ağzına kadar doluydu, bir damla metal sızmadı.', sabit],
      ['Dökümü kesince içinden yine de bir boşluk çıktı.', sabit],
      ['Nereden geldi, yerini ne belirledi?', sabit],
      ["Aynı kum kalıba birbirinden ayrı iki çelik parça dökülüyor: 20 × 20 × 2 cm'lik levha ile çapı da boyu da 8 cm olan silindir.", once(defaults.t === 2 && defaults.d === 8)],
      ['Aynı anda, aynı sıcaklıkta doldular; levhaya yaklaşık iki kat çok metal gitti.', once(near(flat.V / bar.V, 2, 0.02))],
      ['Hangisi daha geç katılaşır?', sabit],
      ["Levha 2,1 dk'da, silindir 5,3 dk'da katılaşır.", once(minutes(flat.ts) === '2,1 dk' && minutes(bar.ts) === '5,3 dk')],
      ['Levhanın metali çok, ama ısısını üç kat geniş bir yüzeyden verir.', once(near(flat.A / bar.A, 3, 0.2) && flat.V > bar.V)],
      ["Silindir 5,3 dk'da, levha 2,1 dk'da katılaşır.", once(minutes(flat.ts) === '2,1 dk' && minutes(bar.ts) === '5,3 dk')],
      ['Kabukları yaklaşık aynı hızla kalınlaşır; ince levhada üstten ve alttan gelenler çabuk buluşur.', once(sameSpeed && flat.ts < bar.ts)],
      ["Metal, sıcaklık ve kalıp aynı, ama levha 2,1 dk'da, silindir 5,3 dk'da katılaşır.", once(minutes(flat.ts) === '2,1 dk' && minutes(bar.ts) === '5,3 dk')],
      ['Belirleyen, hacmin soğuyan yüzeye oranıdır.', square],
      // "Ne oluyor?"
      ['Kalıp ısıyı metalin yüzeyinden çeker: katı bir kabuk her yüzeyden içeri yürür (şu an dökümün üstünden {time} geçti).', (q, p) => q.time === p.time && inward(q, p)],
      ["Çoğu metal katılaşırken küçülür; çelikte bu, hacmin yaklaşık %3'üdür.", shrinks],
      ['Eksileni komşu sıvı doldurur.', lastPlace],
      ['En son katılaşan yere akacak sıvı kalmaz: çekme boşluğu orada açılır.', lastPlace],
      ['Kalıbın dolu olması bunu önlemez.', lastPlace],
      ['Son sıvının yeri hesaplanabilir.', lastPlace],
      ['Parçanın vereceği ısı hacmiyle (V), ısının çıkışı soğuyan yüzeyiyle (A) artar.', modulusOf],
      ['İkisinin oranı katılaşma modülüdür (M; dişlideki modül değil).', modulusOf],
      ['Kum ısındıkça ısıyı daha yavaş çeker, bu yüzden katılaşma süresi modülle değil, modülün karesiyle artar.', square],
      ['Besleyici, parçaya kısa bir boyunla bağlı sıvı metal haznesidir.', (_q, p) => (castingOf(l, p.t, p.d).neck !== null) === p.d > 0],
      ['Parçadan sonra katılaşmalıdır: modülü parçanınkinin en az 1,2 katı seçilir.', margin],
      ['Boşluk o zaman besleyicide açılır, besleyici de kesilip atılır.', (q, p) => !q.sound || !q.done || hollowsOf(l, scene(p)).every(({ piece, sure }) => piece === 'riser' && sure)],
      // Formül notları
      ['Aynı metal, aynı döküm sıcaklığı ve kalın duvarlı kum kalıp için.', sabit],
      ['A soğuyan yüzey, B kalıp sabitidir.', modulusOf],
      ['Hesap yaklaşıktır; pay, besleyicinin sona kalmasını güvenceye alır.', margin],
      // "Akılda kalsın"
      ['Çekme boşluğunun nedeni az dökülen değil, katılaşırken küçülen metaldir; en son katılaşan yerde açılır.', lastPlace],
      ["Kum kalıpta, aynı metalle süre B·M²'dir: modül iki katına çıkarsa süre dört katına çıkar.", square],
      ['Besleyicinin modülü parçanınkinin en az 1,2 katı olsun: son sıvı onda kalır.', margin],
      ["Çelik katılaşırken yaklaşık %3 küçülür: 20 × 20 × 2 cm'lik levhada 24 cm³.", once(near(0.03 * flat.V, 24))],
      ['Besleyici küçük seçilirse boşluk neden parçada kalır?', (_q, p) => p.d >= 4.5 || placeOf(p) === 'plate'],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler
      ['Levha en az 4 cm olsun.', done1((_q, p) => p.t >= 4)],
      ['Besleyiciyi ayarla: iki parça en çok 0,5 dk arayla katılaşsın.', done1((_q, p) => Math.abs(slab(p.t).ts - round(p.d).ts) <= 0.5)],
      ['t ≥ 4 cm, fark ≤ 0,5 dk', done1((_q, p) => p.t >= 4 && Math.abs(slab(p.t).ts - round(p.d).ts) <= 0.5)],
      ['Süreyi katılaşma modülü belirler.', square],
      ['Tabloda iki modülü birbirine yaklaştır, hacimlere bakma.', done1((_q, p) => near(round(p.d).M / slab(p.t).M, 1, 0.04))],
      ['Modüller yakın, süreler de.', done1((_q, p) => near(round(p.d).M / slab(p.t).M, 1, 0.04) && near(round(p.d).ts / slab(p.t).ts, 1, 0.08))],
      ['Oysa levhada iki katından çok metal var.', done1((_q, p) => slab(p.t).V > 2.5 * round(p.d).V)],
      ["En az 4 cm'lik levhayı boşluktan kurtar: modül oranı en az 1,2 olsun, bütün metal katılaşsın.", done2((_q, p) => p.t >= 4 && placeOf(p) === 'riser' && p.time > last(p) - 0.05)],
      ['t ≥ 4 cm, oran ≥ 1,2, katı', done2((_q, p) => p.t >= 4 && placeOf(p) === 'riser')],
      ['Önce besleyiciyi büyüt, tabloda oranı izle.', done2((_q, p) => p.d > defaults.d)],
      ['Sonra süreyi, son sıvı sönene kadar ilerlet.', done2((_q, p) => p.time > shown.time)],
      ['Besleyicinin süresi levhanınkinin en az 1,44 katı: son sıvı da boşluk da onda kaldı.', done2((_q, p) => round(p.d).ts / slab(p.t).ts >= 1.44 - 1e-9 && hollowsOf(l, scene(p)).map(({ piece }) => piece).join() === 'riser')],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...paragraphs.flatMap(sentencesOf),
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(states).toHaveLength(7 * 25 * 121);
    const wrong = states.flatMap((p) => {
      const q = solve(p);
      return table.filter(([, check]) => check !== sabit && !check(q, p)).map(([sentence]) => `${sentence} ${JSON.stringify(p)}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const printed = (p: CastingParams, id: string) => Number(formatById(sim, sim.solve({ ...p }), id).replace(/[^\d,]/gu, '').replace(',', '.'));
    const tenths = (value: number) => Math.round(value * 10) / 10;
    const mismatched = states.filter((p) => {
      // Öğrencinin tabloda okuduğu: iki süre 0,1 dk'ya, oran 0,01'e yuvarlanmış.
      const [flat, bar, ratio] = [printed(p, 'plateTime'), printed(p, 'riserTime'), printed(p, 'ratio')];
      const close = p.t >= 4 && tenths(Math.abs(flat - bar)) <= 0.5;
      const saved = p.t >= 4 && ratio >= 1.2 && p.time >= Math.max(flat, bar) - 1e-9;
      return holds(p, equal) !== close || holds(p, rescue) !== saved;
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
    const solutions = (challenge: Challenge) => designs.filter((design) => times.some((time) => holds({ ...design, time }, challenge))).map(({ t, d }) => `${t}/${d}`);
    expect(solutions(equal)).toEqual(['4/8.5', '4.5/9', '4.5/9.5', '5/10']);
    expect(solutions(rescue)).toEqual(['4/10.5', '4/11', '4/11.5', '4/12', '4.5/11.5', '4.5/12', '5/12']);
    // İlk görev her sürede tamamlanır; ikincisi en geç 12 dk'da.
    expect(times.filter((time) => holds({ t: 4, d: 8.5, time }, equal))).toEqual(times);
    expect(times.filter((time) => holds({ t: 4, d: 10.5, time }, rescue))[0]).toBe(9.2);
    // Aynı durum iki görevi birden tamamlamaz.
    expect(states.filter((p) => holds(p, equal) && holds(p, rescue))).toEqual([]);
    const touches: SimParams[] = [{}, ...times.map((time) => ({ time })), ...diameters.map((d) => ({ d })), ...thicknesses.map((t) => ({ t }))];
    for (const start of [defaults, shown])
      for (const patch of touches)
        for (const challenge of config.challenges) expect(holds(sim.normalize(patch, { ...start }), challenge), JSON.stringify({ start, patch })).toBe(false);
    for (const preset of config.presets) {
      // Hazır ayarların hepsi üç değeri de yazar: başlangıçtan bağımsızdır.
      expect(Object.keys(preset.values).sort()).toEqual(['d', 't', 'time']);
      for (const challenge of config.challenges) expect(holds(sim.normalize(preset.values), challenge), preset.id).toBe(false);
    }
  });

  it('hazır ayarlar ve gösteri: durum ve açıklamadaki sayılar elle hesaptan; hepsinde bütün metal katıdır', () => {
    const of = (id: string) => config.presets.find((preset) => preset.id === id)!;
    expect(config.presets.map(({ id, label }) => [id, label])).toEqual([['yok', 'Besleyici yok'], ['ince', 'İnce levha'], ['kalin', 'Kalın levha']]);
    expect([of('yok').values, of('ince').values, of('kalin').values]).toEqual([{ time: 3, d: 0, t: 2 }, { time: 5.5, d: 8, t: 2 }, { time: 6.5, d: 8, t: 4 }]);
    // "İnce levha" gösterinin bittiği yerdir; "Kalın levha"da besleyici aynıdır.
    expect(of('ince').values).toEqual(shown);
    expect(placeOf({ t: 2, d: 0 })).toBe('plate');
    expect(placeOf({ t: 2, d: 8 })).toBe('riser');
    expect(placeOf({ t: 4, d: 8 })).toBe('plate');
    for (const preset of config.presets) {
      const p = sim.normalize(preset.values) as unknown as CastingParams;
      expect(p.time, preset.id).toBeGreaterThan(last(p));
      expect(solve(p).done, preset.id).toBe(true);
    }
    expect(squash(of('yok').description!)).toBe(`İnce levha ${minutes(slab(2).ts)}'da katılaşır. Eksilen ${0.03 * slab(2).V} cm³'ü dolduracak sıvı yok: boşluk levhada.`);
    expect(squash(of('ince').description!)).toBe(`8 cm'lik besleyici ${minutes(round(8).ts)}, levha ${minutes(slab(2).ts)}: son sıvı da boşluk da besleyicide.`);
    expect(squash(of('kalin').description!)).toBe(`Aynı besleyici ${minutes(round(8).ts)}, 4 cm'lik levha ${minutes(slab(4).ts)}: son sıvı da boşluk da levhada.`);
  });

  it('formüller ve türetim tam metinleriyle; bağıntıları elle hesapla tutar', () => {
    const latex = Object.fromEntries(concept.data.formulas.map((entry) => [entry.id, entry.latex]));
    expect(latex).toEqual({
      chvorinov: String.raw`\begin{gathered} t_s = B\,M^2 \\[4pt] M = \frac{V}{A} \end{gathered}`,
      besleyici: String.raw`\frac{M_{\text{besleyici}}}{M_{\text{parça}}} \ge 1{,}2`,
      moduller: String.raw`\begin{gathered} M_{\text{levha}} = \frac{a^2 t}{2a^2 + 4at} \\[4pt] M_{\text{besleyici}} = \frac{\pi D^3/4}{3\pi D^2/2} = \frac{D}{6} \end{gathered}`,
      pay: String.raw`f = \sqrt{\frac{\text{geçen süre}}{t_s}}`,
    });
    // Derinleş formüllerinin notları. Gittikçe yavaşlayan katı payıdır, kabuk değil: besleyicinin kabuğu sona doğru hızlanır.
    expect(Object.fromEntries(concept.data.formulas.filter((entry) => entry.depth).map((entry) => [entry.id, squash(entry.note ?? '')]))).toEqual({
      moduller: "a levhanın kenarı (20 cm), t kalınlığı; besleyicinin çapı da boyu da D'dir. Bütün yüzeyler soğur sayılır.",
      pay: 'f, katılaşan hacmin bütün hacme oranıdır. Katı payı başta hızlı, sonra yavaş artar.',
    });
    const speeding = designs.flatMap(({ t, d }) =>
      (['plateSolid', 'riserSolid'] as const).filter((id) => {
        const solid = times.map((time) => solve({ t, d, time })[id]).filter((value) => value < 100);
        const rises = solid.slice(1).map((value, i) => value - solid[i]!);
        return rises.some((rise, i) => i > 0 && rise >= rises[i - 1]!);
      }),
    );
    expect(speeding).toEqual([]);
    for (const { t, d } of designs) {
      const q = solve({ t, d, time: 1 });
      expect(q.plateModulus).toBeCloseTo((400 * t) / (800 + 80 * t), 8);
      expect(q.riserModulus).toBeCloseTo(d / 6, 8);
      // Son 0,05 dk'da parça, sürenin yazılan değerine gelmiş sayılır.
      if (1 < slab(t).ts - 0.05) expect(q.plateSolid / 100).toBeCloseTo(Math.sqrt(1 / slab(t).ts), 8);
    }
    expect(concept.data.derivation.map(({ latex: line }) => line ?? '')).toEqual([
      String.raw`Q = \rho\,L\,V`,
      String.raw`q = \frac{C}{\sqrt{\text{geçen süre}}}`,
      String.raw`Q = 2\,C\,A\,\sqrt{t_s}`,
      String.raw`\sqrt{t_s} = \frac{\rho L}{2C}\,\frac{V}{A}`,
      '',
    ]);
    // Akının 0'dan t_s'ye toplamı 2C√t_s'dir (sayısal); eşitlikten B = (ρL/2C)² çıkar.
    const [C, total, n] = [1.7, 4, 200_000];
    const sum = Array.from({ length: n }, (_, i) => C / Math.sqrt(((i + 0.5) * total) / n)).reduce((a, b) => a + b, 0) * (total / n);
    expect(sum).toBeCloseTo(2 * C * Math.sqrt(total), 1);
    expect(squash(concept.data.derivation[3]!.text)).toContain('B = (ρL/2C)²');
    expect(squash(concept.data.derivation[2]!.text)).toContain('Süre dört katına çıkınca geçen ısı yalnızca iki katına çıkar.');
    const ball = body((4 / 3) * Math.PI * (3000 / (4 * Math.PI)), 4 * Math.PI * (3000 / (4 * Math.PI)) ** (2 / 3));
    expect([ball.V, cube(10).V, slab(2.5).V]).toEqual([expect.closeTo(1000, 6), 1000, 1000]);
    expect(squash(concept.data.derivation[4]!.text)).toContain(`1000 cm³ çelik, küre olarak ${minutes(ball.ts)}'da, küp olarak ${minutes(cube(10).ts)}'da, 2,5 cm kalınlığında levha olarak ${minutes(slab(2.5).ts)}'da katılaşır.`);
  });

  it('varsayımlar: boşluğun yeri modelden, boyu temsilî; yetersiz besleyici de levhayı besler, gerçek boşluk çizilenden küçüktür', () => {
    expect(concept.data.assumptions.slice(-2).map(squash)).toEqual([
      'Yalnızca en son katılaşan yerdeki boşluk çizilir; önce katılaşan besleyicinin içinde kalan boşluk gösterilmez',
      'Boşluğun hangi parçada olduğu modelden gelir, boyu ve biçimi temsilîdir. Yetersiz besleyici de katılaşana kadar levhayı besler; levhadaki gerçek boşluk çizilenden küçüktür',
    ]);
    /** Besleyici katılaştığı anda levhada kalan sıvının küçülmesi: onu besleyen yoktur. */
    const unfed = ({ t, d }: { t: number; d: number }) => 0.03 * (1 - Math.sqrt(round(d).ts / slab(t).ts)) * slab(t).V;
    expect(unfed({ t: 4, d: 8 })).toBeCloseTo(3.2, 1);
    const l = computeLayout(330, 412);
    const short = designs.filter((design) => design.d > 0 && placeOf(design) === 'plate');
    expect(short).toHaveLength(102);
    for (const design of short) {
      const found = hollowsOf(l, { ...design, place: 'plate', done: true });
      expect(found.map(({ piece }) => piece)).toEqual(['plate']);
      const { rx, ry } = found[0]!;
      const drawn = ((4 / 3) * Math.PI * rx * rx * ry) / l.scale ** 3;
      expect(unfed(design), JSON.stringify(design)).toBeGreaterThan(0);
      expect(unfed(design), JSON.stringify(design)).toBeLessThan(drawn);
    }
  });

  it('quiz: doğru seçenek elle hesaptan; seçenekler benzer uzunlukta, doğru harf değişir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt), labels: item.options.map(({ label }) => squash(label)) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: kalın göbek (10 cm çap, 8 cm boy) ile ince kol (2 × 3 cm kesit): göbeğin modülü büyük.
    expect(round(10, 8).M).toBeGreaterThan(2 * body(2 * 3 * 100, 2 * (2 + 3) * 100).M);
    expect(q1.labels).toEqual(['Aramam: kalıp tam doldu', 'Göbekte: son sıvı oradadır', 'Kollarda: metal oraya zor varır']);
    expect(q1.right).toMatch(/^Göbekte/u);
    // q2: çubuğun boyu iki kat; modülü yüzde 1, süresi yüzde 2 büyür.
    const ratio = round(4, 200).ts / round(4, 100).ts;
    expect(ratio).toBeGreaterThan(1);
    expect(ratio).toBeLessThan(1.03);
    expect(q2.ask).toContain('4 cm çapında, 1 m boyunda');
    // Çeldiriciler yalnızca hacmi (iki kat) ya da yalnızca yüzeyi (yarısı) sayar.
    expect(q2.labels).toEqual(['İki katına çıkar', 'Yarıya iner', 'Çok az değişir']);
    expect(q2.right).toBe(ratio < 1.1 ? 'Çok az değişir' : 'İki katına çıkar');
    // q3: kenar iki kat; süre dört kat. Çeldiriciler kenarla (iki kat) ve hacimle (sekiz kat) orantıdır.
    const [small, large] = [cube(5).ts, cube(10).ts];
    expect(large / small).toBeCloseTo(4, 9);
    // Kum söylenmezse soru belirsizdir: metal kalıpta süre modülle orantılıya yaklaşır, "4 dk" da doğru olurdu.
    expect(q3.ask).toBe(`Kenarı 5 cm olan çelik küp yaklaşık ${small.toFixed(0)} dk'da katılaşıyor. Aynı kum kalıpta kenarı 10 cm olan küpün süresi hangisine yakındır?`);
    expect(q3.labels).toEqual([`${large.toFixed(0)} dk`, `${(2 * small).toFixed(0)} dk`, `${(8 * Math.round(small)).toFixed(0)} dk`]);
    expect(q3.right).toBe('8 dk');
    expect(q3.why).toBe('Hacim sekiz, yüzey dört katına çıkar: modül iki, süre dört katıdır. Süre ne kenarla ne hacimle orantılıdır.');
    expect([cube(10).V / cube(5).V, cube(10).A / cube(5).A, cube(10).M / cube(5).M]).toEqual([8, 4, expect.closeTo(2, 9)]);
    expect(quiz.map(({ correct }) => correct)).toEqual(['b', 'c', 'a']);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...paragraphs, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('tekrar kartları ve yanılgı kartlarının sayıları', () => {
    expect(concept.cards.flashcards.map(({ back }) => squash(back))).toEqual([
      'Metal katılaşırken küçülür, eksileni komşu sıvı doldurur. En son katılaşan yere akacak sıvı kalmaz; boşluk orada açılır.',
      "Kum kalıpta katılaşma süresi B·M²'dir; M = V/A, yani hacim bölü soğuyan yüzey. B'yi metal ve kum belirler.",
      'Parçaya sıvı metal verir ve ondan sonra katılaşır. Modülü parçanınkinin en az 1,2 katı seçilir; boşluk onda açılır, o da kesilip atılır.',
      'Küpte kenarın altıda biri, silindirde çapın altıda biri, çok geniş levhada kalınlığın yarısı.',
    ]);
    expect([cube(7).M, round(9).M, body(1e4 * 1e4 * 3, 2 * 1e4 * 1e4 + 4 * 1e4 * 3).M]).toEqual([expect.closeTo(7 / 6, 9), expect.closeTo(9 / 6, 9), expect.closeTo(1.5, 2)]);
    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    expect(squash(card('thickness-doubles-time').correct)).toContain(`2 cm'den 4 cm'ye çıkınca modülü ${comma(slab(4).M / slab(2).M, 1)}, süresi ${comma(slab(4).ts / slab(2).ts, 1)} katına çıkar.`);
    // Çok geniş levhada kalınlık iki kat: modül iki kat, süre dört kat; kural kum kalıbındır ("Nerede bozulur?").
    expect(squash(card('thickness-doubles-time').whyWrong)).toBe('Kum kalıpta süre kalınlıkla değil, katılaşma modülünün karesiyle artar. Çok geniş bir levhada kalınlık iki katına çıkınca modül de iki katına, süre dört katına çıkar.');
    const wide = (t: number) => body(1e4 * 1e4 * t, 2 * 1e4 * 1e4 + 4 * 1e4 * t);
    expect([wide(4).M / wide(2).M, wide(4).ts / wide(2).ts]).toEqual([expect.closeTo(2, 2), expect.closeTo(4, 2)]);
    // 1000 cm³ çelik: 2,5 cm'lik levha 3 dakikada, küre 13 dakikaya yakın sürede; arası biçimle ulaşılır.
    expect(squash(card('more-metal-freezes-later').correct)).toContain('3 dakikada da 12 dakikada da katılaşabilir');
    expect(slab(2.5).ts).toBe(3);
    expect(3 * (Math.cbrt(3000 / (4 * Math.PI)) / 3) ** 2).toBeGreaterThan(12);
  });

  it('çözümlü örneğin sayıları elle hesaptan, "Sıra sende"nin cevapları modelden', () => {
    const { worked } = concept.data;
    const text = (i: number) => squash(worked.steps[i]!.text);
    const block = cube(10);
    const feeder = 6 * 1.2 * block.M;
    expect(squash(worked.intro)).toContain('Kenarı 10 cm olan çelik küp kum kalıba dökülüyor; kalıp sabiti 3 dk/cm².');
    expect(worked.steps.map((step) => step.latex ?? '')).toEqual([
      String.raw`M_{\text{küp}} = \frac{k^3}{6k^2} = \frac{k}{6}`, '', String.raw`M_{\text{besleyici}} = \frac{\pi D^3/4}{3\pi D^2/2} = \frac{D}{6}`, String.raw`t_s = B\,M^2`, '',
    ]);
    expect(text(0)).toContain(`10 cm / 6 = ${comma(block.M, 2)} cm`);
    expect(text(1)).toBe(`En az 1,2 katı: 1,2 × ${comma(block.M, 2)} cm = ${comma(1.2 * block.M, 2)} cm.`);
    expect(text(2)).toContain(`D = 6 × ${comma(1.2 * block.M, 2)} cm = ${feeder.toFixed(0)} cm.`);
    expect(feeder).toBeCloseTo(12, 9);
    expect(text(3)).toBe(`Küp ${minutes(block.ts)}'da, besleyici ${minutes(round(12).ts)}'da katılaşır: süresi küpünkinin 1,2² = 1,44 katı.`);
    expect(round(12).ts / block.ts).toBeCloseTo(1.44, 9);
    expect(text(4)).toContain(`Besleyicinin hacmi ${round(12).V.toFixed(0)} cm³, küpünki ${block.V} cm³.`);
    // Sıra sende: 3 cm'lik levha. V = 1200, A = 1040; M = 1,15 cm; D = 6 × 1,2 × M = 8,3 cm.
    const { given, fields } = worked.faded;
    expect(given).toEqual({ time: 0, d: 0, t: 3 });
    expect(fields.map(({ quantity }) => quantity)).toEqual(['plateModulus', 'needed']);
    expect([solve(given).plateModulus, solve(given).needed]).toEqual([expect.closeTo(1200 / 1040, 8), expect.closeTo((7.2 * 1200) / 1040, 8)]);
    expect([comma(1200 / 1040, 2), comma((7.2 * 1200) / 1040, 1)]).toEqual(['1,15', '8,3']);
    expect(squash(fields[0]!.hint)).toContain('Hacim 1200 cm³. Soğuyan yüzey alt, üst ve dört kenardır: 1040 cm².');
    expect([slab(3).V, slab(3).A]).toEqual([1200, 1040]);
  });
});
