import { describe, expect, it } from 'vitest';
import {
  AIR_NU, PLATE_LENGTH, bottomState, edgeSpeed, pressureRise, reverseDepth, reynolds, separationPoint, speedShare, thickness, type LayerKind, type PlateFlow,
} from '@/lib/physics/boundarylayer';
import { boundarylayerSim, flowOf, parseBoundarylayerParams } from '@/lib/sim/boundarylayer.sim';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';

const KINDS: readonly LayerKind[] = ['laminar', 'turbulent'];
const SPEEDS = [4, 4.5, 5, 5.5, 6, 6.5, 7];
const SLOPES = Array.from({ length: 60 }, (_, i) => (i + 1) / 100);
const flows: PlateFlow[] = SPEEDS.flatMap((speed) => SLOPES.map((slope) => ({ speed, slope })));
const plain = (text: string) => text.replace(/\s/g, ' ');

/** Üçlü köşegen sistem: `a`, `b`, `c` satırları, `r` sağ yan */
function tridiagonal(a: number[], b: number[], c: number[], r: number[]): number[] {
  const n = b.length;
  const [cp, rp] = [[c[0]! / b[0]!], [r[0]! / b[0]!]];
  for (let i = 1; i < n; i++) {
    const q = b[i]! - a[i]! * cp[i - 1]!;
    cp.push(c[i]! / q);
    rp.push((r[i]! - a[i]! * rp[i - 1]!) / q);
  }
  for (let i = n - 2; i >= 0; i--) rp[i] = rp[i]! - cp[i]! * rp[i + 1]!;
  return rp;
}

/**
 * İkinci yol: laminer sınır tabaka denklemlerinin sayısal çözümü (yöntemsiz, doğrudan). U = V(1 − ξ) akışında benzerlik
 * değişkeniyle f‴ + (m+1)/2·f·f″ + m(1 − f′²) = ξ(f′·∂f′/∂ξ − f″·∂f/∂ξ), m = −ξ/(1 − ξ). ξ boyunca örtük ilerlenir.
 * Her adımda duvardaki eğim ile Thwaites'in kesme sayısı (eğim × momentum kalınlığı) döner.
 */
function howarth(n = 240, dxi = 0.001) {
  const h = 11 / n;
  const integrate = (g: readonly number[]) => g.reduce<number[]>((f, v, i) => (i === 0 ? [0] : [...f, f[i - 1]! + ((v + g[i - 1]!) / 2) * h]), []);
  const solve = (xi: number, start: number[], old: { g: number[]; f: number[] } | null) => {
    const m = -xi / (1 - xi);
    let [g, f] = [start, integrate(start)];
    for (let turn = 0; turn < 200; turn++) {
      const [a, b, c, r] = [[0], [1], [0], [0]];
      for (let i = 1; i < n; i++) {
        const drift = ((m + 1) / 2) * f[i]! + (old ? (xi * (f[i]! - old.f[i]!)) / dxi : 0);
        a.push(1 / h ** 2 - drift / (2 * h));
        c.push(1 / h ** 2 + drift / (2 * h));
        b.push(-2 / h ** 2 - m * g[i]! - (old ? (xi * g[i]!) / dxi : 0));
        r.push(-m - (old ? (xi * g[i]! * old.g[i]!) / dxi : 0));
      }
      const next = tridiagonal([...a, 0], [...b, 1], [...c, 0], [...r, 1]);
      const change = Math.max(...next.map((v, i) => Math.abs(v - g[i]!)));
      [g, f] = [next, integrate(next)];
      if (change < 1e-8) return { g, f };
    }
    return null;
  };
  const steps: Array<{ xi: number; wall: number; shear: number }> = [];
  let now = solve(0, Array.from({ length: n + 1 }, (_, i) => Math.tanh(0.35 * i * h)), null);
  for (let i = 0; now; i++) {
    const { g }: { g: number[] } = now;
    const wall = (4 * g[1]! - g[2]!) / (2 * h);
    if (wall <= 0) break;
    steps.push({ xi: i * dxi, wall, shear: wall * g.reduce((sum, v) => sum + v * (1 - v) * h, 0) });
    now = solve((i + 1) * dxi, g, now);
  }
  return steps;
}

