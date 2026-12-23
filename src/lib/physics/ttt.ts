import { EUTECTOID_T } from './ironcarbon';

/**
 * Ötektoid çelikte (%0,76 C) östenitin dönüşümü (saf işlevler): sabit sıcaklıkta perlit ya da beynit, M_s'nin altında
 * martenzit. Sıcaklık °C, süre s; paylar 0 ile 1 arasındadır.
 *
 * Başlama süresi TEMSİLİDİR: biçimi itici güç (727 °C'ye uzaklık) ile yayınmanın yarışından gelir, sabitleri ders
 * kitaplarındaki ötektoid çelik diyagramına benzesin diye seçilmiştir. Eğri SABİT sıcaklık içindir: parçanın banyoya
 * ve suya inişi bir anda sayılır, inişte süre işlemez.
 */

/** Burun: dönüşümün en çabuk başladığı sıcaklık [°C] ve oradaki başlama süresi [s] */
export const NOSE_T = 550;
const NOSE_TIME = 1;
/** Martenzitin oluşmaya başladığı sıcaklık, M_s [°C] */
export const MARTENSITE_START = 220;
/** Koistinen-Marburger katsayısı [1/°C]: inilen her derecenin, kalan östenitten martenzite çevirdiği pay */
const MARTENSITE_RATE = 0.011;
/** Dönüşüm bu payda "başladı", şu payda "bitti" sayılır. */
const STARTED = 0.01;
const FINISHED = 0.99;
const AVRAMI = 3;
const KELVIN = 273;
/** İtici gücün üssü: burnun üstünde perlit, altında beynit */
const POWER = { perlit: 5, beynit: 4 } as const;

type Product = keyof typeof POWER;
export const productAt = (t: number): Product => (t >= NOSE_T ? 'perlit' : 'beynit');

/** `t` sıcaklığında tutulan östenitin %1'inin dönüşmesi için geçen süre; 727 °C ve üstünde östenit kararlıdır. */
export function startTime(t: number): number {
  if (t >= EUTECTOID_T) return Infinity;
  const power = POWER[productAt(t)];
  const gap = EUTECTOID_T - NOSE_T;
  const nose = NOSE_T + KELVIN;
  // Atomların yavaşlama katsayısı, eğrinin en küçük yeri iki parçada da burunda olsun diye üsten çıkar.
  const slowing = (power * nose ** 2) / gap;
  return NOSE_TIME * (gap / (EUTECTOID_T - t)) ** power * Math.exp(slowing * (1 / (t + KELVIN) - 1 / nose));
}

/** Bitiş süresinin (%99) başlama süresine oranı; sıcaklığa bağlı değildir. */
export const FINISH_RATIO = (Math.log(1 - FINISHED) / Math.log(1 - STARTED)) ** (1 / AVRAMI);

/** Sabit sıcaklıkta `time` süre sonunda dönüşmüş pay. M_s'nin altında yayınmaya vakit yoktur: sıfır sayılır. */
export const transformedAt = (t: number, time: number): number =>
  t < MARTENSITE_START ? 0 : 1 - (1 - STARTED) ** ((time / startTime(t)) ** AVRAMI);

/** `t` sıcaklığına inilince, M_s'ye varan östenitin martenzite dönen payı. Süre yoktur; bekleme değiştirmez. */
export const martensiteAt = (t: number): number =>
  t >= MARTENSITE_START ? 0 : 1 - Math.exp(-MARTENSITE_RATE * (MARTENSITE_START - t));

export interface Treatment {
  /** Banyonun sıcaklığı [°C] */
  temp: number;
  /** Banyoda geçen süre [s] */
  time: number;
  /** Parçanın sonunda indiği sıcaklık [°C]: suya atılmadıysa banyonunki */
  final: number;
}

export interface Structure {
  /** Banyoda oluşan yapı: perlit ya da beynit */
  product: Product;
  transformed: number;
  martensite: number;
  /** Dönüşmeden kalan östenit */
  austenite: number;
}

/** Yalnızca banyodan dönüşmeden çıkan östenit martenzite döner; oluşmuş perlit ve beynit değişmez. */
export function structureAfter({ temp, time, final }: Treatment): Structure {
  const transformed = transformedAt(temp, time);
  const martensite = (1 - transformed) * martensiteAt(final);
  return { product: productAt(temp), transformed, martensite, austenite: 1 - transformed - martensite };
}
