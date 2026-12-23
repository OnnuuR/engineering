import { EUTECTOID_T } from './ironcarbon';

/**
 * Levhanın üst yüzünde sabit hızla ilerleyen nokta ısı kaynağı (Rosenthal çözümü). Levha yatayda sınırsızdır; üst ve alt
 * yüzünden ısı çıkmaz: iki yüz, kaynağın aynadaki eşleriyle kurulur. Ark uzun süredir ilerler, sıcaklık alanı onunla
 * birlikte taşınır.
 *
 * Uzunluklar mm, süreler s, sıcaklıklar °C, ısı J. `x` arkın önünde artı, arkasında eksidir; `y` dikişin ekseninden yana,
 * `z` üst yüzden aşağı ölçülür. Arkın tam altında sıcaklık sınırsız çıkar: o nokta sorulmaz.
 */

/** Isı iletim katsayısı k [W/(mm·K)], 41 W/(m·K): çelik için temsilî ve sabit */
export const CONDUCTIVITY = 0.041;
/** Hacimsel ısı kapasitesi ρc [J/(mm³·K)], 4,5 MJ/(m³·K): çelik için temsilî ve sabit */
export const HEAT_CAPACITY = 0.0045;
/** Kaynak hızı v [mm/s] */
export const SPEED = 5;
/** Erime sınırı [°C]: dikişin kenarı */
export const MELTING_T = 1500;
/** ITAB'ın dış sınırı [°C]: östenitin oluşmaya başladığı sıcaklık (Demir-Karbon sayfasındaki ötektoid) */
export const HAZ_T = EUTECTOID_T;
/** Soğuma süresi bu iki sıcaklık arasında ölçülür [°C]. */
export const COOLING = { from: 800, to: 500 } as const;

export interface Weld {
  /** Levhanın kalınlığı t [mm] */
  thickness: number;
  /** Isı girdisi q/v [J/mm] */
  input: number;
  /** Levhanın kaynaktan önceki sıcaklığı T₀ [°C] */
  start: number;
}

/** v/(2a), a = k/ρc [1/mm] */
const DECAY = (SPEED * HEAT_CAPACITY) / (2 * CONDUCTIVITY);
/** Aynadaki eşlerin üst sınırı; toplam çok önce durulur. */
const MOST_IMAGES = 400;

/** Σ e^(−v(x + r)/2a)/r [1/mm]: kaynak ve 2t, 4t, … uzaklıktaki eşleri. Isı girdisinden ve T₀'dan bağımsızdır. */
function spread(thickness: number, x: number, y: number, z: number): number {
  const flat = x * x + y * y;
  const image = (depth: number): number => {
    const r = Math.sqrt(flat + depth * depth);
    return Math.exp(-DECAY * (x + r)) / r;
  };
  let sum = image(z);
  for (let n = 1; n <= MOST_IMAGES; n++) {
    const pair = image(z - 2 * n * thickness) + image(z + 2 * n * thickness);
    sum += pair;
    if (pair < 1e-10 * sum) break;
  }
  return sum;
}

/** Toplamın sıcaklık karşılığı: ΔT = (q/2πk)·Σ, q = ısı girdisi × hız */
const gain = ({ input }: Weld): number => (input * SPEED) / (2 * Math.PI * CONDUCTIVITY);
/** Bir sıcaklığa karşılık gelen toplam */
const levelOf = (weld: Weld, t: number): number => (t - weld.start) / gain(weld);

/** Levhanın bir noktasındaki sıcaklık [°C] */
export const temperatureAt = (weld: Weld, x: number, y: number, z = 0): number => weld.start + gain(weld) * spread(weld.thickness, x, y, z);

/** Azalan `f`'nin `target` değerini aldığı yer, `low` ile `high` arasında `within` duyarlıkla */
function crossing(f: (value: number) => number, target: number, low: number, high: number, within: number): number {
  let [near, far] = [low, high];
  while (far - near > within) {
    const middle = (near + far) / 2;
    if (f(middle) > target) near = middle;
    else far = middle;
  }
  return (near + far) / 2;
}

/** Dikişin ekseninde `t` sıcaklığına inilen yerin arka uzaklığı [mm]: eksende sıcaklık geriye doğru hep azalır. */
export function tailLength(weld: Weld, t: number): number {
  const level = levelOf(weld, t);
  const along = (behind: number) => spread(weld.thickness, -behind, 0, 0);
  // Eşler toplamı yalnızca büyütür: çok kalın levhada 1/level olan uzaklık alt sınırdır.
  let far = 2 / level;
  while (along(far) > level) far *= 2;
  return crossing(along, level, 0.5 / level, far, 1e-9 * far);
}

