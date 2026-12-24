import { G, P_ATM } from './constants';

/**
 * Açık bir depodan emen pompa (saf). Bütün basınçlar mutlaktır; yükseklikler depodaki su yüzeyinden ölçülür, yukarısı
 * artıdır. Yüzeyden pompa girişine enerji denklemi, yük kaybıyla:
 *
 *   p_atm/(ρg) = p/(ρg) + V²/(2g) + z + h_L
 *
 * Girişteki toplam yük (basınç yükü + hız yükü) bu yüzden p_atm/(ρg) − z − h_L'dir; hız ayrıca bilinmese de olur.
 * Eldeki NPSH, toplam yükün buhar basıncının üstünde kalan kısmıdır: NPSH_a = (p_atm − p_v)/(ρg) − z − h_L. Çark gözünde
 * hızlanan suyun basıncı girişteki toplam yükün en çok NPSH_r altına iner; dibi buhar basıncının altında kalıyorsa su
 * orada kaynar.
 */
const KELVIN = 273.15;

/** IAPWS-IF97, 4. bölge (doyma çizgisi) katsayıları n₁-n₁₀ */
const N = [
  0.11670521452767e4, -0.72421316703206e6, -0.17073846940092e2, 0.1202082470247e5, -0.32325550322333e7, 0.1491510861353e2,
  -0.48232657361591e4, 0.40511340542057e6, -0.23855557567849, 0.65017534844798e3,
] as const;
/** Bağıntının ve modelin geçerli olduğu sıcaklıklar [°C]: donma ile kritik nokta arası */
const T_LIMITS = { min: 0, max: 373 } as const;

/** Suyun buhar basıncı [Pa, mutlak] */
export function vaporPressure(celsius: number): number {
  if (!(celsius >= T_LIMITS.min && celsius <= T_LIMITS.max)) throw new RangeError(`npsh: sıcaklık ${T_LIMITS.min}-${T_LIMITS.max} °C olmalı (gelen: ${celsius})`);
  const t = celsius + KELVIN;
  const theta = t + N[8] / (t - N[9]);
  const a = theta ** 2 + N[0] * theta + N[1];
  const b = N[2] * theta ** 2 + N[3] * theta + N[4];
  const c = N[5] * theta ** 2 + N[6] * theta + N[7];
  return 1e6 * ((2 * c) / (-b + Math.sqrt(b ** 2 - 4 * a * c))) ** 4;
}

export interface SuctionInput {
  /** Suyun sıcaklığı [°C] */
  temperature: number;
  /** Pompanın depodaki su yüzeyine göre yüksekliği z [m]; eksi: yüzeyin altında */
  height: number;
  /** Emme borusundaki yük kaybı h_L [m] */
  loss: number;
  /** Pompanın gerekli NPSH'si [m] */
  required: number;
  /** Yoğunluk [kg/m³]; verilmezse 1000 */
  density?: number;
  /** Depodaki yüzeyin üstündeki hava basıncı [Pa, mutlak] */
  atmosphere?: number;
}

/**
 * - `sound`: çark gözünde de kaynama yok;
 * - `cavitating`: su pompaya sıvı girer, çark gözünde kaynar;
 * - `starved`: su emme borusunda, pompaya varmadan kaynar. O zaman akış kesilir: NPSH_a artık ölçülebilir bir pay
 *   değildir, ham değeri eksi çıkar.
 */
export type SuctionRegion = 'sound' | 'cavitating' | 'starved';

export interface SuctionResult {
  region: SuctionRegion;
  /** Buhar basıncı [Pa, mutlak] ve su sütunu olarak karşılığı p_v/(ρg) [m] */
  vapor: number;
  vaporHead: number;
  /** Hava basıncının su sütunu olarak karşılığı p_atm/(ρg) [m] */
  airHead: number;
  /** Kayıpsız emme sınırı (p_atm − p_v)/(ρg) [m] */
  limit: number;
  /** Pompa girişindeki toplam yük [m, mutlak]; su kaynamasaydı ineceği değerdir */
  inletHead: number;
  /** Eldeki NPSH [m]; `starved` iken eksidir */
  available: number;
  /** NPSH_a − NPSH_r [m] */
  margin: number;
  /** Çalışma koşulunun (NPSH_a ≥ NPSH_r) izin verdiği en büyük yükseklik [m] */
  highest: number;
  /** `starved` iken suyun kaynamaya başladığı yer: emme borusunun başından oran (0-1) */
  boilsAt: number | null;
}

/** Tablonun yazdığı basamak: santimetre. Karar da buna bakar ki "3,00 m ≥ 3,00 m" yazan durum kavitasyon sayılmasın. */
const written = (meters: number): number => Math.round(meters * 100) / 100;

export function solveSuction({ temperature, height, loss, required, density = 1000, atmosphere = P_ATM }: SuctionInput): SuctionResult {
  if (!Number.isFinite(height)) throw new RangeError('npsh: pompanın yüksekliği sonlu olmalı');
  if (!(loss >= 0) || !(required >= 0) || !(density > 0) || !(atmosphere > 0)) throw new RangeError('npsh: kayıp, NPSH_r, yoğunluk ve hava basıncı eksi olamaz');
  const vapor = vaporPressure(temperature);
  const [airHead, vaporHead] = [atmosphere / (density * G), vapor / (density * G)];
  const limit = (atmosphere - vapor) / (density * G);
  const inletHead = airHead - height - loss;
  const available = limit - height - loss;
  const region: SuctionRegion = written(available) < 0 ? 'starved' : written(available) < written(required) ? 'cavitating' : 'sound';
  return {
    region,
    vapor,
    vaporHead,
    airHead,
    limit,
    inletHead,
    available,
    margin: available - required,
    highest: limit - loss - required,
    // Boru düz, kayıp boyunca eşit dağılmıştır: yük başından sonuna doğrusal azalır.
    boilsAt: region === 'starved' ? limit / (height + loss) : null,
  };
}
