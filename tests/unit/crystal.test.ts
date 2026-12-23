import { describe, expect, it } from 'vitest';
import {
  AVOGADRO, METAL, ballsIn, cellEdge, closePlanes, density, driftAt, layerGap, letterAt, neighbours, openShare, openingsIn, packing, unitCell,
  volumePerAtom, type Letter, type Structure, type Vector,
} from '@/lib/physics/crystal';
import { formatById } from '@/lib/sim/display';
import { LAYERS, crystalSim, parseCrystalParams } from '@/lib/sim/crystal.sim';

/**
 * Bilye yığınının değişmezleri. Beklenen değerler modelin formüllerinden değil, burada yeniden kurulan konumlardan (R = 1)
 * ve elle hesaptan gelir.
 */
const STRUCTURES = ['hmk', 'ymk', 'sph'] as const;
const ROOT3 = Math.sqrt(3);
const BALL = (4 / 3) * Math.PI;
type Plane = readonly [number, number];

const CLOSE: Readonly<Record<Letter, Plane>> = { A: [0, 0], B: [ROOT3 / 3, 1], C: [(2 * ROOT3) / 3, 0] };
/** Kat yerleri tanımdan: aralığı 2R olan üçgen örgünün üç yeri; HMK'de kenarı 4R/√3 olan kare örgünün iki yeri. */
function sites(structure: Structure, letter: Letter, n = 4): Plane[] {
  const out: Plane[] = [];
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) {
      if (structure === 'hmk') {
        const a = 4 / ROOT3;
        const half = letter === 'A' ? 0 : a / 2;
        out.push([i * a + half, j * a + half]);
      } else {
        // Örgü vektörleri (0; 2) ve (√3; 1); B ve C, üç bilyenin ağırlık merkezlerindeki iki çeşit çukurdur.
        const [x, y] = CLOSE[letter];
        out.push([i * ROOT3 + x, j * 2 + i + y]);
      }
    }
  return out;
}
const letters = (structure: Structure, layers: number) => ({ hmk: 'ABABAB', ymk: 'ABCABC', sph: 'ABABAB' })[structure].slice(0, layers).split('') as Letter[];
const inside = (points: readonly Plane[], limit: number) =>
  points.filter(([x, y]) => Math.abs(x) <= limit && Math.abs(y) <= limit).map(([x, y]) => `${x.toFixed(6)};${y.toFixed(6)}`.replaceAll('-0.000000', '0.000000')).sort();

