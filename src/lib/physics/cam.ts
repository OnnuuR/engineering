/**
 * Kam ve sivri uçlu izleyici (saf). İzleyicinin ekseni kamın merkezinden geçer, kam sabit hızla döner. Uzunluklar
 * metre, kam açıları derece, açısal hız rad/s'dir.
 *
 * Kam, çevresine sarılmış yol eğrisidir: r(θ) = r_b + s(θ). Kam dönerken v = ω·ds/dθ, a = ω²·d²s/dθ². Yol eğrisinin
 * köşesinde hız bir anda değişir; ivme o açıda sınırsızdır (`Infinity`, hız değişiminin işaretiyle).
 */
export const LAWS = ['constant', 'harmonic', 'cycloidal'] as const;
/** Hareket yasası: yolun, yükselme açısı boyunca sıfırdan kalkışa nasıl vardığı */
export type Law = (typeof LAWS)[number];

/** İzleyicinin yolu, hızı ve ivmesi */
export interface Motion {
  s: number;
  v: number;
  a: number;
}

/** Yükselmenin `x` payında (0-1) yolun kalkışa oranı ve x'e göre iki türevi */
const RISE: Readonly<Record<Law, (x: number) => Motion>> = {
  constant: (x) => ({ s: x, v: 1, a: 0 }),
  harmonic: (x) => ({
    s: (1 - Math.cos(Math.PI * x)) / 2,
    v: (Math.PI / 2) * Math.sin(Math.PI * x),
    a: (Math.PI ** 2 / 2) * Math.cos(Math.PI * x),
  }),
  cycloidal: (x) => ({
    s: x - Math.sin(2 * Math.PI * x) / (2 * Math.PI),
    v: 1 - Math.cos(2 * Math.PI * x),
    a: 2 * Math.PI * Math.sin(2 * Math.PI * x),
  }),
};

/** İki türevin en büyükleri. Sabit hızda ivme yükselme boyunca sıfırdır, iki uçta sınırsız. */
const PEAK: Readonly<Record<Law, Pick<Motion, 'v' | 'a'>>> = {
  constant: { v: 1, a: Infinity },
  harmonic: { v: Math.PI / 2, a: Math.PI ** 2 / 2 },
  cycloidal: { v: 2, a: 2 * Math.PI },
};

/** Turun bir bölümü: kam `start`tan `end`e dönerken yol, kalkışın `from` payından `to` payına gider. */
interface Phase {
  start: number;
  end: number;
  from: 0 | 1;
  to: 0 | 1;
}
/** Altta bekle, çık, üstte bekle, in, altta bekle */
export const PHASES: readonly Phase[] = [
  { start: 0, end: 30, from: 0, to: 0 },
  { start: 30, end: 120, from: 0, to: 1 },
  { start: 120, end: 180, from: 1, to: 1 },
  { start: 180, end: 270, from: 1, to: 0 },
  { start: 270, end: 360, from: 0, to: 0 },
];
/** Yükselme açısı β [rad]; iniş de bu kadar sürer. */
const RISE_ANGLE = Math.PI / 2;

/** Çözülen hareket: yasa, kalkış h [m] ve kamın açısal hızı ω [rad/s] */
export interface Drive {
  law: Law;
  lift: number;
  omega: number;
}

/** Bölümün kendi eğrisi: iki ucunda da o bölümün değerini verir (tek yanlı). İniş, çıkışın aynasıdır. */
export function motionIn(phase: Phase, { law, lift, omega }: Drive, angle: number): Motion {
  const way = phase.to - phase.from;
  if (way === 0) return { s: lift * phase.from, v: 0, a: 0 };
  const rate = omega / RISE_ANGLE;
  const { s, v, a } = RISE[law]((angle - phase.start) / (phase.end - phase.start));
  return { s: lift * (phase.from + way * s), v: lift * rate * way * v, a: lift * rate ** 2 * way * a };
}

/** Bölüm sınırında bir anda değişen hareket: öncesi ve sonrası */
export interface Jump {
  angle: number;
  /** `spike`: hız sıçrar, ivme sınırsız bir iğnedir. `step`: yalnızca ivme sıçrar. */
  kind: 'spike' | 'step';
  from: Motion;
  to: Motion;
}

/** Sinüsün sıfırdaki kayan nokta artığı sıçrama sayılmaz. */
const EPSILON = 1e-9;

export function jumpsOf(drive: Drive): Jump[] {
  const rate = drive.omega / RISE_ANGLE;
  return PHASES.slice(1).flatMap((phase, i): Jump[] => {
    const [from, to] = [motionIn(PHASES[i]!, drive, phase.start), motionIn(phase, drive, phase.start)];
    if (Math.abs(to.v - from.v) > EPSILON * drive.lift * rate) return [{ angle: phase.start, kind: 'spike', from, to }];
    if (Math.abs(to.a - from.a) > EPSILON * drive.lift * rate ** 2) return [{ angle: phase.start, kind: 'step', from, to }];
    return [];
  });
}

/** Kam açısındaki hareket. Sıçrama açısında sıçramanın sonrası; iğnede ivme sınırsızdır. */
export function motionAt(drive: Drive, angle: number): Motion {
  const turn = ((angle % 360) + 360) % 360;
  const motion = motionIn(PHASES.findLast(({ start }) => start <= turn)!, drive, turn);
  const spike = jumpsOf(drive).find((jump) => jump.kind === 'spike' && jump.angle === turn);
  return spike ? { ...motion, a: Math.sign(spike.to.v - spike.from.v) * Infinity } : motion;
}

/** Turun en büyük hızı ve ivmesi (büyüklük); iğnesi olan yasada ivmenin tepesi yoktur. */
export function peakOf({ law, lift, omega }: Drive): Pick<Motion, 'v' | 'a'> {
  const rate = omega / RISE_ANGLE;
  return { v: lift * rate * PEAK[law].v, a: lift * rate ** 2 * PEAK[law].a };
}

/** İvmenin bir turdaki en büyük sıçraması: iğnede sınırsız, hiç sıçramıyorsa sıfır */
export const largestStep = (drive: Drive): number =>
  Math.max(0, ...jumpsOf(drive).map(({ kind, from, to }) => (kind === 'spike' ? Infinity : Math.abs(to.a - from.a))));
