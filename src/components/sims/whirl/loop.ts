/**
 * Dönüşün saf saati. Açı kavisin yönüdür; uçtan bakışta sağdan başlar, saat yönünün tersine artar. Duran karede
 * (dönüş durdurulmuş, hareket azaltılmış ya da kapı kilitli) kavis hep yukarıdadır: iki hız ancak böyle karşılaştırılır.
 */
export const REST_ANGLE = Math.PI / 2;
export const SLOWDOWN = 100;

/** Ekrandaki açısal hız [rad/s]: gerçeğinin yüzde biri */
export const screenOmega = (speed: number): number => (speed * 2 * Math.PI) / 60 / SLOWDOWN;

/** `dt` saniye sonraki açı. Devir değişince açı sıfırlanmaz, mil sıçramaz. */
export const advance = (angle: number, speed: number, dt: number): number => (angle + screenOmega(speed) * dt) % (2 * Math.PI);
