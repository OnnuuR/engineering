import { describe, expect, it } from 'vitest';
import { bestDamping, bestTuning, responseAt, type Link, type Tower } from '@/lib/physics/tmd';
import { LINK_DAMPING, MASS_RATIO, TMD_RANGES, parseTmdParams, tmdSim, towerOf } from '@/lib/sim/tmd.sim';

const steps = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const [FS, RS] = [steps(TMD_RANGES.f), steps(TMD_RANGES.r)];
const tower = (link: Link, f = 0.98, change: Partial<Tower> = {}): Tower => ({ link, f, mu: 0.02, zeta1: 0.02, zeta2: 0.086, ...change });
const degrees = (rad: number) => (rad * 180) / Math.PI;
/** `lo`-`hi` arasında kulenin en büyük genlik oranı */
const peak = (system: Tower, lo = 0.7, hi = 1.4, n = 7000): { r: number; ratio: number } => {
  let best = { r: lo, ratio: 0 };
  for (let i = 0; i <= n; i++) {
    const r = lo + ((hi - lo) * i) / n;
    const { ratio } = responseAt(system, r).tower;
    if (ratio > best.ratio) best = { r, ratio };
  }
  return best;
};

/**
 * İkinci yol: iki hareket denklemi (m₁ = k₁ = F₀ = 1) durgun halden RK4 ile izlenir, geçici hareket sönene dek beklenir.
 * Genlik ve gecikme son turlardaki kosinüs ve sinüs izdüşümünden, çekiş yay ile sönümleyicinin kuvvetinden okunur.
 */
function simulate({ link, f, mu, zeta1, zeta2 }: Tower, r: number) {
  const [k2, c2] = [mu * f * f, 2 * zeta2 * mu * f];
  const mass = link === 'locked' ? 1 + mu : 1;
  const free = link === 'free';
  const bond = ([x1, v1, x2, v2]: number[]) => (free ? k2 * (x2! - x1!) + c2 * (v2! - v1!) : 0);
  const rate = (t: number, s: number[]) => {
    const P = bond(s);
    const a1 = (Math.cos(r * t) - s[0]! - 2 * zeta1 * s[1]! + P) / mass;
    return [s[1]!, a1, s[3]!, free ? -P / mu : 0];
  };
  const perTurn = 400;
  const h = (2 * Math.PI) / r / perTurn;
  const wait = Math.ceil(900 / (2 * Math.PI / r));
  const add = (s: number[], d: number[], w: number) => s.map((value, i) => value + w * d[i]!);
  let s = [0, 0, 0, 0];
  const sums = { tower: [0, 0], block: [0, 0], pull: [0, 0] };
  for (let i = 0; i < (wait + 4) * perTurn; i++) {
    const t = i * h;
    if (i >= wait * perTurn) {
      const [c, q] = [Math.cos(r * t), Math.sin(r * t)];
      const values = { tower: s[0]!, block: s[2]!, pull: free ? bond(s) : -mu * rate(t, s)[1]! };
      for (const key of ['tower', 'block', 'pull'] as const) {
        sums[key][0]! += (values[key] * c * 2) / (4 * perTurn);
        sums[key][1]! += (values[key] * q * 2) / (4 * perTurn);
      }
    }
    const a = rate(t, s);
    const b = rate(t + h / 2, add(s, a, h / 2));
    const c = rate(t + h / 2, add(s, b, h / 2));
    const d = rate(t + h, add(s, c, h));
    s = s.map((value, j) => value + (h / 6) * (a[j]! + 2 * b[j]! + 2 * c[j]! + d[j]!));
  }
  const read = ([c, q]: number[]) => ({ ratio: Math.hypot(c!, q!), lag: (Math.atan2(q!, c!) + 2 * Math.PI) % (2 * Math.PI) });
  return { tower: read(sums.tower), block: read(sums.block), pull: read(sums.pull) };
}

