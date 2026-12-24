import { describe, expect, it } from 'vitest';
import { SHEETS, THICKNESS, bendNumber, dieFor, elasticShare, keptShare, unload, type SheetId } from '@/lib/physics/springback';
import { formatById } from '@/lib/sim/display';
import { parseSpringbackParams, springbackSim, type SpringbackParams } from '@/lib/sim/springback.sim';
import type { SimParams } from '@/lib/sim/types';

const RADII = Array.from({ length: 16 }, (_, i) => 10 + 2 * i);
/** Elle yazılmış malzemeler: E ve akma dayanımı [MPa] */
const METALS: Readonly<Record<SheetId, { e: number; y: number }>> = {
  steel: { e: 200_000, y: 280 },
  strong: { e: 200_000, y: 560 },
  aluminium: { e: 70_000, y: 280 },
};
const T = 2;
const keptOf = (sheet: SheetId, radius: number) => keptShare(bendNumber(elasticShare(sheet), radius));

/** İkinci yol: eğilme momenti kalınlık boyunca toplanır, eğrilik yük kalkarken M/(E·I) kadar azalır (birim genişlik). */
function summedKept(radius: number, e: number, stress: (strain: number) => number, layers = 40_000): number {
  const h = T / layers;
  let moment = 0;
  for (let i = 0; i < layers; i++) {
    const y = -T / 2 + (i + 0.5) * h;
    moment += Math.sign(y) * stress(Math.abs(y) / radius) * y * h;
  }
  return 1 - (moment * radius * 12) / (e * T ** 3);
}

describe('geri yaylanma: elle hesaplanmış değerler', () => {
  it('30 mm, 90°: 84,3°, 78,7° ve 73,9°; geri dönen 5,7°, 11,3° ve 16,1°', () => {
    // x = 280·30/(200.000·2) = 0,021; yüksek dayanımlı çelikte 0,042; alüminyumda 0,060.
    const wanted: Record<SheetId, [x: number, angle: number]> = { steel: [0.021, 84.333], strong: [0.042, 78.687], aluminium: [0.06, 73.878] };
    for (const sheet of SHEETS) {
      const [x, angle] = wanted[sheet];
      expect(bendNumber(elasticShare(sheet), 30), sheet).toBeCloseTo(x, 12);
      expect(90 * (1 - 3 * x + 4 * x ** 3), sheet).toBeCloseTo(angle, 3);
      expect(unload({ angle: 90, radius: 30 }, keptOf(sheet, 30), 1).angle, sheet).toBeCloseTo(angle, 3);
    }
    expect(SHEETS.map(elasticShare)).toEqual([0.0014, 0.0028, 0.004]);
    expect(THICKNESS).toBe(T);
  });

  it('90° için kalıp 96,0°, 102,9° ve 109,6°; geri yaylanma kadar eklemek yetmez: 106,1° kalıptan 87,1° çıkar', () => {
    expect(SHEETS.map((sheet) => dieFor(90, keptOf(sheet, 30)).toFixed(1))).toEqual(['96.0', '102.9', '109.6']);
    const once = 90 * (1 - keptOf('aluminium', 30));
    const naive = unload({ angle: 90 + once, radius: 30 }, keptOf('aluminium', 30), 1).angle;
    expect([(90 + once).toFixed(1), naive.toFixed(1)]).toEqual(['106.1', '87.1']);
    for (const sheet of SHEETS) for (const radius of RADII) {
      const kept = keptOf(sheet, radius);
      expect(unload({ angle: dieFor(90, kept), radius }, kept, 1).angle).toBeCloseTo(90, 9);
    }
  });
});

