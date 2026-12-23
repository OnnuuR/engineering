/**
 * Sayıya bağlanan birimlerin tek listesi: `tieUnits` (src/lib/format.ts) ve elle yazılmış metni tarayan
 * testler desenlerini buradan kurar. Yeni birim buraya bir satır, `tests/unit/format.test.ts` içindeki
 * örnek listesine bir satırdır.
 *
 * Her yazım kendi satırındadır (kPa ile MPa, m² ile m³ ayrı) ve satırlar karakter koduna göre sıralıdır
 * (büyük harfler önce, ° en sonda): ayrı dallarda eklenen birimler çoğunlukla ayrı yerlere düşer ve
 * birleşirken çakışmaz; bitişik satırlara düşenler yine çakışır. Sıra eşleşmeyi etkilemez; birim testi
 * sırayı ve yinelenmeyi denetler.
 */
export const UNITS: readonly string[] = [
  'GPa',
  'Hz',
  'J',
  'K',
  'L',
  'L/s',
  'MJ',
  'MPa',
  'MW',
  'N',
  'N/m³',
  'N·m',
  'Pa',
  'W',
  'atm',
  'bar',
  'cm',
  'cm²',
  'cm³',
  'd/dk',
  'dB',
  'dev/dk',
  'dk',
  'g',
  'g/m²',
  'kHz',
  'kJ',
  'kJ/K',
  'kJ/kg',
  'kN',
  'kN/m³',
  'kN·m',
  'kPa',
  'kW',
  'kg',
  'kg/m³',
  'kg/s',
  'km',
  'km/h',
  'km²',
  'km³',
  'litre',
  'm',
  'm/s',
  'm/s²',
  'mN',
  'mN/m³',
  'mm',
  'mmHg',
  'mm²',
  'mm³',
  'ms',
  'm²',
  'm³',
  'nm',
  'rad',
  'rad/s',
  's',
  'saat',
  'ton',
  'tur',
  '°C',
  'µm',
  'μm',
];

/**
 * Listedeki bir birimi tanıyan düzenli ifade parçası (`u` bayrağıyla kullanılır). Uzun yazım önce denenir:
 * "m/s²" kısa kesilip "m" sayılmaz. Ardından harf gelen yazım birim değil sözcüktür ("5 metre",
 * "2 Newton", "3 tonu"); listede olmayan bir bileşiğin başındaki birim yine tanınır ("55 W/m²").
 */
export const UNIT_PATTERN = `(?:${[...UNITS]
  .sort((a, b) => b.length - a.length)
  .map((unit) => unit.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'))
  .join('|')})(?!\\p{L})`;
