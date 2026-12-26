import { describe, expect, it } from 'vitest';
import { formatById } from '@/lib/sim/display';
import { evaluateConditions } from '@/lib/sim/conditions';
import { modelState } from '@/lib/sim/validity';
import { PITOT_ALTITUDE_KM, PITOT_CAL_DENSITY } from '@/lib/sim/venturi.sim';
import { AIR_GAMMA, AIR_R, ISA_EXPONENT, ISA_LAPSE_PER_KM, ISA_P0, ISA_T0, isa } from '@/lib/physics/atmosphere';
import { MACH_LIMIT } from '@/lib/physics/venturi';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, CARD_KEY, comma, conceptOf, CONCEPTS, gridOf, PROSE_KEY, quantityOf, simOf, squash } from '../support/page';

const PITOT = 'me.fluid-mechanics.bernoulli.pitot-tube';

describe('sayfaya özgü iddialar', () => {
  /**
   * Pitot Tüpü sayfasında ulaşılabilen bütün durumlar: üç irtifa × gerçek hava hızının her adımı (10-80 m/s,
   * adım 1). Başka kontrol yoktur; kesit, dış basınç ve kayıp sabittir (`viewOptions.pitot.fixed`), tek hazır
   * ayar da her parametreyi verir.
   */
  const pitotStates = () => {
    const concept = conceptOf(PITOT);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const speeds = gridOf(sim.range('v1', defaults));
    const fluid = sim.params.find((param) => param.id === 'fluid');
    if (fluid?.kind !== 'choice') throw new Error('Pitot: irtifa bir seçim olmalı');
    const altitudes = fluid.options.map((option) => option.value);
    const states = altitudes.flatMap((altitude) => speeds.map((v1) => sim.normalize({ fluid: altitude, v1 }, defaults)));
    const solve = (params: SimParams) => sim.solve(params) as Record<string, number>;
    const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
    const at = (altitude: string, v1: number) => sim.normalize({ fluid: altitude, v1 }, defaults);
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    return { concept, sim, config, defaults, speeds, altitudes, states, solve, show, at, shown };
  };

  it('Pitot: her durumda Ma < 0,3, uyarı yok ve model geçerli; kontroller hız ve irtifa, tek hazır ayar', () => {
    const { sim, config, defaults, speeds, altitudes, states, solve, at } = pitotStates();
    expect(altitudes).toEqual(['isa0', 'isa3', 'isa6']);
    expect(altitudes.map((altitude) => PITOT_ALTITUDE_KM[altitude as keyof typeof PITOT_ALTITUDE_KM])).toEqual([0, 3, 6]);
    expect([speeds[0], speeds.at(-1), speeds.length]).toEqual([10, 80, 71]);
    expect(states).toHaveLength(213);
    let largest = 0;
    for (const params of states) {
      const n = solve(params);
      const where = JSON.stringify(params);
      expect([n.cavitating, n.unphysical, n.belowAtmosphere, n.compressibilityWarning, modelState(sim, n as never)], where).toEqual([
        false,
        false,
        false,
        false,
        'ok',
      ]);
      expect(n.lossPressure, where).toBe(0);
      // Ma o irtifanın ses hızıyla: v₁/a. Düz akımda v₂ = v₁.
      expect(n.mach2, where).toBeCloseTo(n.v1! / isa(PITOT_ALTITUDE_KM[params.fluid as keyof typeof PITOT_ALTITUDE_KM]).soundSpeed, 12);
      expect(n.mach2!, where).toBeLessThan(MACH_LIMIT);
      // Gösterge farkı deniz seviyesi yoğunluğuyla hıza çevirir: V_g = V·√(ρ/ρ₀); V − V_g ve oran aynı modelden.
      expect(n.vIndicated, where).toBeCloseTo(n.v1! * Math.sqrt(n.rho! / PITOT_CAL_DENSITY), 9);
      expect(n.vLag, where).toBeCloseTo(n.v1! - n.vIndicated!, 9);
      expect(n.indicatedRatio, where).toBeCloseTo(n.vIndicated! / n.v1!, 12);
      largest = Math.max(largest, n.mach2!);
    }
    // En büyük Ma 6 km ve 80 m/s'de, 0,26'nın altında (sim yorumu "Ma < 0,26").
    expect(largest).toBeCloseTo(solve(at('isa6', 80)).mach2!, 12);
    expect(largest).toBeLessThan(0.26);
    // Kontroller yalnızca gerçek hava hızı ve irtifa; çizim Pitot sondası.
    expect(config.primary).toEqual(['v1', 'fluid']);
    expect(config.secondary).toEqual([]);
    expect(config.view).toEqual({ pitot: true });
    expect(config.defaults).toEqual({ fluid: 'isa6', v1: 50, a2: 50, p1: 0, loss: false });
    // Tek hazır ayar: deniz seviyesinde 50 m/s, ibre ile pembe işaret çakışır (gösterge hızı = gerçek hız).
    expect(config.presets.map((preset) => preset.id)).toEqual(['deniz']);
    const sea = sim.normalize(config.presets[0]!.values, defaults);
    expect(sea).toEqual({ ...defaults, fluid: 'isa0', v1: 50 });
    expect(solve(sea).vIndicated).toBeCloseTo(50, 9);
    expect(solve(sea).vLag).toBeCloseTo(0, 9);
    const others = CONCEPTS.filter((entry) => entry.data.canonical_id !== PITOT).flatMap((entry) => entry.data.sim?.presets ?? []);
    expect(others.map((other) => other.id)).not.toContain('deniz');
  });

  it('Pitot: görevler ızgarada komşu adımlarda tamamlanır; hedefler mutlak, onaylar tamamlayan her durumda doğru', () => {
    const { sim, config, defaults, speeds, altitudes, states, solve, show, at, shown } = pitotStates();
    type Challenge = (typeof config.challenges)[number];
    const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    // Açılıştan, gösterinin sonundan ve hazır ayardan (ikisinin üstüne uygulanmış) hiçbir görev tamamlanmaz.
    const presets = config.presets.flatMap((preset) => [defaults, shown].map((idle) => sim.normalize(preset.values, idle)));
    expect(shown).toEqual({ ...defaults, v1: 74 });
    for (const challenge of config.challenges) {
      for (const params of [defaults, shown, ...presets]) expect(holds(params, challenge), `${challenge.id} ${JSON.stringify(params)}`).toBe(false);
    }
    const [indicated, lag] = config.challenges as [Challenge, Challenge];
    expect([indicated.id, lag.id]).toEqual(['gosterge-50', 'aciklik-20']);
    const completing = (challenge: Challenge) => states.filter((params) => holds(params, challenge));
    const byAltitude = (challenge: Challenge) =>
      Object.fromEntries(altitudes.map((altitude) => [altitude, completing(challenge).filter((p) => p.fluid === altitude).map((p) => p.v1)]));
    expect(byAltitude(indicated)).toEqual({ isa0: [], isa3: [], isa6: [67, 68, 69] });
    expect(byAltitude(lag)).toEqual({ isa0: [], isa3: [], isa6: [76, 77, 78, 79, 80] });
    // 3 km'de ve deniz seviyesinde ikinci görev fiziksel olarak ulaşılamaz: en büyük açıklık 20 m/s'nin altında.
    expect(solve(at('isa3', 80)).vLag).toBeLessThan(20);
    for (const challenge of [indicated, lag]) {
      const found = byAltitude(challenge).isa6 as number[];
      expect(found.length).toBeGreaterThanOrEqual(2);
      expect(found.every((v, i) => i === 0 || speeds.indexOf(v) === speeds.indexOf(found[i - 1]!) + 1), challenge.id).toBe(true);
    }

    // T1: hedef koşulu aynen anlatır (6 km, 49 ≤ V_g ≤ 51); ipucu yön vermez (açılıştan artırılır, gösteri sonundan azaltılır).
    expect(indicated.conditions).toEqual([
      { quantity: 'fluid', op: 'is', value: 'isa6' },
      { quantity: 'vIndicated', op: 'gte', value: 49 },
      { quantity: 'vIndicated', op: 'lte', value: 51 },
    ]);
    expect(squash(indicated.goal)).toBe("6 km'de gösterge hızını 49-51 m/s arasına getir.");
    expect(solve(defaults).vIndicated).toBeLessThan(49);
    expect(solve(shown).vIndicated).toBeGreaterThan(51);
    expect(squash(indicated.hint ?? '')).toBe('Gösterge hızı okuması 50 m/s dolayına gelene kadar hızı ayarla; pembe işaret nerede duruyor?');
    for (const text of [indicated.goal, indicated.hint ?? '', indicated.success, lag.goal, lag.hint ?? '', lag.success]) {
      expect(text).not.toMatch(/artır|azalt|indir|yükselt|çıkar|katına/u);
    }
    // Onay: gösterge 50 dolayında (49-51), gerçek hız 67-69 m/s; fark deniz seviyesinde 50 m/s'nin farkının ±%5'inde.
    const solvedT1 = completing(indicated).map((params) => solve(params));
    const [low, high] = [Math.min(...solvedT1.map((n) => n.v1!)), Math.max(...solvedT1.map((n) => n.v1!))];
    expect(squash(indicated.success)).toBe(
      `Gösterge 50 dolayında, uçak havaya göre ${low}-${high} m/s ile gidiyor. Okunan fark, deniz seviyesinde yaklaşık 50 m/s'nin farkı.`,
    );
    const sea50 = solve(at('isa0', 50)).dyn1!;
    for (const n of solvedT1) {
      expect(Math.abs(n.vIndicated! - 50)).toBeLessThanOrEqual(1);
      expect(Math.abs(n.dyn1! / sea50 - 1)).toBeLessThan(0.05);
    }
    // Kanat yalnızca gövdede ve "Akılda kalsın"da: başarı cümlesi onu tekrar etmez.
    expect(indicated.success).not.toMatch(/kanat/u);

    // T2: V − V_g > 20 (kesin büyük, hedef "geçsin" der); onay "20 m/s'yi geçti" ve 6 km'de oran 0,73: tamamlayan her durumda.
    expect(lag.conditions).toEqual([{ quantity: 'vLag', op: 'gt', value: 20 }]);
    expect(squash(lag.goal)).toBe("Gerçek hava hızı ile gösterge hızı arasındaki açıklık 20 m/s'yi geçsin.");
    expect(squash(lag.success)).toBe(`Açıklık 20 m/s'yi geçti, ama oran aynı: 6 km'de gösterge her hızda gerçek hızın yaklaşık ${show(at('isa6', 50), 'indicatedRatio')}'ü.`);
    for (const params of completing(lag)) {
      const n = solve(params);
      expect(n.vLag!).toBeGreaterThan(20);
      expect(params.fluid).toBe('isa6');
      expect(show(params, 'indicatedRatio')).toBe('0,73');
    }
    // "her hızda": 6 km'de oran hızdan bağımsız.
    expect(new Set(speeds.map((v1) => show(at('isa6', v1), 'indicatedRatio')))).toEqual(new Set(['0,73']));

    // Öğrenci koşulu tabloda okur: her durumda, tablonun yuvarladığı değer koşulu ham değerle aynı biçimde
    // karşılar ya da karşılamaz. (75 m/s'de açıklık 19,96, tabloda "20,0": "en az 20" deseydi tamamlanmamış
    // bir görevin hedefini tablo karşılanmış gösterirdi; "20'yi geçsin" demek, 20,0'ı dışarıda bırakır.)
    const compare = (op: string, a: number, b: number) => (op === 'lt' ? a < b : op === 'lte' ? a <= b : op === 'gt' ? a > b : a >= b);
    const mismatched: string[] = [];
    const numeric = (condition: Challenge['conditions'][number]) =>
      'op' in condition && typeof condition.value === 'number' && ['lt', 'lte', 'gt', 'gte'].includes(condition.op);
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

  it('Pitot: çekirdekte Mach sayısı, yolcu uçağı ve kapının yönü yok; kanat iddiası bir kez gövdede, bir kez "Akılda kalsın"da', () => {
    const { concept, config } = pitotStates();
    const { data, cards } = concept;
    const body = squash(bodyProse(concept.body));
    const sticky = cards.sticky.map((entry) => squash(entry.text));
    const core = [
      data.hook,
      data.predict.prompt,
      ...data.predict.options.map((option) => option.label),
      ...stringsIn(config.challenges).map((entry) => entry.text),
      ...stringsIn(config.presets).map((entry) => entry.text),
      data.formulas[0]!.label,
      data.formulas[0]!.note ?? '',
      body,
      ...stringsIn(cards.quiz).map((entry) => entry.text),
      ...sticky,
      cards.selfExplainPrompt,
    ].map(squash);
    const coreText = core.join('\n');
    // Mach sayısı çekirdekte yazılmaz (ne sayı ne canlı değer); yolcu uçağı yalnızca Derinleş'te, sayısız.
    expect(coreText).not.toMatch(/Mach|(?<!\p{L})Ma(?!\p{L})/u);
    expect(concept.body).not.toMatch(/<Canli id="mach2"/u);
    expect(coreText).not.toMatch(/yolcu/iu);
    expect(data.formulas.filter((formula) => !formula.depth).map((formula) => formula.id)).toEqual(['pitot']);
    const everything = [
      ...stringsIn(data).filter((entry) => PROSE_KEY.test(entry.at)).map((entry) => entry.text),
      body,
      ...stringsIn(cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)).map((entry) => entry.text),
    ];
    const sentences = everything.flatMap((text) => squash(text).split(/(?<=[.!?])\s+/u));
    const airliner = sentences.filter((sentence) => /yolcu/iu.test(sentence));
    expect(airliner.length).toBeGreaterThan(0);
    expect(airliner.filter((sentence) => /\d/.test(sentence))).toEqual([]);

    // Kilitli kapının altındaki gövde kapının cevabının yönünü söylemez: gövdede elle yazılmış sayı yok,
    // kapının cevabı olan büyüklük (gösterge hızı) ve ondan türeyenler canlı yazılmaz, yön sözcükleri yok.
    expect(body).not.toMatch(/\d/);
    expect(concept.body).not.toMatch(/<Canli id="(?:vIndicated|vLag|indicatedRatio|dyn1|rho)"/u);
    expect(body.toLocaleLowerCase('tr')).not.toMatch(/yüksekte|yanlış|küçü|düşük|(?<!\p{L})az(?!\p{L})|azal|fazla|seyrek|büyü/u);
    // Delikler lejanttaki terimlerle; "durma deliği durma basıncını" tekrarı yok.
    expect(body).not.toMatch(/durma deliği durma/u);
    for (const phrase of [
      'Simülasyondaki sonda, uçağın Pitot tüpüdür. Durma deliği öne bakar: hava orada durur ve p₀ okunur.',
      'Statik delikler yandadır: hava önlerinden akıp geçer ve p okunur.',
      'Gösterge yalnızca farkı, ½ρV²\'yi ölçer.',
      'Göstergedeki hız yazıları, bu farkın deniz seviyesi havasındaki karşılığıdır.',
      'pembe işaret gerçek hava hızını',
      'ibre mi kıpırdıyor, işaret mi, hiçbiri mi?',
      // Taşıma ½ρV² ile yalnızca hücum açısı değişmezken orantılıdır: koşul cümlede durur.
      'Kanadın taşıması da, hücum açısı (kanadın havaya eğimi) aynıyken, ½ρV² ile orantılıdır: gösterge kanadın hissettiği farkı okur. Bu yüzden pilot tutunma hızını, yani havada kalmaya yeten hızı, göstergeden izler.',
    ]) {
      expect(body).toContain(phrase);
    }
    // Kanadın taşıması modelde yoktur: iddia çekirdekte iki kez (gövde, "Akılda kalsın"); "pilot gösterge hızıyla uçar" yok.
    expect(core.filter((text) => /taşıması da/u.test(text))).toHaveLength(2);
    expect(sticky.filter((text) => /taşıması da/u.test(text))).toHaveLength(1);
    expect(everything.join('\n')).not.toMatch(/gösterge hızıyla uçar/u);
    // Quizin hiçbir cevabı gövdede ya da "Akılda kalsın"da aynen yazmaz; hiçbir madde kapının sorusunu tekrar etmez.
    for (const item of cards.quiz) {
      if (item.type !== 'choice') continue;
      const answer = squash(item.options.find((option) => option.id === item.correct)!.label);
      for (const text of [body, ...sticky]) expect(text, item.id).not.toContain(answer);
      expect(squash(item.prompt)).not.toBe(squash(data.predict.prompt));
    }
  });

  it('Pitot: metindeki her sayı modelden, standart atmosferden ya da görevlerin sınırlarından gelir (0,73 dahil)', () => {
    const { concept, sim, config, defaults, speeds, show, at, solve } = pitotStates();
    const { data, cards } = concept;
    const texts = [
      ...stringsIn(data).filter((entry) => PROSE_KEY.test(entry.at)).map((entry) => ({ at: entry.at, text: entry.text })),
      { at: 'body', text: bodyProse(concept.body) },
      ...stringsIn(cards)
        .filter((entry) => !CARD_KEY.test(entry.at))
        .map((entry) => ({ at: `cards.${entry.at}`, text: entry.text })),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => ({ at: `${entry.id}.${item.at}`, text: item.text }))),
    ];
    const isa0 = isa(0);
    const isa3 = isa(3);
    const isa6 = isa(6);
    const c = (value: number, digits: number) => comma(value, digits);
    // Çözümlü örnek: 3 km'de gösterge 45 m/s. Gerçek hız modelde vIndicated = 45 olan hızdır.
    const shown45 = 45 / Math.sqrt(isa3.density / PITOT_CAL_DENSITY);
    // Normalleştirme hızı kaydırıcının adımına yuvarlardı: örnek ızgarada olmayan bir hızdır, doğrudan çözülür.
    const example: SimParams = { ...defaults, fluid: 'isa3', v1: shown45 };
    expect(solve(example).vIndicated).toBeCloseTo(45, 9);
    const known = new Map<string, string>([
      // Standart atmosfer (atmosphere.ts) ve sayfadaki irtifalar
      [c(ISA_T0, 2), 'T₀'],
      [c(ISA_LAPSE_PER_KM, 1), 'L'],
      [String(ISA_P0).replace(/(\d)(?=(\d{3})+$)/u, '$1 '), 'p₀'],
      [c(ISA_EXPONENT, 4), 'basınç üssü'],
      [c(AIR_R, 2), 'R'],
      [c(AIR_GAMMA, 1), 'γ'],
      [c(isa3.temperature, 2), 'T (3 km)'],
      [c(isa3.pressure / 1000, 1), 'p (3 km) [kPa]'],
      [c(isa3.density, 3), 'ρ (3 km)'],
      [c(isa3.soundSpeed, 1), 'a (3 km)'],
      [c(isa6.density, 3), 'ρ (6 km)'],
      [c(isa6.soundSpeed, 1), 'a (6 km)'],
      [c(isa0.density, 3), 'ρ₀'],
      ['0', 'irtifa'],
      ['3', 'irtifa'],
      ['6', 'irtifa'],
      [c(MACH_LIMIT, 1), 'Ma sınırı'],
      ['1', 'oran 1 (deniz seviyesi)'],
      ['2', 'farktan hız bağıntısındaki 2'],
      // Model: kapı (açılış), hazır ayar, görevler, quiz, çözümlü örnek ve "Sıra sende"
      [show(defaults, 'vIndicated').replace(/ m\/s$/u, ''), 'açılışta gösterge hızı'],
      [show(at('isa0', 50), 'vIndicated').replace(/ m\/s$/u, ''), 'deniz seviyesinde 50 m/s'],
      [String(Math.round(solve(at('isa0', 50)).dyn1!)), 'deniz seviyesinde 50 m/s farkı [Pa]'],
      [show(at('isa6', 50), 'indicatedRatio'), 'gösterge oranı (6 km)'],
      [show(at('isa3', 50), 'indicatedRatio'), 'gösterge oranı (3 km)'],
      [show(at('isa3', 40), 'vLag').replace(/ m\/s$/u, ''), 'q2: 3 km, 40 m/s açıklığı'],
      [show(at('isa3', 80), 'vLag').replace(/ m\/s$/u, ''), 'q2: 3 km, 80 m/s açıklığı'],
      [c(50 / Math.sqrt(isa6.density / PITOT_CAL_DENSITY), 1), 'q3: 6 km, gösterge 50 m/s için gerçek hız'],
      [c(50 * (PITOT_CAL_DENSITY / isa6.density), 1), 'q3: karekökü unutulmuş çeldirici'],
      [String(Math.round(0.5 * PITOT_CAL_DENSITY * 45 * 45)), 'çözümlü örnek: fark [Pa]'],
      [c(solve(example).v1!, 1), 'çözümlü örnek: gerçek hız'],
      [show(example, 'mach2'), 'çözümlü örnek: Ma'],
      // Kaynaklar ve kaza (fizik değil)
      ['1996', 'Birgenair kaza yılı'],
      ['301', 'Birgenair sefer numarası'],
      ['7488', 'ICAO belge numarası'],
      ['5', 'Çengel ve Cimbala bölüm numarası'],
    ]);
    // Kaydırıcının değerleri ve görev sınırları (hepsi ızgarada ya da koşulda)
    const bounds = config.challenges.flatMap((challenge) => challenge.conditions.map((condition) => ('value' in condition ? condition.value : null)));
    for (const value of bounds) if (typeof value === 'number') known.set(String(value), 'görev sınırı');
    const used = new Set<string>();
    const unknown: string[] = [];
    for (const { at: where, text } of texts) {
      for (const match of squash(text).matchAll(/\d+(?: \d{3})*(?:,\d+)?/gu)) {
        const token = match[0];
        const integer = /^\d+$/u.test(token) && speeds.includes(Number(token));
        if (known.has(token)) used.add(token);
        else if (!integer) unknown.push(`${where}: ${token}`);
      }
    }
    expect(unknown).toEqual([]);
    // Tablo boş geçmesin: özel sayılar gerçekten metinde.
    for (const token of ['0,73', '1,225', '0,660', '316,4', '36,7', '1531', '5,5', '11,1', '68,1', '92,8', '1240', '52,2', '0,86', '328,6', '0,16']) {
      expect(used.has(token), token).toBe(true);
    }
    // 0,73: gösterge oranı √(ρ/ρ₀), 6 km'de; her yazıldığı yerde bu değer.
    expect(c(Math.sqrt(isa6.density / PITOT_CAL_DENSITY), 2)).toBe('0,73');
    expect(texts.filter(({ text }) => text.includes('0,73')).map(({ at: where }) => where)).toEqual([
      'sim.challenges[1].success',
      'cards.sticky[1].text',
    ]);

    // Çözümlü örneğin adımları, modelin ve standart atmosferin sayılarıyla, aynen.
    const steps = data.worked.steps.map((step) => squash(step.text));
    expect(squash(data.worked.intro)).toBe("Küçük bir uçak standart atmosferde 3 km'de uçuyor; hız göstergesi 45 m/s okuyor. Gerçek hava hızı nedir?");
    expect(steps[0]).toBe(
      `T = ${c(ISA_T0, 2)} − ${c(ISA_LAPSE_PER_KM, 1)} × 3 = ${c(isa3.temperature, 2)} K; p = 101 325 × (${c(isa3.temperature, 2)}/${c(ISA_T0, 2)})^${c(ISA_EXPONENT, 4)} ≈ ${c(isa3.pressure / 1000, 1)} kPa; ` +
        `ρ = p/(${c(AIR_R, 2)} × ${c(isa3.temperature, 2)}) ≈ ${c(isa3.density, 3)} kg/m³.`,
    );
    const dp45 = 0.5 * PITOT_CAL_DENSITY * 45 * 45;
    expect(steps[1]).toBe(`p₀ − p = ½ × ${c(PITOT_CAL_DENSITY, 3)} × 45² ≈ ${Math.round(dp45)} Pa`);
    // Yuvarlanmış ara değerlerle de, modelin kendi değeriyle de aynı sonuç.
    expect(c(Math.sqrt((2 * Math.round(dp45)) / Number(c(isa3.density, 3).replace(',', '.'))), 1)).toBe(c(solve(example).v1!, 1));
    expect(steps[2]).toBe(
      `V = √(2 × ${Math.round(dp45)} / ${c(isa3.density, 3)}) ≈ ${c(solve(example).v1!, 1)} m/s. Gösterge gerçek hızın √(${c(isa3.density, 3)}/${c(PITOT_CAL_DENSITY, 3)}) ≈ ${show(example, 'indicatedRatio')}'sını okuyor.`,
    );
    expect(steps[3]).toBe(
      `a = √(${c(AIR_GAMMA, 1)} × ${c(AIR_R, 2)} × ${c(isa3.temperature, 2)}) ≈ ${c(isa3.soundSpeed, 1)} m/s; Ma ≈ ${show(example, 'mach2')} < ${c(MACH_LIMIT, 1)}: sıkıştırılamaz bağıntı geçerli.`,
    );
    expect(solve(example).soundSpeed).toBeCloseTo(isa3.soundSpeed, 9);

    // "Sıra sende": 6 km'nin yoğunluğu ve ses hızı soruda, cevaplar modelden (44,0 m/s ve 0,19).
    const { faded } = data.worked;
    const given = sim.normalize(faded.given, defaults);
    expect(given).toEqual(at('isa6', 60));
    expect(squash(faded.prompt)).toBe(
      `Standart atmosferde 6 km'de (ρ ≈ ${show(given, 'rho')}, a ≈ ${show(given, 'soundSpeed')}) bir uçak havaya göre 60 m/s ile uçuyor. ` +
        'Hız göstergesi ne okur, Mach sayısı kaçtır?',
    );
    expect(faded.fields.map((field) => show(given, quantityOf(field)))).toEqual(['44,0 m/s', '0,19']);

    // Quiz: q1'in "yarısı" 6 km'nin dış basıncı; q2'nin dört sayısı modelden.
    const choice = (id: string) => {
      const entry = cards.quiz.find((quiz) => quiz.id === id);
      if (entry?.type !== 'choice') throw new Error(`${id} seçmeli madde olmalı`);
      return entry;
    };
    expect(squash(choice('q1').prompt)).toContain("6 km'de dış basınç deniz seviyesindekinin yaklaşık yarısı");
    expect(isa6.pressure / ISA_P0).toBeGreaterThan(0.4);
    expect(isa6.pressure / ISA_P0).toBeLessThan(0.6);
    // Dış basınç modelde farkı değiştirmez: aynı yoğunluk ve hızda fark ½ρV² (p₁ farkta sadeleşir).
    for (const v1 of [10, 50, 80]) expect(solve(at('isa6', v1)).dyn1).toBeCloseTo(0.5 * isa6.density * v1 * v1, 6);
    // q2 (pitot-reads-speed): 3 km'de 40 ve 80 m/s'nin açıklıkları modelden; çeldiriciler yanılgının cevabı
    // (sıfır: gösterge gerçek hızı okur) ve sabit eksik. Kapının irtifası (6 km) ve yönü soruda yazmaz.
    const q2 = choice('q2');
    const lag40 = show(at('isa3', 40), 'vLag');
    const lag80 = show(at('isa3', 80), 'vLag');
    expect([lag40, lag80]).toEqual(['5,5 m/s', '11,1 m/s']);
    expect(squash(q2.prompt)).toBe(
      "Uçak 3 km'de önce 40 m/s, sonra 80 m/s gerçek hava hızıyla uçuyor. Gerçek hız ile gösterge hızı arasındaki açıklık?",
    );
    expect(q2.misconception).toMatchObject({ id: 'pitot-reads-speed' });
    expect(q2.options.map((option) => squash(option.label))).toEqual([
      'İkisinde de sıfır',
      `İkisinde de yaklaşık ${lag40}`,
      `Yaklaşık ${lag40.replace(/ m\/s$/u, '')} ve ${lag80}`,
    ]);
    expect(q2.correct).toBe('c');
    // Seçeneklerin uzunluğu dengeli: doğru seçenek en uzun değil (uzunluk ipucu vermez).
    const lengths = q2.options.map((option) => [...squash(option.label)].length);
    const correctLength = lengths[q2.options.findIndex((option) => option.id === q2.correct)]!;
    expect(correctLength).toBeLessThan(Math.max(...lengths));
    expect(Math.max(...lengths) / Math.min(...lengths)).toBeLessThan(2);
    expect(squash(q2.explanation ?? '')).toContain(`3 km'de bu oran yaklaşık ${show(at('isa3', 40), 'indicatedRatio')}`);
    expect(squash(q2.prompt)).not.toMatch(/6 km|(?<!\p{L})az(?!\p{L})|düşük|küçük/u);
    // q3 (ias-is-wrong): aynı taşıma aynı gösterge hızı; cevap gerçek hızdır, çekirdekte yazmaz. Çeldiriciler
    // yanılgının cevabı (gerçek hız 50 m/s) ve karekökü unutmak.
    const q3 = choice('q3');
    const true50 = 50 / Math.sqrt(isa6.density / PITOT_CAL_DENSITY);
    expect(solve({ ...defaults, fluid: 'isa6', v1: true50 }).vIndicated).toBeCloseTo(50, 9);
    expect(q3.misconception).toMatchObject({ id: 'ias-is-wrong' });
    expect(q3.options.map((option) => squash(option.label))).toEqual(['50 m/s', `${c(true50, 1)} m/s`, `${c(50 * (PITOT_CAL_DENSITY / isa6.density), 1)} m/s`]);
    expect(q3.correct).toBe('b');
    expect(squash(q3.explanation ?? '')).toContain(`${c(50 * (PITOT_CAL_DENSITY / isa6.density), 1)} karekökü unutur.`);
  });
});
