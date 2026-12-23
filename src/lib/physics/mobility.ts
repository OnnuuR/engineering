import { poseFor, type Linkage, type Point } from './fourbar';

/**
 * Düzlemsel çubuk zinciri: gövdeyle birlikte kapalı bir halka ve isteğe bağlı bir ara çubuk. İki ayrı şey hesaplanır:
 * Grübler sayımı (yalnızca uzuv ve mafsal sayısı) ve zincirin gerçekten çizdiği iz (boylar ve konumlar). Uzunluklar
 * cm, açılar x ekseninden saat yönünün tersine radyandır. Giriş mafsalı (0, 0), çıkış mafsalı (7, 0) noktasındadır.
 *
 * Kalem biyelin ortasındadır. İzi zincirin serbestliğini gösterir: nokta (kilitli), çizgi (tek motor), leke (iki motor).
 */
export interface Chain {
  /** Halkadaki çubuk sayısı, gövde dahil */
  ring: number;
  /** Gövdeye mafsallı iki çubuğu birbirine bağlayan ara çubuk takılı mı? */
  brace: boolean;
  /** Dört çubuklu halkanın karşılıklı çubukları eşit ve paralel mi? */
  parallel: boolean;
}

export interface Count {
  links: number;
  joints: number;
  /** Hareketli uzuvların getirdiği hareket: 3(n − 1) */
  brought: number;
  /** Mafsalların aldığı hareket: 2j */
  taken: number;
  /** F = 3(n − 1) − 2j */
  mobility: number;
}

/** Halkada çubuk kadar mafsal vardır; ara çubuk bir uzuv ve iki mafsal ekler. */
export function countOf({ ring, brace }: Chain): Count {
  const links = ring + (brace ? 1 : 0);
  const joints = ring + (brace ? 2 : 0);
  const [brought, taken] = [3 * (links - 1), 2 * joints];
  return { links, joints, brought, taken, mobility: brought - taken };
}

/**
 * Zincirin gerçek serbestliği. Genel boylarda sayımın verdiğidir (eksi sayımda 0); eşit ve paralel kollarda ara çubuk
 * yeni bir kısıt getirmez, mekanizma ikisinde de tek hareketlidir. Birim testi bunu kısıtların türevinden bulur.
 */
export const actualMobility = (chain: Chain): number => (chain.parallel ? 1 : Math.max(0, countOf(chain).mobility));

/** Boylar: ilk dördü Dört Çubuk sayfasındaki zincirdir (3, 6, 5, 7 cm). */
export const LENGTHS = { input: 3, coupler: 6, output: 5, ground: 7, fifth: 3, brace: 6.4 } as const;
const FOUR: Linkage = { a: LENGTHS.input, b: LENGTHS.coupler, c: LENGTHS.output, d: LENGTHS.ground };
/** Ara çubuğun mafsalları: girişte ve öbür kolda, gövde mafsalından uzaklıkları */
const HOLES = { input: 1, output: 4, parallel: 1.5 } as const;
/** Ara çubuk iki kolla birlikte kendi dört çubuğunu kurar. */
const BRACED: Linkage = { a: HOLES.input, b: LENGTHS.brace, c: HOLES.output, d: LENGTHS.ground };

const O: Point = [0, 0];
const D: Point = [LENGTHS.ground, 0];
const DEGREE = Math.PI / 180;
const TURN = 2 * Math.PI;

const polar = (radius: number, angle: number): Point => [radius * Math.cos(angle), radius * Math.sin(angle)];
const between = (from: Point, to: Point, share: number): Point => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
const distance = (p: Point, q: Point): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** `from`dan `to` yönünde, verilen uzaklıktaki nokta */
const toward = (from: Point, to: Point, length: number): Point => between(from, to, length / distance(from, to));

/** P'ye r, Q'ya s uzaklıktaki nokta; P'den Q'ya bakınca solda kalanı. */
function meet(p: Point, r: number, q: Point, s: number): Point {
  const e = distance(p, q);
  const along = (r * r - s * s + e * e) / (2 * e);
  const off = Math.sqrt(Math.max(0, r * r - along * along));
  const [dx, dy] = [(q[0] - p[0]) / e, (q[1] - p[1]) / e];
  return [p[0] + along * dx - off * dy, p[1] + along * dy + off * dx];
}