describe('geri yaylanma: değişmezler', () => {
  it('ikinci yol: kalınlık boyunca toplanan moment aynı payı verir', () => {
    for (const sheet of SHEETS) {
      const { e, y } = METALS[sheet];
      for (const radius of [10, 22, 40]) expect(summedKept(radius, e, (strain) => Math.min(e * strain, y)), `${sheet} ${radius}`).toBeCloseTo(keptOf(sheet, radius), 6);
    }
    // Çok geniş yarıçap: x = 0,5'te akma yeni başlar, sac bütünüyle düze döner.
    expect(keptShare(0.5)).toBe(0);
    expect(keptShare(0.499999)).toBeCloseTo(0, 5);
    expect(summedKept(400, 200_000, (strain) => Math.min(200_000 * strain, 560))).toBeCloseTo(0, 6);
  });

  it('geri dönen bölüm σ_akma/E ve R_k/t ile artar; 3x yaklaşımı aralıkta binde 9 içinde kalır', () => {
    for (const sheet of SHEETS) {
      const back = RADII.map((radius) => 1 - keptOf(sheet, radius));
      expect(back, sheet).toEqual([...back].sort((a, b) => a - b));
    }
    for (const radius of RADII) {
      const [steel, strong, aluminium] = SHEETS.map((sheet) => 1 - keptOf(sheet, radius)) as [number, number, number];
      expect(steel < strong && strong < aluminium, String(radius)).toBe(true);
      // Kapının iki metali: alüminyum her yarıçapta çeliğin 2,8-2,9 katı geri döner.
      expect(aluminium / steel).toBeGreaterThan(2.8);
      expect(aluminium / steel).toBeLessThan(2.9);
      for (const sheet of SHEETS) {
        const x = bendNumber(elasticShare(sheet), radius);
        expect(x).toBeLessThanOrEqual(0.08);
        expect((3 * x) / (1 - keptShare(x)) - 1).toBeLessThan(0.009);
      }
      // Kalınlık yarıya inince x iki katına çıkar.
      expect(bendNumber(0.0014, radius, 1)).toBeCloseTo(2 * bendNumber(0.0014, radius, 2), 12);
    }
  });

  it('pekleşme geri yaylanmayı 1,2-1,8 katına çıkarır, sırayı değiştirmez', () => {
    // Çekme deneyinin bağıntısı: akmadan sonra gerçek gerilme K·ln(1 + ε)ⁿ.
    const hardened = (sheet: SheetId, radius: number) => {
      const { e, y } = METALS[sheet];
      const n = sheet === 'strong' ? 0.1 : 0.15;
      const strength = (y * (1 + y / e)) / Math.log1p(y / e) ** n;
      return 1 - summedKept(radius, e, (strain) => (strain <= y / e ? e * strain : strength * Math.log1p(strain) ** n), 8000);
    };
    const growth = [10, 20, 30, 40].flatMap((radius) => {
      const [steel, strong, aluminium] = SHEETS.map((sheet) => hardened(sheet, radius)) as [number, number, number];
      expect(steel < strong && strong < aluminium, String(radius)).toBe(true);
      expect(aluminium / steel).toBeGreaterThan(2.4);
      return SHEETS.map((sheet, i) => [steel, strong, aluminium][i]! / (1 - keptOf(sheet, radius)));
    });
    expect([Math.min(...growth).toFixed(1), Math.max(...growth).toFixed(1)]).toEqual(['1.2', '1.8']);
  });

  it('yük bırakılırken açı payla doğrusal küçülür, yarıçap büyür, orta çizginin boyu değişmez', () => {
    const die = { angle: 104, radius: 26 };
    const kept = keptOf('aluminium', 26);
    const steps = [0, 0.25, 0.5, 0.75, 1].map((released) => unload(die, kept, released));
    expect(steps[0]).toEqual(die);
    expect(steps[4]!.angle).toBeCloseTo(104 * kept, 9);
    expect(steps[4]!.radius).toBeCloseTo(26 / kept, 9);
    steps.forEach(({ angle, radius }, i) => {
      expect(angle).toBeCloseTo(104 - (i / 4) * 104 * (1 - kept), 9);
      expect(angle * radius).toBeCloseTo(104 * 26, 9);
      if (i > 0) expect(radius).toBeGreaterThan(steps[i - 1]!.radius);
    });
  });
});

