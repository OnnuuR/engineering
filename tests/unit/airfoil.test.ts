import { beforeAll, describe, expect, it } from 'vitest';
import {
  AIR,
  CHORD,
  DYNAMIC_PRESSURE,
  PROFILES,
  PROFILE_IDS,
  SPEED,
  advect,
  arrivalGapMs,
  equalTransitLiftCoefficient,
  field,
  geometry,
  liftCoefficient,
  liftPerSpan,
  pairArrivalGap,
  pathRatio,
  peakMach,
  pressureForce,
  smoke,
  streamlines,
  surfaceArrivalGap,
  thicknessRatio,
  type ProfileId,
  type Smoke,
} from '@/lib/physics/airfoil';
import { AIRFOIL_ALPHA_RANGE, airfoilSim, parseAirfoilParams } from '@/lib/sim/airfoil.sim';
import { alphaText } from '@/lib/sim/alpha-text';
import { LINE_Y, flowFor } from '@/components/sims/airfoil/geometry';
import { changedFields } from './support/shared-result';

const ALPHAS = Array.from({ length: 21 }, (_, i) => i - 10);
const STATES = PROFILE_IDS.flatMap((profile) => ALPHAS.map((alpha) => ({ profile, alpha })));
const D = Math.PI / 180;

// ------------------------------------------------------------------ bağımsız hesap
// Modelin kodunu kullanmaz: karmaşık sayılar dizi, dolaşım firar kenarındaki hızı sıfırlayan kök
// (ikiye bölme), veter yoğun çokgenin en sol noktasından, sabitler elle yazılmış (ρ 1,2, V 30, c 1).
type Cx = [number, number];
const cadd = (p: Cx, q: Cx): Cx => [p[0] + q[0], p[1] + q[1]];
const csub = (p: Cx, q: Cx): Cx => [p[0] - q[0], p[1] - q[1]];
const cmul = (p: Cx, q: Cx): Cx => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
const cdiv = (p: Cx, q: Cx): Cx => {
  const d = q[0] ** 2 + q[1] ** 2;
  return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d];
};
const cexp = (t: number): Cx => [Math.cos(t), Math.sin(t)];

/** Dairenin merkezi ve yarıçapı ile yoğun çokgenden veter: yalnızca kanada bağlı, açıya değil; kanat başına bir kez. */
const shapes = new Map<ProfileId, { mu: Cx; a: number; chord: number }>();
function independentShape(profile: ProfileId) {
  const hit = shapes.get(profile);
  if (hit) return hit;
  const n = { cambered: 1, symmetric: 0, inverted: -1 }[profile] * 1.1 * Math.tan(4 * D);
  const mu: Cx = [-0.1, n];
  const a = Math.hypot(1.1, n);
  let xmin = Infinity;
  for (let k = 0; k < 200_000; k++) {
    const zeta = cadd(mu, [a * Math.cos((2 * Math.PI * k) / 200_000), a * Math.sin((2 * Math.PI * k) / 200_000)]);
    xmin = Math.min(xmin, cadd(zeta, cdiv([1, 0], zeta))[0]);
  }
  const shape = { mu, a, chord: 2 - xmin };
  shapes.set(profile, shape);
  return shape;
}

function independent(profile: ProfileId, alphaDeg: number) {
  const { mu, a, chord } = independentShape(profile);
  const al = alphaDeg * D;
  // dw/dζ ζ = 1'de; Γ'yı sıfırlayan kök (Im[dw/dζ·(1 − μ)] Γ ile doğrusal)
  const dwAtTe = (g: number): Cx => {
    const r = csub([1, 0], mu);
    return cadd(csub(cexp(-al), cdiv([a * a * Math.cos(al), a * a * Math.sin(al)], cmul(r, r))), cdiv([0, g / (2 * Math.PI)], r));
  };
  const f = (g: number) => cmul(dwAtTe(g), csub([1, 0], mu))[1];
  let lo = -30;
  let hi = 30;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid;
    else lo = mid;
  }
  const gamma = (lo + hi) / 2;
  const cl = (2 * gamma) / chord;
  return { cl, lift: cl * 0.5 * 1.2 * 30 * 30 * 1, residual: Math.hypot(...dwAtTe(gamma)) };
}

