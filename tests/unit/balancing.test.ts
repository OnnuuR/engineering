import { describe, expect, it } from 'vitest';
import { bearingPulls, lengthOf, singleWeight, spinPull, twoPlaneWeights, unbalance, unbalanceMoment, type RotorMass, type Vector } from '@/lib/physics/balancing';
import { BALANCING_RANGES, ROTOR, balancingSim, heavySide, massesOf, parseBalancingParams, pullsOf, type BalancingParams, type Method } from '@/lib/sim/balancing.sim';
import { isClose } from './support/close';

const RPM = Math.PI / 30;
const DEG = Math.PI / 180;
const METHODS: Method[] = ['none', 'one', 'two'];
const SPEEDS = Array.from({ length: 31 }, (_, i) => 100 * i);
const ANGLES = Array.from({ length: 13 }, (_, i) => 15 * i);
const STATES: BalancingParams[] = METHODS.flatMap((method) => ANGLES.flatMap((angle) => SPEEDS.map((speed) => ({ speed, angle, method }))));
const solve = (state: BalancingParams) => balancingSim.solve({ ...state }) as Record<string, number> & { statically: boolean; dynamically: boolean };

/** Elle, kapalı biçimde: 50 g, 100 mm; diskler 600 mm'lik açıklığın 100 ve 500 mm'sinde [N, N·m, g] */
function byHand({ speed, angle, method }: BalancingParams) {
  const pull = 0.05 * 0.1 * ((2 * Math.PI * speed) / 60) ** 2;
  const half = (angle * DEG) / 2;
  return {
    pull,
    bearing: { none: (pull / 6) * Math.sqrt(26 + 10 * Math.cos(2 * half)), one: (2 / 3) * pull * Math.sin(half), two: 0 }[method],
    couple: method === 'two' ? 0 : 0.4 * pull * Math.sin(half),
    weight: { none: 0, one: 100 * Math.cos(half), two: 50 }[method],
  };
}

/**
 * İkinci yol: kütlelerin konumları zamanın işlevi olarak yazılır, ivmeleri sayısal türevle bulunur. Kütleyi ivmelendiren
 * kuvvetin tepkisi mile biner; yataklar rotorun kuvvet ve moment dengesinden çıkar. Merkezkaç formülü kullanılmaz.
 */
function byMotion(masses: readonly RotorMass[], speed: number, span: number, time = 0.0137) {
  const omega = (2 * Math.PI * speed) / 60;
  const step = 1e-5;
  const at = ({ radius, angle }: RotorMass, t: number) => [radius * Math.cos(omega * t + angle), radius * Math.sin(omega * t + angle)] as const;
  const force = [0, 0];
  const moment = [0, 0];
  for (const item of masses) {
    const [before, now, after] = [at(item, time - step), at(item, time), at(item, time + step)];
    for (const i of [0, 1] as const) {
      const reaction = (-item.mass * (before[i] - 2 * now[i] + after[i])) / step ** 2;
      force[i]! += reaction;
      moment[i]! += reaction * item.station;
    }
  }
  const right = moment.map((value) => value / span);
  const left = force.map((value, i) => value - right[i]!);
  // Rotorla dönen eksenlere geri çevrilir.
  const back = ([x, y]: number[]): Vector => {
    const turn = -omega * time;
    return [x! * Math.cos(turn) - y! * Math.sin(turn), x! * Math.sin(turn) + y! * Math.cos(turn)];
  };
  return { left: back(left), right: back(right) };
}

