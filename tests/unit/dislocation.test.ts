import { describe, expect, it } from 'vitest';
import { bowRadius, forest, restOn, shareOfPerfect, treeSpacing, yieldStrength, type Point } from '@/lib/physics/dislocation';
import { dislocationSim } from '@/lib/sim/dislocation.sim';
import type { SimParams } from '@/lib/sim/types';

/** Bağımsız karşılık, SI birimleriyle ve elle yazılmış sabitlerle: σ₀ = 25 MPa, M = 3,06, G = 46 GPa, b = 0,256 nm. */
const [M, G, B] = [3.06, 46e9, 0.256e-9];
const strengthOf = (kmPerMm3: number) => (25e6 + 0.3 * M * G * B * Math.sqrt((kmPerMm3 * 1e3) / 1e-9)) / 1e6;
const DENSITIES = Array.from({ length: 112 }, (_, i) => 1 + 9 * i);
const STRESSES = Array.from({ length: 41 }, (_, i) => 10 * i);

describe('pekleşme: elle hesaplanan değerler', () => {
  it('akma dayanımı: 1, 10, 100, 400 ve 1000 km/mm³', () => {
    expect([1, 10, 100, 400, 1000].map((density) => Math.round(yieldStrength(density) * 10) / 10)).toEqual([35.8, 59.2, 133.1, 241.2, 366.9]);
    for (const density of DENSITIES) expect(yieldStrength(density)).toBeCloseTo(strengthOf(density), 9);
  });

  it('ormanın payı karekökle büyür: yoğunluk 100 katına çıkınca 10 kat', () => {
    for (const density of [0.5, 1, 4, 10]) expect((yieldStrength(100 * density) - 25) / (yieldStrength(density) - 25)).toBeCloseTo(10, 9);
    expect(yieldStrength(1000) / yieldStrength(1)).toBeCloseTo(10.2, 1);
    // 100'den 200 MPa'ya: (175/75)² = 5,44 kat ağaç
    const need = (stress: number) => DENSITIES.find((density) => yieldStrength(density) >= stress)!;
    expect([need(100), need(200)]).toEqual([55, 271]);
  });

  it('ağaç aralığı ve ipin yarıçapı', () => {
    expect([1, 10, 100, 400, 1000].map((density) => Math.round(1000 * treeSpacing(density)))).toEqual([1000, 316, 100, 50, 32]);
    // r = G·b/(2τ): 150 MPa'da τ = 125/3,06 MPa
    expect(1000 * bowRadius(150)).toBeCloseTo(((G * B) / (2 * (125e6 / M))) * 1e9, 6);
    expect(Math.round(1000 * bowRadius(150))).toBe(144);
    expect([0, 20, 25].map(bowRadius)).toEqual([Infinity, Infinity, Infinity]);
    // Akma dayanımında ip, aralığın 1/0,6 katı yarıçapla kopar: yoğunluğa bağlı değildir.
    for (const density of DENSITIES) expect(bowRadius(yieldStrength(density)) / treeSpacing(density)).toBeCloseTo(1 / 0.6, 9);
  });

  it('kusursuz kristale oran: yumuşak bakır yüzde birin altında, 1000 km/mm³ bile onda birin altında', () => {
    expect(100 * shareOfPerfect(yieldStrength(1))).toBeCloseTo((100 * strengthOf(1)) / M / (46_000 / 30), 9);
    expect([1, 1000].map((density) => Math.round(10_000 * shareOfPerfect(yieldStrength(density))) / 100)).toEqual([0.76, 7.82]);
    expect([4, 5].map((density) => shareOfPerfect(yieldStrength(density)) < 0.01)).toEqual([true, false]);
  });
});

