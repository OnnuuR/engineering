/**
 * Yüksek çevrimli yorulma: S-N eğrisi. Gerilme tam değişken (ortalaması sıfır) ve sabit genlikli, numune cilalı ve
 * çentiksizdir. Eğik bölüm bir üs yasasıdır: N = N₁ · (σ₁/σ_a)^k. Üs seçilmez; eğrinin 10³ çevrimde 0,9·σ_ç'den
 * geçmesinden çıkar. Çelikte eğri N₁'de yatar ve σ₁ dayanma sınırıdır: onu aşmayan genlik kırmaz. Alüminyumda düzlük
 * yoktur; (σ₁, N₁) yalnızca eğrinin bilinen bir noktasıdır. Gerilmeler MPa, ömür çevrimdir.
 */
export type MaterialId = 'steel' | 'aluminium';

export interface Material {
  /** Çekme dayanımı σ_ç */
  ultimate: number;
  /** Akma dayanımı σ_akma */
  yield: number;
  /** Eğrinin bilinen noktası (σ₁, N₁) */
  anchor: { stress: number; life: number };
  /** Eğri bilinen noktada yatar mı? O zaman σ₁ dayanma sınırıdır. */
  plateau: boolean;
}

/** Çelikte dayanma sınırı çekme dayanımının yarısıdır (cilalı numune); alüminyum 6061-T6 benzeridir. */
export const MATERIALS: Readonly<Record<MaterialId, Material>> = {
  steel: { ultimate: 600, yield: 400, anchor: { stress: 300, life: 1e6 }, plateau: true },
  aluminium: { ultimate: 310, yield: 276, anchor: { stress: 97, life: 5e8 }, plateau: false },
};

/** Üs yasasının başladığı ömür ve oradaki genliğin σ_ç'ye oranı */
const START_LIFE = 1e3;
const START_SHARE = 0.9;

const exponentFor = ({ ultimate, anchor }: Material): number =>
  Math.log(anchor.life / START_LIFE) / Math.log((START_SHARE * ultimate) / anchor.stress);
export const EXPONENTS: Readonly<Record<MaterialId, number>> = {
  steel: exponentFor(MATERIALS.steel),
  aluminium: exponentFor(MATERIALS.aluminium),
};

/** Kırılana kadarki çevrim sayısı; dayanma sınırını aşmayan genlikte sonsuz. */
export function cyclesToFailure(id: MaterialId, amplitude: number): number {
  if (!(amplitude > 0)) throw new RangeError(`yorulma: gerilme genliği pozitif olmalı (gelen: ${amplitude})`);
  const { anchor, plateau } = MATERIALS[id];
  if (plateau && amplitude <= anchor.stress) return Number.POSITIVE_INFINITY;
  return anchor.life * (anchor.stress / amplitude) ** EXPONENTS[id];
}

/** Eğrinin `cycles` çevrimdeki yüksekliği: o ömrü veren genlik; çelikte bilinen noktadan sonra dayanma sınırı. */
export function amplitudeAt(id: MaterialId, cycles: number): number {
  if (!(cycles > 0)) throw new RangeError(`yorulma: çevrim sayısı pozitif olmalı (gelen: ${cycles})`);
  const { anchor, plateau } = MATERIALS[id];
  if (plateau && cycles >= anchor.life) return anchor.stress;
  return anchor.stress * (anchor.life / cycles) ** (1 / EXPONENTS[id]);
}
