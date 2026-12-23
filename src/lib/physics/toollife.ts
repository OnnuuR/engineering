/**
 * Taylor takım ömrü ve bir saatte çıkan parça (saf). Süreler dk, hızlar m/dk, yollar m'dir.
 *
 * Ömür, aşınma izin verilen sınıra varana kadar geçen toplam kesme süresidir: v·Tⁿ = C. Tezgâh ya keser ya da uç
 * değişmesini bekler; parça bağlama süresi sayılmaz. İlerleme ve kesme derinliği sabittir.
 */
export interface Tool {
  /** Taylor sabiti C: ömrü 1 dk yapan hız [m/dk] */
  constant: number;
  /** Taylor üssü n */
  exponent: number;
}

/** Karbür uç, çelik parça: temsili değerler */
export const CARBIDE: Tool = { constant: 500, exponent: 0.25 };

/** Şeridin ve parça sayısının süresi [dk] */
export const HOUR = 60;

/** Takım ömrü T = (C/v)^(1/n) */
export const toolLife = (speed: number, { constant, exponent }: Tool = CARBIDE): number => (constant / speed) ** (1 / exponent);

/** Uzun bir vardiyada bir saatin kesmeye düşen dakikaları; kalanı uç değiştirmeye gider. */
export const cutMinutes = (life: number, change: number): number => (HOUR * life) / (life + change);

/** Bir saatte çıkan parça: kesme süresi × hız / parça başına kesme yolu */
export const partsPerHour = (speed: number, change: number, path: number, tool: Tool = CARBIDE): number =>
  (cutMinutes(toolLife(speed, tool), change) * speed) / path;

/** Saatte en çok parçayı veren ömür: T = (1/n − 1)·t_d */
export const bestLife = (change: number, { exponent }: Tool = CARBIDE): number => (1 / exponent - 1) * change;

/** Ucu o ömre getiren hız: v = C/Tⁿ */
export const bestSpeed = (change: number, tool: Tool = CARBIDE): number => tool.constant / bestLife(change, tool) ** tool.exponent;

/** Saatin bir bölümü [dk]; `worn`: kesme bölümü bittiğinde aşınmanın sınıra oranı (değişimde 0) */
export interface Block {
  kind: 'cut' | 'change';
  from: number;
  to: number;
  worn: number;
}

/**
 * Uzun vardiyadan kesilmiş bir saat: arka arkaya kesme ve uç değiştirme. Vardiya öyle bir yerden kesilir ki saatteki
 * kesme süresi vardiyanın ortalamasına eşit olsun: tam çevrimlerden artan süre, başta bir değişimin sonu ve sonda
 * yarım kalmış bir kesme olarak, çevrimdeki paylarıyla bölünür. Her kesme bölümü yeni uçla başlar.
 */
export function sampleHour(life: number, change: number): Block[] {
  const cycle = life + change;
  // Pay: çevrim 60 dk'yı tam bölüyorsa kayan nokta artığı son çevrimi eksik saydırmasın.
  const full = Math.floor(HOUR / cycle + 1e-9);
  const tail = (Math.max(0, HOUR - full * cycle) * change) / cycle;
  const blocks: Block[] = [];
  const add = (kind: Block['kind'], from: number, to: number): void => {
    if (to - from > 1e-6) blocks.push({ kind, from, to, worn: kind === 'cut' ? (to - from) / life : 0 });
  };
  add('change', 0, tail);
  for (let i = 0; i < full; i++) {
    const start = tail + i * cycle;
    add('cut', start, start + life);
    add('change', start + life, start + cycle);
  }
  add('cut', tail + full * cycle, HOUR);
  return blocks;
}