describe('orman', () => {
  it('kenarı 1 µm olan her karede yoğunluk kadar ağaç vardır (1 km/mm³ = 1 µm⁻²)', () => {
    const wrong = DENSITIES.flatMap((density) => {
      const trees = forest(density, 3);
      return [0, 1, 2].filter((k) => trees.filter(([x]) => x >= k && x < k + 1).length !== density).map((k) => `${density}, kare ${k}`);
    });
    expect(wrong).toEqual([]);
    for (const [x, y] of forest(1000, 2.4)) expect(x >= 0 && x < 2.4 && y >= 0 && y < 1).toBe(true);
  });

  it('seyrelen ormanda kalan ağaç yerinden oynamaz; aynı durum hep aynı ormandır', () => {
    const key = ([x, y]: Point) => `${x.toFixed(9)} ${y.toFixed(9)}`;
    const dense = new Set(forest(1000, 2.4).map(key));
    for (const density of [1, 10, 136, 703]) expect(forest(density, 2.4).filter((tree) => !dense.has(key(tree)))).toEqual([]);
    expect(forest(307, 1.05)).toEqual(forest(307, 1.05));
  });

  it('düzgün dağılır: on eş şeride düşen ağaç sayısı ortalamadan en çok onda bir sapar', () => {
    const trees = forest(1000, 1);
    for (const axis of [0, 1] as const)
      for (let i = 0; i < 10; i++) {
        const share = trees.filter((tree) => tree[axis] >= i / 10 && tree[axis] < (i + 1) / 10).length;
        expect(Math.abs(share - 100)).toBeLessThanOrEqual(10);
      }
  });
});

describe('ağaçlara dayanan ip', () => {
  it('tek ağaç, elle: 1 µm arayla yinelenen ağaçların arasında yarıçapı 2 µm olan yay 0,0635 µm şişer', () => {
    const [arc, ...rest] = restOn([[0.5, 0.5]], 1, 2)!;
    expect(rest).toEqual([]);
    expect([arc!.from, arc!.to]).toEqual([[0.5, 0.5], [1.5, 0.5]]);
    expect(arc!.centre[0]).toBeCloseTo(1, 9);
    expect(arc!.centre[1] + 2 - 0.5).toBeCloseTo(2 - Math.sqrt(4 - 0.25), 9);
  });

  it('çember aradan geçebiliyorsa ya da ağaç yoksa ip tutulamaz', () => {
    expect(restOn([], 1, 2)).toBeNull();
    expect(restOn([[0.5, 0.5]], 1, 0.49)).toBeNull();
    expect(restOn([[0.5, 0.5]], 1, 0.51)).not.toBeNull();
  });

  it('akma dayanımına dek her durumda tutulur: yaylar ağaçtan ağaca gider, merkezleri arkadadır, hiçbir ağaç çemberin içinde kalmaz', () => {
    const wrong = new Set<string>();
    let seen = 0;
    // Telefonda ve geniş ekranda pencerenin eni [µm]
    for (const span of [1.05, 1.14, 2.4, 2.7])
      for (const density of DENSITIES.filter((_, i) => i < 8 || i % 8 === 0 || i === 111)) {
        const trees = forest(density, span);
        const known = new Set(trees.map(([x, y]) => `${x.toFixed(9)} ${y.toFixed(9)}`));
        for (const stress of STRESSES.filter((value) => value > 25 && value <= strengthOf(density))) {
          seen++;
          const where = `${span} µm, ${density} km/mm³, ${stress} MPa`;
          const radius = ((G * B) / (2 * (((stress - 25) * 1e6) / M))) * 1e6;
          const arcs = restOn(trees, span, radius);
          if (!arcs) {
            wrong.add(`${where}: kaçtı`);
            continue;
          }
          if (Math.abs(arcs.at(-1)!.to[0] - arcs[0]!.from[0] - span) > 1e-9) wrong.add(`${where}: çevrim kapanmıyor`);
          // Bütün çemberlerin tepesinden yukarıdaki ağaç hiçbirinin içinde olamaz.
          const crest = Math.max(...arcs.map(({ centre }) => centre[1])) + radius;
          const near = trees.filter(([, y]) => y < crest).flatMap(([x, y]) => [-span, 0, span, 2 * span].map((shift): Point => [x + shift, y]));
          for (const { from, to, centre } of arcs) {
            const ends = [from, to].map(([x, y]) => Math.hypot(x - centre[0], y - centre[1]));
            if (ends.some((d) => Math.abs(d - radius) > 1e-6)) wrong.add(`${where}: yarıçap`);
            if (centre[1] >= Math.min(from[1], to[1])) wrong.add(`${where}: merkez önde`);
            if (!known.has(`${(to[0] % span).toFixed(9)} ${to[1].toFixed(9)}`)) wrong.add(`${where}: ağaçsız dayanak`);
            if (near.some(([x, y]) => (x - centre[0]) ** 2 + (y - centre[1]) ** 2 < (radius - 1e-6) ** 2)) wrong.add(`${where}: içeride ağaç`);
          }
        }
      }
    expect(seen).toBeGreaterThan(1500);
    expect([...wrong].slice(0, 5)).toEqual([]);
  }, 30_000);
});