/** Bağımsız yol oranı: yoğun çokgenin iki yanının uzunluğu (firar kenarından en sol noktaya). */
function polygonRatio(profile: ProfileId, N = 100_000): number {
  const n = { cambered: 1, symmetric: 0, inverted: -1 }[profile] * 1.1 * Math.tan(4 * D);
  const mu: Cx = [-0.1, n];
  const a = Math.hypot(1.1, n);
  const beta = Math.atan2(n, 1.1);
  const pts: Cx[] = [];
  for (let k = 0; k <= N; k++) {
    const zeta = cadd(mu, [a * Math.cos(-beta + (2 * Math.PI * k) / N), a * Math.sin(-beta + (2 * Math.PI * k) / N)]);
    pts.push(cadd(zeta, cdiv([1, 0], zeta)));
  }
  let kLe = 0;
  for (let k = 0; k <= N; k++) if (pts[k]![0] < pts[kLe]![0]) kLe = k;
  let upper = 0;
  let lower = 0;
  for (let k = 0; k < N; k++) {
    const d = Math.hypot(pts[k + 1]![0] - pts[k]![0], pts[k + 1]![1] - pts[k]![1]);
    if (k < kLe) upper += d;
    else lower += d;
  }
  return upper / lower;
}

describe('Joukowski kanadının modeli', () => {
  it('sabitler: hava 1,2 kg/m³ ve 343 m/s (deponun değerleri), V 30 m/s, veter 1 m, ½ρV² 540 Pa; kalınlık %11,8', () => {
    expect([AIR.density, AIR.soundSpeed, SPEED, CHORD]).toEqual([1.2, 343, 30, 1]);
    expect(DYNAMIC_PRESSURE).toBeCloseTo(540, 12);
    for (const id of PROFILE_IDS) expect(thicknessRatio(id)).toBeCloseTo(0.118, 3);
    expect(PROFILES.inverted.n).toBe(-PROFILES.cambered.n);
  });

  it('Kutta koşulu: firar kenarında dw/dζ = 0 ve sahnede firar kenarına yaklaşırken hız sonlu kalır', () => {
    for (const { profile, alpha } of STATES.filter((_, i) => i % 4 === 0)) {
      expect(independent(profile, alpha).residual, `${profile} ${alpha}`).toBeLessThan(1e-12);
      const f = field(profile, alpha);
      // Firar kenarının hemen arkasında, kanadın açıortayı boyunca (kanadın dışında) giderek yaklaşan noktalar
      const dir = [Math.cos(-alpha * D), Math.sin(-alpha * D)];
      const speeds = [1e-2, 1e-3, 1e-4, 1e-5].map((d) => {
        const v = f.velocity(f.te[0] + d * dir[0]!, f.te[1] + d * dir[1]!);
        expect(v, `${profile} ${alpha} ${d}`).not.toBeNull();
        return Math.hypot(...v!);
      });
      for (const s of speeds) expect(s, `${profile} ${alpha}`).toBeLessThan(2);
      // Uzakta hız serbest akımınki
      const far = f.velocity(-40, 25)!;
      expect(far[0]).toBeCloseTo(1, 2);
      expect(far[1]).toBeCloseTo(0, 2);
    }
  });

  it('taşıma Kutta-Joukowski ile (L′ = ρV∞Γ) bağımsız hesapla aynı; 63 durumun hepsi', () => {
    for (const { profile, alpha } of STATES) {
      const ref = independent(profile, alpha);
      expect(liftCoefficient(profile, alpha), `${profile} ${alpha}`).toBeCloseTo(ref.cl, 5);
      expect(liftPerSpan(profile, alpha), `${profile} ${alpha}`).toBeCloseTo(ref.lift, 2);
      expect(airfoilSim.solve({ profile, alpha }).lift as number).toBeCloseTo(ref.lift, 2);
    }
  });

  it('yüzey basıncının integrali = ρV∞Γ ve sürükleme sıfır (d’Alembert), 63 durumda', () => {
    for (const { profile, alpha } of STATES) {
      const { cl, cd } = pressureForce(profile, alpha);
      expect(cl, `${profile} ${alpha}`).toBeCloseTo(liftCoefficient(profile, alpha), 6);
      expect(Math.abs(cd), `${profile} ${alpha}`).toBeLessThan(1e-6);
    }
  });

  it('sayılar: kamburlu 4° 516,4, 8° 771,4, 10° 897,6 N/m; simetrik 4° 258,2, 5° 322,6 N/m; c_l 2° 0,718', () => {
    const L = (profile: ProfileId, alpha: number) => airfoilSim.solve({ profile, alpha }).lift as number;
    expect(L('cambered', 4)).toBeCloseTo(516.37, 2);
    expect(L('cambered', 8)).toBeCloseTo(771.41, 2);
    expect(L('cambered', 10)).toBeCloseTo(897.59, 2);
    expect(L('symmetric', 4)).toBeCloseTo(258.19, 2);
    expect(L('symmetric', 5)).toBeCloseTo(322.6, 2);
    expect(liftCoefficient('cambered', 2)).toBeCloseTo(0.7182, 4);
  });

  it('sırtüstü kanat kamburlunun aynası; sıfır taşıma açıları −4°, 0°, +4°', () => {
    for (const alpha of ALPHAS) {
      const c = airfoilSim.solve({ profile: 'cambered', alpha });
      const i = airfoilSim.solve({ profile: 'inverted', alpha: -alpha });
      const s = airfoilSim.solve({ profile: 'symmetric', alpha });
      const sm = airfoilSim.solve({ profile: 'symmetric', alpha: -alpha });
      expect(i.lift as number).toBeCloseTo(-(c.lift as number), 9);
      expect(i.gapMs as number).toBeCloseTo(-(c.gapMs as number), 6);
      expect(sm.lift as number).toBeCloseTo(-(s.lift as number), 9);
    }
    const zero = STATES.filter(({ profile, alpha }) => airfoilSim.solve({ profile, alpha }).lift === 0);
    expect(zero).toEqual([
      { profile: 'cambered', alpha: -4 },
      { profile: 'symmetric', alpha: 0 },
      { profile: 'inverted', alpha: 4 },
    ]);
    // Sıfır olmayan en küçük |L′|: simetrik ±1°, 64,6 N/m
    const smallest = Math.min(...STATES.map((s) => Math.abs(airfoilSim.solve(s).lift as number)).filter((v) => v > 0));
    expect(smallest).toBeCloseTo(64.6, 1);
  });

  it('yüzeydeki en büyük Mach 63 durumda 0,3’ün altında (en büyüğü 0,232)', () => {
    const peaks = STATES.map(({ profile, alpha }) => peakMach(profile, alpha));
    expect(Math.max(...peaks)).toBeLessThan(0.3);
    expect(Math.max(...peaks)).toBeCloseTo(0.2321, 3);
  });
});

