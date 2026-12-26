import { describe, expect, it } from 'vitest';
import { formatNumber, formatPressure, isWithinTolerance, joinValue, listNumbers, matchesExpected, parseUserNumber, tieUnits } from '@/lib/format';
import { UNITS, UNIT_PATTERN } from '@/lib/units';

describe('formatNumber', () => {
  it('ondalık virgül ve gerçek eksi işareti kullanır', () => {
    expect(formatNumber(8, 2)).toBe('8,00');
    expect(formatNumber(1234.5, 1)).toBe('1234,5');
    expect(formatNumber(12_345.6, 1)).toBe('12.345,6');
    expect(formatNumber(-3.14159, 2)).toBe('−3,14');
  });

  it('istenirse sondaki anlamsız sıfırları atar', () => {
    expect(formatNumber(1000, 1, true)).toBe('1000');
    expect(formatNumber(1.2, 1, true)).toBe('1,2');
    expect(formatNumber(900, 1, false)).toBe('900,0');
  });

  it('ondalık değere göre yuvarlar: kenardaki sayı okuldaki gibi yukarı gider', () => {
    // İkili saklamada 49,05 aslında 49,04999…, 14,715 de 14,71499…'dur; `toFixed` bunları aşağı
    // yuvarlar ve ekran, aynı hesabı elle yapan öğrencinin bulduğundan bir basamak eksik yazar.
    expect(formatNumber(49.05, 1)).toBe('49,1');
    expect(formatNumber(14.715, 2)).toBe('14,72');
    expect(formatNumber(1.005, 2)).toBe('1,01');
    expect(formatNumber(73.575, 2)).toBe('73,58');
    // Hesaplanan değer kenarın yazılışından bir iki adım uzakta saklanabilir; yine kenar sayılır.
    expect(1.15 * 3).not.toBe(3.45);
    expect(formatNumber(1.15 * 3, 1)).toBe('3,5');
  });

  it('ölçeklenmiş değer tam sayı sınırını aşınca yuvarlama değeri bozmaz, düz biçime düşer', () => {
    // Sınırın içinde: kenardaki sayı yine okuldaki gibi yuvarlanır.
    expect(formatNumber(123456789.125, 2)).toBe('123.456.789,13');
    expect(formatNumber(1e13, 2)).toBe('10.000.000.000.000,00');
    // Sınırın ötesinde ölçekleme birimi ayırt edemezdi: 1e21 yanlış bir sayı, 1e307 "∞" yazardı.
    expect(formatNumber(1e21, 2)).toBe(`1${'.000'.repeat(7)},00`);
    expect(formatNumber(-1e21, 2)).toBe(`−1${'.000'.repeat(7)},00`);
    const huge = formatNumber(1e307, 2);
    expect(huge).not.toContain('∞');
    expect(huge.replaceAll('.', '')).toBe(`1${'0'.repeat(307)},00`);
    // Sınırın iki yanı: ölçeklenmiş 1e15 desteklenir (yarım yukarı gider), 9 × 10^15'i aşan düz biçime düşer.
    expect(formatNumber(1e13 + 0.125, 2)).toBe('10.000.000.000.000,13');
    expect(formatNumber(9007199254740992, 2)).toBe('9.007.199.254.740.992,00');
  });

  it('yarım, sıfırdan uzağa yuvarlanır', () => {
    expect(formatNumber(-49.05, 1)).toBe('−49,1');
    expect(formatNumber(2.5, 0)).toBe('3');
    expect(formatNumber(-2.5, 0)).toBe('−3');
    expect(formatNumber(-0.005, 2)).toBe('−0,01');
  });

  it('kenarda olmayan değerleri değiştirmez', () => {
    expect(formatNumber(49.0499, 1)).toBe('49,0');
    expect(formatNumber(14.7149, 2)).toBe('14,71');
    expect(formatNumber(0.4999999, 0)).toBe('0');
    // Çok büyük sayıda kenar payı yazılan son basamağa yaklaşır; orada uygulanmaz.
    expect(formatNumber(1_000_000_000_000, 0)).toBe('1.000.000.000.000');
    expect(formatNumber(123_456_789_012.4, 0)).toBe('123.456.789.012');
    expect(formatNumber(98_765_432_109.87, 1)).toBe('98.765.432.109,9');
  });

  it('eksi sıfır yazmaz, sonlu olmayanı tire ile gösterir', () => {
    expect(formatNumber(-0.001, 2)).toBe('0,00');
    expect(formatNumber(Number.NaN)).toBe('—');
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—');
  });
});