describe('dislocation: simülasyon tanımı', () => {
  const solve = (params: SimParams) => dislocationSim.solve(params);

  it('ip, yalnızca gerilme tabloda yazan dayanımı aşınca geçer', () => {
    const wrong = DENSITIES.flatMap((density) =>
      STRESSES.filter((stress) => {
        const { strength, passes } = solve({ density, stress });
        // Tablo bir ondalık yazar.
        return strength !== Math.round(strengthOf(density) * 10) / 10 || passes !== stress > Number((strength as number).toFixed(1));
      }).map((stress) => `${density}, ${stress}`),
    );
    expect(wrong).toEqual([]);
    // Ham değer 199,98 MPa'dır, tablo "200,0" yazar: 200 MPa'da ip durur.
    expect([solve({ density: 262, stress: 200 }).passes, solve({ density: 262, stress: 210 }).passes]).toEqual([false, true]);
    expect([solve({ density: 136, stress: 150 }).passes, solve({ density: 127, stress: 150 }).passes]).toEqual([false, true]);
  });

  it('kaydırıcılar 1, 10, 100 ve 1000 km/mm³ basamaklarına uğrar; ara değer adıma oturur, aralık dışı kırpılır', () => {
    for (const density of [1, 10, 100, 1000]) expect(dislocationSim.normalize({ density }).density).toBe(density);
    expect(dislocationSim.normalize({ density: 5, stress: 154 })).toEqual({ density: 1, stress: 150 });
    expect(dislocationSim.normalize({ density: 5000, stress: -20 })).toEqual({ density: 1000, stress: 0 });
    expect(dislocationSim.normalize({ density: Number.NaN }, { density: 100, stress: 300 })).toEqual({ density: 100, stress: 300 });
    expect(() => dislocationSim.range('sıcaklık', {})).toThrow('sayısal bir parametre değil');
  });

  it('kaydırıcıların ipuçları birimi, ağaç sayısını, sabit tutulanları ve gerilmeyi azaltmanın yeni bir ip olduğunu söyler', () => {
    expect(dislocationSim.params.map(({ id, symbol, hint }) => [id, symbol, hint!.replace(/\s/g, ' ')])).toEqual([
      ['density', 'ρ_d', "1 mm³ bakırdaki toplam dislokasyon boyu; her 1 km'si, kenarı 1 µm olan karede bir ağaçtır."],
      ['stress', 'σ', 'Çekme gerilmesi. İri taneli saf bakır, oda sıcaklığı. Azaltırsan yeni bir iple başlarsın: kaymış bölge yük kalkınca eski hâline dönmez.'],
    ]);
  });

  it('hesap yolu verilen değeri kırpmaz; anlamsız değer hatadır', () => {
    expect(solve({ density: 400, stress: 0 })).toMatchObject({ density: 400, spacing: 50, strength: 241.2, passes: false });
    const broken: SimParams[] = [{ density: 0 }, { density: -1 }, { density: '100' }, { stress: -10 }, { stress: Number.NaN }];
    for (const params of broken) expect(() => solve(params), JSON.stringify(params)).toThrow('geçersiz');
  });
});