describe('firar kenarına varış farkı', () => {
  it('kamburlu 4° 11,47 ms, 8° 17,22 ms, −4° (sıfır taşıma) 0,40 ms; simetrik 0° tam sıfır', () => {
    expect(arrivalGapMs('cambered', 4)).toBeCloseTo(11.47, 2);
    expect(arrivalGapMs('cambered', 8)).toBeCloseTo(17.22, 2);
    expect(arrivalGapMs('cambered', -4)).toBeCloseTo(0.4, 2);
    expect(airfoilSim.solve({ profile: 'symmetric', alpha: 0 }).gapMs).toBe(0);
    expect(arrivalGapMs('symmetric', 4)).toBeCloseTo(5.43, 2);
  });

  it('kesme ε’dan bağımsız (logaritmik tekillik iki yanda sadeleşir)', () => {
    for (const { profile, alpha } of [
      { profile: 'cambered', alpha: 4 },
      { profile: 'cambered', alpha: -4 },
      { profile: 'inverted', alpha: 9 },
    ] as const) {
      const a = surfaceArrivalGap(profile, alpha, 20000, 1e-4);
      const b = surfaceArrivalGap(profile, alpha, 20000, 1e-6);
      const c = surfaceArrivalGap(profile, alpha, 40000, 1e-7);
      expect(Math.abs(a - b) * 1000 * (CHORD / SPEED), `${profile} ${alpha}`).toBeLessThan(0.002);
      expect(Math.abs(b - c) * 1000 * (CHORD / SPEED), `${profile} ${alpha}`).toBeLessThan(0.002);
    }
  });

  it('yüzeye yakın sınır: alanda taşınan zerre çiftinin farkı, çift bölen çizgiye yaklaştıkça yüzey değerine yakınsar', () => {
    for (const { profile, alpha } of [
      { profile: 'cambered', alpha: 4 },
      { profile: 'symmetric', alpha: -6 },
    ] as const) {
      const f = field(profile, alpha);
      const target = surfaceArrivalGap(profile, alpha);
      const errors = [3e-3, 1e-3, 3e-4].map((delta) => Math.abs(pairArrivalGap(f, delta) - target));
      expect(errors[1]!, `${profile} ${alpha}`).toBeLessThan(errors[0]!);
      expect(errors[2]!, `${profile} ${alpha}`).toBeLessThan(errors[1]!);
      // En yakın çiftte fark 0,03 ms'den az
      expect((errors[2]! * 1000) / SPEED, `${profile} ${alpha}`).toBeLessThan(0.03);
    }
  });

  it('işaret taşımanınkiyle aynı; taşıma sıfırken kalan fark küçük (|Δt| < 0,5 ms)', () => {
    for (const s of STATES) {
      const q = airfoilSim.solve(s);
      const lift = q.lift as number;
      const gap = q.gapMs as number;
      if (Math.abs(lift) > 1) expect(Math.sign(gap), `${s.profile} ${s.alpha}`).toBe(Math.sign(lift));
      else expect(Math.abs(gap)).toBeLessThan(0.5);
    }
  });
});

