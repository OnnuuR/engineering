/**
 * Çok katmanlı düz duvarda SÜREKLİ, TEK BOYUTLU ısı geçişi; birim alan (1 m²) için.
 * İletim direnci L/k, yüzey filminin (taşınım) direnci 1/h; dirençler seridir, akı her katmanda aynıdır:
 * q = (T_iç − T_dış)/ΣR. Işınım film katsayısının içindedir; ısıl köprü ve temas direnci modelin dışındadır.
 */
export interface Resistance {
  id: string;
  /** Birim alanın direnci [m²·K/W] */
  r: number;
}

/** İletim: kalınlık [m], ısı iletim katsayısı [W/(m·K)] */
export function conduction(thickness: number, k: number): number {
  if (!(thickness >= 0) || !(k > 0)) throw new RangeError(`thermalwall: L ≥ 0 ve k > 0 olmalı (gelen: ${thickness}, ${k})`);
  return thickness / k;
}

/** Yüzey filmi: ısı taşınım katsayısı [W/(m²·K)] */
export function convection(h: number): number {
  if (!(h > 0)) throw new RangeError(`thermalwall: h > 0 olmalı (gelen: ${h})`);
  return 1 / h;
}

export interface Chain {
  /** Toplam direnç [m²·K/W] */
  total: number;
  /** Isı akısı [W/m²]; içeriden dışarıya artı */
  flux: number;
  /** Dirençlerin uçlarındaki sıcaklıklar [°C]: ilki iç hava, sonuncusu dış hava */
  temperatures: number[];
}

/** Seri zincir: arayüz sıcaklıkları içeriden dışarıya sırayla T − q·R ile bulunur. */
export function solveChain(inside: number, outside: number, parts: readonly Resistance[]): Chain {
  const total = parts.reduce((sum, { r }) => sum + r, 0);
  if (!(total > 0) || !Number.isFinite(inside) || !Number.isFinite(outside)) throw new RangeError('thermalwall: ΣR > 0 ve sonlu sıcaklık gerekir');
  const flux = (inside - outside) / total;
  const temperatures = [inside];
  for (const { r } of parts) temperatures.push(temperatures.at(-1)! - flux * r);
  return { total, flux, temperatures };
}