describe('joinValue', () => {
  it('derece işaretini sayıya bitişik yazar; öbür birimler dar bölünemez boşlukla', () => {
    expect(joinValue({ value: '42', unit: '°' })).toBe('42°');
    expect(joinValue({ value: '25', unit: 'm/s' })).toBe('25 m/s');
    expect(joinValue({ value: '0,09', unit: '' })).toBe('0,09');
  });
});

describe('formatPressure', () => {
  it('büyüklüğe göre birim seçer', () => {
    expect(joinValue(formatPressure(60))).toBe('60 Pa');
    expect(joinValue(formatPressure(30_000))).toBe('30,0 kPa');
    expect(joinValue(formatPressure(-98_986))).toBe('−99,0 kPa');
    expect(joinValue(formatPressure(11_200_000))).toBe('11,20 MPa');
    expect(joinValue(formatPressure(Number.NaN))).toBe('— Pa');
  });

  it('birimi yuvarlanmış değere göre seçer: "1000 Pa" ya da "1000,0 kPa" yazmaz', () => {
    expect(joinValue(formatPressure(999.4))).toBe('999 Pa');
    expect(joinValue(formatPressure(999.6))).toBe('1,0 kPa');
    expect(joinValue(formatPressure(-999.6))).toBe('−1,0 kPa');
    expect(joinValue(formatPressure(999_940))).toBe('999,9 kPa');
    expect(joinValue(formatPressure(999_960))).toBe('1,00 MPa');
  });

  it('kenardaki basıncı da ondalık değere göre yuvarlar', () => {
    expect(joinValue(formatPressure(49_050))).toBe('49,1 kPa');
    expect(joinValue(formatPressure(-49_050))).toBe('−49,1 kPa');
    expect(joinValue(formatPressure(1_005_000))).toBe('1,01 MPa');
  });
});

describe('parseUserNumber', () => {
  it('virgül ve nokta ondalık ayırıcıyı kabul eder', () => {
    expect(parseUserNumber('8,5')).toBe(8.5);
    expect(parseUserNumber('8.5')).toBe(8.5);
    expect(parseUserNumber(' 16 ')).toBe(16);
    expect(parseUserNumber('-3')).toBe(-3);
    expect(parseUserNumber('−3,2')).toBe(-3.2);
    expect(parseUserNumber(',5')).toBe(0.5);
  });

  it('geçersiz girdide null döner', () => {
    for (const raw of ['', '  ', 'abc', '1,2,3', '4x', '1e3', '--2', '.']) {
      expect(parseUserNumber(raw)).toBeNull();
    }
  });

  it('binlik noktasını yalnızca başka türlü okunamayacağı yerde kabul eder', () => {
    expect(parseUserNumber('1.234,5')).toBe(1234.5);
    expect(parseUserNumber('−12.345,67')).toBe(-12_345.67);
    expect(parseUserNumber('1.000.000')).toBe(1_000_000);
    // Sitenin kendi yazdığı sayı geri okunabilir.
    expect(parseUserNumber(formatNumber(12_345.6, 1))).toBe(12_345.6);
  });

  it('tek noktalı yazım ondalık kalır: noktayla yazılmış doğru cevap bin katına çıkmaz', () => {
    expect(parseUserNumber('0.117')).toBe(0.117);
    expect(parseUserNumber('1.125')).toBe(1.125);
    expect(parseUserNumber('1.000')).toBe(1);
  });

  it('bozuk gruplamayı sayı saymaz', () => {
    for (const raw of ['1.23,4', '1.2345,6', '1234.567,8', '1.000.00', '1,234.5', '.123.456']) {
      expect(parseUserNumber(raw)).toBeNull();
    }
  });
});