describe('eşit geçiş kuramı', () => {
  it('yol oranı 1,0155; Simpson 20 ve 20 000 parçada aynı yuvarlanmış sayı; bağımsız çokgenle aynı', () => {
    expect(pathRatio('cambered', 20).toFixed(4)).toBe('1.0155');
    expect(pathRatio('cambered', 20000).toFixed(4)).toBe('1.0155');
    expect(pathRatio('cambered')).toBeCloseTo(polygonRatio('cambered'), 5);
    expect(pathRatio('symmetric')).toBeCloseTo(1, 12);
    expect(pathRatio('inverted')).toBeCloseTo(1 / pathRatio('cambered'), 12);
  });

  it('ayna simetrik tanım: kamburlu +16,87 N/m, sırtüstü −16,87 N/m, simetrik 0; açıya bağlı değil', () => {
    const et = (profile: ProfileId, alpha = 4) => airfoilSim.solve({ profile, alpha }).liftEqualTransit as number;
    expect(et('cambered')).toBeCloseTo(16.87, 2);
    expect(et('inverted')).toBeCloseTo(-et('cambered'), 9);
    expect(equalTransitLiftCoefficient('inverted')).toBeCloseTo(-equalTransitLiftCoefficient('cambered'), 12);
    expect(et('symmetric')).toBe(0);
    for (const alpha of ALPHAS) expect(et('cambered', alpha)).toBe(et('cambered'));
    // Bağımsız: (oran² − 1)·½ρV²·c
    expect(et('cambered')).toBeCloseTo((polygonRatio('cambered') ** 2 - 1) * 540, 2);
    // Kamburlu 4°'de gerçeğin yüzde 3'ü kadar
    expect((et('cambered') / (airfoilSim.solve({ profile: 'cambered', alpha: 4 }).lift as number)) * 100).toBeCloseTo(3.27, 2);
  });
});