describe('ayarlı kütle sönümleyici modeli', () => {
  it('hareket denklemlerinin sayısal çözümü aynı kalıcı rejimi verir: genlik, gecikme ve bağlantının çekişi', () => {
    const states: Array<[Link, number, number]> = [
      ['free', 0.98, 1], ['free', 0.98, 0.93], ['free', 0.98, 1.05], ['free', 0.8, 1], ['free', 1.2, 1], ['free', 1.14, 0.97], ['free', 0.9, 1.2],
      ['locked', 1, 1], ['locked', 1, 0.99], ['none', 1, 1], ['none', 1, 0.9],
    ];
    for (const [link, f, r] of states) {
      const where = `${link} f=${f} r=${r}`;
      const system = tower(link, f);
      const found = simulate(system, r);
      const model = responseAt(system, r);
      expect(found.tower.ratio / model.tower.ratio, where).toBeCloseTo(1, 5);
      expect(found.tower.lag, where).toBeCloseTo(model.tower.lag, 4);
      if (link === 'none') {
        expect(model.block, where).toBeNull();
        expect(model.pull, where).toBe(0);
        continue;
      }
      if (link === 'free') {
        expect(found.block.ratio / model.block!.ratio, where).toBeCloseTo(1, 5);
        expect(found.block.lag, where).toBeCloseTo(model.block!.lag, 4);
      } else expect(model.block).toEqual(model.tower);
      // Çekiş her an bloğun bulunduğu yanadır: büyüklüğü μr²M₂, gecikmesi bloğunki.
      expect(found.pull.ratio / model.pull, where).toBeCloseTo(1, 5);
      expect(found.pull.lag, where).toBeCloseTo(model.block!.lag, 4);
    }
  });

  it('doğal frekansta: bloksuz 25,0; kilitli 22,4; ayarlı blokla 6,6, blok 36,9 ve çekişi rüzgâra zıt', () => {
    expect(responseAt(tower('none'), 1).tower.ratio).toBeCloseTo(1 / (2 * 0.02), 12);
    expect(responseAt(tower('locked'), 1).tower.ratio).toBeCloseTo(1 / Math.hypot(0.02, 0.04), 12);
    const { tower: own, block, pull } = responseAt(tower('free'), 1);
    expect(own.ratio).toBeCloseTo(6.554, 3);
    expect(block!.ratio).toBeCloseTo(36.908, 3);
    expect(pull).toBeCloseTo(0.738, 3);
    expect(degrees(block!.lag)).toBeCloseTo(180.9, 1);
    // Blok kuleye zıt değildir: onun çeyrek tur kadar gerisindedir.
    expect(degrees(block!.lag - own.lag)).toBeCloseTo(93.3, 1);
    expect(responseAt(tower('free', 0.8), 1).tower.ratio).toBeCloseTo(15.364, 3);
    expect(responseAt(tower('free', 1.2), 1).tower.ratio).toBeCloseTo(12.326, 3);
  });

  it('kuleyi net kuvvet sallar: genliği, bloksuz kulenin genliği ile |rüzgâr + çekiş| çarpımıdır', () => {
    for (const link of ['free', 'locked'] as const) {
      for (const f of FS) {
        for (const r of RS) {
          const { tower: own, block, pull } = responseAt(tower(link, f), r);
          const net = Math.hypot(1 + pull * Math.cos(block!.lag), pull * Math.sin(block!.lag));
          expect(own.ratio / (net * responseAt(tower('none'), r).tower.ratio)).toBeCloseTo(1, 9);
        }
      }
    }
  });

  it('enerji dengesi: rüzgârın verdiği güç iki sönümde harcanandır', () => {
    for (const f of [0.8, 0.98, 1.2]) {
      for (const r of RS) {
        const { tower: a, block: b } = responseAt(tower('free', f), r);
        const [x, y] = [b!.ratio * Math.cos(b!.lag) - a.ratio * Math.cos(a.lag), b!.ratio * Math.sin(b!.lag) - a.ratio * Math.sin(a.lag)];
        const spent = 2 * 0.02 * r * a.ratio ** 2 + 2 * 0.086 * 0.02 * f * r * (x * x + y * y);
        expect((a.ratio * Math.sin(a.lag)) / spent).toBeCloseTo(1, 9);
      }
    }
  });

  it('en iyi ayar: sönümsüz kulede tepe √(1 + 2/μ); ayar ya da sönüm kaçınca tepe yükselir', () => {
    expect(bestTuning(0.02)).toBeCloseTo(0.98039, 5);
    expect(bestDamping(0.02)).toBeCloseTo(0.08575, 5);
    expect(Math.round(bestDamping(MASS_RATIO) * 1000) / 1000).toBe(LINK_DAMPING);
    for (const mu of [0.01, 0.02, 0.05]) {
      const [f, zeta2] = [bestTuning(mu), bestDamping(mu)];
      const height = (df: number, dz: number) => peak(tower('free', f * df, { mu, zeta1: 0, zeta2: zeta2 * dz }), 0.6, 1.5, 9000).ratio;
      expect(height(1, 1) / Math.sqrt(1 + 2 / mu)).toBeCloseTo(1, 2);
      for (const [df, dz] of [[0.97, 1], [1.03, 1], [1, 0.7], [1, 1.4]] as const) expect(height(df, dz)).toBeGreaterThan(1.05 * height(1, 1));
    }
  });

  it('ayarlı blokla tek tepenin yerini iki alçak tepe alır; kilitli blok tepeyi kaydırır, alçaltmaz', () => {
    const tops = (system: Tower) => {
      const at = (i: number) => responseAt(system, 0.8 + i * 1e-4).tower.ratio;
      return Array.from({ length: 3999 }, (_, i) => i + 1).filter((i) => at(i) > at(i - 1) && at(i) >= at(i + 1)).map((i) => ({ r: 0.8 + i * 1e-4, ratio: at(i) }));
    };
    const text = (system: Tower) => tops(system).map(({ r, ratio }) => `${ratio.toFixed(2)} @ ${r.toFixed(3)}`);
    expect(text(tower('free'))).toEqual(['7.65 @ 0.932', '7.26 @ 1.045']);
    expect(text(tower('none'))).toEqual(['25.01 @ 1.000']);
    expect(text(tower('locked'))).toEqual(['25.25 @ 0.990']);
    // Sönümsüz bağlantı: f = r = 1'de kule durur, blok 1/μ ile salınır; ama iki sivri tepe kalır.
    const bare = tower('free', 1, { zeta2: 0 });
    expect(responseAt(bare, 1).tower.ratio).toBeLessThan(1e-12);
    expect(responseAt(bare, 1).block!.ratio).toBeCloseTo(50, 9);
    expect(tops(bare).map(({ ratio }) => ratio.toFixed(1))).toEqual(['26.8', '23.3']);
  });

  it('anlamsız girdi hata verir', () => {
    expect(() => responseAt(tower('free'), -1)).toThrow(RangeError);
    expect(() => responseAt(tower('free', 0), 1)).toThrow(/f > 0/);
    expect(() => responseAt(tower('none', 1, { mu: 0 }), 1)).toThrow(/μ > 0/);
    expect(() => responseAt(tower('free', 1, { zeta2: -1 }), 1)).toThrow(/ζ₂/);
  });
});

