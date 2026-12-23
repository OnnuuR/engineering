/**
 * Çekme deneyi: sünek bir metalin gerilme-şekil değiştirme eğrisi, yükün bırakılması ve boyun verme. Saf işlevler.
 * Birimler: gerilme MPa, E GPa; birim uzama orandır (0,015 = %1,5).
 *
 * `stress` hep ilk kesite göredir (F/A₀). Akmaya kadar E·e; sonra gerçek gerilme K·εⁿ ile artar (ε = ln(1 + e)) ve
 * tepe kendiliğinden ε = n'de çıkar. Tepeden sonra uzama yalnızca boyunda sürer, boynun dışı biraz geri çekilir.
 * Yük bırakılınca nokta her yerden E eğimiyle iner.
 */
export type MaterialId = 'aluminium' | 'steel' | 'strong';

interface Material {
  /** Elastisite modülü [GPa] */
  e: number;
  /** Akma dayanımı [MPa] */
  yield: number;
  /** Pekleşme üssü; tepedeki gerçek uzama da budur */
  n: number;
}

/** Temsilî değerler: ilk ikisinin akması, son ikisinin rijitliği aynıdır. */
export const MATERIALS: Readonly<Record<MaterialId, Material>> = {
  aluminium: { e: 70, yield: 280, n: 0.15 },
  steel: { e: 200, yield: 280, n: 0.15 },
  strong: { e: 200, yield: 560, n: 0.1 },
};

/** Boyun, ölçü boyunun bu payıdır; çubuk, boyundaki gerçek uzama `NECK_FRACTURE` olunca kopar. İkisi de varsayımdır. */
export const NECK_SHARE = 0.2;
export const NECK_FRACTURE = 0.5;

interface CurvePoint {
  strain: number;
  stress: number;
}

export interface Curve {
  /** E [MPa] */
  modulus: number;
  yield: CurvePoint;
  /** Gerçek gerilme bağıntısının katsayısı K [MPa] */
  strength: number;
  n: number;
  /** Tepe: çekme dayanımı; boyun burada başlar */
  peak: CurvePoint;
  fracture: CurvePoint;
}

/** Çekilen çubuğun yük altındaki durumu */
interface Pulled {
  stress: number;
  /** Boynun dışındaki birim uzama */
  body: number;
  /** En ince kesitteki gerçek uzama; tepeye kadar her kesitte aynıdır */
  neck: number;
}

type NeckInput = Pick<Curve, 'modulus' | 'strength' | 'n' | 'peak'>;

/** Tepeden sonra, boyundaki gerçek uzama verilince çubuğun durumu ve bütün ölçü boyunun uzaması */
export function neckedAt({ modulus, strength, n, peak }: NeckInput, neck: number): Pulled & CurvePoint {
  const stress = strength * neck ** n * Math.exp(-neck);
  const body = peak.strain - (peak.stress - stress) / modulus;
  return { stress, body, neck, strain: (1 - NECK_SHARE) * body + NECK_SHARE * Math.expm1(neck) };
}

export function curveOf({ e, yield: limit, n }: Material): Curve {
  const modulus = e * 1000;
  const first = { strain: limit / modulus, stress: limit };
  const strength = (limit * (1 + first.strain)) / Math.log1p(first.strain) ** n;
  const peak = { strain: Math.expm1(n), stress: strength * n ** n * Math.exp(-n) };
  const { strain, stress } = neckedAt({ modulus, strength, n, peak }, NECK_FRACTURE);
  return { modulus, yield: first, strength, n, peak, fracture: { strain, stress } };
}

export const CURVES: Readonly<Record<MaterialId, Curve>> = {
  aluminium: curveOf(MATERIALS.aluminium),
  steel: curveOf(MATERIALS.steel),
  strong: curveOf(MATERIALS.strong),
};

/** Yük altında `strain` uzamaya çekilmiş çubuk; kopma uzaması aşılırsa `null`. */
export function pullTo(c: Curve, strain: number): Pulled | null {
  if (!(strain >= 0)) throw new RangeError(`çekme: birim uzama eksi olamaz (gelen: ${strain})`);
  if (strain > c.fracture.strain) return null;
  if (strain <= c.peak.strain) {
    const neck = Math.log1p(strain);
    const stress = strain <= c.yield.strain ? c.modulus * strain : (c.strength * neck ** c.n) / (1 + strain);
    return { stress, body: strain, neck };
  }
  // Uzama, boyundaki gerçek uzamayla sürekli artar: ikiye bölme.
  let [low, high] = [c.n, NECK_FRACTURE];
  for (let i = 0; i < 50; i++) {
    const mid = (low + high) / 2;
    if (neckedAt(c, mid).strain < strain) low = mid;
    else high = mid;
  }
  return neckedAt(c, (low + high) / 2);
}

/** Akma noktası geçildi mi? Pay, yüzdeden gelen kayan nokta artığı içindir (0,14/100 akma uzamasından 2e-19 büyüktür). */
export const hasYielded = (c: Curve, strain: number): boolean => strain > c.yield.strain * (1 + 1e-9);

/** Yük kalkınca geriye kalan uzama: iniş E eğimlidir. */
export const permanentStrain = (c: Curve, strain: number, stress: number): number =>
  hasYielded(c, strain) ? strain - stress / c.modulus : 0;

/** Bu uzamaya çekilmiş çubuk yeniden çekilirse akmanın başladığı gerilme */
export const yieldAfter = (c: Curve, strain: number, stress: number): number => (hasYielded(c, strain) ? stress : c.yield.stress);

/** Hacim değişmez: kesit alanı uzamayla ters orantılı küçülür. İlk çapa oran. */
export const diameterRatio = (trueStrain: number): number => Math.exp(-trueStrain / 2);