/** 6,4 cm'lik ara çubuğun dört çubuğa oturduğu giriş açısı: iki deliğin arası orada tam o kadardır (öbür yeri 350°'dir). */
export const LOCK_ANGLE = ((): number => {
  const gap = (theta: number): number => {
    const { A, B } = poseFor(FOUR, theta, 1);
    return distance(toward(O, A, HOLES.input), toward(D, B, HOLES.output)) - LENGTHS.brace;
  };
  let [low, high] = [80 * DEGREE, 120 * DEGREE];
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (gap(low) * gap(middle) <= 0) high = middle;
    else low = middle;
  }
  return (low + high) / 2;
})();

/**
 * İki motorlu beşlide girişin (θ) ve biyelin (ψ) açıları: birbirinden bağımsız iki salınım. Örnek bir harekettir;
 * beşinci çubuk ile çıkış hiçbir anda düz dizilmez, bu yüzden zincir sıçramadan bölgenin iki yarısını da gezer.
 */
function twoMotors(phase: number): { theta: number; psi: number } {
  const theta = (138 + 28 * Math.sin(0.618 * phase + 3)) * Math.cos(phase);
  const psi = 8 + 58 * Math.sin(phase - 30 * DEGREE);
  return { theta: theta * DEGREE, psi: psi * DEGREE };
}

export interface Pose {
  /** Halkanın mafsalları, giriş mafsalından çıkış mafsalına. Ardışık iki mafsal bir çubuktur; gövde sonuncuyu ilkine bağlar. */
  ring: readonly Point[];
  /** Ara çubuğun iki ucu */
  brace: readonly [Point, Point] | null;
  pen: Point;
}

function ringAt({ ring, brace, parallel }: Chain, phase: number): Point[] {
  if (parallel) {
    const A = polar(LENGTHS.input, phase);
    return [O, A, [A[0] + LENGTHS.ground, A[1]], D];
  }
  if (ring === 3) return [O, meet(O, LENGTHS.input, D, LENGTHS.coupler), D];
  if (ring === 4) {
    const { A, B } = poseFor(FOUR, brace ? LOCK_ANGLE : phase, 1);
    return [O, A, B, D];
  }
  if (ring !== 5) throw new RangeError(`mobility: ${ring} çubuklu halkanın çizimi yok`);
  if (brace) {
    const A = polar(LENGTHS.input, phase);
    const C = toward(D, poseFor(BRACED, phase, 1).B, LENGTHS.output);
    return [O, A, meet(A, LENGTHS.coupler, C, LENGTHS.fifth), C, D];
  }
  const { theta, psi } = twoMotors(phase);
  const A = polar(LENGTHS.input, theta);
  const [bx, by] = polar(LENGTHS.coupler, psi);
  const B: Point = [A[0] + bx, A[1] + by];
  return [O, A, B, meet(B, LENGTHS.fifth, D, LENGTHS.output), D];
}

/** Bir andaki konum. Kilitli zincir her `phase`te aynı yerdedir; tek motorluda `phase` girişin açısıdır. */
export function poseAt(chain: Chain, phase: number): Pose {
  const ring = ringAt(chain, phase);
  const [input, coupler, last] = [ring[1]!, ring[2]!, ring.at(-2)!];
  const holes = chain.parallel ? [HOLES.parallel, HOLES.parallel] : [HOLES.input, HOLES.output];
  return {
    ring,
    brace: chain.brace ? [toward(O, input, holes[0]!), toward(D, last, holes[1]!)] : null,
    pen: between(input, coupler, 0.5),
  };
}

/** Durağan karenin yeri: tek motorlu zincirler ara çubuğun oturduğu açıda durur; çubuk takılıp çıkınca kare yerinde kalır. */
export const restPhase = ({ ring, brace, parallel }: Chain): number => (ring === 5 && !brace && !parallel ? 0.7 : LOCK_ANGLE);

export type Trace =
  | { kind: 'point'; at: Point }
  | { kind: 'line'; points: readonly Point[]; length: number }
  /** Çevre çizgileri: bölge solda kalır, delikler ters yönde döner */
  | { kind: 'area'; loops: readonly (readonly Point[])[]; area: number };

/** Beşli halkada biyelin ucu B, çıkış mafsalından en az ve en çok bu kadar uzakta olabilir. */
const REACH = { near: LENGTHS.output - LENGTHS.fifth, far: LENGTHS.output + LENGTHS.fifth } as const;

/**
 * Kalem, iki motorla (x, y) noktasına gidebilir mi? Artı: gider; sınırda sıfır. Girişin ucu A, gövde mafsalından ve
 * kalemden 3'er cm uzaktadır (iki yer); biyel kalemi ortalar: B = 2P − A. B çıkış mafsalına 2-8 cm uzaksa halka kapanır.
 */