describe('kristal yığını: geometri', () => {
  it.each(STRUCTURES)('%s: kat dizisi ve bilyelerin yerleri tanımdaki örgüdür', (structure) => {
    for (let k = 0; k < 6; k++) expect(letterAt(structure, k)).toBe(letters(structure, 6)[k]);
    const frame = { left: -3, right: 3, top: -3, bottom: 3 };
    for (const letter of new Set(letters(structure, 6))) {
      // İşlev, pencereye değen bilyeleri verir (1R pay); burada merkezleri içeride kalanlar karşılaştırılır.
      expect(inside(ballsIn(structure, letter, frame), 3), letter).toEqual(inside(sites(structure, letter), 3));
    }
  });

  it.each(STRUCTURES)('%s: bilyeler iç içe girmez; üstteki kat alttakine tam değer', (structure) => {
    const lower = sites(structure, letterAt(structure, 0));
    for (let k = 1; k <= 3; k++) {
      const upper = sites(structure, letterAt(structure, k), 0)[0]!;
      const gap = k * layerGap(structure);
      const nearest = Math.min(...lower.map(([x, y]) => Math.hypot(x - upper[0], y - upper[1], gap)));
      if (k === 1) expect(nearest).toBeCloseTo(2, 9);
      else expect(nearest).toBeGreaterThan(2 + 1e-6);
    }
    // Aynı katta: sıkı katta bilyeler değer, HMK'de aralarında 0,31R boşluk kalır.
    const [first, ...others] = [...lower].sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
    const beside = Math.min(...others.map(([x, y]) => Math.hypot(x - first![0], y - first![1])));
    expect(beside).toBeCloseTo(structure === 'hmk' ? 2.3094 : 2, 4);
  });

  it('komşular: HMK 8 (4 altta, 4 üstte), YMK ve SPH 12 (3 altta, 6 yanda, 3 üstte)', () => {
    const split = (structure: Structure) => {
      const near = neighbours(structure);
      for (const v of near) expect(Math.hypot(...v)).toBeCloseTo(2, 9);
      return [near.filter(([, , z]) => z < -0.1).length, near.filter(([, , z]) => Math.abs(z) < 0.1).length, near.filter(([, , z]) => z > 0.1).length];
    };
    expect(STRUCTURES.map(split)).toEqual([[4, 0, 4], [3, 6, 3], [3, 6, 3]]);
    // Fark kimin komşu olduğunda değil, alttaki üçün üsttekilerin tam altında durup durmadığındadır.
    const mirrored = (structure: Structure) => {
      const near = neighbours(structure);
      return near.filter(([, , z]) => z > 0.1).every(([x, y, z]) => near.some(([u, v, w]) => Math.hypot(x - u, y - v, z + w) < 1e-9));
    };
    expect([mirrored('ymk'), mirrored('sph')]).toEqual([false, true]);
  });

  it('sıkı kat yönleri: YMK dört (üçü üst üste konan katlara 70,5° eğik), SPH bir, HMK sıfır', () => {
    const tilts = (structure: Structure) => closePlanes(structure).map(([, , z]) => Number(((Math.acos(Math.min(1, Math.abs(z))) * 180) / Math.PI).toFixed(1))).sort((a, b) => a - b);
    expect(tilts('hmk')).toEqual([]);
    expect(tilts('ymk')).toEqual([0, 70.5, 70.5, 70.5]);
    expect(tilts('sph')).toEqual([0]);
    // Bulunan her yönde bilyenin çevresindeki altı komşu 60° aralıklıdır: düzlem gerçekten sıkı kattır.
    for (const normal of closePlanes('ymk')) {
      const ring = neighbours('ymk').filter((v) => Math.abs(v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2]) < 1e-9);
      for (const p of ring) expect(ring.filter((q) => Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - 2) < 1e-9)).toHaveLength(2);
    }
  });

  it('yandan görünüşün kayması: YMK\'de hep aynı yana 0,577R (yatayla 70,5°), öbürlerinde bir ileri bir geri', () => {
    const drift = (structure: Structure) => [0, 1, 2, 3, 4, 5].map((k) => Number(driftAt(structure, k).toFixed(3)));
    expect(drift('ymk')).toEqual([0, 0.577, 1.155, 1.732, 2.309, 2.887]);
    expect(drift('sph')).toEqual([0, 0.577, 0, 0.577, 0, 0.577]);
    expect(drift('hmk')).toEqual([0, 1.155, 0, 1.155, 0, 1.155]);
    expect((Math.atan2(layerGap('ymk'), driftAt('ymk', 1)) * 180) / Math.PI).toBeCloseTo(70.53, 2);
    // Kayma gerçekten o katta bir bilyenin yeridir ve eğik sıradaki her bilye alttakine değer.
    for (const structure of STRUCTURES)
      for (let k = 1; k < 6; k++) {
        const [x, before] = [driftAt(structure, k), driftAt(structure, k - 1)];
        const touching = sites(structure, letterAt(structure, k)).filter(([u]) => Math.abs(u - x) < 1e-9);
        const below = sites(structure, letterAt(structure, k - 1)).filter(([u]) => Math.abs(u - before) < 1e-9);
        expect(touching.some(([u, v]) => below.some(([p, q]) => Math.abs(Math.hypot(u - p, v - q, layerGap(structure)) - 2) < 1e-9)), `${structure} ${k}`).toBe(true);
      }
  });
});