describe('sınır tabaka fiziği: laminer ayrılma', () => {
  it('yeri hızdan bağımsızdır: dış hız %12,3 azalınca; Thwaites integralinin sayısal hesabı aynı yeri verir', () => {
    for (const { speed, slope } of flows) expect((separationPoint('laminar', { speed, slope }) * slope) / PLATE_LENGTH).toBeCloseTo(1 - 2.2 ** (-1 / 6), 9);
    // λ = (θ²/ν)·dU/dx, θ² = 0,45ν/U⁶·∫U⁵dx: burada integral yamukla alınır, −0,09'u geçtiği yer aranır.
    for (const [speed, slope] of [[4, 0.2], [7, 0.5]] as const) {
      const step = 1e-5;
      let [x, sum] = [0, 0];
      for (let lambda = 0; lambda > -0.09; ) {
        const [before, after] = [speed * (1 - slope * x), speed * (1 - slope * (x + step))];
        sum += ((before ** 5 + after ** 5) / 2) * step;
        x += step;
        lambda = ((0.45 * sum) / after ** 6) * -speed * slope;
      }
      expect(separationPoint('laminar', { speed, slope })).toBeCloseTo(x, 4);
    }
    expect(separationPoint('laminar', { speed: 7, slope: 0.5 })).toBeCloseTo(0.246, 3);
  });

  it('sınır tabaka denklemlerinin doğrudan çözümü de duvardaki eğimi yaklaşık aynı yerde sıfırlar (0,12); kesme oranı aynı yolu izler', () => {
    const steps = howarth();
    // Düz levhada Blasius'un duvar eğimi: 0,332.
    expect(steps[0]!.wall).toBeCloseTo(0.332, 3);
    // Eğimin karesi ayrılmaya doğru doğrusal azalır: son adımlardan sıfıra uzatılır.
    const [a, b] = [steps.at(-10)!, steps.at(-2)!];
    const zero = b.xi + ((b.xi - a.xi) * b.wall ** 2) / (a.wall ** 2 - b.wall ** 2);
    expect(zero).toBeGreaterThan(0.117);
    expect(zero).toBeLessThan(0.1231);
    for (const xi of [0.02, 0.05, 0.08, 0.1]) {
      const exact = steps[Math.round(xi / 0.001)]!.shear / steps[0]!.shear;
      expect(Math.abs(bottomState('laminar', { speed: 7, slope: 0.5 }, xi / 0.5) - exact), `ξ ${xi}`).toBeLessThan(0.06);
    }
  });
});

describe('sınır tabaka fiziği: türbülanslı ayrılma', () => {
  /** Stratford bağıntısının iki yanı, elle: C_p·√(x·dC_p/dx) ve 0,35·(10⁻⁶·Re)^0,1 */
  const sides = ({ speed, slope }: PlateFlow, x: number): [number, number] => {
    const cp = (at: number) => 1 - (1 - slope * at) ** 2;
    const h = 1e-6;
    return [cp(x) * Math.sqrt((x * (cp(x + h) - cp(x - h))) / (2 * h)), 0.35 * ((1e-6 * speed * x) / 1.5e-5) ** 0.1];
  };

  it('bağıntının iki yanı bulunan yerde eşittir, öncesinde sol yan küçüktür; basınç katsayısı geçerlilik sınırının (4/7) altındadır', () => {
    const wrong: string[] = [];
    for (const flow of flows) {
      const at = separationPoint('turbulent', flow);
      const [left, right] = sides(flow, at);
      if (Math.abs(left - right) > 1e-6) wrong.push(`eşit değil ${JSON.stringify(flow)}`);
      for (const part of [0.1, 0.4, 0.7, 0.95]) if (sides(flow, at * part)[0] >= sides(flow, at * part)[1]) wrong.push(`erken ${JSON.stringify(flow)}`);
      // Levhanın ötesine düşen yer yalnızca bağıntının uzantısıdır, sayfada gösterilmez.
      if (at > PLATE_LENGTH) continue;
      const loss = flow.slope * at;
      if (1 - (1 - loss) ** 2 >= 4 / 7) wrong.push(`sınır dışı ${JSON.stringify(flow)}`);
      if (loss < 0.26 || loss > 0.295) wrong.push(`pay ${loss}`);
    }
    expect(wrong).toEqual([]);
    for (const [speed, slope, x] of [[7, 0.5, 0.56], [7, 0.4, 0.716], [4, 0.4, 0.678]] as const) expect(separationPoint('turbulent', { speed, slope })).toBeCloseTo(x, 3);
  });

  it('sıra kesindir: her hızda ve her yokuşta türbülanslı tabaka en az 2,1 kat ileride ayrılır', () => {
    const ratios = flows.map((flow) => separationPoint('turbulent', flow) / separationPoint('laminar', flow));
    expect(Math.min(...ratios)).toBeGreaterThan(2.1);
    // Levhaya giriş: laminer %13'te, türbülanslı %29 ya da 30'da (hıza göre).
    const enters = (kind: LayerKind, speed: number) => SLOPES.find((slope) => separationPoint(kind, { speed, slope }) <= PLATE_LENGTH);
    expect(SPEEDS.map((speed) => enters('laminar', speed))).toEqual(SPEEDS.map(() => 0.13));
    expect(SPEEDS.map((speed) => enters('turbulent', speed))).toEqual([0.29, 0.29, 0.29, 0.29, 0.3, 0.3, 0.3]);
  });

  it('basınç artmıyorsa iki tabaka da ayrılmaz', () => {
    for (const kind of KINDS) for (const speed of SPEEDS) expect(separationPoint(kind, { speed, slope: 0 })).toBe(Infinity);
  });
});

