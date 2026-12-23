/**
 * Paralel başlıklı düzlem kafes köprü ve kesim yöntemi. Dört eş göz; çubuklar uçlarından mafsallıdır ve ağırlıksızdır,
 * alt düğümlerden birinde tek bir düşey yük asılıdır. Solda sabit mafsal, sağda kayar mesnet vardır.
 *
 * Çubuk kuvveti, kesimin solunda kalan parçanın dengesinden çıkar: aranmayan iki çubuğun doğruları kesişiyorsa o
 * noktaya göre moment, kesişmiyorsa onlara dik doğrultudaki kuvvet dengesi. İkisinde de tek bilinmeyen kalır.
 *
 * Eksen: x sol mesnetten sağa, y alt başlıktan yukarı [m]. Kuvvetler kN, çubukta çekme artıdır. Denge denklemlerinde
 * yukarı ve saat yönünün tersi artıdır.
 */
export interface Point {
  x: number;
  y: number;
}
export type BarKind = 'top' | 'diagonal' | 'bottom';
export interface Bar {
  kind: BarKind;
  /** Sol ve sağ uçtaki düğüm */
  from: Point;
  to: Point;
}

/** Göz, yükseklik ve açıklık [m]; yük [kN]. Çapraz 1,5-2-2,5 üçgenidir: sin θ = 0,8. */
export const PANEL = 3;
export const HEIGHT = 2;
export const SPAN = 12;
export const LOAD = 24;
export const SIN_THETA = 0.8;
const HALF = PANEL / 2;

/** Soldan i'nci çapraz (1-8): tek numaralılar sağa doğru yükselir, çift numaralılar alçalır. */
export function diagonal(i: number): Bar {
  const [start, end] = i % 2 === 1 ? [0, HEIGHT] : [HEIGHT, 0];
  return { kind: 'diagonal', from: { x: (i - 1) * HALF, y: start }, to: { x: i * HALF, y: end } };
}
const chord = (kind: 'top' | 'bottom', start: number, count: number): Bar[] =>
  Array.from({ length: count }, (_, i) => {
    const [x, y] = [start + i * PANEL, kind === 'top' ? HEIGHT : 0];
    return { kind, from: { x, y }, to: { x: x + PANEL, y } };
  });

/** 15 çubuk: alt başlık, üst başlık, çaprazlar; hepsi soldan sağa. */
export const BARS: readonly Bar[] = [...chord('bottom', 0, 4), ...chord('top', HALF, 3), ...Array.from({ length: 8 }, (_, i) => diagonal(i + 1))];

/** Soldan i'nci çaprazı ortasından kesen düşey kesimin yeri [m], ve x'teki kesimin kestiği çaprazın sırası */
export const cutAt = (i: number): number => (i - 0.5) * HALF;
export const diagonalAt = (x: number): number => Math.min(8, Math.max(1, Math.floor(x / HALF) + 1));

/** Düğüm kesimin solundaki parçada mı? Kesim tam düğümden geçiyorsa onun hemen sağındadır. */
export const onLeft = (node: number, x: number): boolean => node <= x;

/** x'teki düşey kesimin geçtiği çubuklar: üst başlığın olmadığı uç gözlerde iki, öbür yerlerde üç */
export const barsAt = (x: number): Bar[] => BARS.filter(({ from, to }) => onLeft(from.x, x) && !onLeft(to.x, x));

/** Mesnet tepkileri [kN], yukarı artı; `a` yükün sol mesnetten uzaklığıdır [m]. */
export const reactions = (a: number): { left: number; right: number } => ({ left: (LOAD * (SPAN - a)) / SPAN, right: (LOAD * a) / SPAN });

/** Kesimin solundaki parçaya etkiyen dış kuvvetler: sol tepki ve kesimin solunda kaldıysa yük. */
export function leftForces(x: number, a: number): Array<{ x: number; fy: number }> {
  return [{ x: 0, fy: reactions(a).left }, ...(onLeft(a, x) ? [{ x: a, fy: -LOAD }] : [])];
}

/** Sol parçadaki dış kuvvetlerin düşey toplamı [kN], yukarı artı */
export const shearAt = (x: number, a: number): number => leftForces(x, a).reduce((sum, { fy }) => sum + fy, 0);

/** Çubuğun sol uçtan sağ uca birim yönü: çekilen çubuk sol parçayı bu yönde, kesimden dışarı çeker. */
export function directionOf({ from, to }: Bar): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

/** İki çubuğun doğrularının kesiştiği nokta; paralelseler `null` */
function meetingOf(first: Bar, second: Bar): Point | null {
  const [u, v] = [directionOf(first), directionOf(second)];
  const cross = u.x * v.y - u.y * v.x;
  if (Math.abs(cross) < 1e-9) return null;
  const s = ((second.from.x - first.from.x) * v.y - (second.from.y - first.from.y) * v.x) / cross;
  return { x: first.from.x + s * u.x, y: first.from.y + s * u.y };
}

export interface Found {
  bar: Bar;
  /** Çekme artı [kN] */
  force: number;
  /** Moment noktası: aranmayan iki çubuğun kesiştiği yer; paralelseler yoktur */
  pin: Point | null;
  /** Sol parçadaki dış kuvvetlerin moment noktasına göre momenti [kN·m]; saat yönünde artı, çünkü sol tepki öyle döndürür */
  moment: number | null;
}

/** x'teki kesimde aranan çubuğun kuvveti: sol parçanın, içinde yalnızca o bilinmeyenin kaldığı denge denkleminden. */
export function findForce(x: number, a: number, kind: BarKind): Found {
  const cut = barsAt(x);
  const bar = cut.find((entry) => entry.kind === kind);
  const [first, second] = cut.filter((entry) => entry !== bar);
  if (!bar || !first) throw new RangeError(`truss: ${x} m'deki kesim "${kind}" çubuğunu kesmiyor`);
  const u = directionOf(bar);
  const pin = second ? meetingOf(first, second) : null;
  if (pin) {
    const external = leftForces(x, a).reduce((sum, force) => sum + (force.x - pin.x) * force.fy, 0);
    /** Birim çekmenin moment noktasına göre momenti */
    const arm = (bar.from.x - pin.x) * u.y - (bar.from.y - pin.y) * u.x;
    return { bar, pin, force: -external / arm, moment: -external };
  }
  const along = directionOf(first);
  const normal = { x: -along.y, y: along.x };
  return { bar, pin: null, force: (-shearAt(x, a) * normal.y) / (u.x * normal.x + u.y * normal.y), moment: null };
}

/** Bir türdeki bütün çubukların kuvvetleri, soldan sağa: her çubuk kendi kesiminden. */
export function forcesOf(kind: BarKind, a: number): Array<{ bar: Bar; force: number }> {
  return BARS.filter((bar) => bar.kind === kind).map((bar) => {
    // Çubuğu, üst başlığın da kesildiği bir yerden kes; uç çaprazlarda yalnızca ortası vardır.
    const x = kind === 'diagonal' ? (bar.from.x + bar.to.x) / 2 : bar.from.x + (kind === 'bottom' && bar.from.x === 0 ? 0.75 * PANEL : PANEL / 4);
    return { bar, force: findForce(x, a, kind).force };
  });
}
