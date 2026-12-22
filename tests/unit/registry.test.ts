import { describe, expect, it } from 'vitest';
import { SIM_KEYS, collectSims } from '@/lib/sim/registry';

/** Kayıt yalnızca anahtara bakar; tanımın geri kalanını `sim-contract.test.ts` sınar. */
const sim = (key: string) => ({ key });

describe('simülasyon dosyalarının toplanması', () => {
  it('anahtarlar dosyaların sırasından bağımsız, alfabetiktir', () => {
    const modules = { './b.sim.ts': { bSim: sim('b') }, './a.sim.ts': { aSim: sim('a'), A_RANGE: 1, format: () => '' } };
    expect(Object.keys(collectSims(modules))).toEqual(['a', 'b']);
    expect(SIM_KEYS.length).toBeGreaterThan(0);
    expect(SIM_KEYS).toEqual([...SIM_KEYS].sort());
  });

  it('adı "Sim" ile biten iki dışa aktarım ya da hiçbiri hatadır', () => {
    expect(() => collectSims({ './a.sim.ts': { aSim: sim('a'), otherSim: sim('b') } })).toThrow(
      './a.sim.ts: adı "Sim" ile biten tek bir dışa aktarım olmalı; bulunan: aSim, otherSim',
    );
    expect(() => collectSims({ './a.sim.ts': { A_RANGE: 1 } })).toThrow('bulunan: yok');
  });

  it('anahtarı dosya adından farklı simülasyon hatadır', () => {
    expect(() => collectSims({ './a.sim.ts': { aSim: sim('b') } })).toThrow('./a.sim.ts: simülasyonun anahtarı "b" dosya adıyla aynı olmalı');
  });
});