describe('matchesExpected', () => {
  it('"2.314" iki türlü okunur: beklenen sayı hangisiyse o tutar', () => {
    expect(matchesExpected('2.314', 2314, 0.02)).toBe(true);
    expect(matchesExpected('−2.314', -2314, 0.02)).toBe(true);
    expect(matchesExpected('2.314', 2.314, 0.02)).toBe(true);
    expect(matchesExpected('1.125', 1.125, 0.001)).toBe(true);
    expect(matchesExpected('2.314', 23.14, 0.02)).toBe(false);
  });

  it('başka hiçbir yazım bin katıyla kabul edilmez', () => {
    // Virgül hep ondalıktır; sıfırla başlayan, üçten az ya da çok basamaklı yazımda nokta binlik ayırıcı olamaz.
    for (const raw of ['2,314', '0.314', '02.314', '2.31', '2.3140', '1234.567']) {
      expect(matchesExpected(raw, Number(raw.replace(',', '.')) * 1000, 0.001), raw).toBe(false);
    }
  });

  it('kesin yazımlar ve tolerans parseUserNumber ile aynıdır; sayı olmayan girdide null', () => {
    expect(matchesExpected('2314', 2314, 0.02)).toBe(true);
    expect(matchesExpected('2.314,4', 2314, 0.02)).toBe(true);
    expect(matchesExpected('2 314', 2314, 0.02)).toBe(true);
    expect(matchesExpected('2400', 2314, 0.02)).toBe(false);
    expect(['', 'abc', '1,2,3'].map((raw) => matchesExpected(raw, 1, 0.02))).toEqual([null, null, null]);
  });
});

describe('isWithinTolerance', () => {
  it('bağıl tolerans', () => {
    expect(isWithinTolerance(15.5, 16, 0.05)).toBe(true);
    expect(isWithinTolerance(15, 16, 0.05)).toBe(false);
    expect(isWithinTolerance(-15.5, -16, 0.05)).toBe(true);
  });

  it('beklenen 0 ise mutlak tolerans', () => {
    expect(isWithinTolerance(0.01, 0, 0.05)).toBe(true);
    expect(isWithinTolerance(0.1, 0, 0.05)).toBe(false);
  });
});