describe('rijit rotorun dengesi', () => {
  it('elle hesaplanan değerler: 3000 d/dk, üç açı, üç dengeleme', () => {
    const read = (angle: number, method: Method, speed = 3000) => {
      const q = solve({ speed, angle, method });
      return [q.bearing!.toFixed(1), q.couple!.toFixed(1), Number.isNaN(q.spread!) ? '-' : q.spread!.toFixed(0), q.weight!.toFixed(0), q.statically, q.dynamically];
    };
    expect(solve({ speed: 3000, angle: 180, method: 'none' }).pull!.toFixed(1)).toBe('493.5');
    expect(read(0, 'none')).toEqual(['493.5', '0.0', '0', '0', false, false]);
    expect(read(90, 'none')).toEqual(['419.4', '139.6', '67', '0', false, false]);
    expect(read(180, 'none')).toEqual(['329.0', '197.4', '180', '0', true, false]);
    expect(read(0, 'one')).toEqual(['0.0', '0.0', '-', '100', true, true]);
    expect(read(15, 'one')).toEqual(['42.9', '25.8', '180', '99', true, false]);
    expect(read(90, 'one')).toEqual(['232.6', '139.6', '180', '71', true, false]);
    // Karşılıklı fazlalıkların toplamı sıfırdır: takılacak tek ağırlık yoktur, çekiş olduğu gibi kalır.
    expect(read(180, 'one')).toEqual(['329.0', '197.4', '180', '0', true, false]);
    for (const angle of [0, 90, 180]) expect(read(angle, 'two')).toEqual(['0.0', '0.0', '-', '50', true, true]);
    // 50 g, eksenden 100 mm uzakta: yaklaşık 50 kg'lık bir yükün ağırlığı
    expect(spinPull(0.05, 0.1, 3000 * RPM) / 9.81).toBeCloseTo(50.3, 1);
    // Duran rotorda çekiş yoktur; statik denge hıza bağlı değildir.
    expect(read(180, 'none', 0)).toEqual(['0.0', '0.0', '-', '0', true, false]);
    expect(read(90, 'none', 0)).toEqual(['0.0', '0.0', '-', '0', false, false]);
  });

  it('bütün ızgarada elle hesapla ve konum-ivme vektörlerinden ikinci hesapla aynıdır', () => {
    expect(STATES).toHaveLength(3 * 13 * 31);
    const failures: string[] = [];
    for (const state of STATES) {
      const q = solve(state);
      const hand = byHand(state);
      const pulls = pullsOf(state);
      const moved = byMotion(massesOf(state), state.speed, 0.6);
      const same = (['pull', 'bearing', 'couple', 'weight'] as const).every((id) => isClose(q[id], hand[id], 9));
      const twin = [pulls.left, pulls.right].every((pull, i) => pull.every((value, axis) => Math.abs(value - [moved.left, moved.right][i]![axis]!) < 1e-2));
      if (!same || !twin) failures.push(JSON.stringify(state));
    }
    expect(failures).toEqual([]);
  });

  it('iki yatağın çekişi: bileşkenin yarısı ile çiftin payı; biri artı, öbürü eksi eklenir ve büyüklükleri eşittir', () => {
    const failures: string[] = [];
    for (const state of STATES.filter(({ speed }) => speed % 500 === 0 && speed > 0)) {
      const omega2 = (state.speed * RPM) ** 2;
      const masses = massesOf(state);
      const [sum, turn] = [unbalance(masses), unbalanceMoment(masses, 0.3)];
      const { left, right } = pullsOf(state);
      for (const axis of [0, 1] as const) {
        if (!isClose(left[axis], omega2 * (sum[axis] / 2 - turn[axis] / 0.6), 8) || !isClose(right[axis], omega2 * (sum[axis] / 2 + turn[axis] / 0.6), 8)) failures.push(JSON.stringify(state));
      }
      if (!isClose(lengthOf(left), lengthOf(right), 9)) failures.push(`eşit değil ${JSON.stringify(state)}`);
    }
    expect(failures).toEqual([]);
  });

  it('yön: sol fazlalık yukarıdayken her yatak yakınındaki fazlalığın yanına çekilir', () => {
    // Birinci eksen sol fazlalığın yönüdür.
    const opposite = pullsOf({ speed: 3000, angle: 180, method: 'none' });
    expect([opposite.left[0], opposite.right[0]]).toEqual([expect.closeTo(328.99, 1), expect.closeTo(-328.99, 1)]);
    const together = pullsOf({ speed: 3000, angle: 0, method: 'none' });
    expect([together.left[0], together.right[0]]).toEqual([expect.closeTo(493.48, 1), expect.closeTo(493.48, 1)]);
    // Sağ fazlalık saat yönünde 90° ötededir: sağ yatak daha çok onun yanına çekilir.
    const { left, right } = pullsOf({ speed: 3000, angle: 90, method: 'none' });
    expect(left).toEqual([expect.closeTo((5 / 6) * 493.48, 1), expect.closeTo(-493.48 / 6, 1)]);
    expect(right).toEqual([expect.closeTo(493.48 / 6, 1), expect.closeTo((-5 / 6) * 493.48, 1)]);
  });

  it('hız iki katına çıkınca çekiş ve çift dört katına çıkar; ağırlığın kütlesi ve denge durumu değişmez', () => {
    const failures: string[] = [];
    for (const state of STATES.filter(({ speed }) => speed > 0 && speed <= 1500)) {
      const [slow, fast] = [solve(state), solve({ ...state, speed: 2 * state.speed })];
      for (const id of ['pull', 'bearing', 'couple'] as const) if (!isClose(fast[id], 4 * slow[id]!, 9)) failures.push(`${id} ${JSON.stringify(state)}`);
      if (fast.weight !== slow.weight || fast.statically !== slow.statically || fast.dynamically !== slow.dynamically) failures.push(JSON.stringify(state));
    }
    expect(failures).toEqual([]);
  });

  it('tek ağırlık toplamı sıfırlar, çifte dokunmaz: yataklar eşit ve zıt çekilir; iki ağırlık ikisini de sıfırlar', () => {
    for (const angle of ANGLES) {
      const [none, one, two] = METHODS.map((method) => solve({ speed: 3000, angle, method }));
      expect(one!.couple, `${angle}`).toBeCloseTo(none!.couple!, 9);
      expect(lengthOf(unbalance(massesOf({ speed: 0, angle, method: 'one' })))).toBeLessThan(1e-15);
      if (angle > 0) expect(one!.spread).toBeCloseTo(180, 5);
      expect(one!.bearing!).toBeCloseTo(one!.couple! / 0.6, 9);
      expect([two!.bearing, two!.couple, two!.dynamically]).toEqual([0, 0, true]);
      // Fazlalık olduğu gibi durur; ağırlık onu kendi düzleminde, tam karşı yanda karşılar.
      for (const side of ['left', 'right'] as const) {
        const [excess, weight] = massesOf({ speed: 0, angle, method: 'two' }).filter((item) => item.side === side);
        expect([weight!.kind, weight!.station, weight!.mass]).toEqual(['weight', excess!.station, expect.closeTo(excess!.mass, 12)]);
        expect(Math.cos(weight!.angle - excess!.angle)).toBeCloseTo(-1, 12);
      }
    }
  });

  it('ağır yan iki fazlalığın ortasındadır; statik dengede yoktur', () => {
    for (const angle of ANGLES.slice(0, -1)) expect(heavySide({ speed: 0, angle, method: 'none' }), `${angle}`).toBeCloseTo((-angle * DEG) / 2, 9);
    expect(heavySide({ speed: 0, angle: 180, method: 'none' })).toBeNull();
    for (const angle of ANGLES) for (const method of ['one', 'two'] as const) expect(heavySide({ speed: 0, angle, method })).toBeNull();
  });
});