describe('sınır tabaka fiziği: dış akış, kalınlık ve hız profili', () => {
  it('dış hız azaldıkça basınç artar; toplam basınç değişmez; tepenin boyu hızın karesiyle büyür', () => {
    for (const flow of [{ speed: 7, slope: 0.5 }, { speed: 4, slope: 0.2 }]) {
      const total = (x: number) => pressureRise(flow, x) + 0.6 * edgeSpeed(flow, x) ** 2;
      for (let x = 0; x < 1; x += 0.1) {
        expect(total(x)).toBeCloseTo(0.6 * flow.speed ** 2, 9);
        expect(pressureRise(flow, x + 0.1)).toBeGreaterThan(pressureRise(flow, x));
      }
    }
    // Elle: 0,6 × 49 × (1 − 0,25) = 22,05 Pa
    expect(pressureRise({ speed: 7, slope: 0.5 }, 1)).toBeCloseTo(22.05, 9);
    expect(pressureRise({ speed: 6, slope: 0.4 }, 0.7) / pressureRise({ speed: 4, slope: 0.4 }, 0.7)).toBeCloseTo(2.25, 9);
    expect(pressureRise({ speed: 7, slope: 0 }, 1)).toBe(0);
  });

  it('7 m/s havada 1 m sonra laminer tabaka 7 mm, türbülanslı 27 mm; laminer √x, türbülanslı x^0,8 ile kalınlaşır', () => {
    expect(reynolds(7, 1)).toBeCloseTo(7 / 1.5e-5, 3);
    expect(AIR_NU).toBe(1.5e-5);
    expect(thickness('laminar', 7, 1) * 1000).toBeCloseTo((5 / Math.sqrt(466666.67)) * 1000, 4);
    expect([thickness('laminar', 7, 1), thickness('turbulent', 7, 1)].map((value) => Math.round(value * 1000))).toEqual([7, 27]);
    expect(thickness('laminar', 7, 0.25) / thickness('laminar', 7, 1)).toBeCloseTo(0.5, 9);
    expect(thickness('turbulent', 7, 0.25) / thickness('turbulent', 7, 1)).toBeCloseTo(0.25 ** 0.8, 9);
    for (const kind of KINDS) expect(thickness(kind, 4, 1)).toBeGreaterThan(thickness(kind, 7, 1));
  });

  it('kalınlığın onda birinde hız: basınç sabitken laminerde %16, türbülanslıda %72, ayrılma noktasında sıfıra yakın', () => {
    expect([speedShare('laminar', 1, 0.1), speedShare('turbulent', 1, 0.1)].map((share) => Math.round(share * 100))).toEqual([16, 72]);
    for (const kind of KINDS) {
      expect(speedShare(kind, 0, 0.1)).toBeLessThan(0.03);
      // Ayrılmada duvardaki eğim sıfırdır: hız yüzeyden uzaklığın karesiyle büyür.
      expect(speedShare(kind, 0, 0.002) / speedShare(kind, 0, 0.001)).toBeCloseTo(4, 3);
      for (const state of [1, 0.5, 0, -0.3]) expect([speedShare(kind, state, 0), speedShare(kind, state, 1)]).toEqual([expect.closeTo(0, 12), expect.closeTo(1, 12)]);
    }
  });

  it('iki uç profil bilinen çözümlere yakındır: düz levhada Blasius, ayrılmada Falkner-Skan (fark 0,04\'ten az)', () => {
    /** f‴ + f·f″ + β(1 − f′²) = 0; duvardaki f″ verilir, u/U = 0,99 olan yükseklik 1 sayılır. */
    const profile = (beta: number, wall: number) => {
      const slope = ([f, g, w]: number[]) => [g!, w!, -f! * w! - beta * (1 - g! * g!)];
      const h = 0.005;
      const line: number[] = [0];
      let y = [0, 0, wall];
      for (let i = 0; i < 1400; i++) {
        const k1 = slope(y);
        const k2 = slope(y.map((v, j) => v + (h / 2) * k1[j]!));
        const k3 = slope(y.map((v, j) => v + (h / 2) * k2[j]!));
        const k4 = slope(y.map((v, j) => v + h * k3[j]!));
        y = y.map((v, j) => v + (h / 6) * (k1[j]! + 2 * k2[j]! + 2 * k3[j]! + k4[j]!));
        line.push(y[1]!);
      }
      const edge = line.findIndex((u) => u >= 0.99);
      return (eta: number) => line[Math.round(eta * edge)]!;
    };
    const [flat, apart] = [profile(0, 0.4696), profile(-0.19884, 0)];
    for (let eta = 0.1; eta <= 1; eta += 0.1) {
      expect(Math.abs(speedShare('laminar', 1, eta) - flat(eta)), `Blasius ${eta}`).toBeLessThan(0.04);
      expect(Math.abs(speedShare('laminar', 0, eta) - apart(eta)), `ayrılma ${eta}`).toBeLessThan(0.04);
    }
  });

  it('en dipteki hız akış yönünde hep azalır, ayrılma noktasında sıfırdır, ötesinde eksidir', () => {
    for (const kind of KINDS)
      for (const flow of [{ speed: 7, slope: 0.5 }, { speed: 4, slope: 0.35 }]) {
        const at = separationPoint(kind, flow);
        const states = Array.from({ length: 41 }, (_, i) => bottomState(kind, flow, i / 40));
        expect(states[0]).toBe(1);
        for (const [i, state] of states.slice(1).entries()) expect(state).toBeLessThan(states[i]!);
        // Laminer kesme ayrılmaya karekök gibi dik iner: noktanın hemen önünde sıfıra yakındır.
        expect(bottomState(kind, flow, at - 1e-9)).toBeCloseTo(0, 2);
        expect(bottomState(kind, flow, at + 0.05)).toBeLessThan(-0.1);
      }
    for (const kind of KINDS) for (const x of [0, 0.4, 1]) expect(bottomState(kind, { speed: 7, slope: 0 }, x)).toBe(1);
  });

  it('geri akış yalnızca ayrılmadan sonra ve yalnızca dipte: tavanının altında hız eksi, üstünde artıdır', () => {
    for (const kind of KINDS) {
      for (const state of [1, 0.4, 0]) expect(reverseDepth(kind, state)).toBe(0);
      for (const state of kind === 'laminar' ? [-0.3, -1, -2] : [-0.05, -0.2, -0.4]) {
        const depth = reverseDepth(kind, state);
        expect(depth).toBeGreaterThan(0.05);
        expect(depth).toBeLessThan(0.5);
        for (let eta = 0.02; eta < 1; eta += 0.02) if (Math.abs(eta - depth) > 0.005) expect(Math.sign(speedShare(kind, state, eta)), `${kind} ${state} ${eta}`).toBe(eta < depth ? -1 : 1);
      }
      // Şemadaki geri akış ayrılmadan 10 cm sonra dış hızın onda birini geçer, hiçbir yerde üçte birini aşmaz.
      for (const flow of flows.filter(({ slope }) => Math.round(slope * 100) % 10 === 0)) {
        const at = separationPoint(kind, flow);
        const strongest = (x: number) => Math.min(...Array.from({ length: 100 }, (_, i) => speedShare(kind, bottomState(kind, flow, x), i / 100)));
        expect(strongest(1)).toBeGreaterThan(-0.34);
        if (at < 0.9) expect(strongest(at + 0.1), `${kind} ${JSON.stringify(flow)}`).toBeLessThan(-0.1);
      }
    }
  });
});