describe('kristal yığını: ışık', () => {
  /**
   * Hiçbir bilyenin örtmediği alanın payı, iki hücrelik pencerede nokta sayarak. Işık dikten `tilt` derece `azimuth` yönüne
   * eğilirse her kat, yüksekliği çarpı tan(eğim) kadar kayar; ışına 1R'den yakın bilye onu keser.
   */
  function sampled(structure: Structure, layers: number, tilt = 0, azimuth = 0, n = 300): number {
    const [w, h, gap] = structure === 'hmk' ? [4 / ROOT3, 4 / ROOT3, 2 / ROOT3] : [2 * ROOT3, 2, Math.sqrt(8 / 3)];
    const [lean, side] = [(tilt * Math.PI) / 180, (azimuth * Math.PI) / 180];
    const [u, v, reach] = [Math.sin(lean) * Math.cos(side), Math.sin(lean) * Math.sin(side), 1 / Math.cos(lean)];
    // Yalnızca pencereye değen bilyeler sayılır; üst üste binen izler birdir.
    const discs = letters(structure, layers)
      .flatMap((letter, k) => sites(structure, letter, 8).map(([x, y]): Plane => [x - k * gap * u * reach, y - k * gap * v * reach]))
      .filter(([x, y]) => x > -reach && x < w + reach && y > -reach && y < h + reach);
    const distinct = [...new Map(discs.map((disc) => [disc.map((c) => c.toFixed(6)).join(), disc])).values()];
    let open = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const [px, py] = [((i + 0.5) / n) * w, ((j + 0.5) / n) * h];
        if (!distinct.some(([x, y]) => (x - px) ** 2 + (y - py) ** 2 - ((x - px) * u + (y - py) * v) ** 2 < 1)) open++;
      }
    return open / n ** 2;
  }

  it('açık alan, nokta sayarak bulunanla tutar: SPH 9,3; 2,4; 2,4, YMK 9,3; 2,4; 0, HMK 41,1; 3,8; 3,8', () => {
    const shown = (structure: Structure) => [1, 2, 3, 4, 5, 6].map((n) => Number((100 * openShare(structure, n)).toFixed(1)));
    expect(shown('sph')).toEqual([9.3, 2.4, 2.4, 2.4, 2.4, 2.4]);
    expect(shown('ymk')).toEqual([9.3, 2.4, 0, 0, 0, 0]);
    expect(shown('hmk')).toEqual([41.1, 3.8, 3.8, 3.8, 3.8, 3.8]);
    for (const structure of STRUCTURES) for (const n of [1, 2, 3]) expect(openShare(structure, n), `${structure} ${n}`).toBeCloseTo(sampled(structure, n), 2.7);
    expect(sampled('ymk', 3)).toBe(0);
  });

  it('eğik bakış: altı katlı SPH hangi yana olursa olsun 4° eğilince kararır; YMK hemen her yönden karanlıktır, yalnızca bilye sıraları boyunca %1,7 açılır', () => {
    const around = Array.from({ length: 24 }, (_, i) => 15 * i);
    const dark = (tilt: number) => around.every((azimuth) => sampled('sph', 6, tilt, azimuth, 90) === 0);
    expect([1, 2, 3, 4, 5, 6].map(dark)).toEqual([false, false, false, true, true, true]);
    // İki kat ince kalır: aynı eğimde ışık hâlâ geçer.
    for (const azimuth of around) expect(sampled('sph', 2, 4, azimuth, 60), `${azimuth}`).toBeGreaterThan(0.01);
    const leans = [2, 5, 10, 15, 20, 25, 30, 40, 45, 50];
    const lit = leans.flatMap((tilt) => around.filter((azimuth) => sampled('ymk', 6, tilt, azimuth, 60) > 0).map((azimuth) => `${tilt} ${azimuth}`));
    expect(lit.length, lit.join('; ')).toBeLessThan(0.03 * leans.length * around.length);
    // Bir bilyeden üsttekine giden doğru: YMK'de altı katın bilyelerinden geçer, SPH'de üçüncü katta kırılır. HMK'nin bilye sırası küpün hacim köşegenidir.
    const [row, diagonal] = [Math.atan(1 / Math.SQRT2), Math.atan(Math.SQRT2)].map((angle) => (angle * 180) / Math.PI) as [number, number];
    expect([row, diagonal].map((angle) => angle.toFixed(1))).toEqual(['35.3', '54.7']);
    // Sıra boyunca bakınca izler bir örgüdür; payın kapalı biçimi daire örtüşmelerinden gelir.
    const [fcc, bcc] = [1 - (Math.PI / 3 + ROOT3) / (2 * Math.SQRT2), 1 - (Math.PI - 6 * Math.asin(1 / 3) + (4 * Math.SQRT2) / 3) / ((16 * ROOT3) / 9)];
    expect([fcc, bcc].map((share) => (100 * share).toFixed(1))).toEqual(['1.7', '3.0']);
    for (const azimuth of [60, 180, 300]) expect(sampled('ymk', 6, row, azimuth), `${azimuth}`).toBeCloseTo(fcc, 3);
    expect([60, 180, 300].map((azimuth) => sampled('sph', 6, row, azimuth))).toEqual([0, 0, 0]);
    expect(sampled('hmk', 6, diagonal, 45)).toBeCloseTo(bcc, 2.7);
  });

  it('açık yolların merkezleri gerçekten açıktır ve hepsi bulunur; YMK\'de üçüncü katla yol kalmaz', () => {
    const frame = { left: -2.2, right: 2.2, top: -2.2, bottom: 2.2 };
    for (const structure of STRUCTURES)
      for (let n = 1; n <= 6; n++) {
        const discs = [...new Set(letters(structure, n))].flatMap((letter) => sites(structure, letter, 3));
        const clearance = ([x, y]: Plane) => Math.min(...discs.map(([u, v]) => Math.hypot(x - u, y - v)));
        const openings = openingsIn(structure, n, frame);
        expect(openings.length > 0, `${structure} ${n}`).toBe(!(structure === 'ymk' && n >= 3));
        // Işık noktasının iç yarıçapı 0,155R'dir; HMK'nin tek katında aralık daha geniştir.
        for (const at of openings) expect(clearance(at), `${structure} ${n}`).toBeCloseTo(structure === 'hmk' && n === 1 ? 1.633 : 1.1547, 3);
        // Pencerede başka derin açıklık yok: 0,13R'den büyük bir dairenin sığdığı her nokta bir merkeze yakındır.
        for (let x = -1.6; x <= 1.6; x += 0.08)
          for (let y = -1.6; y <= 1.6; y += 0.08)
            if (n > 1 && clearance([x, y]) > 1.13) expect(openings.some(([u, v]) => Math.hypot(x - u, y - v) < 0.03), `${structure} ${n} ${x} ${y}`).toBe(true);
      }
  });
});