describe('iki düzlemde dengeleme', () => {
  it('60 g, 200 mm\'de; düzlemler 100 ve 500 mm\'de: 45 g ve 15 g, ikisi de tam karşı yanda', () => {
    const [near, far] = twoPlaneWeights([{ mass: 0.06, radius: 0.1, station: 0.2, angle: 0.4 }], [0.1, 0.5], 0.1);
    expect([near.mass, far.mass]).toEqual([expect.closeTo(0.045, 12), expect.closeTo(0.015, 12)]);
    for (const weight of [near, far]) expect(Math.cos(weight.angle - 0.4)).toBeCloseTo(-1, 12);
  });

  it('dağınık her kütle takımını, seçilen her iki düzlemde ve her hızda sıfırlar; tek ağırlık yalnızca toplamı sıfırlar', () => {
    // Belirlenimli, dağınık takımlar: rastgelelik yok.
    const sets: RotorMass[][] = Array.from({ length: 12 }, (_, i) =>
      Array.from({ length: 2 + (i % 4) }, (_, j) => ({ mass: 0.01 * (1 + ((3 * i + 5 * j) % 7)), radius: 0.05 + 0.02 * ((i + j) % 4), station: 0.6 * (((2 * i + 3 * j) % 11) / 10), angle: 1.3 * i + 2.1 * j })),
    );
    for (const masses of sets) {
      for (const planes of [[0.1, 0.5], [0.2, 0.25], [-0.1, 0.7]] as const) {
        const all = [...masses, ...twoPlaneWeights(masses, planes, 0.12)];
        for (const omega of [10, 314]) for (const pull of Object.values(bearingPulls(all, 0.6, omega))) expect(lengthOf(pull)).toBeLessThan(1e-9);
      }
      const one = [...masses, singleWeight(masses, 0.3, 0.1)];
      expect(lengthOf(unbalance(one))).toBeLessThan(1e-15);
      const { left, right } = bearingPulls(one, 0.6, 314);
      expect(lengthOf(left)).toBeCloseTo(lengthOf(right), 9);
      for (const axis of [0, 1] as const) expect(left[axis]).toBeCloseTo(-right[axis], 9);
    }
    expect(() => twoPlaneWeights(sets[0]!, [0.2, 0.2], 0.1)).toThrow(RangeError);
  });
});

