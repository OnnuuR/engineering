import { describe, expect, it } from 'vitest';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, conceptOf, scanNumbers, simOf, squash } from '../support/page';

const BERNOULLI = 'me.fluid-mechanics.bernoulli.bernoulli-equation';
const SUREKLILIK = 'me.fluid-mechanics.kinematics.continuity';

describe('sayfaya özgü iddialar', () => {
  it('Süreklilik: kapının üç seçeneği üç kuralın sayısıdır; açıklamalar nedeni söyler', () => {
    const concept = conceptOf(SUREKLILIK);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const shown = sim.solve(sim.normalize({ [config.demo!.param]: config.demo!.to }, sim.normalize(config.defaults)));
    // Soru gösterinin vardığı boruyu anlatır: 20 cm²'den 5 cm²'ye, girişte 2 L/s.
    expect([shown.a1, shown.a2, shown.q]).toEqual([20, 5, 2]);
    const { predict } = concept.data;
    const label = (id: string) => squash(predict.options.find((option) => option.id === id)!.label);
    // Debi alanla küçülseydi 2 × 5/20; korunursa A₂·v₂; hızla büyüseydi 2 × v₂/v₁.
    const litres = (value: number) => `${String(value).replace('.', ',')} litre`;
    expect(label('az')).toBe(litres(((shown.q as number) * (shown.a2 as number)) / (shown.a1 as number)));
    expect(label('ayni')).toBe(litres(Math.round((shown.q2 as number) * 1e9) / 1e9));
    expect(label('cok')).toBe(litres((shown.q as number) * (shown.velRatio as number)));
    expect(predict.options.find((option) => option.correct)?.id).toBe('ayni');
    // "litre" bir saniyede geçen hacim olarak taranır: doğru seçenek modelle tutar, ötekiler istisnadır.
    const scan = (index: number) =>
      scanNumbers(sim, [shown], predict.options[index]!.label, `${SUREKLILIK} predict.options[${index}].label`);
    expect([0, 1, 2].map(scan)).toEqual([
      { matched: ['0,5 litre'], missing: [] },
      { matched: ['2 litre'], missing: [] },
      { matched: ['8 litre'], missing: [] },
    ]);
    // Açıklama sonucu yinelemez, nedenini verir: su birikemez ve sıkışmaz (az, aynı); hız dört kat, kesit
    // dörtte bir, çarpım değişmez (çok).
    const feedback = (id: string) => squash(predict.options.find((option) => option.id === id)!.feedback);
    for (const id of ['az', 'ayni']) expect(feedback(id), id).toMatch(/birikemez ve sıkışmaz.*dört kat/);
    expect(feedback('cok')).toMatch(/dört kat hızlı.*dörtte bire.*çarpımı\s+değişmez/);
  });

  it('Süreklilik: çekirdekte basınç ve çap yoktur; hazır ayar adları Bernoulli ile ortak değildir', () => {
    const concept = conceptOf(SUREKLILIK);
    const { data, cards } = concept;
    const core = [
      data.hook,
      ...stringsIn(data.predict).map((entry) => entry.text),
      ...stringsIn(data.sim!.challenges).map((entry) => entry.text),
      ...stringsIn(data.sim!.presets).map((entry) => entry.text),
      data.formulas[0]!.label,
      data.formulas[0]!.note ?? '',
      bodyProse(concept.body),
      ...stringsIn(cards.quiz).map((entry) => entry.text),
      ...stringsIn(cards.sticky).map((entry) => entry.text),
      cards.selfExplainPrompt,
    ].join('\n');
    expect(core).not.toMatch(/basın|Pa\b|Bernoulli|(?<!\p{L})çap/u);
    // Çap derinleşte tek yerde geçer: alan çapın karesiyle büyür.
    const diameter = stringsIn(data).filter((entry) => /(?<!\p{L})çap/u.test(entry.text));
    expect(diameter.map((entry) => entry.at)).toEqual([expect.stringMatching(/^applications\[\d\]\.description$/)]);
    expect(data.formulas.filter((formula) => !formula.depth).map((formula) => formula.id)).toEqual(['continuity']);
    const bernoulli = conceptOf(BERNOULLI).data.sim!.presets;
    for (const preset of data.sim!.presets) {
      expect(bernoulli.map((other) => other.label), preset.label).not.toContain(preset.label);
      expect(bernoulli.map((other) => other.id), preset.id).not.toContain(preset.id);
    }
  });

  it('Süreklilik: hazır ayarlar ve gösteri hiçbir görevin hedefinde durmaz; hedefler kaydırıcı adımlarındadır', () => {
    const concept = conceptOf(SUREKLILIK);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const holds = (params: SimParams, challenge: (typeof config.challenges)[number]) =>
      evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    const states = [
      defaults,
      sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults),
      ...config.presets.map((preset) => sim.normalize(preset.values, defaults)),
    ];
    for (const challenge of config.challenges) {
      for (const state of states) expect(holds(state, challenge), `${challenge.id} ${JSON.stringify(state)}`).toBe(false);
    }
    // Her görev suda kaydırıcıların adımlarıyla tam bir noktada tamamlanır.
    const sweep = (id: string) => {
      const { min, max, step } = sim.range(id, defaults);
      return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
    };
    const reached = (challenge: (typeof config.challenges)[number]) =>
      sweep('q').flatMap((q) => sweep('a2').map((a2) => ({ ...defaults, q, a2 }))).filter((state) => holds(state, challenge));
    const [twice, bucket] = config.challenges;
    expect(new Set(reached(twice!).map((state) => state.a2))).toEqual(new Set([10]));
    expect(reached(bucket!).map((state) => [state.q, state.a2])).toEqual([[2.5, 12.5]]);
    // İkiz görevin onayı hızları karşılaştırır (F3): "girişin 2 katı" kesit mi hız mı belli değildi.
    expect(squash(twice!.success)).toContain('hızı girişteki hızın 2 katı');
    // Kova görevinin onayı debiyi işe, hızı kesite bağlar.
    expect(squash(bucket!.success)).toContain('Debiyi iş belirler, hızı kesit');
    expect(squash(bucket!.goal)).toContain('10 litrelik kova 4 saniyede dolsun');
  });

  it('Süreklilik: yazım düzeltmeleri: çeperde hız sıfırdır, kolu olmayan boru', () => {
    const concept = conceptOf(SUREKLILIK);
    const text = [...stringsIn(concept.data), ...stringsIn(concept.cards)].map((entry) => squash(entry.text)).join('\n');
    const misconceptions = concept.misconceptions.flatMap((entry) => stringsIn(entry.data)).map((entry) => entry.text);
    const all = [text, bodyProse(concept.body), ...misconceptions].join('\n');
    expect(all).toContain('Çeperde hız sıfırdır');
    expect(all).not.toMatch(/neredeyse durur|kolsuz/u);
    expect(all).toMatch(/kolu olmayan/u);
  });
});
