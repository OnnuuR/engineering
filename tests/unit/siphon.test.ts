import { describe, expect, it } from 'vitest';
import { NEAR_LIMIT_M, jetRange, limitHeight, solveSiphon, torricelliSpeed } from '@/lib/physics/siphon';
import { formatById } from '@/lib/sim/display';
import { NONE, SIPHON_LIMIT_HEIGHT, SIPHON_NOTICES, parseSiphonParams, siphonRegion, siphonSim, siphonText } from '@/lib/sim/siphon.sim';
import { modelState } from '@/lib/sim/validity';

/**
 * Sifon modeli ve tanımı. Beklenen sayılar bağımsız hesaptandır: ondalık aritmetikle (30 basamak)
 * hesaplanıp buraya yazıldı; bölge sayımı da modelin kayan nokta hesabından değil, onda bir metrelik
 * ızgarada tam sayı aritmetiğinden gelir (p = 101 325 − 981·(10H + 10h) Pa).
 */
const DROP_TENTHS = Array.from({ length: 31 }, (_, i) => i - 5); // −0,5 … 2,5 m
const CREST_TENTHS = Array.from({ length: 91 }, (_, i) => i + 10); // 1,0 … 10,0 m
const states = DROP_TENTHS.flatMap((h) => CREST_TENTHS.map((H) => ({ hn: h, Hn: H, drop: h / 10, crest: H / 10 })));

/** Bağımsız bölge kararı: su, g = 9,81, p_atm = 101 325 Pa, p_v = 2339 Pa; tam sayılarla. */
function regionByHand(Hn: number, hn: number): string {
  if (hn <= 0) return 'noFlow';
  const p = 101_325 - 981 * (Hn + hn);
  if (p < 2339) return 'invalid';
  return p - 2339 < 9810 ? 'nearLimit' : 'flowing';
}

