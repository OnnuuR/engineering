/**
 * İki ucundan basit mesnetli yatay kirişin iç kuvvetleri: x'teki kesitte kesme kuvveti V ve eğilme momenti M.
 * Yükler düşey ve aşağıdır: `at` yerinde tekil yük, kirişin bütün boyunca düzgün yayılı yük. Statikçe belirlidir.
 *
 * İşaret (iç kuvvet kuralı): V, kesimin sol parçasının yüzünde aşağı doğruysa artıdır; M, kirişin altını çekiyorsa
 * artıdır. Denge denklemlerinde yine yukarı ve saat yönünün tersi artıdır.
 */
export interface Beam {
  /** Boy [m]; A sol uçta (sabit mafsal), B sağ uçta (kayar mesnet) */
  length: number;
  /** Tekil yük [kN]; yoksa 0 */
  point: number;
  /** Tekil yükün A'dan uzaklığı [m] */
  at: number;
  /** Yayılı yük [kN/m]; yoksa 0 */
  spread: number;
}

/** Kaydırıcı değeri ile yükün yeri bu kadar yakınsa kesim yükün tam altındadır [m]. */
const TOUCH = 1e-9;

/** Mesnet tepkileri [kN], yukarı artı */
export function reactions({ length, point, at, spread }: Beam): { left: number; right: number } {
  return {
    left: (point * (length - at)) / length + (spread * length) / 2,
    right: (point * at) / length + (spread * length) / 2,
  };
}

/** x'in hemen solundaki ve hemen sağındaki kesme kuvveti [kN]; yalnızca tekil yükün altında birbirinden ayrılırlar. */
export function shear(beam: Beam, x: number): { before: number; after: number } {
  const free = reactions(beam).left - beam.spread * x;
  return {
    before: x > beam.at + TOUCH ? free - beam.point : free,
    after: x > beam.at - TOUCH ? free - beam.point : free,
  };
}

/** Eğilme momenti [kN·m]: sol parçaya etkiyen kuvvetlerin kesite göre momentinden */
export function moment(beam: Beam, x: number): number {
  return reactions(beam).left * x - (beam.spread * x ** 2) / 2 - beam.point * Math.max(0, x - beam.at);
}

/** V diyagramının bir parçası: V doğrusaldır, işaret değiştirmez ve sıçramaz. */
interface Piece {
  from: number;
  to: number;
  /** Parçanın iki ucundaki kesme kuvveti [kN] */
  start: number;
  end: number;
}

/** V'nin sol mesnetten x'e kadarki parçaları: tekil yükün altında ve sıfırı kestiği yerde bölünür. */
export function pieces(beam: Beam, x: number): Piece[] {
  const stops = [0, ...(beam.point > 0 && beam.at < x - TOUCH ? [beam.at] : []), x];
  return stops.slice(1).flatMap((to, i) => {
    const from = stops[i]!;
    if (to - from < TOUCH) return [];
    const [start, end] = [shear(beam, from).after, shear(beam, to).before];
    if (!(start > TOUCH && end < -TOUCH)) return [{ from, to, start, end }];
    const zero = from + ((to - from) * start) / (start - end);
    return [{ from, to: zero, start, end: 0 }, { from: zero, to, start: 0, end }];
  });
}

/** V'nin altında sol mesnetten x'e kadar biriken alan [kN·m]; sıfırın altındaki alan eksidir. M'den ayrı hesaplanır. */
export function areaUnder(beam: Beam, x: number): number {
  return pieces(beam, x).reduce((sum, { from, to, start, end }) => sum + ((start + end) / 2) * (to - from), 0);
}

/** V'nin artıdan eksiye geçtiği kesit [m] ve oradaki moment [kN·m] */
export function peak(beam: Beam): { x: number; moment: number } {
  const rising = pieces(beam, beam.length).filter(({ start, end }) => start + end > 0);
  const x = rising.at(-1)?.to ?? 0;
  return { x, moment: moment(beam, x) };
}
