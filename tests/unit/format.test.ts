import { describe, expect, it } from 'vitest';
import { formatNumber, formatPressure, isWithinTolerance, joinValue, parseUserNumber } from '@/lib/format';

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

  it('eksi sıfır yazmaz, sonlu olmayanı tire ile gösterir', () => {
    expect(formatNumber(-0.001, 2)).toBe('0,00');
    expect(formatNumber(Number.NaN)).toBe('—');
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—');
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