describe('kristal yığını: doluluk ve yoğunluk', () => {
  it('doluluk oranı iki yoldan aynıdır: katlardan ve birim hücreden; HMK 0,680, YMK ve SPH 0,740', () => {
    // Birim hücre: HMK 2 bilye, a = 4R/√3; YMK 4 bilye, a = 2√2R; SPH 6 bilye, kenarı 2R, yüksekliği 2 kat aralığı olan altıgen prizma.
    const cells = { hmk: (2 * BALL) / (4 / ROOT3) ** 3, ymk: (4 * BALL) / (2 * Math.SQRT2) ** 3, sph: (6 * BALL) / (((3 * ROOT3) / 2) * 4 * 2 * 1.632993161855452) };
    for (const structure of STRUCTURES) expect(packing(structure), structure).toBeCloseTo(cells[structure], 12);
    expect(STRUCTURES.map((structure) => packing(structure).toFixed(3))).toEqual(['0.680', '0.740', '0.740']);
    expect(volumePerAtom('ymk')).toBeCloseTo(4 * Math.SQRT2, 12);
  });

  it('kafes kenarı ve yoğunluk elle hesapla tutar: demir 0,286 nm ve 7,90, alüminyum 0,404 nm ve 2,71, magnezyum 1,74 g/cm³', () => {
    const show = (structure: Structure) => ['edge', 'density'].map((id) => formatById(crystalSim, crystalSim.solve({ structure }), id).replace(/\s/g, ' '));
    expect(show('hmk')).toEqual(['0,286 nm', '7,90 g/cm³']);
    expect(show('ymk')).toEqual(['0,404 nm', '2,71 g/cm³']);
    expect(show('sph')).toEqual(['0,320 nm', '1,74 g/cm³']);
    expect((4 * 0.124) / 1.732).toBeCloseTo(cellEdge('hmk') * METAL.hmk.radius, 3);
    expect((2 * 55.85) / 6.022e23 / (0.2864e-7) ** 3).toBeCloseTo(density('hmk'), 1);
    expect((4 * 26.98) / 6.022e23 / (0.4045e-7) ** 3).toBeCloseTo(density('ymk'), 2);
    expect(AVOGADRO).toBe(6.022e23);
    expect(STRUCTURES.map((structure) => METAL[structure].name)).toEqual(['demir', 'alüminyum', 'magnezyum']);
  });
});

