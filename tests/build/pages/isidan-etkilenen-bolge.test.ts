import { describe, expect, it } from 'vitest';
import { quickness } from '@/components/sims/weld/geometry';
import { peakTemperature } from '@/lib/physics/weld';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { weldOf, type WeldParams } from '@/lib/sim/weld.sim';
import { ownWeld, thickPlate, thinPlate } from '../../unit/support/weld-own';
import { stringsIn } from '../support/content';
import { bodyProse, comma, conceptOf, gridOf, simOf, squash } from '../support/page';

const ITAB = 'me.manufacturing.welding.heat-affected-zone';

/**
 * ITAB sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, formüller, quiz, kartlar ve çözümlü
 * örnek. Sayılar elle yazılmış bağıntılardan ve ürünün fiziğinden ayrı bir hesaptan (`weld-own.ts`) gelir.
 */
describe('Isıdan Etkilenen Bölge (ITAB)', () => {
  const concept = conceptOf(ITAB);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults) as unknown as WeldParams;
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as WeldParams;
  type Solved = WeldParams & Record<'t85' | 'trail' | 'haz' | 'bead', number>;
  const solve = (p: WeldParams | SimParams) => sim.solve({ ...p }) as unknown as Solved;
  const axes = { t: gridOf(sim.range('t', {})), heat: gridOf(sim.range('heat', {})), t0: gridOf(sim.range('t0', {})) };
  const states = axes.t.flatMap((t) => axes.heat.flatMap((heat) => axes.t0.map((t0) => solve({ t, heat, t0 }))));
  const at = new Map(states.map((q) => [`${q.t}/${q.heat}/${q.t0}`, q]));
  /** Komşu ayar; aralığın dışında yoktur. */
  const next = ({ t, heat, t0 }: WeldParams, step: Partial<WeldParams>) =>
    at.get(`${t + (step.t ?? 0)}/${Math.round((heat + (step.heat ?? 0)) * 10) / 10}/${t0 + (step.t0 ?? 0)}`);
  type Challenge = (typeof config.challenges)[number];
  const [slow, narrow] = config.challenges as [Challenge, Challenge];
  const holds = (p: WeldParams | SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });

  /** Kapının iki levhası, bağımsız hesapla */
  const [thinOne, thickOne] = [ownWeld(defaults), ownWeld(shown)];
  const seconds = (value: number) => `${comma(value, 1)} s`;
  const hazOf = (own: typeof thinOne) => own.half(727) - own.half(1500);
  const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+/u).filter(Boolean);
  const paragraphs = concept.body.trim().split(/\n\s*\n/u).map((entry) => entry.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

  it('çekirdek süresi en çok 420 s; kapının tek doğru seçeneği iki soğuma süresinden çıkar', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    expect([defaults, shown]).toEqual([{ t: 10, heat: 1, t0: 20 }, { t: 30, heat: 1, t0: 20 }]);
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toBe(
      "Aynı yapı çeliğinden, yatık duran geniş iki levha: biri 10 mm, öbürü 30 mm kalın, ikisi de 20 °C'de. İkisinin de üst yüzüne aynı ayarla (1 kJ/mm) tek bir dikiş çekiliyor. Soğuyunca dikişin hemen yanı hangisinde daha sert ve gevrek olur?",
    );
    // Çabuk soğuyan sertleşir: doğru seçenek, süresi kısa olan levhadır.
    const harder = thickOne.t85 < thinOne.t85 ? 'kalin' : thinOne.t85 < thickOne.t85 ? 'ince' : 'ayni';
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([['ince', "10 mm'likte"], ['kalin', "30 mm'likte"], ['ayni', 'İkisinde aynı']]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([harder]);
    expect(harder).toBe('kalin');
    // Süreler birbirine yakın değildir: 3,7 kat; ITAB'ın genişliği ise neredeyse aynıdır.
    expect(thinOne.t85 / thickOne.t85).toBeCloseTo(3.7, 1);
    expect(hazOf(thinOne) / hazOf(thickOne)).toBeCloseTo(1.1, 1);
    for (const option of options) for (const own of [thinOne, thickOne]) expect(squash(option.feedback), option.id).toContain(seconds(own.t85));
  });

  it('kilitli kapının altındaki metin cevabı vermez: levhanın kalınlığı anılmaz', () => {
    const locked = [
      concept.data.hook, bodyProse(concept.body), concept.cards.selfExplainPrompt,
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => [entry.label, entry.note ?? '']), ...concept.cards.sticky.map((entry) => entry.text),
    ].map(squash);
    for (const text of locked) expect(text).not.toMatch(/(?<!\p{L})(?:kalın|ince)|(?:10|30) mm/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['haz']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['thick-plate-swallows-heat']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    const own = concept.misconceptions.find((entry) => gate.has(entry.id))!;
    for (const { text } of stringsIn(own.data)) expect(squash(text)).not.toMatch(/(?<!\p{L})(?:kalın|ince)|(?:10|30) mm/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved) => boolean;
    const sabit: Check = () => true;
    const once = (fact: boolean): Check => () => fact;
    /** Dikişin hemen dışında en yüksek sıcaklık iki sınırın arasındadır. */
    const between: Check = (q) => {
      const peak = peakTemperature(weldOf(q), q.bead / 2 + q.haz / 2, 0);
      return peak > 727 && peak < 1500;
    };
    const slower = (a: Solved, b: Solved) => a.t85 > b.t85;
    /** Komşu ayarda ısı girdisi ya da ön ısıtma artınca süre uzar, ITAB genişler. */
    const dials = (check: (more: Solved, q: Solved) => boolean): Check => (q) =>
      [next(q, { heat: 0.1 }), next(q, { t0: 10 })].every((more) => !more || check(more, q));
    const softer: Check = (q) => states.filter((_, i) => i % 97 === 0).every((other) => (other.trail < q.trail - 1e-6 ? quickness(other.t85) > quickness(q.t85) : true));
    const cold = states.filter((q) => q.heat === 1 && q.t0 === 20);
    const quick = once(seconds(thinOne.t85) === '11,5 s' && seconds(thickOne.t85) === '3,1 s');
    const done1 = (check: Check): Check => (q) => !holds({ t: q.t, heat: q.heat, t0: q.t0 }, slow) || check(q);
    const done2 = (check: Check): Check => (q) => !holds({ t: q.t, heat: q.heat, t0: q.t0 }, narrow) || check(q);
    const tenth = (value: number) => Math.round(value * 10) / 10;
    /** İkinci görevin başarı cümlesinin karşılaştırdığı hazır ayar */
    const thick = config.presets.find((preset) => preset.id === 'kalin')!;
    const reference = solve(sim.normalize(thick.values));
    /** `q` ayarının 12 mm'lik levhadaki eşi; ısı girdisi istenirse kısılır. */
    const thinned = (q: Solved, heat = q.heat) => at.get(`12/${heat}/${q.t0}`)!;
    /**
     * İkinci görevin ipucu `q` ayarından izlenir: 12 mm'de ısı girdisi ITAB 2,7 mm'ye inene dek ya da daha çok kısılır; süre
     * 4 s'ye varmadıysa ön ısıtma artar. Hangi ısı girdisinde durulursa durulsun ITAB yeniden 2,7 mm'yi aşmadan 4 s'ye varılır.
     */
    const hinted: Check = (q) => {
      const narrowed = axes.heat.filter((heat) => heat <= q.heat).map((heat) => thinned(q, heat)).filter((p) => tenth(p.haz) <= 2.7);
      const reached = narrowed.map((start) => {
        let p: Solved | undefined = start;
        while (p && tenth(p.t85) < 4) p = next(p, { t0: 10 });
        return p !== undefined && tenth(p.haz) <= 2.7;
      });
      return reached.length > 0 && !reached.includes(false);
    };

    const table: ReadonlyArray<[string, Check]> = [
      ['Kaynaklı bir parça bazen dikişten değil, dikişin birkaç milimetre yanından çatlar.', (q) => q.haz > 2 && q.haz < 5],
      ['Oysa orası hiç erimemiştir.', between],
      ['Orada ne değişti?', sabit],
      ["Aynı yapı çeliğinden, yatık duran geniş iki levha: biri 10 mm, öbürü 30 mm kalın, ikisi de 20 °C'de.", once(defaults.t === 10 && shown.t === 30 && defaults.t0 === 20 && shown.t0 === 20)],
      ['İkisinin de üst yüzüne aynı ayarla (1 kJ/mm) tek bir dikiş çekiliyor.', once(defaults.heat === 1 && shown.heat === 1)],
      ['Soğuyunca dikişin hemen yanı hangisinde daha sert ve gevrek olur?', sabit],
      // 10 mm'de 727 °C sınırı alt yüze varır; ince levha bağıntısı süreyi verir.
      ["10 mm'likte ısı alt yüze varır, sonra yalnızca yanlara yayılır: 800 °C'den 500 °C'ye 11,5 s'de inilir.", once(thinOne.half(727, 10) > 5 && Math.abs(thinOne.t85 / thinPlate(10, 1, 20) - 1) < 0.02)],
      ["30 mm'likte 3,1 s yeter; çabuk soğuyan çelik sertleşir.", quick],
      ["Kalın levhada ısı aşağıya da kaçar: 800 °C'den 500 °C'ye 3,1 s'de inilir.", once(thickOne.half(727, 30) < 0.05 && Math.abs(thickOne.t85 / thickPlate(1, 20) - 1) < 0.01)],
      ["10 mm'likte bu 11,5 s sürer; çabuk soğuyan çelik sertleşir.", quick],
      ["Giren ısı aynı, kaçtığı yol değil: 800 °C'den 500 °C'ye 10 mm'likte 11,5 s'de, 30 mm'likte 3,1 s'de inilir.", quick],
      ['Çabuk soğuyan çelik sertleşir.', quick],
      // "Ne oluyor?"
      ['Ark ilerlerken altındaki metali eritir; katılaşan metal dikiştir.', (q) => q.bead > 7],
      ["Dikişin hemen dışı erimez, ama 727 °C'yi geçer: çeliğin iç yapısı katı hâldeyken östenite dönmeye başlar, soğurken yeniden dönüşür.", between],
      ['Erimeden yapısı değişen bu şerit ısıdan etkilenen bölgedir (ITAB; ısı tesiri altındaki bölge de denir).', between],
      ['Östenitin neye döneceğini ne çabuk soğuduğu belirler.', softer],
      ['Genişliği şu an {haz}.', (q) => q.haz > 0],
      ["Ölçüsü, 800 °C'den 500 °C'ye inme süresidir: $t_{8/5}$.", (q) => Math.abs(q.trail - 5 * q.t85) < 1e-9],
      ['Süre uzunsa karbon yayılır, yumuşak ferrit ile perlit oluşur.', softer],
      ['Kısaysa karbon demirin içinde sıkışır: sert ve gevrek martenzit oluşur.', softer],
      ['Kaynak hızı sabitken, arkın kuyruğunda 800 ile 500 °C arasındaki bölüm kısaldıkça ardında kalan iz sertleşir.', softer],
      ['Isı girdisi (q/v), bir milimetre dikişe giren ısıdır: metale giren güç bölü kaynak hızı.', (q) => weldOf(q).input === 1000 * q.heat],
      ['Kaynakçı soğumayı iki ayarla yavaşlatır: ısı girdisini artırır ya da parçayı önceden ısıtır (ön ısıtma).', dials(slower)],
      ['İkisinin de bedeli aynıdır: ITAB genişler.', dials((more, q) => more.haz > q.haz)],
      ['Karbonu az çelik, çabuk soğusa da az sertleşir.', sabit],
      // Formül notu
      ['q/v ısı girdisi, T₀ kaynaktan önceki sıcaklık (°C), k ısı iletim katsayısıdır.', sabit],
      ['Isı metalin içine her yönde yayılabiliyorsa geçerlidir.', (q) => q.t < 30 || Math.abs(q.t85 / thickPlate(q.heat, q.t0) - 1) < 0.006],
      // "Akılda kalsın"
      ["ITAB erimeyen yerdir: 727 °C'yi geçmiş, erime sıcaklığına varmamış, iç yapısı katı hâlde değişmiştir.", between],
      ['Sertleşebilen çelikte sertliği soğuma süresi belirler: süre birkaç saniyeye inince sert ve gevrek martenzit oluşur.', softer],
      ['Isı girdisini artırmak da ön ısıtma da soğumayı yavaşlatır.', dials(slower)],
      ["İkisi de ITAB'ı genişletir.", dials((more, q) => more.haz > q.haz)],
      ["Bu sayfadaki levhalarda, ön ısıtmasız 1 kJ/mm'lik dikişin iki yanında yaklaşık 3 mm ITAB kalır.", once(cold.length === 11 && cold.every((q) => Math.round(q.haz) === 3))],
      ["Isı girdisini kısmak ITAB'ı neden hem daraltır hem sertleştirir?", (q) => [next(q, { heat: -0.1 })].every((less) => !less || (less.haz < q.haz && less.t85 < q.t85))],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler
      ["Levha en az 20 mm kalın olsun; soğuma süresini en az 5,5 s'ye çıkar.", done1((q) => q.t >= 20 && tenth(q.t85) >= 5.5)],
      ['t ≥ 20 mm, süre ≥ 5,5 s', done1((q) => q.t >= 20 && tenth(q.t85) >= 5.5)],
      ['Süreyi ısı girdisi de ön ısıtma da uzatır.', dials(slower)],
      ['İkisini birlikte artır, tablodaki soğuma süresini izle.', done1((q) => q.t85 > solve(shown).t85)],
      ['Soğuma yavaşladı.', done1((q) => q.t85 > solve(shown).t85)],
      ["Bedeli: ITAB 3 mm'yi aştı.", done1((q) => tenth(q.haz) > 3)],
      ["En az 12 mm'lik levhada ITAB en çok 2,7 mm, soğuma süresi en az 4 s olsun.", done2((q) => q.t >= 12 && tenth(q.haz) <= 2.7 && tenth(q.t85) >= 4)],
      ['t≥12, ITAB≤2,7 mm, süre≥4 s', done2((q) => q.t >= 12 && tenth(q.haz) <= 2.7 && tenth(q.t85) >= 4)],
      // İnceltmek şarttır: 16 mm ve üstünde ne ısı girdisi ne ön ısıtma, ITAB 2,7 mm'yi aşmadan süreyi 4 s'ye çıkarır.
      ["Levhayı 12 mm'ye kadar incelt: ısı aşağıya kaçamayınca soğuma yavaşlar.", (q) => q.t <= 12 || (thinned(q).t85 > q.t85 && (q.t < 16 || tenth(q.haz) > 2.7 || tenth(q.t85) < 4))],
      ["Sonra ısı girdisini kısıp ITAB'ı daralt; süre eksik kalırsa biraz ön ısıt.", hinted],
      // Fark tabloda da okunur; renk ölçeğinin işareti ITAB daralırken yumuşak uca kayar.
      [`Bu ITAB, "${thick.label}" ayarındakinden dardır, ama daha yavaş soğudu.`, done2((q) => tenth(q.haz) < tenth(reference.haz) && tenth(q.t85) > tenth(reference.t85))],
      ['Sertliği genişlik değil, soğuma süresi belirler.', done2((q) => q.haz < reference.haz && quickness(q.t85) < quickness(reference.t85))],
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
    expect(states).toHaveLength(11 * 7 * 14);
    const wrong = states.flatMap((q) => table.filter(([, check]) => check !== sabit && !check(q)).map(([sentence]) => `${sentence} ${JSON.stringify(q)}`));
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const printed = (q: Solved, id: string) => Number(formatById(sim, q as unknown as Record<string, number>, id).replace(/[^\d,]/gu, '').replace(',', '.'));
    const settings = ({ t, heat, t0 }: Solved): WeldParams => ({ t, heat, t0 });
    const mismatched = states.filter((q) => {
      const [t85, haz] = [printed(q, 't85'), printed(q, 'haz')];
      return holds(settings(q), slow) !== (q.t >= 20 && t85 >= 5.5) || holds(settings(q), narrow) !== (q.t >= 12 && haz <= 2.7 && t85 >= 4);
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
    const solutions = (challenge: Challenge) => states.filter((q) => holds(settings(q), challenge));
    expect(solutions(slow)).toHaveLength(40);
    expect(solutions(narrow)).toHaveLength(20);
    // İlk görev 20 mm ve üstündeki her kalınlıkta tamamlanır; ikincisi 12 ve 14 mm'de, dört ayrı ısı girdisiyle.
    expect([...new Set(solutions(slow).map((q) => q.t))]).toEqual([20, 22, 24, 26, 28, 30]);
    expect([[...new Set(solutions(narrow).map((q) => q.t))], [...new Set(solutions(narrow).map((q) => q.heat))].sort()]).toEqual([[12, 14], [0.6, 0.7, 0.8, 0.9]]);
    expect(states.filter((q) => holds(settings(q), slow) && holds(settings(q), narrow))).toEqual([]);
    // İkinci görevi tamamlayan her ayarda işaret ölçeğin sert yarısındadır: başarı cümlesi "sert değil" diyemez, karşılaştırır.
    expect(solutions(narrow).every((q) => quickness(q.t85) > 0.5)).toBe(true);
    const touches: SimParams[] = [{}, ...axes.t.map((t) => ({ t })), ...axes.heat.map((heat) => ({ heat })), ...axes.t0.map((t0) => ({ t0 }))];
    for (const start of [defaults, shown])
      for (const patch of touches)
        for (const challenge of config.challenges) expect(holds(sim.normalize(patch, { ...start }), challenge), JSON.stringify({ start, patch })).toBe(false);
    for (const preset of config.presets) {
      // Hazır ayarların hepsi üç değeri de yazar: başlangıçtan bağımsızdır.
      expect(Object.keys(preset.values).sort()).toEqual(['heat', 't', 't0']);
      for (const challenge of config.challenges) expect(holds(sim.normalize(preset.values), challenge), preset.id).toBe(false);
    }
  });

  it('hazır ayarlar ve gösteri: durum ve açıklamadaki sayılar bağımsız hesaptan', () => {
    const of = (id: string) => config.presets.find((preset) => preset.id === id)!;
    expect(config.presets.map(({ id, label }) => [id, label])).toEqual([['ince', 'İnce levha'], ['kalin', 'Kalın levha'], ['on-isitmali', 'Ön ısıtmalı kalın levha']]);
    // İlk ikisi kapının iki levhasıdır: açılış ve gösterinin sonu.
    expect([of('ince').values, of('kalin').values]).toEqual([defaults, shown]);
    expect(of('on-isitmali').values).toEqual({ ...shown, t0: 140 });
    const warmed = ownWeld({ ...shown, t0: 140 });
    const millimetres = (own: typeof warmed) => `${comma(hazOf(own), 1)} mm`;
    expect(squash(of('ince').description!)).toBe(`10 mm'lik levha: soğuma süresi ${seconds(thinOne.t85)}, ITAB ${millimetres(thinOne)}.`);
    expect(squash(of('kalin').description!)).toBe(`30 mm'lik levha, aynı ısı girdisi: soğuma süresi ${seconds(thickOne.t85)}, ITAB ${millimetres(thickOne)}.`);
    expect(squash(of('on-isitmali').description!)).toBe(`30 mm'lik levha önce 140 °C'ye ısıtıldı: soğuma süresi ${seconds(warmed.t85)}, ITAB ${millimetres(warmed)}.`);
  });

  it('formüller ve türetim tam metinleriyle; bağıntıları elle hesapla tutar', () => {
    const latex = Object.fromEntries(concept.data.formulas.map((entry) => [entry.id, entry.latex]));
    expect(latex).toEqual({
      kalin: String.raw`\begin{aligned} t_{8/5} = {} & \frac{q/v}{2\pi k}\Bigl(\frac{1}{500 - T_0} \\[4pt] & \quad - \frac{1}{800 - T_0}\Bigr) \end{aligned}`,
      ince: String.raw`\begin{aligned} t_{8/5} = {} & \frac{(q/v)^2}{4\pi k\,\rho c\,t^2}\Bigl(\frac{1}{(500 - T_0)^2} \\[4pt] & \quad - \frac{1}{(800 - T_0)^2}\Bigr) \end{aligned}`,
      gecis: String.raw`\begin{aligned} t_{\text{geçiş}}^{\,2} = {} & \frac{q/v}{2\rho c}\Bigl(\frac{1}{500 - T_0} \\[4pt] & \quad + \frac{1}{800 - T_0}\Bigr) \end{aligned}`,
    });
    // Ana formül: 1000 J/mm, k = 0,041 W/(mm·K), 20 °C.
    expect((1000 / (2 * Math.PI * 0.041)) * (1 / 480 - 1 / 780)).toBeCloseTo(thickOne.t85, 1);
    const limit = (heat: number, t0: number) => Math.sqrt(((1000 * heat) / (2 * 0.0045)) * (1 / (500 - t0) + 1 / (800 - t0)));
    // Geçiş kalınlığında iki bağıntı eşittir; daha ince levhada ince levhanınki daha uzun, daha kalında daha kısa süre verir.
    for (const [heat, t0] of [[1, 20], [0.6, 80], [1.2, 150]] as const) {
      const edge = limit(heat, t0);
      expect(thinPlate(edge, heat, t0) / thickPlate(heat, t0)).toBeCloseTo(1, 9);
      expect([thinPlate(0.8 * edge, heat, t0) > thickPlate(heat, t0), thinPlate(1.2 * edge, heat, t0) < thickPlate(heat, t0)]).toEqual([true, true]);
    }
    const notes = Object.fromEntries(concept.data.formulas.filter((entry) => entry.depth).map((entry) => [entry.id, squash(entry.note ?? '')]));
    expect(notes).toEqual({
      ince: 'Isı alt yüze varıp yalnızca yanlara yayılıyorsa geçerlidir. t levhanın kalınlığı, ρc hacimsel ısı kapasitesidir.',
      gecis: `Bu kalınlıkta iki bağıntı aynı süreyi verir: 1 kJ/mm ve 20 °C'de ${limit(1, 20).toFixed(0)} mm. Daha ince levhada ince levhanınki kullanılır; sınıra yakınken ikisi de kabadır.`,
    });
    // "Sınıra yakınken ikisi de kabadır": 16 ve 18 mm'de büyüğü modelden en az %6 fazla verir.
    for (const t of [16, 18]) expect(Math.max(thinPlate(t, 1, 20), thickPlate(1, 20)) / solve({ t, heat: 1, t0: 20 }).t85).toBeGreaterThan(1.05);

    expect(concept.data.derivation.map(({ latex: line }) => line ?? '')).toEqual([
      String.raw`T - T_0 = \frac{q/v}{2\pi k\,\tau}`,
      String.raw`\tau = \frac{q/v}{2\pi k\,(T - T_0)}`,
      String.raw`t_{8/5} = \tau_{500} - \tau_{800}`,
      String.raw`T - T_0 = \frac{q/v}{t\,\sqrt{4\pi k\,\rho c\,\tau}}`,
      String.raw`\ell = v\,t_{8/5}`,
    ]);
    // Eksende: çok kalın levhada fark 1/τ, çok incede 1/√τ ile azalır; katsayılar formüldekilerdir.
    const [deep, sheet] = [ownWeld({ t: 200, heat: 1, t0: 20 }), ownWeld({ t: 6, heat: 1, t0: 20 })];
    for (const tau of [4, 16]) {
      expect((deep.at(-5 * tau, 0, 0) - 20) / (1000 / (2 * Math.PI * 0.041 * tau))).toBeCloseTo(1, 6);
      expect((sheet.at(-5 * tau, 0, 0) - 20) / (1000 / (6 * Math.sqrt(4 * Math.PI * 0.041 * 0.0045 * tau)))).toBeCloseTo(1, 1);
    }
    expect(squash(concept.data.derivation[1]!.text)).toContain('Isı girdisi iki katına çıkınca her sıcaklığa iki kat geç inilir.');
    expect(ownWeld({ t: 200, heat: 2, t0: 20 }).tail(500) / deep.tail(500)).toBeCloseTo(2, 6);
    expect(squash(concept.data.derivation[3]!.text)).toContain('Fark süreyle değil, sürenin kareköküyle ters orantılıdır: soğuma yavaşlar.');
  });

  it('varsayımlar modelin sabitlerini ve ölçtüğü yeri yazar', () => {
    expect(concept.data.assumptions.map(squash)).toEqual([
      'Ark, üst yüzde sabit hızla (5 mm/s) ilerleyen nokta ısı kaynağıdır; ısı girdisi yalnızca metale giren ısıyı sayar',
      'Levhanın eni ve boyu sınırsızdır; üst ve alt yüzünden havaya ısı çıkmaz',
      'Isıl özellikler sıcaklıkla değişmez: k = 41 W/(m·K) (kaynak kitaplarında λ), ρc = 4,5 MJ/(m³·K). Katılaşma ısısı hesaba girmez',
      "Kalın levhada süre kuramsal bağıntıdandır. Kaynak standardının ölçüme dayalı bağıntısı yaklaşık 1,6 katını verir: 30 mm, 1 kJ/mm ve 20 °C'de 3,1 değil 5,3 s. Hangi ayarın süreyi ne yöne ittiği değişmez",
      "Dikiş 1500 °C'yi, ITAB 727 °C'yi gören yerde biter; genişlikler üst yüzde ölçülür",
      "Soğuma süresi dikişin ekseninde hesaplanır; ITAB'ın 1000 °C'yi geçen bölümünde fark %12'yi aşmaz",
      'Çelik, sertleşebilen bir yapı çeliğidir ve kaynak tek pasodur',
      'ITAB tek renkle çizilir. Gerçekte sertlik dikişin kenarından dışa doğru değişir',
    ]);
    // Standardın kalın levha bağıntısı (hakem bekliyor): (6700 − 5·T₀)·(q/v)·(1/(500 − T₀) − 1/(800 − T₀)), q/v kJ/mm.
    const measured = (heat: number, t0: number) => (6700 - 5 * t0) * heat * (1 / (500 - t0) - 1 / (800 - t0));
    const theory = (heat: number, t0: number) => ((1000 * heat) / (2 * Math.PI * 0.041)) * (1 / (500 - t0) - 1 / (800 - t0));
    expect(measured(1, 20).toFixed(1)).toBe('5.3');
    for (const t0 of axes.t0) expect(measured(1, t0) / theory(1, t0), `${t0} °C`).toBeGreaterThan(1.5);
    for (const t0 of axes.t0) expect(measured(1, t0) / theory(1, t0), `${t0} °C`).toBeLessThan(1.75);
  });

  it('quiz: doğru seçenekler, tam metinleriyle; benzer uzunlukta, doğru harf değişir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt), labels: item.options.map(({ label }) => squash(label)) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: şeritte en yüksek sıcaklık 727 ile 1500 °C arasındadır: erimez, ama dönüşür.
    expect(q1.ask).toBe('Kaynaklı bir çeliğin kesiti asitle dağlandı; dikişin kenarında rengi farklı bir şerit göründü. Oradaki metale kaynakta ne oldu?');
    expect(q1.labels).toEqual(['Eridi ve yeniden katılaştı', 'Isındı, yapısı aynı kaldı', 'Katı kaldı, yapısı değişti']);
    expect(q1.right).toBe('Katı kaldı, yapısı değişti');
    expect(q1.why).toBe("Eriyen metal dikişte kaldı. Şerit 727 °C'yi geçti ama erimedi; yapısı değiştiği için farklı göründü.");
    // q2: ısı girdisi azaldıkça ITAB daralır ve çabuk soğur; en küçük ısı girdisi en dar ve en çabuk soğuyandır.
    const heats = axes.heat.map((heat) => solve({ ...shown, heat }));
    expect(heats.map(({ haz }) => haz)).toEqual(heats.map(({ haz }) => haz).sort((a, b) => a - b));
    expect(heats.map(({ t85 }) => t85)).toEqual(heats.map(({ t85 }) => t85).sort((a, b) => a - b));
    expect(q2.ask).toBe('Sertleşebilen çelikten bir kirişe ark bir an değip söndü. Usta "Isı çok azdı, bir şey olmaz" diyor. Değdiği yerin çevresinde ne beklersin?');
    expect(q2.labels).toEqual(['Dar, sert bir şerit', 'Dar, yumuşak bir şerit', 'Geniş, yumuşak bir şerit']);
    expect(q2.right).toBe('Dar, sert bir şerit');
    expect(q2.why).toBe('Az ısı dar bir yeri ısıtır; orası çok çabuk soğur ve martenzite döner.');
    // q3: ısı üç yana yayılınca her yana 2/3'ü düşer; ince levhada süre ısı girdisinin karesiyle kısalır.
    expect(thinPlate(10, 2 / 3, 20)).toBeLessThan(0.5 * thinPlate(10, 1, 20));
    expect(q3.ask).toBe('Aynı çelik, kalınlık ve ayarla iki dikiş: biri düz levhada, öbürü T birleşimin köşesinde. Isı düz levhada iki yana, köşede üç yana yayılır. Hangisinin yanı daha gevrek olur?');
    expect(q3.labels).toEqual(['Düz levhadakinin', 'Köşedekinin', 'İkisininki eşit']);
    expect(q3.right).toBe('Köşedekinin');
    expect(q3.why).toBe("Yol çoğalınca 800 °C'den 500 °C'ye daha çabuk inilir: daha çok martenzit oluşur.");
    expect(quiz.map(({ correct }) => correct)).toEqual(['c', 'a', 'b']);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...paragraphs, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('tekrar kartları ve yanılgı kartları tam metinleriyle', () => {
    expect(concept.cards.flashcards.map(({ front }) => squash(front))).toEqual([
      'ITAB ile dikiş arasındaki fark nedir?', 't₈/₅ neyi ölçer? Kısa olursa ne olur?', 'Kaynakçı soğumayı hangi iki ayarla yavaşlatır, bedeli nedir?', 'Aynı dikiş neden kalın levhada daha sert bir ITAB bırakır?',
    ]);
    expect(concept.cards.flashcards.map(({ back }) => squash(back))).toEqual([
      "Dikiş eriyip katılaşan metaldir. ITAB erimez: 727 °C'yi geçer ve iç yapısı katı hâlde değişir.",
      "800 °C'den 500 °C'ye inme süresini. Sertleşebilen çelikte kısa süre, ITAB'da sert ve gevrek martenzit demektir.",
      "Isı girdisini artırarak ve ön ısıtma yaparak. İkisi de ITAB'ı genişletir.",
      `Isı aşağıya da kaçar, şerit çabuk soğur: 1 kJ/mm ve 20 °C'de t₈/₅ 10 mm'lik levhada ${seconds(thinOne.t85)}, 30 mm'likte ${seconds(thickOne.t85)}'dir.`,
    ]);
    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    expect(squash(card('haz-is-remelted-metal').correct)).toBe('Sınırı iki sıcaklık çizer: içeride erime sıcaklığı, dışarıda 727 °C. Bu ikisinin arasında kalan metal katı hâlde dönüşür.');
    expect(squash(card('less-heat-is-always-safer').whyWrong)).toBe("ITAB gerçekten daralır, ama daha çabuk da soğur. Sertleşebilen çelikte bu, dar şeridin gevrek martenzite dönmesi demektir.");
    expect(squash(card('thick-plate-swallows-heat').correct)).toBe("Levhanın ne kadar ısındığına değil, dikişin yanındaki şeridin 800 °C'den 500 °C'ye ne kadar sürede indiğine bak.");
  });

  it('çözümlü örneğin sayıları elle hesaptan, "Sıra sende"nin cevapları modelden', () => {
    const { worked } = concept.data;
    const text = (i: number) => squash(worked.steps[i]!.text);
    const power = 0.8 * 25 * 200;
    const input = power / 5;
    const factor = input / (2 * Math.PI * 0.041);
    const time = (t0: number) => factor * (1 / (500 - t0) - 1 / (800 - t0));
    expect(squash(worked.intro)).toBe(
      "Kalın bir çelik kirişe 25 V ve 200 A ile dikiş çekiliyor; ark gücünün %80'i metale giriyor, kaynak hızı 5 mm/s. k = 0,041 W/(mm·K). Kiriş 20 °C'deyken ve 120 °C'ye ısıtılmışken soğuma süresi ne olur?",
    );
    expect(worked.steps.map((step) => step.latex ?? '')).toEqual(['', '', String.raw`\frac{q/v}{2\pi k}`, '', '']);
    expect(text(0)).toBe(`q = 0,80 × 25 V × 200 A = ${power} W`);
    expect(text(1)).toBe(`q/v = ${power} W / (5 mm/s) = ${input} J/mm = ${comma(input / 1000, 1)} kJ/mm`);
    expect(text(2)).toBe(`${input} J/mm / (2π × 0,041 W/(mm·K)) = ${factor.toFixed(0)} s·K`);
    expect(text(3)).toBe(`500 − 20 = 480 ve 800 − 20 = 780. ${factor.toFixed(0)} s·K × (1/480 K − 1/780 K) = ${seconds(time(20))}`);
    expect(text(4)).toBe(`500 − 120 = 380 ve 800 − 120 = 680. ${factor.toFixed(0)} s·K × (1/380 K − 1/680 K) = ${seconds(time(120))}: süre ${comma(time(120) / time(20), 1)} katına çıktı.`);
    // Sıra sende: 1200 J/mm, 100 °C. (1200/0,2576)·(1/400 − 1/700) = 4,99 s; 5 mm/s ile 25 mm.
    const { given, fields, prompt } = worked.faded;
    expect(given).toEqual({ t: 30, heat: 1.2, t0: 100 });
    expect(squash(prompt)).toBe("30 mm'lik levhaya 1,2 kJ/mm ısı girdisiyle dikiş çekiliyor. Levha önce 100 °C'ye ısıtıldı, kaynak hızı 5 mm/s, k = 0,041 W/(mm·K). Soğuma süresini ve bu sürede arkın aldığı yolu bul.");
    expect(fields.map(({ quantity, unit }) => [quantity, unit])).toEqual([['t85', 's'], ['trail', 'mm']]);
    const byHand = thickPlate(1.2, 100);
    expect(byHand).toBeCloseTo(4.99, 2);
    // Elle bulunan cevap, modelden gelen cevabın kabul payının (%5) çok içindedir.
    expect(Math.abs(solve(given).t85 / byHand - 1)).toBeLessThan(0.006);
    expect(solve(given).trail / (5 * byHand)).toBeCloseTo(1, 2);
    expect(fields.map(({ hint }) => squash(hint))).toEqual(["Levha, ana formülün geçerli olacağı kadar kalındır. Isı girdisini 1200 J/mm yaz; parantezin içi 1/400 − 1/700'dür.", 'Yol, kaynak hızı ile soğuma süresinin çarpımıdır.']);
  });

  it('gerçek dünya kartları: hükümler ve açtıkları hazır ayar', () => {
    expect(concept.data.applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([
      ['on-isitma', 'genuine', 'on-isitmali'], ['lazer', 'genuine', undefined], ['su-verilmis', 'partial', undefined], ['renkli-serit', 'misattributed', undefined],
    ]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['yavaslat', 'on-isitma'], ['dar-ama-yavas', 'lazer']]);
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    expect(card('su-verilmis')).toBe("Vinç kolu gibi parçalarda çelik çoğu kez önceden su verilip menevişlenmiştir. Kaynak, 727 °C'ye varmayan bir şeridi de yeniden menevişler: orası sertleşmez, yumuşar. Böyle çelikte ITAB bu yüzden daha geniştir ve ısı girdisine bir üst sınır da konur.");
    // Kartın düğmesi, kartın söylediği aralıkta bir ön ısıtma açar.
    expect(card('on-isitma')).toContain('100 ile 150 °C arasına ısıtır');
    expect(config.presets.find(({ id }) => id === 'on-isitmali')!.values.t0).toBe(140);
    // İkinci görevin açtığı kart onun karşıt örneğidir: ısı girdisi az olunca ITAB hem dardır hem çok çabuk soğur.
    expect(squash(concept.data.applications.find(({ id }) => id === 'lazer')!.description)).toBe(
      'Lazer ısıyı dar bir çizgiye, yüksek hızla verir: ısı girdisi az, ITAB çok dardır. Sertleşebilen çelikte bu ITAB çok sert olur; nedeni dar oluşu değil, çok çabuk soğumasıdır. Kimi üretimde dikiş bu yüzden hemen ardından yeniden ısıtılır.',
    );
    const [least, ...more] = axes.heat.map((heat) => solve({ ...shown, heat }));
    expect(more.every((q) => q.haz > least!.haz && q.t85 > least!.t85)).toBe(true);
  });
});