describe('duman ve akım çizgileri', () => {
  /** 63 durumun dumanı (değiştirilmez) dosyada bir kez hesaplanır; belirlenimlilik testleri `smoke`u kendileri çağırır. */
  const smokes = new Map<string, Smoke>();
  const smokeOf = (profile: ProfileId, alpha: number): Smoke => {
    const key = `${profile}|${alpha}`;
    let hit = smokes.get(key);
    if (!hit) smokes.set(key, (hit = smoke(field(profile, alpha))));
    return hit;
  };
  for (const profile of PROFILE_IDS)
    beforeAll(() => {
      try {
        for (const alpha of ALPHAS) smokeOf(profile, alpha);
      } catch {
        // Hatayı, aynı hesabı yeniden deneyen test kendi adıyla bildirir.
      }
    });

  it('63 durumda hiçbir duman zerresi gövdeye girmez ve takılmaz; kahraman karesinde geride kalan yüzey zerresi firar kenarını geçmiş', () => {
    const problems: string[] = [];
    for (const { profile, alpha } of STATES) {
      const f = field(profile, alpha);
      const s = smokeOf(profile, alpha);
      for (const [k, row] of s.positions.entries())
        for (const [j, [x, y]] of row.entries()) {
          if (!f.velocity(x, y)) problems.push(`${profile} ${alpha}: adım ${k} zerre ${j} gövdede`);
          // Her zerre her adımda ilerler (burunda takılan zerre yerinde kalırdı).
          const prev = s.positions[k - 1]?.[j];
          if (prev && Math.hypot(x - prev[0], y - prev[1]) < 1e-7) problems.push(`${profile} ${alpha}: adım ${k} zerre ${j} takıldı`);
        }
      const hero = s.positions[s.heroStep]!;
      if (!(Math.min(hero[s.iUpper]![0], hero[s.iUpper - 1]![0]) > f.te[0])) problems.push(`${profile} ${alpha}: kahraman karesi erken`);
      if (s.heroStep >= 600) problems.push(`${profile} ${alpha}: darbe firar kenarına varmadı`);
    }
    expect(problems.slice(0, 10)).toEqual([]);
  }, 60_000);

  it('belirlenimli: iki çağrıda aynı konumlar', () => {
    const a = smoke(field('inverted', -7));
    const b = smoke(field('inverted', -7));
    expect(a.positions).toEqual(b.positions);
  });

  it('belirlenimli: yeniden hesaplanan duman ortak dumanla aynı (her kanatta üç açıda bir, 21 durum)', () => {
    const failures: string[] = [];
    for (const { profile, alpha } of STATES.filter((_, i) => i % 3 === 0)) {
      const changed = changedFields(smokeOf(profile, alpha), smoke(field(profile, alpha)));
      if (changed.length > 0) failures.push(`${profile} ${alpha}: ${changed.join(', ')} değişti`);
    }
    expect(failures).toEqual([]);
  });

  it('sahnenin akış önbelleği her çağrıda fizik modülünün dumanını verir (21 durum)', () => {
    const failures: string[] = [];
    for (const { profile, alpha } of STATES.filter((_, i) => i % 3 === 0))
      for (const call of [1, 2]) {
        const changed = changedFields(smokeOf(profile, alpha), flowFor(profile, alpha).s);
        if (changed.length > 0) failures.push(`${profile} ${alpha}, ${call}. çağrı: ${changed.join(', ')} farklı`);
      }
    expect(failures).toEqual([]);
  });

  it('bölen akım çizgisi gövdenin akım çizgisidir: ana hattın her noktasında ψ = ψ_bölen (63 durum)', () => {
    const failures: string[] = [];
    for (const { profile, alpha } of STATES) {
      const f = field(profile, alpha);
      const worst = Math.max(...f.outline(60).map(([x, y]) => Math.abs(f.stream(x, y) - f.psiDivide)));
      if (!(worst < 1e-6)) failures.push(`${profile} ${alpha}: en büyük fark ${worst}`);
    }
    expect(failures.slice(0, 20)).toEqual([]);
  });

  it('adım yarılanınca kahraman karesindeki ayraç en çok 3 mm değişir', () => {
    const bracket = (profile: ProfileId, alpha: number, dt?: number) => {
      const s = dt === undefined ? smokeOf(profile, alpha) : smoke(field(profile, alpha), { dt, maxSteps: 1200 });
      const row = s.positions[s.heroStep]!;
      return Math.abs(row[s.iUpper]![0] - row[s.iUpper - 1]![0]) * CHORD;
    };
    for (const { profile, alpha } of STATES.filter((_, i) => i % 3 === 0)) {
      const full = bracket(profile, alpha);
      const half = bracket(profile, alpha, 0.00625);
      expect(Math.abs(full - half) * 1000, `${profile} ${alpha}`).toBeLessThan(3);
    }
  }, 60_000);

  it('akım çizgileri gövdede takılmaz: 63 durumda hiçbir çizginin son iki noktası çakışmaz, hiçbir nokta gövdede değil', () => {
    for (const { profile, alpha } of STATES) {
      const f = field(profile, alpha);
      for (const [i, path] of streamlines(f, LINE_Y).entries()) {
        const [a, b] = path.slice(-2);
        expect(Math.hypot(b![0] - a![0], b![1] - a![1]), `${profile} ${alpha} çizgi ${i}`).toBeGreaterThan(0.02);
        for (const [x, y] of path) expect(f.velocity(x, y)).not.toBeNull();
      }
    }
  }, 60_000);

  it('gövdeye düşen adım yarılanır: burnun önüne doğru iri adım gövdeye girmez', () => {
    const f = field('cambered', 4);
    const p = advect(f, [-0.02, 0.0], 0.2);
    expect(f.velocity(p[0], p[1])).not.toBeNull();
    expect(p).not.toEqual([-0.02, 0]);
  });
});

