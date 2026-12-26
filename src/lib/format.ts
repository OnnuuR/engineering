import { UNIT_PATTERN } from './units';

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
 * Yuvarlama kenarına bu bağıl uzaklıktan yakın değer kenarda sayılır. Çift duyarlıklı hesabın
 * hatasından (1e-16 dolayı) çok büyük, yazılan son basamaktan çok küçüktür.
 */
const EDGE_SLACK = 1e-12;

/**
 * Yazılan son basamağın biriminde bu büyüklüğe varan sayıda pay, basamağın binde birini aşar ve
 * kenarda olmayan değeri de değiştirmeye başlar; oradan sonra pay uygulanmaz.
 */
const SLACK_LIMIT = 1e9;

/**
 * Yazılacak basamağa yuvarlanmış değer; birim seçimi de aynı yuvarlamaya bakar.
 *
 * Ondalık değere göre, yarım sıfırdan uzağa yuvarlanır (okuldaki kural). `toFixed` saklanan ikili
 * değere bakar: 49,05 aslında 49,04999… olduğu için "49,0", 14,715 de "14,71" yazılırdı ve aynı
 * hesabı elle yapan öğrenci ekrandan bir basamak farklı bulurdu. Kenarın saklama hatası kadar
 * altında kalmış değer, küçük bir payla kenara taşınır; kenardan uzak değerler değişmez.
 *
 * Desteklenen büyüklük: yazılacak basamağa ölçeklenmiş değer (|değer| × 10^basamak) bir çift
 * duyarlıklı sayının tam sayı sınırını (2^53 - 1, yaklaşık 9 × 10^15) aşmayan değerler; sitenin
 * bütün sayıları (en büyüğü MPa mertebesinde) çok altındadır. Aşan değerde ölçekleme birimi
 * ayırt edemez ve yanlış bir sayı yazardı (taşıyorsa "∞"); orada değer olduğu gibi döner ve
 * `Intl` kendi yuvarlamasını yapar.
 */
function roundTo(value: number, digits: number): number {
  const scale = 10 ** digits;
  const scaled = Math.abs(value) * scale;
  if (!(scaled <= Number.MAX_SAFE_INTEGER)) return value;
  const units = Math.round(scaled < SLACK_LIMIT ? scaled * (1 + EDGE_SLACK) : scaled);
  return (Math.sign(value) * units) / scale;
}

/**
 * @param digits ondalık basamak sayısı
 * @param trimZeros sondaki anlamsız sıfırları at (1000,0 yerine 1000; 1,2 aynen kalır)
 */
export function formatNumber(value: number, digits = 2, trimZeros = false): string {
  if (!Number.isFinite(value)) return '—';
  // -0,00 gibi çıktıları önle
  const rounded = roundTo(value, digits);
  const text = formatter(digits, trimZeros).format(Object.is(rounded, -0) ? 0 : rounded);
  return text.replace('-', MINUS);
}

export interface FormattedValue {
  value: string;
  unit: string;
}

/**
 * Basıncı büyüklüğüne göre Pa / kPa / MPa ile yazar. Birim, yazılacak (yuvarlanmış)
 * değere göre seçilir: ham değere bakılsaydı 999,6 Pa "1000 Pa", 999,96 kPa da
 * "1000,0 kPa" diye yazılırdı.
 */
export function formatPressure(pa: number): FormattedValue {
  if (!Number.isFinite(pa)) return { value: '—', unit: 'Pa' };
  const abs = Math.abs(pa);
  if (roundTo(abs / 1000, 1) >= 1000) return { value: formatNumber(pa / 1_000_000, 2), unit: 'MPa' };
  if (roundTo(abs, 0) >= 1000) return { value: formatNumber(pa / 1000, 1), unit: 'kPa' };
  return { value: formatNumber(pa, 0), unit: 'Pa' };
}

export function joinValue({ value, unit }: FormattedValue): string {
  // Düzlem açının derece işareti sayıya bitişik yazılır (42°); öbür birimler boşlukla.
  if (unit === '°') return `${value}°`;
  // Yüzde işareti Türkçede sayıdan önce, bitişik yazılır (%50).
  if (unit === '%') return `%${value}`;
  // Dar bölünemez boşluk: değer ile birim satır sonunda ayrılmasın.
  return unit ? `${value} ${unit}` : value;
}

/** Sayı (ya da "10⁻⁴" gibi üssü) ile ardından gelen birim arasındaki sıradan boşluk; birimlerin listesi `units.ts` içindedir. */
const UNIT = new RegExp(`(\\d|10⁻?[⁰¹²³⁴-⁹]+) (?=${UNIT_PATTERN})`, 'gu');

