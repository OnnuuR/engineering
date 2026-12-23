/**
 * Demir-sementit diyagramının çelik bölgesi (saf işlevler). Karbon ağırlıkça yüzde, sıcaklık °C'dir.
 *
 * Sabit noktalar ders kitaplarında yaygın değerlerdir; sınırlar bu noktalar arasında DOĞRU parçasıdır. Yalnızca
 * denge (yavaş soğuma) anlatılır. 727 °C'de üç faz birlikte bulunur ve paylar belirsizdir: model o sıcaklığı
 * "hemen üstü" sayar; simülasyonun kaydırıcısı ona hiç uğramaz.
 */
export const EUTECTOID_T = 727;
export const EUTECTOID_C = 0.76;
/** Ferritin çözebildiği en çok karbon (727 °C'de) */
export const FERRITE_MAX = 0.022;
/** Östenitin çözebildiği en çok karbon ve sıcaklığı: çelik bölgesinin sağ sınırı */
export const AUSTENITE_MAX = 2.14;
export const AUSTENITE_MAX_T = 1147;
/** Sementitin (Fe3C) karbonu */
export const CEMENTITE_C = 6.7;
/** Saf demirde ferritin östenite döndüğü sıcaklık */
export const IRON_T = 912;
export const ROOM_T = 20;

export type Phase = 'ferrit' | 'östenit' | 'sementit';
export interface Alloy {
  /** Karbon [ağırlıkça %] */
  c: number;
  /** Sıcaklık [°C] */
  t: number;
}

/** Doğru parçası üstünde ara değer */
const along = (t: number, [t1, c1]: readonly [number, number], [t2, c2]: readonly [number, number]): number =>
  c1 + ((c2 - c1) * (t - t1)) / (t2 - t1);

/** Ferritin karbon sınırı: 727 °C'de en büyük, 912 °C'de ve oda sıcaklığında sıfır */
export const ferriteLimit = (t: number): number =>
  t >= EUTECTOID_T ? along(t, [EUTECTOID_T, FERRITE_MAX], [IRON_T, 0]) : along(t, [ROOM_T, 0], [EUTECTOID_T, FERRITE_MAX]);
/** A3: ferritle dengedeki östenitin karbonu (727-912 °C) */
export const a3 = (t: number): number => along(t, [EUTECTOID_T, EUTECTOID_C], [IRON_T, 0]);
/** Acm: sementitle dengedeki östenitin karbonu (727-1147 °C) */
export const acm = (t: number): number => along(t, [EUTECTOID_T, EUTECTOID_C], [AUSTENITE_MAX_T, AUSTENITE_MAX]);

export interface End {
  phase: Phase;
  /** Fazın karbonu [ağırlıkça %] */
  c: number;
}

/** Kararlı fazlar, karbonu az olandan çok olana: tek fazlı bölgede bir, iki fazlı bölgede iki öğe (bağ çizgisinin uçları). */
export function phasesAt({ c, t }: Alloy): readonly [End] | readonly [End, End] {
  if (!(c >= 0 && c <= AUSTENITE_MAX) || !(t >= ROOM_T && t <= AUSTENITE_MAX_T)) throw new RangeError(`ironcarbon: %${c} C, ${t} °C modelin dışında`);
  const ferrite: End = { phase: 'ferrit', c: Math.max(0, ferriteLimit(t)) };
  const cementite: End = { phase: 'sementit', c: CEMENTITE_C };
  if (t < IRON_T && c <= ferrite.c) return [{ phase: 'ferrit', c }];
  if (t < EUTECTOID_T) return [ferrite, cementite];
  if (t < IRON_T && c < a3(t)) return [ferrite, { phase: 'östenit', c: a3(t) }];
  if (c <= acm(t)) return [{ phase: 'östenit', c }];
  return [{ phase: 'östenit', c: acm(t) }, cementite];
}

/** Kaldıraç kuralı: soldaki fazın payı, SAĞ kolun bütün çizgiye oranıdır. */
export const lever = (left: number, c: number, right: number): number => (right - c) / (right - left);

export type Shares = Record<Phase, number>;
export function sharesAt(alloy: Alloy): Shares {
  const shares: Shares = { ferrit: 0, östenit: 0, sementit: 0 };
  const [left, right] = phasesAt(alloy);
  shares[left.phase] = right ? lever(left.c, alloy.c, right.c) : 1;
  if (right) shares[right.phase] = 1 - shares[left.phase];
  return shares;
}

/**
 * Perlitin payı: 727 °C'ye inildiğinde kalan östenitin payı; altında artık değişmez. Ferritin 727 °C'de tek başına
 * çözebildiği karbonda (%0,022 ve altı) östenit kalmaz.
 */
export function pearliteAt({ c, t }: Alloy): number {
  if (t >= EUTECTOID_T || c <= FERRITE_MAX) return 0;
  return c <= EUTECTOID_C ? 1 - lever(FERRITE_MAX, c, EUTECTOID_C) : lever(EUTECTOID_C, c, CEMENTITE_C);
}

/** Perlitin içindeki sementitin payı: katmanların kalınlık oranı */
export const CEMENTITE_IN_PEARLITE = 1 - lever(FERRITE_MAX, EUTECTOID_C, CEMENTITE_C);

/**
 * Mikroyapı: her tanenin çekirdeği (östenit ya da ondan oluşan perlit) ve onu saran, daha önce ayrılmış faz.
 * `core` çekirdeğin payıdır.
 */
export interface Structure {
  shell: 'ferrit' | 'sementit';
  core: number;
  coreKind: 'östenit' | 'perlit';
}
export function structureAt(alloy: Alloy): Structure {
  const shell = alloy.c > EUTECTOID_C ? 'sementit' : 'ferrit';
  if (alloy.t < EUTECTOID_T) return { shell, core: pearliteAt(alloy), coreKind: 'perlit' };
  return { shell, core: sharesAt(alloy).östenit, coreKind: 'östenit' };
}
