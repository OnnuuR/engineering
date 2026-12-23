import { PERIOD, STROKE, speedAt, type Flywheel } from '@/lib/physics/flywheel';
import { FLYWHEEL_RANGES, wheelOf, type FlywheelParams } from '@/lib/sim/flywheel.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: volanlı pres, volanın enerjisini gösteren depo ve bir dönemin güç grafiği. Telefonda depo
 * üstte, öbür ikisi altta; genişte üçü yan yana ve deponun tabanı grafiğinkiyle aynı yüksekliktedir.
 *
 * Bütün ölçekler sabittir. Deponun eni atalet momentiyle, suyun derinliği hızın karesiyle orantılıdır; suyun alanı bu
 * yüzden volandaki enerjidir. Grafikte alan güç × süre, yani yine enerjidir.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Yazı boyu [px] */
  font: number;
  /** Pres resminin sol üst köşesi ve büyütmesi; resim `PRESS` biriminde çizilir */
  press: { x: number; y: number; scale: number };
  /** Deponun sol duvarı ve tabanı; bir kg·m²'nin eni; 300 d/dk'nın derinliği; hız yazılarının sağ kenarı [px] */
  tank: { x: number; base: number; perInertia: number; full: number; right: number };
  /** Güç grafiği: t = 0, t = 1 s, güç = 0 ve bir kW'ın boyu [px] */
  strip: { x: number; right: number; base: number; perKw: number };
}

const { inertia: INERTIA, speed: SPEED, work: WORK } = FLYWHEEL_RANGES;
/** Hız ekseninin çentikleri [d/dk]; sonuncusu deponun üst sınırıdır. */
export const SPEED_TICKS = [100, 200, SPEED.max] as const;
/** Grafiğin üst sınırı [kW]: en ağır vuruşun gücü */
const MAX_KW = WORK.max / STROKE;

/** Pres resminin kutusu [birim] */
const PRESS = { width: 88, height: 152 } as const;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = width < 640 ? 12 : 13;
  // En uzun yazı "kova 1,80 kJ"dür; sütun ona geniş harf aralığında da yeter.
  const column = Math.ceil(font * 9.4);
  if (compact) {
    const scale = Math.min(1, (width * 0.27) / PRESS.width);
    const base = height - 192;
    const x = 40;
    const right = width - 4;
    const stripBase = height - 20;
    return {
      width,
      height,
      compact,
      font,
      press: { x: 4, y: height - 6 - PRESS.height * scale, scale },
      tank: { x, base, perInertia: (right - column - x) / INERTIA.max, full: base - 40, right },
      strip: { x: 4 + PRESS.width * scale + 16, right: width - 10, base: stripBase, perKw: (stripBase - (height - 146)) / MAX_KW },
    };
  }
  const base = height - 40;
  // Dar sahnede depoya yer kalsın diye pres genişlikten hızlı küçülür.
  const scale = Math.min((width * 0.317 - 99) / PRESS.width, (base - 24) / PRESS.height);
  const x = 14 + PRESS.width * scale + 42;
  const stripRight = width - 14;
  const stripX = stripRight - (width * 0.208 + 30);
  const right = stripX - 16;
  return {
    width,
    height,
    compact,
    font,
    press: { x: 14, y: base - PRESS.height * scale, scale },
    tank: { x, base, perInertia: (right - column - x) / INERTIA.max, full: base - 46, right },
    strip: { x: stripX, right: stripRight, base, perKw: (base - 54) / MAX_KW },
  };
}

/** Hızın depodaki yüksekliği [px, tuvalde yukarıdan]: derinlik hızın karesiyle orantılıdır. */
export const levelY = ({ tank }: Layout, rpm: number): number => tank.base - tank.full * (rpm / SPEED.max) ** 2;
export const tankWidth = ({ tank }: Layout, inertia: number): number => tank.perInertia * inertia;
/** Musluğun ağzı sol duvardan bu kadar içeridedir: en küçük volanın dar deposuna da akar. */
export const tapReach = (l: Layout): number => Math.min(18, tankWidth(l, INERTIA.min) / 2);
export const timeX = ({ strip }: Layout, time: number): number => strip.x + ((strip.right - strip.x) * time) / PERIOD;
export const powerY = ({ strip }: Layout, kw: number): number => strip.base - kw * strip.perKw;

/** Hareket gerçeğinden bu kadar kat yavaş oynar: 0,1 s'lik vuruş gözle izlenir, volanın kolları seçilir. */
export const SLOW_MOTION = 4;

export interface Moment {
  /** Vuruşun başından beri geçen süre [s], 0..`PERIOD` */
  time: number;
  /** Volanın dönme açısı [rad], saat yönünün tersine artı */
  angle: number;
}

/** Hareket azaltılmışken: vuruş yeni bitti, seviye en alttadır. */
export const STILL: Moment = { time: STROKE, angle: Math.PI / 2 };
/** Kapı kilitliyken: vuruş başlamak üzere */
export const READY: Moment = { time: 0, angle: Math.PI / 2 };

/** Ekranda `dt` saniye sonraki an: volan modeldeki hızıyla döner, dönem baştan başlar. */
export function advance(wheel: Flywheel, { time, angle }: Moment, dt: number): Moment {
  const step = dt / SLOW_MOTION;
  return { time: (time + step) % PERIOD, angle: (angle + speedAt(wheel, time) * step) % (2 * Math.PI) };
}

/** Volanın o andaki hızı [d/dk]; dönemin sonunda vuruştan önceki hıza döner. */
export const rpmAt = (params: FlywheelParams, time: number): number => (speedAt(wheelOf(params), time) * 30) / Math.PI;

const PUNCHED = 1.3;
/** Koçun yukarı vardığı ve yeniden inmeye başladığı an [s]; boşta gidiş geliş yalnızca resimdir. */
const [RAISED, LOWERING] = [0.35, 0.7];
/** Presin koçu: 0 yukarıda, 1 parçaya değer, `PUNCHED` parçayı delmiş. Yalnızca vuruş sürerken iş yapar. */
export function ramAt(time: number): number {
  const ease = (t: number) => t * t * (3 - 2 * t);
  if (time <= STROKE) return 1 + ((PUNCHED - 1) * time) / STROKE;
  if (time < RAISED) return PUNCHED * (1 - ease((time - STROKE) / (RAISED - STROKE)));
  return time < LOWERING ? 0 : ease((time - LOWERING) / (PERIOD - LOWERING));
}