/**
 * Sayıdan ayrılınca anlamı kopan katsayı sözcükleri ("4 katına", "2 katıdır"). Satır sonunda
 * "4" ile "katıyla" ayrı satıra düşünce okur önce çıplak bir sayı görür. Bunlar birim değil
 * sözcüktür: dar boşluk değil, tam genişlikte bölünemez boşluk alırlar.
 */
const MULTIPLE = /(\d) (?=katı(?:na|yla|ndan|dır)?(?!\p{L}))/gu;

/**
 * Elle yazılmış metindeki değer-birim çiftlerini ("2,3 kPa'dan", "200 m/s"), katsayıları
 * ("4 katına") ve kısa karşılaştırmaları ("Ma ≈ 0,44", "F/W ≥ 6") satır sonunda ayrılmaz yapar; hesaplanan
 * değerlerde aynı işi `joinValue` görür. Uzun denklemler bölünebilir kalır: yalnızca sayıdan
 * hemen önceki tek işleç bağlanır. Her boşluğun yerine tek karakter gelir; metnin uzunluğu
 * (şemadaki üst sınırlar) değişmez.
 */
export function tieUnits(text: string): string {
  return text
    .replace(/(\d) (?=\d{3}(?!\d))/g, '$1\u202f')
    .replace(UNIT, '$1\u202f')
    .replace(MULTIPLE, '$1\u00a0')
    .replace(/(\S) ([=≈<>≤≥]) (?=\d)/g, '$1\u00a0$2\u00a0');
}

const cleanNumber = (raw: string): string => raw.trim().replace(/\s/g, '').replace(MINUS, '-');

/** Binlik noktası olduğu kesin olan yazımlar: "1.234,5" (ondalık virgül de var) ve "1.000.000" (birden çok grup). */
const GROUPED = /^[-+]?\d{1,3}(\.\d{3})+,\d+$|^[-+]?\d{1,3}(\.\d{3}){2,}$/;

/**
 * Kullanıcının yazdığı sayıyı çözer. Türkçe klavyede ondalık ayırıcı virgüldür;
 * "8,5" ve "8.5" ikisi de kabul edilir. Geçersiz girdide `null` döner.
 *
 * Nokta yalnızca başka türlü okunamayacağı yerde binlik ayırıcı sayılır. Tek noktalı
 * "1.000" ondalık kalır (1): binlik sayılsaydı "0.117" ya da "1.125" gibi noktayla
 * yazılmış doğru cevaplar bin katına çıkardı.
 */
export function parseUserNumber(raw: string): number | null {
  const cleaned = cleanNumber(raw);
  if (cleaned === '') return null;
  const plain = GROUPED.test(cleaned) ? cleaned.replaceAll('.', '') : cleaned;
  if (!/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(plain)) return null;
  const value = Number(plain.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

/** Bağıl hata toleransıyla sayısal cevap karşılaştırması. */
export function isWithinTolerance(given: number, expected: number, relTolerance: number): boolean {
  if (expected === 0) return Math.abs(given) <= relTolerance;
  return Math.abs(given - expected) <= Math.abs(expected) * relTolerance;
}

/** İki türlü okunan yazım: "2.314" Türkçede iki bin üç yüz on dört, noktayı ondalık sayan için 2,314'tür. */
const AMBIGUOUS = /^[-+]?[1-9]\d{0,2}\.\d{3}$/;

/**
 * Yazılan cevap beklenen sayı mı? Sayı olmayan girdide `null`. İki türlü okunan yazımda hangisinin kastedildiğini
 * yazan bilir, sayfa bilmez: iki okunuştan biri tutuyorsa cevap doğrudur.
 */
export function matchesExpected(raw: string, expected: number, relTolerance: number): boolean | null {
  const value = parseUserNumber(raw);
  if (value === null) return null;
  const cleaned = cleanNumber(raw);
  const readings = AMBIGUOUS.test(cleaned) ? [value, Number(cleaned.replace('.', ''))] : [value];
  return readings.some((reading) => isWithinTolerance(reading, expected, relTolerance));
}

/**
 * Sıra numaralarının Türkçe listesi: "1", "1 ve 2", "1, 2 ve 3". Aynı anda tamamlanan görevler
 * tek iletide söylenir ("✓ Görev 1 ve 2 tamamlandı").
 */
export function listNumbers(numbers: ReadonlyArray<number>): string {
  if (numbers.length < 2) return numbers.join('');
  return `${numbers.slice(0, -1).join(', ')} ve ${numbers.at(-1)}`;
}