/** Aynı sıcaklığın arkın önündeki uzaklığı [mm] */
export function frontLength(weld: Weld, t: number): number {
  const level = levelOf(weld, t);
  return crossing((ahead) => spread(weld.thickness, ahead, 0, 0), level, 1e-6, 1 / level, 1e-9);
}

/** Soğuma süresi t₈/₅ [s]: eksendeki bir noktanın 800 °C'den 500 °C'ye inmesi */
export const coolingTime = (weld: Weld): number => (tailLength(weld, COOLING.to) - tailLength(weld, COOLING.from)) / SPEED;

const GOLDEN = (Math.sqrt(5) - 1) / 2;

/** Ark geçerken bir noktanın gördüğü en büyük toplam ve o andaki yeri: toplam x boyunca tek tepelidir (altın oran araması). */
function peakOf(thickness: number, y: number, z: number, steps = 34): { sum: number; x: number } {
  const at = (u: number) => spread(thickness, -Math.exp(u), y, z);
  // Isı `y` uzaklığına varana dek ark, uzaklığın karesiyle artan bir yol alır.
  let [low, high] = [Math.log(1e-4), Math.log(100 + 4 * DECAY * (y * y + z * z))];
  let [a, b] = [high - GOLDEN * (high - low), low + GOLDEN * (high - low)];
  let [atA, atB] = [at(a), at(b)];
  for (let i = 0; i < steps; i++) {
    if (atA > atB) {
      [high, b, atB] = [b, a, atA];
      a = high - GOLDEN * (high - low);
      atA = at(a);
    } else {
      [low, a, atA] = [a, b, atB];
      b = low + GOLDEN * (high - low);
      atB = at(b);
    }
  }
  return atA > atB ? { sum: atA, x: -Math.exp(a) } : { sum: atB, x: -Math.exp(b) };
}

/** Noktanın bütün kaynak boyunca gördüğü en yüksek sıcaklık [°C] */
export const peakTemperature = (weld: Weld, y: number, z: number): number => weld.start + gain(weld) * peakOf(weld.thickness, y, z).sum;

/** `z` derinliğinde en yüksek sıcaklığı `t` olan yerin eksene uzaklığı [mm]; oraya hiç varılmıyorsa 0 */
export function halfWidth(weld: Weld, t: number, z = 0, within = 1e-7): number {
  const level = levelOf(weld, t);
  const peak = (y: number) => peakOf(weld.thickness, y, z, within < 1e-4 ? 34 : 20).sum;
  if (z > 0 && peak(0) <= level) return 0;
  let far = 4;
  while (peak(far) > level) far *= 2;
  return crossing(peak, level, 1e-6, far, within);
}

/** Yüzeydeki eş sıcaklık eğrisinin en geniş yeri arkın bu kadar arkasındadır [mm, eksi]. */
export const widestAt = (weld: Weld, t: number): number => peakOf(weld.thickness, halfWidth(weld, t), 0).x;

/**
 * Kesitte, en yüksek sıcaklığı `t` olan sınırın sağ yarısı: üst yüzden en derin noktaya (y = 0) ya da alt yüze (z = t)
 * inen [y, z] noktaları. En derin noktanın yakınında sık örneklenir: eğri orada yataydır.
 */
export function sectionEdge(weld: Weld, t: number, points = 16): Array<[y: number, z: number]> {
  const level = levelOf(weld, t);
  const below = (z: number) => peakOf(weld.thickness, 0, z, 20).sum;
  const through = below(weld.thickness) > level;
  const depth = through ? weld.thickness : crossing(below, level, 1e-3, weld.thickness, 1e-3);
  return Array.from({ length: points + 1 }, (_, i): [number, number] => {
    const z = depth * (through ? i / points : Math.sin((Math.PI / 2) * (i / points)));
    return [i === points && !through ? 0 : halfWidth(weld, t, z, 2e-3), z];
  });
}

/** Üst yüzdeki eş sıcaklık eğrisinin üst yarısı, kuyruğun ucundan arkın önüne: [x, y] noktaları */
export function isotherm(weld: Weld, t: number, points = 40): Array<[x: number, y: number]> {
  const level = levelOf(weld, t);
  const [rear, front, wide] = [-tailLength(weld, t), frontLength(weld, t), halfWidth(weld, t, 0, 1e-4)];
  return Array.from({ length: points + 1 }, (_, i): [number, number] => {
    if (i === 0) return [rear, 0];
    if (i === points) return [front, 0];
    const x = (rear + front) / 2 - ((front - rear) / 2) * Math.cos((Math.PI * i) / points);
    return [x, crossing((y) => spread(weld.thickness, x, y, 0), level, 0, wide * 1.001, 1e-3)];
  });
}
