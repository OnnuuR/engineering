/**
 * Kanat kesitinin çevresinden geçen hava: canlı anlatımın çizimi için, saf hesap. Kanat sayfasının modeliyle aynı akıştır
 * (`lib/physics/airfoil.ts`: Joukowski dönüşümü, firar kenarından düzgün ayrılma); iki şey ekler:
 *
 *  - kesitin kalınlığı ve kamburluğu serbesttir: ince bir el, dümdüz bir kâğıt da çizilebilir;
 *  - hava üst yüzden kopabilir. Daire düzleminde üst yüze bir kaynak konur; dış akış kopma noktasında yüzeyden ayrılır, arkada
 *    ölü bir bölge kalır. Kaynağın şiddeti ve yeri üç koşuldan çıkar: kopma noktasında ve firar kenarında hız sıfırdır,
 *    dolaşım Kirchhoff bağıntısı kadar azalır (Perdövites sayfasının formülü). Kopmanın yeri girdidir
 *    (`lib/physics/stall.ts`), burada hesaplanmaz.
 *
 * Uzunluklar veterle, zaman veter/hız ile boyutsuzdur. Orijin kanadın dönme noktasıdır (çeyrek veter); x sağa, y aşağı bakar,
 * hava soldan sağa eser, `angle` burnu yukarı kaldırır.
 */
export type Point = readonly [x: number, y: number];

export interface WingShape {
  /** Joukowski dairesinin kayması: 0,1 kalınlığı veterin %12'si yapar */
  thick: number;
  /** Kamburluk: 0,077 taşımanın sıfırlandığı açıyı −4° yapar */
  camber: number;
}

export interface Airflow {
  /** Kesitin çevresi: firar kenarından üst yüz, burun, alt yüz */
  outline: Point[];
  /** Üstten ve alttan geçen çizgiler, kanada en yakın olandan uzağa. Ardışık iki nokta arasında hep `LINE_STEP` geçer. */
  over: Point[][];
  under: Point[][];
  nose: Point;
  tail: Point;
  /** Havanın üst yüzden koptuğu nokta; kopmuyorsa firar kenarı */
  leave: Point;
  /** Yüzeyin, burundan veterin `share` payı kadar gerideki noktası (kopmamış akışta) */
  skin(side: 'over' | 'under', share: number): Skin;
}

export interface Skin {
  at: Point;
  /** Dışa bakan birim dik */
  out: Point;
  /** Basınç katsayısı: uzaktaki havanın basıncından farkı, ½ρV² birimiyle (Bernoulli) */
  cp: number;
}

/** Çizginin iki noktası arasındaki süre [veter/hız]: parçacık çizgide sıra numarasıyla ilerler, hızı akışın hızıdır. */
export const LINE_STEP = 0.04;
/** Dönme noktasının burundan uzaklığı (veterin payı): taşımanın etkidiği çeyrek veter */
const PIVOT = 0.25;
/** Çizgilerin, kanatta ikiye ayrılan havadan uzaklığı (akışın başında, veter birimi) */
const LANES = [0.025, 0.12, 0.25, 0.42, 0.63] as const;

const memo = new Map<string, Airflow>();

export interface AirflowRange {
  /** Çizgilerin başı ve sonu (veter birimi, dönme noktasından) */
  from?: number;
  to?: number;
}

/** `separation`: kopmanın yeri, burundan veterin payı; 1 hiç kopmaz. */
export function airflow(shape: WingShape, angle: number, separation = 1, { from = -2, to = 2.4 }: AirflowRange = {}): Airflow {
  const key = [shape.thick, shape.camber, angle, separation, from, to].map((value) => value.toFixed(3)).join();
  let flow = memo.get(key);
  if (!flow) {
    if (memo.size > 400) memo.clear();
    memo.set(key, (flow = solve(shape, angle, separation, from, to)));
  }
  return flow;
}