export function penMargin([x, y]: Point): number {
  const half = LENGTHS.coupler / 2;
  const r = Math.max(1e-9, Math.hypot(x, y));
  const stretch = LENGTHS.input + half - r;
  if (stretch < 0) return stretch;
  const off = Math.sqrt(half * half - (r * r) / 4) / r;
  // A = P/2 ± off·(−y, x); B = 2P − A. Çevre izlenirken on binlerce kez çağrılır: ara dizi kurulmaz.
  const marginOf = (k: number): number => {
    const d = Math.hypot(1.5 * x + k * y - LENGTHS.ground, 1.5 * y - k * x);
    return Math.min(d - REACH.near, REACH.far - d);
  };
  return Math.min(stretch, Math.max(marginOf(off), marginOf(-off)));
}

const CELL = 0.1;

/**
 * Sınırın, ağın bir kenarını kestiği yer. İkiye bölerek aranır: zincir tam uzandığında (6 cm) `penMargin` çok dik
 * değişir, doğrusal ara değer orada çevreye bir diş bırakırdı.
 */
function crossing(inside: Point, outside: Point): Point {
  let [a, b] = [inside, outside];
  for (let i = 0; i < 12; i++) {
    const middle = between(a, b, 0.5);
    if (penMargin(middle) > 0) a = middle;
    else b = middle;
  }
  return a;
}

/** Kalemin gidebildiği bölgenin çevresi: `penMargin`in işaret değiştirdiği çizgi, kareli ağda izlenir. */
function reachable(): Point[][] {
  const [x0, y0, columns, rows] = [-1.65, -5.65, 80, 113];
  const at = (i: number, j: number): Point => [x0 + i * CELL, y0 + j * CELL];
  const reached = Array.from({ length: columns + 1 }, (_, i) => Array.from({ length: rows + 1 }, (_, j) => penMargin(at(i, j)) > 0));
  /** Kenarın anahtarı -> kesim noktası ve bölge solda kalacak biçimde ardından gelen kenar */
  const next = new Map<string, { point: Point; to: string }>();
  const key = (a: readonly [number, number], b: readonly [number, number]) => (a[0] + a[1] < b[0] + b[1] ? `${a}|${b}` : `${b}|${a}`);
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const here = reached[i]![j]!;
      if (here === reached[i + 1]![j]! && here === reached[i + 1]![j + 1]! && here === reached[i]![j + 1]!) continue;
      const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const;
      const inside = corners.map(([p, q]) => reached[p]![q]!);
      // Saat yönünün tersine gezilen karede bölgeden çıkılan kenardan, girilen kenara gidilir.
      for (const [k, corner] of corners.entries()) {
        const after = corners[(k + 1) % 4]!;
        if (!inside[k] || inside[(k + 1) % 4]) continue;
        let m = k;
        do m = (m + 3) % 4;
        while (!(inside[(m + 1) % 4] && !inside[m]));
        next.set(key(corner, after), { point: crossing(at(...corner), at(...after)), to: key(corners[m]!, corners[(m + 1) % 4]!) });
      }
    }
  }
  const loops: Point[][] = [];
  while (next.size > 0) {
    const loop: Point[] = [];
    let edge = next.keys().next().value!;
    for (let step = next.get(edge); step; step = next.get(edge)) {
      loop.push(step.point);
      next.delete(edge);
      edge = step.to;
    }
    loops.push(loop);
  }
  return loops;
}

/** İşaretli alan: saat yönünün tersine dönen çevre artı */
const areaOf = (loop: readonly Point[]): number =>
  loop.reduce((sum, [x, y], i) => {
    const [u, v] = loop[(i + 1) % loop.length]!;
    return sum + (x * v - u * y) / 2;
  }, 0);

const SAMPLES = 720;
const known = new Map<string, Trace>();

/** Kalemin izi: gidebildiği yerlerin tümü. Birkaç zincir vardır; her biri bir kez hesaplanır. */
export function traceOf(chain: Chain): Trace {
  const id = JSON.stringify([chain.ring, chain.brace, chain.parallel]);
  let trace = known.get(id);
  if (!trace) {
    const actual = actualMobility(chain);
    if (actual === 0) trace = { kind: 'point', at: poseAt(chain, 0).pen };
    else if (actual === 1) {
      const points = Array.from({ length: SAMPLES }, (_, i) => poseAt(chain, (TURN * i) / SAMPLES).pen);
      trace = { kind: 'line', points, length: points.reduce((sum, point, i) => sum + distance(point, points[(i + 1) % SAMPLES]!), 0) };
    } else {
      const loops = reachable();
      trace = { kind: 'area', loops, area: loops.reduce((sum, loop) => sum + areaOf(loop), 0) };
    }
    known.set(id, trace);
  }
  return trace;
}