describe('sınır tabaka simülasyonu: tanım', () => {
  const solve = (k: number, v: number) => boundarylayerSim.solve({ k, v });
  const say = (k: number, v: number, id: string) => plain(formatById(boundarylayerSim, solve(k, v), id));

  it('gösteri sonunun ve hazır ayarların okumaları', () => {
    const ids = ['xLam', 'xTurb', 'climbLam', 'climbTurb', 'lossLam', 'lossTurb', 'rise', 're'];
    expect(ids.map((id) => say(50, 7, id))).toEqual(['0,25 m', '0,56 m', '6,8 Pa', '14 Pa', '%12', '%28', '22,1 Pa', '467.000']);
    expect(ids.map((id) => say(40, 7, id))).toEqual(['0,31 m', '0,72 m', '6,8 Pa', '14 Pa', '%12', '%29', '18,8 Pa', '467.000']);
    expect(ids.map((id) => say(40, 4, id))).toEqual(['0,31 m', '0,68 m', '2,2 Pa', '5 Pa', '%12', '%27', '6,1 Pa', '267.000']);
    // Ayrılmayan tabaka levhanın sonuna dek tırmanır; ayrılma noktası yoktur.
    expect([solve(10, 7).xLam, solve(10, 7).xTurb]).toEqual([Infinity, Infinity]);
    expect(ids.slice(2).map((id) => say(10, 7, id))).toEqual(['5,6 Pa', '6 Pa', '%10', '%10', '5,6 Pa', '467.000']);
    expect([say(0, 7, 'thickLam'), say(0, 7, 'thickTurb'), say(0, 4, 'thickLam'), say(0, 4, 'thickTurb')]).toEqual(['7 mm', '27 mm', '10 mm', '30 mm']);
    expect([[10, 7], [20, 7], [50, 7]].map(([k, v]) => [solve(k!, v!).lamSeparates, solve(k!, v!).turbSeparates])).toEqual([[false, false], [true, false], [true, true]]);
  });

  it('"Basınç yokuşu" kaydırıcısı yokuşun hıza göre dikliğidir: aynı yüzde yavaş havada daha alçak bir tepedir', () => {
    expect(boundarylayerSim.params.find(({ id }) => id === 'k')!.hint).toBe('Yokuşun, akışın hızına göre dikliği: dış hız levhanın sonuna dek bu kadar azalır.');
    for (const v of SPEEDS) {
      const flow = flowOf({ k: 40, v });
      expect(edgeSpeed(flow, PLATE_LENGTH) / v).toBeCloseTo(0.6, 12);
      // Elle: ön kenarda dp/dx = ρV²k/L; ρV²'ye bölününce hız sadeleşir.
      expect(pressureRise(flow, 1e-6) / 1e-6 / (1.2 * v ** 2)).toBeCloseTo(0.4, 5);
    }
    expect([say(50, 7, 'rise'), say(50, 4, 'rise')]).toEqual(['22,1 Pa', '7,2 Pa']);
  });

  it('pürüzsüz levhada tabaka laminer kalabilir: Re her hızda geçiş değerinin (500 000) altındadır', () => {
    const { max } = boundarylayerSim.range('v', {});
    expect(solve(0, max).re).toBeLessThan(500_000);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve kırpmaz', () => {
    expect(boundarylayerSim.normalize({ k: 71.4, v: 1 })).toEqual({ k: 60, v: 4 });
    expect(boundarylayerSim.normalize({ k: 33.6, v: 5.3 })).toEqual({ k: 34, v: 5.5 });
    expect(boundarylayerSim.normalize({ k: Number.NaN }, { k: 20, v: 6 })).toEqual({ k: 20, v: 6 });
    expect(boundarylayerSim.normalize({})).toEqual({ k: 0, v: 7 });
    expect(solve(25, 9).v).toBe(9);
    expect(parseBoundarylayerParams({})).toEqual({ k: 0, v: 7 });
    for (const bad of [{ k: -1 }, { k: 100 }, { k: 'dik' }, { v: 0 }, { v: Infinity }] as SimParams[]) expect(() => boundarylayerSim.solve(bad)).toThrow(/geçersiz/);
    expect(() => boundarylayerSim.range('x', {})).toThrow(/sayısal bir parametre değil/);
  });
});
