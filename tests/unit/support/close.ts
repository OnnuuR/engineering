/**
 * `expect(bulunan).toBeCloseTo(beklenen, basamak)` ile aynı ölçüt, `expect` çağırmadan: büyük ızgara taramaları
 * ihlalleri bir listede toplar (rehber, kural 8.8). NaN ve eksik değer yakın sayılmaz.
 */
export function isClose(found: number | undefined, expected: number, digits: number): boolean {
  if (found === undefined) return false;
  return found === expected || Math.abs(found - expected) < 10 ** -digits / 2;
}