describe('dengeleme tanımı', () => {
  it('aralıklar ve rotorun ölçüleri; normalize adıma oturtur, bozuk değer önceki değerle onarılır', () => {
    expect(BALANCING_RANGES).toEqual({ speed: { min: 0, max: 3000, step: 100 }, angle: { min: 0, max: 180, step: 15 } });
    expect(ROTOR).toEqual({ span: 600, left: 100, middle: 300, right: 500, radius: 100, excess: 50 });
    expect(balancingSim.defaults()).toEqual({ speed: 0, angle: 180, method: 'none' });
    expect(balancingSim.normalize({ speed: 1234, angle: 98, method: 'one' })).toEqual({ speed: 1200, angle: 105, method: 'one' });
    expect(balancingSim.normalize({ speed: 9999, angle: -40 })).toEqual({ speed: 3000, angle: 0, method: 'none' });
    expect(balancingSim.normalize({ speed: 'x', method: 'üç' }, { speed: 700, angle: 45, method: 'two' })).toEqual({ speed: 700, angle: 45, method: 'two' });
    for (const [id, value] of [['speed', -1], ['angle', 'x'], ['method', 'three']] as const) expect(() => parseBalancingParams({ [id]: value })).toThrow(TypeError);
    expect(() => balancingSim.range('method', {})).toThrow();
    // Hesap yolu kırpmaz: kaydırıcının dışındaki hız da çözülür.
    expect(balancingSim.solve({ speed: 6000, angle: 180, method: 'none' }).bearing).toBeCloseTo(4 * 328.987, 1);
  });

  it('açının ekran okuyucu metni uçları sözle söyler; ipuçları sabit ölçüyü yazar', () => {
    const angle = balancingSim.params.find((param) => param.id === 'angle')!;
    if (angle.kind !== 'number') throw new Error('açı sayısal olmalı');
    expect([0, 90, 180].map((value) => angle.valueText!(value))).toEqual(['0°, aynı yanda', '90°', '180°, karşılıklı']);
    expect(balancingSim.params.map((param) => param.hint?.replace(/\s/g, ' '))).toEqual([
      "0 d/dk'da rotor durur: ağır bir yanı varsa o yan alta döner.",
      '0°: ikisi aynı yanda. 180°: tam karşılıklı.',
      'Kütlesini ve takılacağı yanı simülasyon hesaplar; o da eksenden 100 mm uzaktadır. Tek ağırlık kütle merkezini eksene getirir; zaten oradaysa 0 g çıkar.',
    ]);
  });
});