describe('sönümleyici simülasyonunun tanımı', () => {
  it('ızgaranın uçları: kule en çok 25,3, blok en çok 54,6; "en kötü frekans" kaydırıcının bulduğudur', () => {
    const solved = (link: Link, f: number, r: number) => tmdSim.solve({ link, f, r });
    const grid = (['none', 'locked', 'free'] as const).flatMap((link) => (link === 'free' ? FS : [0.98]).flatMap((f) => RS.map((r) => ({ link, f, q: solved(link, f, r) }))));
    expect(grid).toHaveLength(943);
    expect(Math.max(...grid.map(({ q }) => q.tower as number))).toBeCloseTo(25.25, 2);
    expect(Math.max(...grid.filter(({ link }) => link !== 'none').map(({ q }) => q.block as number))).toBeCloseTo(54.59, 2);
    for (const { link, f } of [{ link: 'none', f: 1 }, { link: 'locked', f: 1 }, ...FS.map((f) => ({ link: 'free', f }))] as Array<{ link: Link; f: number }>) {
      const row = RS.map((r) => solved(link, f, r));
      const worst = Math.max(...row.map((q) => q.tower as number));
      for (const q of row) expect(q.worst).toBe(worst);
      expect(row.find((q) => q.r === q.worstR)!.tower).toBe(worst);
      // Izgaranın bulduğu tepe, sürekli eğrinin tepesinden en çok %2 alçaktır.
      expect(worst / peak(towerOf({ link, f })).ratio).toBeGreaterThan(0.98);
    }
    expect([solved('free', 0.98, 1).worst, solved('free', 0.98, 1).worstR]).toEqual([expect.closeTo(7.649, 3), 0.93]);
  });

  it('aynı rüzgârdaki bloksuz ve kilitli değer ayardan ve bağlantıdan bağımsızdır; blok yokken üç okuma yoktur', () => {
    for (const r of RS) {
      const [free, locked, none] = (['free', 'locked', 'none'] as const).map((link) => tmdSim.solve({ link, f: 1.1, r }));
      expect([free!.bare, free!.locked]).toEqual([none!.tower, locked!.tower]);
      expect([locked!.bare, none!.locked]).toEqual([none!.tower, locked!.tower]);
      expect([none!.block, none!.pull, none!.lag]).toEqual([Number.NaN, Number.NaN, Number.NaN]);
      expect(locked!.block).toBe(locked!.tower);
    }
  });

  it('etkileşim değeri aralığa ve adıma oturtur, bozuk değeri onarır; hesap yolu kırpmaz', () => {
    expect(tmdSim.normalize({})).toEqual({ link: 'free', f: 0.8, r: 1 });
    expect(tmdSim.normalize({ f: 0.989, r: 1.2345, link: 'yok' }, { link: 'locked' })).toEqual({ link: 'locked', f: 0.98, r: 1.2 });
    expect(tmdSim.normalize({ f: 5, r: -1 })).toEqual({ link: 'free', f: 1.2, r: 0.8 });
    expect(parseTmdParams({ r: 3 })).toEqual({ link: 'free', f: 0.8, r: 3 });
    expect(() => parseTmdParams({ r: '1' })).toThrow(TypeError);
    expect(() => parseTmdParams({ link: 'yayli' })).toThrow(TypeError);
    expect(() => tmdSim.range('link', {})).toThrow();
  });
});