describe('simülasyon tanımı (airfoil)', () => {
  it('α −10..10°, adım 1; üç kanat; 63 durum; açılış kamburlu 4°', () => {
    expect(AIRFOIL_ALPHA_RANGE).toEqual({ min: -10, max: 10, step: 1 });
    expect(airfoilSim.range('alpha', {})).toEqual({ min: -10, max: 10, step: 1 });
    const profile = airfoilSim.params.find((p) => p.id === 'profile')!;
    expect(profile.kind === 'choice' && profile.options.map((o) => [o.value, o.label])).toEqual([
      ['cambered', 'Kamburlu'],
      ['symmetric', 'Simetrik'],
      ['inverted', 'Sırtüstü'],
    ]);
    expect(STATES).toHaveLength(63);
    expect(airfoilSim.defaults()).toEqual({ alpha: 4, profile: 'cambered' });
    expect(() => airfoilSim.range('profile', {})).toThrow();
  });

  it('etkileşim yolu aralığa sıkıştırır ve bozuk değeri onarır; hesap yolu katıdır', () => {
    expect(airfoilSim.normalize({ alpha: 14 })).toEqual({ alpha: 10, profile: 'cambered' });
    // Adıma oturtulur: 63 durumun dışında bir açı (önbelleklere yeni anahtar) oluşmaz.
    expect([3.4, -2.6, 9.7, -0.2].map((alpha) => airfoilSim.normalize({ alpha }).alpha)).toEqual([3, -3, 10, 0]);
    expect(airfoilSim.normalize({ alpha: Number.NaN, profile: 'x' }, { alpha: -3, profile: 'inverted' })).toEqual({ alpha: -3, profile: 'inverted' });
    expect(() => parseAirfoilParams({ alpha: 'a' })).toThrow(TypeError);
    expect(() => parseAirfoilParams({ profile: 'flat' })).toThrow(TypeError);
  });

  it('hücum açısı sözle okunur: eksi işaret yok', () => {
    const slider = airfoilSim.params.find((p) => p.id === 'alpha')!;
    const valueText = slider.kind === 'number' ? slider.valueText! : () => '';
    expect(valueText(4).replace(/\u202f/g, ' ')).toBe('burun 4° yukarı');
    expect(valueText(-7).replace(/\u202f/g, ' ')).toBe('burun 7° aşağı');
    expect(valueText(0)).toBe('veter akışa paralel');
    for (const alpha of ALPHAS) expect(alphaText(alpha)).not.toMatch(/[−-]/);
  });

  it('bayraklar ve tablo büyüklükleri', () => {
    const q = airfoilSim.solve({ profile: 'inverted', alpha: -8 });
    expect([q.symmetric, q.inverted]).toEqual([false, true]);
    expect(q.gapAbsMs).toBe(Math.abs(q.gapMs as number));
    expect(q.liftAbs).toBe(Math.abs(q.lift as number));
    expect(q.cl as number).toBeCloseTo(-1.4285, 4);
    expect(q.speed).toBe(30);
    expect(geometry('symmetric').beta).toBe(0);
  });
});