function solve({ thick, camber }: WingShape, angle: number, separation: number, from: number, to: number): Airflow {
  const alpha = (angle * Math.PI) / 180;
  const [cosA, sinA] = [Math.cos(alpha), Math.sin(alpha)];
  const [cx, cy] = [-thick, camber];
  const a = Math.hypot(1 + thick, camber);
  const beta = Math.atan2(camber, 1 + thick);

  // Kanadın düzlemi: z = ζ + 1/ζ, firar kenarı z = 2; burun, x'in en küçük olduğu nokta.
  const surface = (th: number): [number, number] => {
    const [x, y] = [cx + a * Math.cos(th), cy + a * Math.sin(th)];
    const d = x * x + y * y;
    return [x + x / d, y - y / d];
  };
  let noseAt = Math.PI;
  for (let th = 0.6 * Math.PI; th < 1.4 * Math.PI; th += 0.004) if (surface(th)[0] < surface(noseAt)[0]) noseAt = th;
  const left = surface(noseAt)[0];
  const chord = 2 - left;
  const pivot = left + PIVOT * chord;

  // Sahne: veter birimi, burun `angle` kadar yukarı, y aşağı.
  const place = ([x, y]: readonly [number, number]): Point => {
    const [u, v] = [(x - pivot) / chord, y / chord];
    return [u * cosA + v * sinA, u * sinA - v * cosA];
  };

  // Üst yüzde burundan `separation` kadar uzaktaki noktanın daire açısı
  let leaveAt = -beta;
  let source = 0;
  let sourceAt = 0;
  if (separation < 0.995) {
    let [low, high] = [-beta, noseAt];
    for (let i = 0; i < 40; i++) {
      const middle = (low + high) / 2;
      if ((surface(middle)[0] - left) / chord > separation) low = middle;
      else high = middle;
    }
    leaveAt = high;
    const cot = (half: number) => 1 / Math.tan(half);
    const strength = (at: number) => (2 * (Math.sin(leaveAt - alpha) + Math.sin(alpha + beta))) / (cot((beta + at) / 2) + cot((leaveAt - at) / 2));
    // Kaynak kopma noktasına yaklaştıkça dolaşım yapışık akışınkine yaklaşır; Kirchhoff'un verdiği dolaşımı tutan yer aranır.
    const wanted = 2 * Math.sin(alpha + beta) * ((1 + Math.sqrt(separation)) / 2) ** 2;
    [low, high] = [(leaveAt - beta) / 2, leaveAt - 1e-6];
    for (let i = 0; i < 40; i++) {
      const middle = (low + high) / 2;
      if (2 * Math.sin(alpha + beta) - strength(middle) * cot((beta + middle) / 2) < wanted) low = middle;
      else high = middle;
    }
    sourceAt = high;
    source = strength(sourceAt);
  }
  // Firar kenarında hız sıfır (Kutta): dolaşım, kaynağın payıyla birlikte
  const spin = 2 * Math.sin(alpha + beta) - (source > 0 ? source / Math.tan((beta + sourceAt) / 2) : 0);
  const along = (th: number): number => -2 * Math.sin(th - alpha) - spin + (source > 0 ? source / Math.tan((th - sourceAt) / 2) : 0);

  // Sahnedeki hız; nokta kanadın içindeyse yok
  const [ex, ey] = [Math.cos(sourceAt), Math.sin(sourceAt)];
  let vx = 0;
  let vy = 0;
  const velocity = (px: number, py: number): boolean => {
    const u = px * cosA + py * sinA;
    const v = px * sinA - py * cosA;
    const zx = u * chord + pivot;
    const zy = v * chord;
    // ζ² − zζ + 1 = 0: dairenin dışındaki kök
    const [rx, ry] = [zx * zx - zy * zy - 4, 2 * zx * zy];
    const r = Math.hypot(rx, ry);
    const sx = Math.sqrt(Math.max(0, (r + rx) / 2));
    const sy = Math.sign(ry || 1) * Math.sqrt(Math.max(0, (r - rx) / 2));
    let [qx, qy] = [(zx + sx) / 2, (zy + sy) / 2];
    const [wx, wy] = [(zx - sx) / 2, (zy - sy) / 2];
    if (Math.hypot(wx - cx, wy - cy) > Math.hypot(qx - cx, qy - cy)) [qx, qy] = [wx, wy];
    // Daireye göre konum, yarıçap birimiyle
    const [ox, oy] = [(qx - cx) / a, (qy - cy) / a];
    const o2 = ox * ox + oy * oy;
    if (o2 < 1) return false;
    const [ix, iy] = [ox / o2, -oy / o2];
    // dw/dζ = e^{−iα} − e^{iα}/o² + i·spin/o + kaynak·(2/(o − e^{iδ}) − 1/o)
    const [i2x, i2y] = [ix * ix - iy * iy, 2 * ix * iy];
    let gx = cosA - (cosA * i2x - sinA * i2y) - spin * iy;
    let gy = -sinA - (cosA * i2y + sinA * i2x) + spin * ix;
    if (source > 0) {
      const [dx, dy] = [ox - ex, oy - ey];
      const d2 = dx * dx + dy * dy;
      gx += source * ((2 * dx) / d2 - ix);
      gy += source * ((-2 * dy) / d2 - iy);
    }
    // dz/dζ = 1 − 1/ζ²
    const q2 = (qx * qx + qy * qy) ** 2;
    const [jx, jy] = [1 - (qx * qx - qy * qy) / q2, (2 * qx * qy) / q2];
    const j2 = jx * jx + jy * jy;
    const ux = (gx * jx + gy * jy) / j2;
    const uy = -(gy * jx - gx * jy) / j2;
    vx = ux * cosA + uy * sinA;
    vy = ux * sinA - uy * cosA;
    return true;
  };

  /** RK4 adımı; ara nokta kanadın içine düşerse adım yarılanır, zerre kanada girmez. */
  const advance = (x: number, y: number, dt: number, depth = 0): [number, number] => {
    let ok = velocity(x, y);
    const [ax, ay] = [vx, vy];
    ok &&= velocity(x + (dt / 2) * ax, y + (dt / 2) * ay);
    const [bx, by] = [vx, vy];
    ok &&= velocity(x + (dt / 2) * bx, y + (dt / 2) * by);
    const [mx, my] = [vx, vy];
    ok &&= velocity(x + dt * mx, y + dt * my);
    if (ok) {
      const [nx, ny] = [x + (dt / 6) * (ax + 2 * bx + 2 * mx + vx), y + (dt / 6) * (ay + 2 * by + 2 * my + vy)];
      if (velocity(nx, ny)) return [nx, ny];
    }
    if (depth > 9) return [x, y];
    const [hx, hy] = advance(x, y, dt / 2, depth + 1);
    return advance(hx, hy, dt / 2, depth + 1);
  };

  // Kanatta ikiye ayrılan çizgi: öndeki durma noktasından akışın başına, geriye doğru
  let [low, high] = [Math.max(leaveAt + 0.02, 0.6 * Math.PI), 2 * Math.PI - beta - 0.02];
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (along(middle) < 0) low = middle;
    else high = middle;
  }
  const near = 1.012 * a;
  const [fx, fy] = [cx + near * Math.cos(low), cy + near * Math.sin(low)];
  const f2 = fx * fx + fy * fy;
  let [x, y] = place([fx + fx / f2, fy - fy / f2]);
  for (let i = 0; i < 900 && x > from; i++) {
    if (!velocity(x, y)) break;
    const size = Math.hypot(vx, vy) || 1;
    [x, y] = advance(x, y, -0.01 / size);
  }
  const split = y;

  const line = (start: number): Point[] => {
    let [px, py] = [from, start];
    const points: Point[] = [[px, py]];
    const limit = (3 * (to - from)) / LINE_STEP;
    while (px < to && points.length < limit) {
      const parts = Math.hypot(px + PIVOT, py) < 0.35 ? 5 : px > -0.7 && px < 1.2 ? 2 : 1;
      for (let i = 0; i < parts; i++) [px, py] = advance(px, py, LINE_STEP / parts);
      points.push([px, py]);
    }
    return points;
  };
  const tail = place([2, 0]);
  return {
    outline: Array.from({ length: 73 }, (_, i) => place(surface(-beta + (2 * Math.PI * i) / 72))),
    over: LANES.map((gap) => line(split - gap)),
    under: LANES.map((gap) => line(split + gap)),
    nose: place(surface(noseAt)),
    tail,
    leave: source > 0 ? place(surface(leaveAt)) : tail,
    skin(side, share) {
      let [inner, outer] = side === 'over' ? [noseAt, -beta] : [noseAt, 2 * Math.PI - beta];
      for (let i = 0; i < 40; i++) {
        const middle = (inner + outer) / 2;
        if ((surface(middle)[0] - left) / chord < share) inner = middle;
        else outer = middle;
      }
      const [before, here, after] = [place(surface(inner - 0.01)), place(surface(inner)), place(surface(inner + 0.01))];
      const size = Math.hypot(after[0] - before[0], after[1] - before[1]);
      const sign = (after[0] - before[0] > 0) === (side === 'over') ? 1 : -1;
      const [zx, zy] = [cx + a * Math.cos(inner), cy + a * Math.sin(inner)];
      const z4 = (zx * zx + zy * zy) ** 2;
      const stretch = Math.hypot(1 - (zx * zx - zy * zy) / z4, (2 * zx * zy) / z4);
      return {
        at: here,
        out: [(sign * (after[1] - before[1])) / size, (-sign * (after[0] - before[0])) / size],
        cp: 1 - (along(inner) / stretch) ** 2,
      };
    },
  };
}

/** Çizginin (kesirli) sırasındaki nokta: parçacığın yeri */
export function pointAt(line: readonly Point[], index: number): Point {
  const i = Math.min(line.length - 2, Math.max(0, Math.floor(index)));
  const [a, b] = [line[i]!, line[i + 1]!];
  const k = Math.min(1, Math.max(0, index - i));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
