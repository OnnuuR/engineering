import { describe, expect, it } from 'vitest';
import { mohrCircle, rotateStress, type PlaneStress } from '@/lib/physics/mohr';
import { mohrSim, sigmaText, tauText, thetaText } from '@/lib/sim/mohr.sim';

const states: PlaneStress[] = [];
for (let sx = -100; sx <= 100; sx += 20) for (let sy = -100; sy <= 100; sy += 20) for (let txy = -50; txy <= 50; txy += 10) states.push({ sx, sy, txy });

/** İkinci yol: σ′ = Q σ Qᵀ (dik kosinüslerle matris çarpımı), iki kat açı kullanmadan. */
function byTensor({ sx, sy, txy }: PlaneStress, theta: number) {
  const a = (theta * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const tx = [sx * c + txy * s, txy * c + sy * s] as const;
  return { sigmaN: tx[0] * c + tx[1] * s, tau: -tx[0] * s + tx[1] * c };
}

describe('Mohr dairesi: fizik', () => {
  it('elle hesaplanan durumlar', () => {
    const cases: Array<[PlaneStress, number[], number | null]> = [
      [{ sx: 100, sy: 0, txy: 0 }, [50, 50, 100, 0], 0],
      [{ sx: 0, sy: 0, txy: 50 }, [0, 50, 50, -50], 45],
      [{ sx: 80, sy: 0, txy: 30 }, [40, 50, 90, -10], 18.43495],
      [{ sx: 80, sy: 0, txy: -30 }, [40, 50, 90, -10], 161.56505],
      [{ sx: 60, sy: 60, txy: 0 }, [60, 0, 60, 60], null],
      [{ sx: 120, sy: 0, txy: 80 }, [60, 100, 160, -40], 26.56505],
      [{ sx: 60, sy: 0, txy: 40 }, [30, 50, 80, -20], 26.56505],
    ];
    for (const [state, [c, r, s1, s2], thetaP] of cases) {
      const circle = mohrCircle(state);
      expect([circle.center, circle.radius, circle.s1, circle.s2]).toEqual([c, r, s1, s2]);
      if (thetaP === null) expect(circle.thetaP).toBeNull();
      else expect(circle.thetaP).toBeCloseTo(thetaP, 4);
    }
    // Tek eksenli çekme, 45°: x′ yüzü sağ üste bakar; yüz boyunca bileşen −y′ yönündedir.
    const cut = rotateStress({ sx: 100, sy: 0, txy: 0 }, 45);
    expect(cut.sigmaN).toBeCloseTo(50, 9);
    expect(cut.tau).toBeCloseTo(-50, 9);
    expect(rotateStress({ sx: 60, sy: -60, txy: 0 }, 45).tau).toBeCloseTo(-60, 9);
  });

  it('değişmezler: toplam, daire, 180°, tensör dönüşümü, iki kat açı, asal ve kayma düzlemleri', () => {
    const wrong: string[] = [];
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    for (const state of states) {
      const circle = mohrCircle(state);
      const start = Math.atan2(state.txy, state.sx - circle.center);
      for (let theta = 0; theta <= 180; theta += 7) {
        const q = rotateStress(state, theta);
        const t = byTensor(state, theta);
        const back = rotateStress(state, theta + 180);
        const turned = start - (2 * theta * Math.PI) / 180;
        const ok =
          near(q.sigmaN + q.sigmaT, state.sx + state.sy) &&
          near(Math.hypot(q.sigmaN - circle.center, q.tau), circle.radius) &&
          near(q.sigmaN, t.sigmaN) && near(q.tau, t.tau) &&
          near(back.sigmaN, q.sigmaN) && near(back.tau, q.tau) &&
          // τ aşağı artı: açı azalıyorsa nokta ekranda saat yönünün tersine, 2θ kadar döner.
          near(q.sigmaN, circle.center + circle.radius * Math.cos(turned)) && near(q.tau, circle.radius * Math.sin(turned));
        if (!ok) wrong.push(`${JSON.stringify(state)} ${theta}`);
      }
      if (circle.thetaP === null) continue;
      const main = rotateStress(state, circle.thetaP);
      const shear = rotateStress(state, circle.thetaP + 45);
      if (!near(main.tau, 0) || !near(main.sigmaN, circle.s1)) wrong.push(`asal ${JSON.stringify(state)}`);
      if (!near(Math.abs(shear.tau), circle.radius) || !near(shear.sigmaN, circle.center)) wrong.push(`kayma ${JSON.stringify(state)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(states.filter((state) => mohrCircle(state).thetaP === null)).toHaveLength(11);
  });
});

describe('Mohr dairesi: tanım', () => {
  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; solve kırpmaz, yanlış türü reddeder', () => {
    expect(mohrSim.normalize({ theta: 200.4, sx: 73, txy: -999 })).toEqual({ theta: 180, sx: 80, sy: 0, txy: -50 });
    expect(mohrSim.normalize({ theta: Number.NaN }, { theta: 30, sx: 40, sy: 20, txy: 10 })).toEqual({ theta: 30, sx: 40, sy: 20, txy: 10 });
    expect(mohrSim.solve({ sx: 120, txy: 80 }).radius).toBe(100);
    expect(() => mohrSim.solve({ sx: '100' })).toThrow(/sx/);
    expect(() => mohrSim.range('yok', {})).toThrow();
  });

  it('kaydırıcılar sözle okunur: çekme, basma ve kaymanın yönü', () => {
    expect([thetaText(0), thetaText(45)]).toEqual(['döndürülmemiş', 'saat yönünün tersine 45°']);
    expect([sigmaText(0), sigmaText(60), sigmaText(-40)]).toEqual(['yük yok', '60\u202fMPa çekme', '40\u202fMPa basma']);
    expect([tauText(0), tauText(30), tauText(-30)]).toEqual(['kayma yok', '30\u202fMPa, x yüzünde yukarı', '30\u202fMPa, x yüzünde aşağı']);
  });
});