describe('birim hücre', () => {
  /** Hücreye düşen atom: her atomun ağırlığı, onu paylaşan hücre sayısının tersidir (köşe 1/8, yüz 1/2; prizmada köşe 1/6, taban ortası 1/2) */
  it('atomlar ve hücreye düşen sayıları: HMK 9 ve 2, YMK 14 ve 4, SPH 17 ve 6', () => {
    const cubeShare = (structure: 'hmk' | 'ymk') => {
      const a = cellEdge(structure);
      return unitCell(structure).atoms.reduce((sum, { at }) => sum + at.reduce((share, x) => share * (Math.abs(x) < 1e-9 || Math.abs(x - a) < 1e-9 ? 0.5 : 1), 1), 0);
    };
    expect([unitCell('hmk').atoms.length, cubeShare('hmk')]).toEqual([9, 2]);
    expect([unitCell('ymk').atoms.length, cubeShare('ymk')]).toEqual([14, 4]);
    const prism = unitCell('sph').atoms;
    const share = prism.reduce((sum, { at: [x, y, z] }) => sum + (Math.abs(z - 1.633) < 0.01 ? 1 : Math.hypot(x, y) < 1e-9 ? 1 / 2 : 1 / 6), 0);
    expect([prism.length, Number(share.toFixed(9))]).toEqual([17, 6]);
    expect(STRUCTURES.map((structure) => unitCell(structure).edges.length)).toEqual([12, 12, 18]);
  });

  it.each(STRUCTURES)('%s: her atomun en yakın komşusu 2R uzaktadır ve aynı harfliler aynı sıkı kattadır', (structure) => {
    const { atoms, planes } = unitCell(structure);
    const away = (p: Vector, q: Vector) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    for (const { at } of atoms) expect(Math.min(...atoms.filter((other) => other.at !== at).map((other) => away(at, other.at)))).toBeCloseTo(2, 9);
    // Katlara dik yönde ölçülen yükseklik: harf sırası yığındaki dizidir, aralıklar kat aralığıdır.
    const a = cellEdge(structure);
    const height = ([x, y, z]: Vector) => (structure === 'ymk' ? (x + a - y + z) / ROOT3 : z);
    for (const { at, letter } of atoms) {
      const layer = height(at) / layerGap(structure);
      expect(Math.abs(layer - Math.round(layer)), `${at}`).toBeLessThan(1e-9);
      expect(letter, `${at}`).toBe(letterAt(structure, Math.round(layer)));
    }
    const count = (letter: Letter) => atoms.filter((atom) => atom.letter === letter).length;
    expect([count('A'), count('B'), count('C')]).toEqual({ hmk: [8, 1, 0], ymk: [2, 6, 6], sph: [14, 3, 0] }[structure]);
    // Çizilen üçgenlerin köşeleri kendi harflerinin atomlarıdır.
    expect(planes.map(({ letter }) => letter)).toEqual(structure === 'ymk' ? ['B', 'C'] : []);
    for (const { corners, letter } of planes) for (const corner of corners) expect(atoms.find(({ at }) => away(at, corner) < 1e-9)?.letter).toBe(letter);
  });
});

describe('simülasyon tanımı', () => {
  it('etkileşim yolu: kat sayısı 1-6 arasında tam sayıya oturur, bozuk değer öncekiyle onarılır', () => {
    const { normalize } = crystalSim;
    expect(normalize({})).toEqual({ structure: 'sph', layers: 2, cell: false });
    expect(normalize({ layers: 3.6 })).toMatchObject({ layers: 4 });
    expect([normalize({ layers: 0 }).layers, normalize({ layers: 99 }).layers]).toEqual([LAYERS.min, LAYERS.max]);
    const previous = { structure: 'ymk', layers: 5, cell: true };
    expect(normalize({ structure: 'abc', layers: Number.NaN, cell: 'evet' }, previous)).toEqual(previous);
    expect(normalize({ structure: 'hmk' }, previous)).toEqual({ ...previous, structure: 'hmk' });
  });

  it('hesap yolu: anlamsız değer hata verir, kaydırıcının üstündeki kat sayısı kırpılmaz', () => {
    for (const bad of [{ structure: 'fcc' }, { layers: 0 }, { layers: 2.5 }, { layers: '3' }, { cell: 1 }]) expect(() => parseCrystalParams(bad as never), JSON.stringify(bad)).toThrow(TypeError);
    expect(crystalSim.solve({ structure: 'ymk', layers: 40 })).toMatchObject({ layers: 40, open: 0, neighbors: 12, planes: 4 });
    expect(() => crystalSim.range('structure', {})).toThrow();
  });
});
