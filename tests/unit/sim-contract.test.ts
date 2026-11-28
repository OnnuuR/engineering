import { describe, expect, it } from 'vitest';
import { conditionProblem, evaluateConditions, type Condition } from '@/lib/sim/conditions';
import { liveSpan, renderLiveText } from '@/lib/sim/display';
import { SIM_KEYS, getSim } from '@/lib/sim/registry';
import { venturiSim } from '@/lib/sim/venturi.sim';

/**
 * Kayıt defterindeki her simülasyonun uyması gereken kurallar. Yeni bir
 * simülasyon eklendiğinde bu testler ona da kendiliğinden uygulanır.
 */
describe.each(SIM_KEYS)('%s: simülasyon sözleşmesi', (key) => {
  const sim = getSim(key);
  const defaults = sim.normalize({});

  it('hem parametre hem büyüklük olan kimlik iki yerde de aynı sayıdır', () => {
    // Koşul bağlamı `{ ...parametreler, ...büyüklükler }` biçimindedir: aynı kimlikte
    // büyüklük parametreyi ezer. İkisi farklı şeyler olsaydı (ör. bir anahtar ile
    // Pa cinsinden bir basınç), parametreye yazılan koşul hiç sağlanmazdı.
    const solved = sim.solve(defaults);
    const shared = sim.params.filter((param) => Object.hasOwn(sim.quantities, param.id));
    for (const param of shared) {
      expect(param.kind, param.id).toBe('number');
      expect(sim.quantities[param.id]?.kind, param.id).not.toBe('flag');
      expect(solved[param.id], param.id).toBe(defaults[param.id]);
    }
  });

  it('seçim ve anahtar parametreleri koşullarda kendi değerleriyle görünür', () => {
    const context = { ...defaults, ...sim.solve(defaults) };
    for (const param of sim.params) {
      if (param.kind === 'number') continue;
      const condition: Condition = { quantity: param.id, op: 'is', value: defaults[param.id] as string | boolean };
      expect(conditionProblem(condition, sim), param.id).toBeNull();
      expect(evaluateConditions([condition], context), param.id).toBe(true);
    }
  });
});

describe('koşulun sağlanabilirliği', () => {
  const problem = (condition: Condition) => conditionProblem(condition, venturiSim);

  it('tür uyuşmazlığını nedeniyle bildirir', () => {
    expect(problem({ quantity: 'p2', op: 'is', value: true })).toContain('"is" yerine');
    expect(problem({ quantity: 'fluid', op: 'gte', value: 1 })).toContain('"gte" karşılaştırması hiç sağlanmaz');
    expect(problem({ quantity: 'loss', op: 'approx', value: 1, tolerance: 0.1 })).toContain('sayısal değil');
    expect(problem({ quantity: 'loss', op: 'is', value: 'true' })).toContain('doğru/yanlış');
    expect(problem({ quantity: 'fluid', op: 'is', value: 'civa' })).toContain('bir seçenek değil');
    expect(problem({ quantity: 'fluid', op: 'is', value: true })).toContain('bir seçenek değil');
  });

  it('uyumlu koşulda ve bilinmeyen kimlikte (ayrıca raporlanır) sorun bildirmez', () => {
    expect(problem({ quantity: 'p2', op: 'lt', value: 0 })).toBeNull();
    expect(problem({ quantity: 'a2', op: 'approx', value: 12.5, tolerance: 0.01 })).toBeNull();
    expect(problem({ quantity: 'cavitating', op: 'is', value: true })).toBeNull();
    expect(problem({ quantity: 'yok', op: 'is', value: true })).toBeNull();
  });
});

describe('canlı metinde bayrak', () => {
  it('bayrak büyüklük canlı değer olarak yazılamaz (metinde "—" kalırdı)', () => {
    const quantities = venturiSim.solve(venturiSim.normalize({}));
    expect(() => liveSpan(venturiSim, quantities, 'cavitating')).toThrow(/bir bayrak/);
    expect(() => renderLiveText('Kavitasyon: {{cavitating}}', venturiSim, quantities)).toThrow(/bir bayrak/);
    expect(liveSpan(venturiSim, quantities, 'v2')).toMatch(/^<span class="live" data-live="v2">2,00\sm\/s<\/span>$/);
  });
});
