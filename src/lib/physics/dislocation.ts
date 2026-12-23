/**
 * Saf bakırda pekleşme ve kayma düzleminde yürüyen dislokasyon (saf işlevler). Uzunluklar µm, gerilmeler MPa.
 *
 * Dislokasyon yoğunluğu 1 mm³'teki toplam boydur [km/mm³]. Aynı sayı, düzlemin kenarı 1 µm olan karesini delip geçen
 * dislokasyonların sayısıdır: 1 km/mm³ = 10¹² m⁻² = 1 µm⁻².
 */
export type Point = readonly [x: number, y: number];

/** İri taneli saf bakır, oda sıcaklığı */
const COPPER = {
  /** σ₀: orman olmasa da gereken gerilme */
  friction: 25,
  /** M, Taylor çarpanı: gelişigüzel yönlü tanelerde çekme gerilmesinin kayma düzlemindekine oranı */
  taylor: 3.06,
  /** G, kayma modülü */
  shearModulus: 46_000,
  /** b, Burgers vektörü: bir atom adımı */
  burgers: 0.256e-3,
} as const;
/** Ormanın dayanım katsayısı: kayma düzleminde 0,3·G·b·√ρ_d */
const FOREST = 0.3;

/** Akma dayanımı: σ_akma = σ₀ + 0,3·M·G·b·√ρ_d */
export const yieldStrength = (density: number): number =>
  COPPER.friction + FOREST * COPPER.taylor * COPPER.shearModulus * COPPER.burgers * Math.sqrt(density);

/** Ağaçların ortalama aralığı: ℓ = 1/√ρ_d */
export const treeSpacing = (density: number): number => 1 / Math.sqrt(density);

/** İki ağaç arasında şişen ipin eğrilik yarıçapı: r = G·b/(2τ), τ = (σ − σ₀)/M. σ₀'ı aşmayan gerilmede ip düzdür (sonsuz). */
export const bowRadius = (stress: number): number =>
  (COPPER.shearModulus * COPPER.burgers * COPPER.taylor) / (2 * Math.max(0, stress - COPPER.friction));

/** Akma gerilmesinin, kusursuz kristali kaydıracak gerilmeye (kayma düzleminde G/30) oranı */
export const shareOfPerfect = (stress: number): number => stress / COPPER.taylor / (COPPER.shearModulus / 30);

/** R2 dizisinin adımları: art arda gelen noktalar hep en boş yere düşer, orman her sayıda düzgün dağılır. */
const STEP = [0.7548776662466927, 0.5698402909980532] as const;
/** İlk ağacın yeri ve karelerin dizilerini birbirinden ayıran kayma */
const FIRST = [0.42, 0.55] as const;
const SHIFT = [0.93, 0.62] as const;

/**
 * Eni `span`, boyu 1 µm olan pencerede ağaçların yerleri. Kenarı 1 µm olan her karede yoğunluk kadar ağaç vardır; son kare
 * pencerenin kenarında kesilir. Belirlenimlidir: yoğunluk azalınca her karede sona eklenenler kalkar, öbürleri yerinde durur.
 */
export function forest(density: number, span: number): Point[] {
  const trees: Point[] = [];
  for (let k = 0; k < span; k++)
    for (let n = 0; n < Math.max(1, Math.round(density)); n++) {
      const x = k + ((FIRST[0] + k * SHIFT[0] + n * STEP[0]) % 1);
      if (x < span) trees.push([x, (FIRST[1] + k * SHIFT[1] + n * STEP[1]) % 1]);
    }
  return trees;
}

/** İpin iki ağaç arasındaki yayı: merkezi ipin arkasındadır (aşağıda), bombesi ilerlediği yöne bakar. */
export interface Arc {
  from: Point;
  to: Point;
  centre: Point;
}

/**
 * Ağaçlara dayanan ip: yarıçapı `radius` olan bir çember alttan yuvarlanır, değdiği ağaçlar ipi tutar. Pencere yatayda
 * `span` aralıkla yinelenir; dönen yaylar en alttaki ağaçtan onun yinelenmişine kadar bir çevrimdir. Çember iki ağacın
 * arasından geçebiliyorsa (ya da ağaç yoksa) ip tutulamaz: `null`.
 */
export function restOn(trees: readonly Point[], span: number, radius: number): Arc[] | null {
  if (trees.length === 0) return null;
  const lowest = trees.reduce((a, b) => (b[1] < a[1] ? b : a));
  const end = lowest[0] + span;
  const reach = Math.min(2 * radius, span + 1e-9);
  const arcs: Arc[] = [];
  let at = lowest;
  // Merkezin yönü, değilen ağaçtan bakınca: tam alttan başlar, çember sağa yuvarlandıkça büyür.
  let turn = -Math.PI / 2;
  while (at[0] < end - 1e-9) {
    let next: Point | null = null;
    let least = 0;
    for (const [x0, y] of trees)
      // Ağacın, `at`in sağındaki yinelenmişleri
      for (let x = x0 + span * Math.ceil((at[0] - x0 + 1e-9) / span); x - at[0] <= reach; x += span) {
        const chord = Math.hypot(x - at[0], y - at[1]);
        if (chord > 2 * radius) continue;
        const touch = Math.atan2(y - at[1], x - at[0]) - Math.acos(chord / (2 * radius));
        if (touch >= turn - 1e-9 && touch < least) [next, least] = [[x, y], touch];
      }
    if (!next) return null;
    const centre: Point = [at[0] + radius * Math.cos(least), at[1] + radius * Math.sin(least)];
    arcs.push({ from: at, to: next, centre });
    turn = Math.atan2(centre[1] - next[1], centre[0] - next[0]);
    at = next;
  }
  return arcs;
}