describe('tieUnits', () => {
  const NARROW = '\u202f';
  const NBSP = '\u00a0';

  it('değer ile birimi dar bölünemez boşlukla bağlar; ek almış birimi de', () => {
    expect(tieUnits("mutlak basınç 2,3 kPa'dan düşük")).toBe(`mutlak basınç 2,3${NARROW}kPa'dan düşük`);
    expect(tieUnits("hızı 10 m/s'den 20 m/s'ye çıkar")).toBe(`hızı 10${NARROW}m/s'den 20${NARROW}m/s'ye çıkar`);
    expect(tieUnits('hava 200 m/s hızla, 50 cm² kesit, 1,2 kg/m³, 60 Pa, 11 MPa, 3 L/s')).toBe(
      `hava 200${NARROW}m/s hızla, 50${NARROW}cm² kesit, 1,2${NARROW}kg/m³, 60${NARROW}Pa, 11${NARROW}MPa, 3${NARROW}L/s`,
    );
    // Üslü yazımda birim üsse bağlanır; birimin kendi üssünden sonraki sözcük bağlanmaz.
    expect(tieUnits('1,0·10⁻⁴ m²/s, 3,30 × 10⁶ mm⁴')).toBe(`1,0·10⁻⁴${NARROW}m²/s, 3,30 × 10⁶${NARROW}mm⁴`);
    expect(tieUnits('kesit 50 cm² L biçiminde')).toBe(`kesit 50${NARROW}cm² L biçiminde`);
    // Binlik öbekleri de ayrılmaz: "100" satır sonunda, "000 Pa" sonrakinde kalmaz.
    expect(tieUnits('yaklaşık 100 000 Pa, 1 000 000 kez, 50 mm 2026')).toBe(`yaklaşık 100${NARROW}000${NARROW}Pa, 1${NARROW}000${NARROW}000 kez, 50${NARROW}mm 2026`);
    // Hesaplanan değerlerle aynı yazım: `joinValue` da aynı boşluğu koyar.
    expect(tieUnits('39,5 kPa')).toBe(joinValue({ value: '39,5', unit: 'kPa' }));
  });

  it('listedeki her birimin burada bir örneği vardır ve örnek bağlanır', () => {
    // Beklenti listeden türetilmez: listeden düşen birim de, örneği yazılmadan eklenen birim de burada kalır.
    // Yeni birim `src/lib/units.ts`te ve burada aynı sıradaki yerine birer satırdır.
    const examples: Record<string, string> = {
      GPa: '2,2 GPa',
      Hz: '50 Hz',
      J: "12 J'lük",
      K: '268,65 K',
      L: '100 L',
      'L/s': '3 L/s',
      MJ: '3 MJ',
      MPa: '11 MPa',
      MW: '40 MW',
      N: '60 N',
      'N/m³': '9810 N/m³',
      'N·m': '23 N·m',
      Pa: '60 Pa',
      W: '600 W',
      atm: "1 atm'lik",
      bar: '1,013 bar',
      cm: '5 cm',
      'cm²': '50 cm²',
      'cm³': '20 cm³',
      'd/dk': '1500 d/dk',
      dB: "20 dB'lik",
      'dev/dk': '1450 dev/dk',
      dk: "12 dk'dan",
      g: "5 g'lık",
      'g/m²': "80 g/m²'lik",
      kHz: '2 kHz',
      kJ: "1000 kJ'nin",
      'kJ/K': '1,67 kJ/K',
      'kJ/kg': '2676 kJ/kg',
      kN: '19,62 kN',
      'kN/m³': '9,81 kN/m³',
      'kN·m': '8 kN·m',
      kPa: "2,3 kPa'dan",
      kW: "1,3 kW'lık",
      kg: "35 kg'lık",
      'kg/m³': '1,2 kg/m³',
      'kg/s': '2 kg/s',
      km: "8,6 km'de",
      'km/h': '90 km/h',
      'km²': '4 km²',
      'km³': '2 km³',
      litre: "3 litre'lik",
      m: "10 m'de",
      'm/s': "20 m/s'ye",
      'm/s²': '9,81 m/s²',
      mN: '20 mN',
      'mN/m³': '7 mN/m³',
      mm: '760 mm',
      mmHg: '760 mmHg',
      'mm²': '12 mm²',
      'mm³': '8 mm³',
      ms: "0,4 ms'lik",
      'm²': '2 m²',
      'm³': '3 m³',
      nm: '0,143 nm',
      rad: "0,5 rad'dan",
      'rad/s': '18 rad/s',
      s: "3 s'de",
      saat: '24 saat',
      ton: '5,5 ton',
      tur: "2 tur'da",
      '°C': '20 °C',
      'µm': '25 µm',
      'μm': '25 μm',
    };
    expect(UNITS).toEqual(Object.keys(examples));
    expect(UNITS).toEqual([...new Set(UNITS)].sort());
    for (const [unit, text] of Object.entries(examples)) {
      expect(text).toContain(` ${unit}`);
      expect(tieUnits(text), text).toBe(text.replace(' ', NARROW));
      // Uzun yazım önce denenir: "m/s²" içinden yalnızca "m" okunmaz.
      expect(new RegExp(UNIT_PATTERN, 'u').exec(text)?.[0], text).toBe(unit);
      // Ardından harf gelen yazım sözcüktür, bağlanmaz (bileşikte baştaki birim yine tanınır: "5 L/dk").
      if (/^\p{L}+$/u.test(unit)) expect(tieUnits(`5 ${unit}x`), unit).toBe(`5 ${unit}x`);
    }
  });

  it('uzunluk, alan, hacim, kuvvet ve basınç birimlerini de bağlar', () => {
    expect(tieUnits("10 m derinlikte, 10 m'de, 2 m² taban, 3 m³ su, 760 mm cıva, 8,6 km'de")).toBe(
      `10${NARROW}m derinlikte, 10${NARROW}m'de, 2${NARROW}m² taban, 3${NARROW}m³ su, 760${NARROW}mm cıva, 8,6${NARROW}km'de`,
    );
    expect(tieUnits("1 atm'lik, 1,013 bar, 760 mmHg, 19,62 kN, 60 N, 9810 N/m³, 9,81 m/s², 100 L")).toBe(
      `1${NARROW}atm'lik, 1,013${NARROW}bar, 760${NARROW}mmHg, 19,62${NARROW}kN, 60${NARROW}N, 9810${NARROW}N/m³, 9,81${NARROW}m/s², 100${NARROW}L`,
    );
    // Küçük kuvvetler milinewtonla, kâğıdın yüzey kütlesi g/m² ile yazılır (eğri akım çizgileri sayfası).
    expect(tieUnits("levhaya 20 mN, 80 g/m²'lik kâğıt")).toBe(`levhaya 20${NARROW}mN, 80${NARROW}g/m²'lik kâğıt`);
    // Süre milisaniyeyle yazılır (kanat sayfası: firar kenarına varış farkı); "5 metre" gibi "5 msn" de sözcüktür.
    expect(tieUnits('açısal frekansı 18 rad/s, 2 radyan')).toBe(`açısal frekansı 18${NARROW}rad/s, 2 radyan`);
    expect(tieUnits('−5 °C, 34 W/m², 600 W, 3 Watt')).toBe(`−5${NARROW}°C, 34${NARROW}W/m², 600${NARROW}W, 3 Watt`);
    expect(tieUnits("üstteki 11,5 ms önce, 0,4 ms'lik fark, 5 msn")).toBe(`üstteki 11,5${NARROW}ms önce, 0,4${NARROW}ms'lik fark, 5 msn`);
    expect(tieUnits('11,5 ms')).toBe(joinValue({ value: '11,5', unit: 'ms' }));
    // Hacim modülü gibi malzeme sabitleri gigapaskalla yazılır.
    expect(tieUnits('hacim modülü yaklaşık 2,2 GPa')).toBe(`hacim modülü yaklaşık 2,2${NARROW}GPa`);
  });

  it('sıcaklık, enerji ve entropi birimlerini bağlar; yüzde sayının önünde bitişiktir', () => {
    expect(tieUnits("600 K'de, 27 °C, 1000 kJ, 1,67 kJ/K")).toBe(`600${NARROW}K'de, 27${NARROW}°C, 1000${NARROW}kJ, 1,67${NARROW}kJ/K`);
    expect(tieUnits('3 Kasım')).toBe('3 Kasım');
    expect(joinValue({ value: '50', unit: '%' })).toBe('%50');
  });

  it('"ton" birimini bağlar; ek almış sözcüğü bağlamaz', () => {
    // Hesaplanan kütle de "ton" birimiyle yazılır; elle yazılan aynı görünmeli.
    expect(tieUnits('5,5 ton su, 4,2 ton.')).toBe(`5,5${NARROW}ton su, 4,2${NARROW}ton.`);
    expect(tieUnits('3 tonu geçmeyen, 3 tondan az')).toBe('3 tonu geçmeyen, 3 tondan az');
  });

  it('sayıdan önceki tek karşılaştırmayı bağlar, denklemin geri kalanını bölünebilir bırakır', () => {
    expect(tieUnits('Ma ≈ 0,44 uyarısı')).toBe(`Ma${NBSP}≈${NBSP}0,44 uyarısı`);
    expect(tieUnits('(d₂/d₁ = 0,50)')).toBe(`(d₂/d₁${NBSP}=${NBSP}0,50)`);
    expect(tieUnits('gazlarda Ma < 0,3, hızlıysa Ma > 0,3')).toBe(`gazlarda Ma${NBSP}<${NBSP}0,3, hızlıysa Ma${NBSP}>${NBSP}0,3`);
    expect(tieUnits('Δp = ½ρ(v₂² − v₁²)')).toBe('Δp = ½ρ(v₂² − v₁²)');
    expect(tieUnits('A₁/A₂ = {{areaRatio}}')).toBe('A₁/A₂ = {{areaRatio}}');
    // Zincirin yalnızca sayıyla biten halkası bağlanır; öncesinde satır yine bölünebilir.
    expect(tieUnits('A₂ = A₁/4 = 12,5 cm²')).toBe(`A₂ = A₁/4${NBSP}=${NBSP}12,5${NARROW}cm²`);
  });

  it('"en az" ve "en çok" karşılaştırmalarını da bağlar', () => {
    expect(tieUnits('F/W ≥ 6, V ≤ 3 m³')).toBe(`F/W${NBSP}≥${NBSP}6, V${NBSP}≤${NBSP}3${NARROW}m³`);
  });

  it('litreyi de birim olarak bağlar; ekli sözcük biçimine dokunmaz', () => {
    expect(tieUnits("(100 litre, 0,8 litre su, 3 litre'lik)")).toBe(`(100${NARROW}litre, 0,8${NARROW}litre su, 3${NARROW}litre'lik)`);
    expect(tieUnits('2 litreyi')).toBe('2 litreyi');
  });

  it('sayıyı ardından gelen "katı", "katına", "katıyla", "katından", "katıdır" sözcüğüne tam boşlukla bağlar', () => {
    expect(tieUnits('6 katı, 2 katına, 4 katıyla, 3 katından, 1,5 katına, 2 katıdır')).toBe(
      `6${NBSP}katı, 2${NBSP}katına, 4${NBSP}katıyla, 3${NBSP}katından, 1,5${NBSP}katına, 2${NBSP}katıdır`,
    );
    // Başka sözcükler ("kat", "katman", "katsayı") ve sayısız "katına" bağlanmaz.
    expect(tieUnits('4 kat, 2 katman, 3 katsayı, iki katına')).toBe('4 kat, 2 katman, 3 katsayı, iki katına');
  });

  it('birim olmayan sözcüklere ve sayı içermeyen metne dokunmaz', () => {
    expect(tieUnits('3 Pascal, 4 kat, 12 gün')).toBe('3 Pascal, 4 kat, 12 gün');
    expect(tieUnits('3 madde, 5 metre, 2 Newton, 4 bardak, 2 mol')).toBe('3 madde, 5 metre, 2 Newton, 4 bardak, 2 mol');
    expect(tieUnits('Basınç farkı akışkanı hızlandırır.')).toBe('Basınç farkı akışkanı hızlandırır.');
  });

  it('metnin uzunluğunu değiştirmez (şemadaki üst sınırlar aynı kalır)', () => {
    const text = "Ma ≈ 0,44; 2,3 kPa'dan düşük; ρ = 1,2 kg/m³; h ≥ 10 m; 3 ton; 2 litre; 4 katına";
    expect(tieUnits(text)).toHaveLength(text.length);
  });
});

describe('listNumbers', () => {
  it('aynı anda tamamlanan görevlerin numaralarını Türkçe listeler', () => {
    expect(listNumbers([])).toBe('');
    expect(listNumbers([1])).toBe('1');
    expect(listNumbers([1, 2])).toBe('1 ve 2');
    expect(listNumbers([1, 2, 3])).toBe('1, 2 ve 3');
    expect(`✓ Görev ${listNumbers([1, 2])} tamamlandı`).toBe('✓ Görev 1 ve 2 tamamlandı');
  });
});
