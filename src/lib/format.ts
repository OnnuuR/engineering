/**
 * Türkçe sayı biçimlendirme. Hem derleme anında (Astro) hem tarayıcıda aynı
 * çıktıyı üretmesi gerekir; bu yüzden yerel ayar sabittir.
 */
const LOCALE = 'tr-TR';
const MINUS = '−'; // gerçek eksi işareti; tire değil

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(digits: number, trimZeros: boolean): Intl.NumberFormat {
  const key = `${digits}:${trimZeros}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: trimZeros ? 0 : digits,
      maximumFractionDigits: digits,
      // Binlik ayırıcı yalnızca 10.000 ve üstünde: Türkçede ayırıcı nokta olduğu için
      // "1.000 kg/m³", İngilizce kaynaklara alışkın öğrenciye "bir" gibi okunabilir.
      useGrouping: 'min2',
    });
    formatters.set(key, f);
  }
  return f;
}

/**
 * @param digits ondalık basamak sayısı
 * @param trimZeros sondaki anlamsız sıfırları at (1000,0 yerine 1000; 1,2 aynen kalır)
 */
export function formatNumber(value: number, digits = 2, trimZeros = false): string {
  if (!Number.isFinite(value)) return '—';
  // -0,00 gibi çıktıları önle
  const rounded = Number(value.toFixed(digits));
  const text = formatter(digits, trimZeros).format(Object.is(rounded, -0) ? 0 : rounded);
  return text.replace('-', MINUS);
}

export interface FormattedValue {
  value: string;
  unit: string;
}

/** Basıncı büyüklüğüne göre Pa / kPa / MPa ile yazar. */
export function formatPressure(pa: number): FormattedValue {
  if (!Number.isFinite(pa)) return { value: '—', unit: 'Pa' };
  const abs = Math.abs(pa);
  if (abs >= 1_000_000) return { value: formatNumber(pa / 1_000_000, 2), unit: 'MPa' };
  if (abs >= 1000) return { value: formatNumber(pa / 1000, 1), unit: 'kPa' };
  return { value: formatNumber(pa, 0), unit: 'Pa' };
}

export function joinValue({ value, unit }: FormattedValue): string {
  // Dar bölünemez boşluk: değer ile birim satır sonunda ayrılmasın.
  return unit ? `${value} ${unit}` : value;
}

/**
 * Kullanıcının yazdığı sayıyı çözer. Türkçe klavyede ondalık ayırıcı virgüldür;
 * "8,5" ve "8.5" ikisi de kabul edilir. Geçersiz girdide `null` döner.
 */
export function parseUserNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s/g, '').replace(MINUS, '-');
  if (cleaned === '') return null;
  if (!/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(cleaned)) return null;
  const value = Number(cleaned.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

/** Bağıl hata toleransıyla sayısal cevap karşılaştırması. */
export function isWithinTolerance(given: number, expected: number, relTolerance: number): boolean {
  if (expected === 0) return Math.abs(given) <= relTolerance;
  return Math.abs(given - expected) <= Math.abs(expected) * relTolerance;
}