describe('sifon fiziği', () => {
  it('Torricelli: V = √(2gh) bağımsız hesapla aynıdır; dört kat düşü iki kat hız', () => {
    expect(torricelliSpeed(1)).toBeCloseTo(4.429446918070020, 12);
    expect(torricelliSpeed(2)).toBeCloseTo(6.264183905346330, 12);
    expect(torricelliSpeed(2.5)).toBeCloseTo(7.003570517957251, 12);
    expect(torricelliSpeed(1.5)).toBeCloseTo(5.424942396007537, 12);
    expect(torricelliSpeed(1.6)).toBeCloseTo(5.602856414365801, 12);
    expect(torricelliSpeed(4) / torricelliSpeed(1)).toBeCloseTo(2, 12);
    expect(torricelliSpeed(0)).toBe(0);
    expect(torricelliSpeed(-0.3)).toBe(0);
  });

  it('½ρV² = ρgh: çıkıştaki dinamik basınç, düşünün hidrostatik basıncıdır', () => {
    for (const drop of [0.1, 1, 1.8, 2.5]) {
      const v = solveSiphon({ crest: 2, drop }).vSiphon;
      expect(0.5 * 1000 * v * v, `${drop}`).toBeCloseTo(1000 * 9.81 * drop, 9);
    }
  });

  it('tepe basıncı p_atm − ρg(H + h): 71 895, 13 035 ve 9111 Pa; sınır 10,0903 m', () => {
    expect(solveSiphon({ crest: 2, drop: 1 }).pCrestAbs).toBeCloseTo(71_895, 8);
    expect(solveSiphon({ crest: 8, drop: 1 }).pCrestAbs).toBeCloseTo(13_035, 8);
    expect(solveSiphon({ crest: 8.4, drop: 1 }).pCrestAbs).toBeCloseTo(9111, 8);
    expect(solveSiphon({ crest: 3, drop: 1.8 }).pCrestAbs).toBeCloseTo(54_237, 8);
    expect(limitHeight()).toBeCloseTo(10.090316004077472, 12);
    expect(SIPHON_LIMIT_HEIGHT).toBe(limitHeight());
    // Tavan: tepenin buhar basıncına indiği yükseklik, yüzeyden; çıkış alçaldıkça iner.
    expect(solveSiphon({ crest: 2, drop: 1 }).ceiling).toBeCloseTo(9.090316004077472, 12);
    expect(solveSiphon({ crest: 2, drop: 2 }).ceiling).toBeCloseTo(8.090316004077472, 12);
  });

  it('hız tepeye ve yoğunluğa bağlı değildir', () => {
    for (const crest of [1, 3, 8]) expect(solveSiphon({ crest, drop: 1 }).vSiphon).toBe(torricelliSpeed(1));
    expect(solveSiphon({ crest: 0.1, drop: 0.5, density: 13_600 }).vSiphon).toBe(torricelliSpeed(0.5));
  });

  it('dört bölge ve her birinde verilen sayılar', () => {
    const none = solveSiphon({ crest: 2, drop: 0 });
    expect([none.region, none.vHole, none.vSiphon, Number.isNaN(none.pCrestAbs)]).toEqual(['noFlow', 0, 0, true]);
    const invalid = solveSiphon({ crest: 9.5, drop: 1 });
    expect(invalid.region).toBe('invalid');
    expect(invalid.vHole).toBeCloseTo(4.4294, 4);
    // Geçersiz bölgede sifonun hızı ve tepe basıncı sayı değildir (ne 0 ne formülün sonucu).
    expect(Number.isNaN(invalid.vSiphon)).toBe(true);
    expect(Number.isNaN(invalid.pCrestAbs)).toBe(true);
    const near = solveSiphon({ crest: 8.4, drop: 1 });
    expect([near.region, near.running, near.nearLimit]).toEqual(['nearLimit', true, true]);
    const ok = solveSiphon({ crest: 8, drop: 1 });
    expect([ok.region, ok.running, ok.nearLimit]).toEqual(['flowing', true, false]);
    // H + h = 10,09 m'nin iki yanı ve 1 m'lik pay
    expect(solveSiphon({ crest: 8, drop: 2 }).region).toBe('nearLimit');
    expect(solveSiphon({ crest: 8, drop: 2.1 }).region).toBe('invalid');
    expect(NEAR_LIMIT_M).toBe(1);
  });

  it('ızgaranın 2821 durumu: 1700 akıyor, 250 sınıra yakın, 325 geçersiz, 546 akış yok', () => {
    const count: Record<string, number> = {};
    for (const s of states) {
      const r = solveSiphon({ crest: s.crest, drop: s.drop });
      expect(r.region, `H ${s.crest} h ${s.drop}`).toBe(regionByHand(s.Hn, s.hn));
      count[r.region] = (count[r.region] ?? 0) + 1;
    }
    expect(states.length).toBe(2821);
    expect(count).toEqual({ flowing: 1700, nearLimit: 250, invalid: 325, noFlow: 546 });
  });

  it('menzil x = 2√(h·y): zemine oturan depoda en uzağa ortadaki delik atar', () => {
    expect(jetRange(1, 1)).toBeCloseTo(2, 12);
    expect(jetRange(0.5, 1.5)).toBeCloseTo(jetRange(1.5, 0.5), 12);
    expect(jetRange(1.5, 0.5)).toBeCloseTo(Math.sqrt(3), 12);
    // Toplam yükseklik 2 m: h + y = 2 iken en büyük menzil h = y = 1 m'de.
    const best = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].reduce((a, h) => (jetRange(h, 2 - h) > jetRange(a, 2 - a) ? h : a));
    expect(best).toBe(1);
    expect(jetRange(0, 1)).toBe(0);
    expect(() => jetRange(1, -1)).toThrow(RangeError);
  });

  it('hatalı girişi reddeder', () => {
    expect(() => solveSiphon({ crest: -1, drop: 1 })).toThrow(RangeError);
    expect(() => solveSiphon({ crest: Number.NaN, drop: 1 })).toThrow(RangeError);
    expect(() => solveSiphon({ crest: 2, drop: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    expect(() => solveSiphon({ crest: 2, drop: 1, density: 0 })).toThrow(RangeError);
    expect(() => torricelliSpeed(Number.NaN)).toThrow(RangeError);
  });
});

describe('sifon tanımı', () => {
  const solve = (crest: number, drop: number) => siphonSim.solve({ crest, drop });
  const shown = (q: ReturnType<typeof solve>, id: string) => siphonText(q, id).replace(/\u202f/g, ' ');

  it('kontroller: H 1..10 m ve h −0,5..2,5 m, adım 0,1; varsayılan H 2, h 1; normalize kırpar ve onarır', () => {
    expect(siphonSim.params.map((p) => p.id)).toEqual(['crest', 'drop']);
    expect(siphonSim.range('crest', {})).toEqual({ min: 1, max: 10, step: 0.1 });
    expect(siphonSim.range('drop', {})).toEqual({ min: -0.5, max: 2.5, step: 0.1 });
    expect(siphonSim.defaults()).toEqual({ crest: 2, drop: 1 });
    expect(siphonSim.normalize({ crest: 99, drop: -9 })).toEqual({ crest: 10, drop: -0.5 });
    expect(siphonSim.normalize({ crest: Number.NaN }, { crest: 3, drop: 1 })).toEqual({ crest: 3, drop: 1 });
    expect(() => siphonSim.range('rho', {})).toThrow();
    expect(() => parseSiphonParams({ crest: 'iki' })).toThrow(TypeError);
    // Hesap yolu aralığa sıkıştırmaz.
    expect(siphonSim.solve({ crest: 12, drop: 1 }).crest).toBe(12);
  });

  it('bayraklar: flowing, running, vaporAtCrest, nearLimit; görevlerin koşulu running bayrağıdır', () => {
    const flags = (q: ReturnType<typeof solve>) => [q.flowing, q.running, q.vaporAtCrest, q.nearLimit];
    expect(flags(solve(2, 1))).toEqual([true, true, false, false]);
    expect(flags(solve(8.4, 1))).toEqual([true, true, false, true]);
    expect(flags(solve(9.5, 1))).toEqual([true, false, true, false]);
    expect(flags(solve(2, -0.3))).toEqual([false, false, false, false]);
    expect(modelState(siphonSim, solve(9.5, 1))).toBe('invalid');
    expect(modelState(siphonSim, solve(8.4, 1))).toBe('doubtful');
    expect(modelState(siphonSim, solve(2, 1))).toBe('ok');
    expect(modelState(siphonSim, solve(2, -0.3))).toBe('ok');
  });

  it('geçersiz bölgede ve akış yokken sayı yok: tablo "—" yazar, hiçbir ızgara durumunda "0" ya da "—\u202fPa" yok', () => {
    for (const s of states) {
      const q = solve(s.crest, s.drop);
      const region = siphonRegion(q);
      expect(region, `H ${s.crest} h ${s.drop}`).toBe(regionByHand(s.Hn, s.hn));
      const vSiphon = siphonText(q, 'vSiphon');
      const pCrest = siphonText(q, 'pCrest');
      expect(Number.isFinite(q.vHole as number)).toBe(true);
      if (region === 'invalid') {
        expect([vSiphon, pCrest, siphonText(q, 'pCrestGauge'), siphonText(q, 'pCrestKpa')]).toEqual([NONE, NONE, NONE, NONE]);
      } else if (region === 'noFlow') {
        expect([shown(q, 'vHole'), shown(q, 'vSiphon'), pCrest]).toEqual(['0,00 m/s', '0,00 m/s', NONE]);
      } else {
        expect(vSiphon).not.toContain(NONE);
        expect(pCrest).not.toContain(NONE);
        expect(q.vSiphon).toBe(q.vHole);
      }
      for (const id of Object.keys(siphonSim.quantities)) expect(siphonText(q, id)).not.toMatch(/—\s/);
    }
  });

  it('tablo sayıları: açılış, gösteri sonu, sınıra yakın ve tepe 3 m, çıkış 1,8 m', () => {
    expect(shown(solve(2, 1), 'vSiphon')).toBe('4,43 m/s');
    expect(shown(solve(2, 1), 'pCrest')).toBe('71,9 kPa');
    expect(shown(solve(8, 1), 'pCrest')).toBe('13,0 kPa');
    expect(shown(solve(8.4, 1), 'pCrest')).toBe('9,1 kPa');
    expect(shown(solve(8, 1), 'crestAboveOutlet')).toBe('9,0 m');
    expect(shown(solve(3, 1.8), 'vSiphon')).toBe('5,94 m/s');
    expect(shown(solve(3, 1.8), 'pCrestKpa')).toBe('54,2 kPa');
    expect(shown(solve(2, 1), 'pCrestGauge')).toBe('−29,4 kPa');
    expect(formatById(siphonSim, solve(2, 1), 'limitHeight').replace(/\u202f/g, ' ')).toBe('10,09 m');
  });

  it('geçerlilik bildirimi ve uyarı metinleri (T3)', () => {
    expect(siphonSim.validity?.invalidWhen).toEqual(['vaporAtCrest']);
    expect(siphonSim.validity?.doubtfulWhen).toEqual(['nearLimit']);
    expect(siphonSim.validity?.affected).toEqual(['vSiphon', 'pCrest', 'pCrestGauge', 'pCrestKpa']);
    expect(SIPHON_NOTICES.invalid).toBe(
      'Tepede basınç suyun buhar basıncına indi: √(2gh) hesabı burada geçerli değil. Gerçek sifon yavaşlar ya da kopar; ' +
        'model bu bölgeyi hesaplamaz. Delik akmayı sürdürür.',
    );
    // Geçersiz bölgede kesin olgu yazılmaz.
    for (const text of Object.values(SIPHON_NOTICES)) {
      expect(text).not.toMatch(/0 m\/s|koptu|tepe buraya çıkamaz/);
    }
    expect(SIPHON_NOTICES.nearLimit).toContain('yavaşlayabilir ya da kopabilir');
    expect(SIPHON_NOTICES.noFlow).toContain('aşağıda değil');
  });
});