describe('geri yaylanma simülasyonu', () => {
  const solve = (p: Partial<SpringbackParams> = {}) => springbackSim.solve({ release: 0, radius: 30, die: 90, ...p });
  const say = (p: Partial<SpringbackParams>, id: string) => formatById(springbackSim, solve(p), id).replace(/\s/g, ' ');

  it('büyüklükler modeldendir; yük dururken üç sac da kalıbın açısındadır', () => {
    expect(solve({ release: 100 })).toEqual({
      radius: 30, die: 90, thickness: 2,
      steelModulus: 200, steelYield: 280, steelShare: 0.14, steelRadius: expect.closeTo(32.016, 3), steelAngle: expect.closeTo(84.333, 3), steelBack: expect.closeTo(5.667, 3), steelDie: expect.closeTo(96.047, 3),
      strongModulus: 200, strongYield: 560, strongShare: 0.28, strongRadius: expect.closeTo(34.313, 3), strongAngle: expect.closeTo(78.687, 3), strongBack: expect.closeTo(11.313, 3), strongDie: expect.closeTo(102.94, 3),
      aluminiumModulus: 70, aluminiumYield: 280, aluminiumShare: 0.4, aluminiumRadius: expect.closeTo(36.547, 3), aluminiumAngle: expect.closeTo(73.878, 3), aluminiumBack: expect.closeTo(16.122, 3), aluminiumDie: expect.closeTo(109.641, 3),
    });
    const held = solve();
    for (const sheet of SHEETS) expect([held[`${sheet}Angle`], held[`${sheet}Radius`], held[`${sheet}Back`]], sheet).toEqual([90, 30, 0]);
    expect(['Angle', 'Back', 'Radius', 'Share', 'Modulus', 'Yield'].map((id) => say({ release: 100 }, `aluminium${id}`))).toEqual(['73,9°', '16,1°', '36,5 mm', '%0,40', '70 GPa', '280 MPa']);
  });

  it('yazılan açı ile geri yaylanmanın toplamı kalıbın açısıdır (bütün ızgara, tamamı ve yarısı bırakılmış yük)', () => {
    const wrong: string[] = [];
    const tenths = (text: string) => Math.round(10 * Number(text.replace(/[^\d,]/g, '').replace(',', '.')));
    for (const release of [50, 100]) for (const radius of RADII) for (let die = 80; die <= 120; die++) {
      const q = solve({ release, radius, die });
      for (const sheet of SHEETS) {
        const [angle, back] = [`${sheet}Angle`, `${sheet}Back`].map((id) => tenths(formatById(springbackSim, q, id))) as [number, number];
        if (angle + back !== 10 * die) wrong.push(`${sheet} ${radius} mm ${die}° %${release}: ${angle} + ${back}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('etkileşim değeri aralığa ve adıma oturur; hesap yolu kırpmaz, anlamsız değeri reddeder', () => {
    expect(springbackSim.normalize({})).toEqual({ release: 0, radius: 30, die: 90 });
    expect(springbackSim.normalize({ release: 140, radius: 10.9, die: 71 })).toEqual({ release: 100, radius: 10, die: 80 });
    expect(springbackSim.normalize({ radius: 'geniş', die: 96.4 }, { release: 40, radius: 22, die: 90 })).toEqual({ release: 40, radius: 22, die: 96 });
    expect(parseSpringbackParams({ radius: 55, die: 30 })).toEqual({ release: 0, radius: 55, die: 30 });
    const unreadable: SimParams[] = [{ release: -1 }, { release: 101 }, { radius: 0 }, { die: 0 }, { die: 180 }, { die: Number.NaN }, { radius: '30' }];
    for (const bad of unreadable) expect(() => springbackSim.solve(bad), JSON.stringify(bad)).toThrow(/geçersiz/);
    expect(() => springbackSim.range('thickness', {})).toThrow(/sayısal/);
    // Sabit tutulan kalınlık, öğrencinin gördüğü yerde yazar.
    expect(springbackSim.params.find(({ id }) => id === 'radius')!.hint).toBe('Sacın orta çizgisinde ölçülür. Sacın kalınlığı t\u00a0=\u00a02\u202fmm, sabittir.');
  });
});
