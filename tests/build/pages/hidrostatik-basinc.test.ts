import { describe, expect, it } from 'vitest';
import { isWithinTolerance, parseUserNumber } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { HYDRO_BASE_AREA_M2 } from '@/lib/sim/hydrostatic.sim';
import { conceptOf, quantityOf, scanNumbers, simOf, squash } from '../support/page';

const HIDROSTATIK = 'me.fluid-mechanics.fluid-statics.hydrostatic-pressure';

describe('sayfaya özgü iddialar', () => {
  it('Hidrostatik: hazır ayarların andığı oran ve kesir modelin verdiğidir', () => {
    const concept = conceptOf(HIDROSTATIK);
    const sim = simOf(concept);
    const presets = new Map(concept.data.sim!.presets.map((preset) => [preset.id, preset]));
    // "Üst bölüm tabanın 2 katı genişlikte."
    const reservoir = presets.get('genis-hazne')!;
    expect(reservoir.description).toContain('2\u00a0katı genişlikte');
    expect(Number(reservoir.values.a2) / HYDRO_BASE_AREA_M2).toBe(2);
    // "Benzin, 8 m. Taban basıncı 6 m suyunkiyle aynı": 58,86 kPa (gösterge). "Aynı yükseklikteki su
    // üçte bir daha fazla basınç yapar": 78,48 / 58,86 = 4/3.
    const tank = presets.get('yakit-tanki')!;
    expect(tank.description).toContain('üçte bir daha fazla');
    expect(tank.values).toMatchObject({ fluid: 'gasoline', h: 8 });
    const gasoline = sim.solve(tank.values);
    const water = sim.solve({ ...tank.values, fluid: 'water' });
    expect(squash(formatById(sim, gasoline, 'pBottom'))).toBe('58,86 kPa');
    expect(squash(formatById(sim, water, 'pBottom'))).toBe('78,48 kPa');
    expect(squash(formatById(sim, sim.solve({ fluid: 'water', h: 6, a2: 2 }), 'pBottom'))).toBe('58,86 kPa');
    expect((water.pBottom as number) / (gasoline.pBottom as number)).toBeCloseTo(4 / 3, 12);
    // "Depo ve ince boru" ile "Geniş hazne"nin sayılarını yalnızca genel tarama sınar; taramanın onları
    // gerçekten tuttuğu burada adıyla yazılır (eski uçtan uca test her birini ayrı ayrı arardı).
    const defaults = sim.normalize(concept.data.sim!.defaults);
    const scanned = (id: string) => {
      const preset = presets.get(id)!;
      const solved = sim.solve(sim.normalize(preset.values, defaults));
      const index = concept.data.sim!.presets.indexOf(preset);
      return scanNumbers(sim, [solved], preset.description!, `${HIDROSTATIK} sim.presets[${index}].description`);
    };
    expect(scanned('ince-boru')).toEqual({ matched: ['12 m', '4,2 ton', '235,44 kN'], missing: [] });
    expect(scanned('genis-hazne')).toEqual({ matched: ['22 ton', '215,82 kN', '117,72 kN', '2 katı'], missing: [] });
  });

  it('Hidrostatik: gösteri sonunda kapının açıklaması tablonun sayılarını verir; soru ağırlığı yuvarlak verir', () => {
    const concept = conceptOf(HIDROSTATIK);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const shown = sim.solve(sim.normalize({ [config.demo!.param]: config.demo!.to }, sim.normalize(config.defaults)));
    expect(squash(formatById(sim, shown, 'stepForce'))).toBe('88,29 kN');
    expect(squash(formatById(sim, shown, 'forceRatio'))).toBe('4,00');
    expect(squash(formatById(sim, shown, 'mass'))).toBe('3 ton');
    // Kapının doğru seçeneğinin açıklaması: taban basıncı, tabandaki kuvvet ve tavanın karşıladığı fark.
    const correct = concept.data.predict.options.find((option) => option.correct)!;
    const feedback = squash(correct.feedback);
    for (const id of ['pBottom', 'force', 'stepForce']) expect(feedback, id).toContain(squash(formatById(sim, shown, id)));
    // Kapının sorusu ağırlığı yuvarlak verir: "yaklaşık 29 kN" ve "yaklaşık 118 kN".
    expect(Math.round(shown.weight as number)).toBe(29);
    expect(Math.round(shown.force as number)).toBe(118);
    // "Soldaki su, tabanı yaklaşık 118 kN ile itiyor: 12 ton yük gibi": dik çeperli depodaki suyun kendisi.
    const straight = sim.solve(sim.normalize(config.defaults));
    expect(Math.round(straight.force as number)).toBe(118);
    expect(squash(concept.data.predict.prompt)).toContain(`yaklaşık 118 kN ile itiyor: ${squash(formatById(sim, straight, 'mass'))} yük gibi`);
  });

  it('Hidrostatik "Sıra sende": g = 10 ile bulunan sonuç kabul edilir, kuvvet yerine ağırlık edilmez', () => {
    const concept = conceptOf(HIDROSTATIK);
    const sim = simOf(concept);
    const { faded } = concept.data.worked;
    const solved = sim.solve(faded.given);
    const [force, weight] = faded.fields;
    const accepts = (field: typeof force, raw: string) =>
      isWithinTolerance(parseUserNumber(raw)!, solved[quantityOf(field!)] as number, field!.tolerance);
    // 750 × 9,81 × 10 × 2 = 147,15 kN; g = 10 ile 150 kN (%1,9 fazla) kabul edilir.
    expect(squash(formatById(sim, solved, quantityOf(force!)))).toBe('147,15 kN');
    expect(accepts(force, '150')).toBe(true);
    // Kuvvet yerine benzinin ağırlığını (27,96 kN) yazan öğrenci geçmez.
    expect(accepts(force, '27,96')).toBe(false);
    expect(squash(formatById(sim, solved, quantityOf(weight!)))).toBe('27,96 kN');
    expect(accepts(weight, '27.9')).toBe(true);
  });

  it('Hidrostatik quizin sabit maddesi: 4 atm de 3,9 atm de kabul edilir', () => {
    // q3: (101,325 + 3 × 98,1) / 101,325 = 3,9 atm; "yaklaşık 4" de kabul edilir.
    const item = conceptOf(HIDROSTATIK).cards.quiz.find((entry) => entry.id === 'q3');
    if (item?.type !== 'numeric' || !('value' in item.answer)) throw new Error('q3 sabit değerli sayısal madde olmalı');
    for (const raw of ['4', '3,9']) expect(isWithinTolerance(parseUserNumber(raw)!, item.answer.value, item.tolerance), raw).toBe(true);
  });

  it('Hidrostatik: açık musluk kartı, bağlandığı Bernoulli sayfasının kapısının cevabını söylemez', () => {
    // O kapı, hızlanan suyun basıncına ne olduğunu sorar. Kart basıncın değiştiğini ve nedenlerini söyler, yönünü söylemez.
    const tap = conceptOf(HIDROSTATIK).data.applications.find(({ id }) => id === 'acik-musluk')!;
    expect(tap.see).toBe('me.fluid-mechanics.bernoulli.bernoulli-equation');
    expect(conceptOf(tap.see!).data.predict.options.find((option) => option.correct)!.label).toBe('Azalır');
    expect(squash(tap.description)).toContain('Musluk açılınca basınç değişir: borudaki sürtünme kayıpları ve suyun kazandığı hız da hesaba girer.');
    expect(squash(tap.description)).not.toMatch(/azal|düş|küçül/iu);
  });
});
