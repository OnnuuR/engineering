import { unbalance } from '@/lib/physics/balancing';
import { ROTOR, massesOf, pullsOf, type BalancingParams, type PlacedMass } from '@/lib/sim/balancing.sim';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { DISC, TURN_GAP, endPoint, inFront, sideY, stationX, verticalOf, type Layout } from './geometry';
import type { Label } from './labels';

/**
 * Rotorun iki görünüşünün çizimi. Kırmızı fazlalık, yeşil takılan ağırlık, mavi milin yatağı çekişi, beyaz kütle
 * merkezidir. Sol diskteki işaret dolu, sağ disktekinin içi boştur: uçtan bakışta üst üste gelince ikisi de seçilir.
 * Kapı kilitliyken yatakların çekişi çizilmez.
 */
interface SceneFrame {
  labels: readonly Label[];
  params: BalancingParams;
  /** Sol fazlalığın açısı [rad] */
  turn: number;
  locked: boolean;
}

/** Dolu dairenin yarıçapı ve dolu karenin yarı kenarı [px], `ROTOR.excess` gramda; alan kütleyle orantılıdır. */
const [DOT, SQUARE] = [7, 6.2] as const;
/** Boş işaretler, dolu olanı içine alacak kadar büyüktür. */
const [RING, FRAME] = [10.2, 10] as const;
const HOLLOW = 2.5;
/** Yandan bakışta diskin kalınlığı, milin ve yatağın yarı boyları [px] */
const [PLATE, SHAFT, HOUSING] = [10, 4, 9] as const;
/** Kütle merkezinin çizilen kaçıklığı: iki fazlalık aynı yandayken onların uzaklığının yarısı */
const EXAGGERATED = 0.5;

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: ReadonlyArray<readonly [number, number]>): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, radius: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

/** Yay, uçtan bakışta `from` açısından `to` açısına kısa doğru parçalarıyla çizilir; yönü çizilen noktalardan okunur. */
const arc = (x: number, y: number, radius: number, from: number, to: number): Array<[number, number]> =>
  Array.from({ length: 25 }, (_, i) => {
    const angle = from + ((to - from) * i) / 24;
    return [x + radius * Math.cos(angle), y - radius * Math.sin(angle)];
  });

function drawMass(ctx: CanvasRenderingContext2D, { kind, side, mass }: PlacedMass, x: number, y: number, t: Theme): void {
  const size = Math.sqrt((mass * 1000) / ROTOR.excess);
  const hollow = side === 'right';
  if (kind === 'excess') {
    if (!hollow) return dot(ctx, t.bad, x, y, DOT * size);
    ctx.strokeStyle = t.bad;
    ctx.lineWidth = HOLLOW;
    ctx.beginPath();
    ctx.arc(x, y, RING * size, 0, 2 * Math.PI);
    ctx.stroke();
    return;
  }
  const half = (hollow ? FRAME : SQUARE) * size;
  if (hollow) {
    ctx.strokeStyle = t.elevation;
    ctx.lineWidth = HOLLOW;
    ctx.strokeRect(x - half, y - half, 2 * half, 2 * half);
  } else {
    ctx.fillStyle = t.elevation;
    ctx.fillRect(x - half, y - half, 2 * half, 2 * half);
  }
}

/** Uçtan bakış: kütlelerin mil çevresindeki yerleri ve kütle merkezi */
function drawEnd(ctx: CanvasRenderingContext2D, l: Layout, { params, turn }: SceneFrame, t: Theme): void {
  const { x, y } = l.end;
  const disc = DISC * l.perMm;
  dot(ctx, withAlpha(t.muted, 0.16), x, y, disc);
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, disc, 0, 2 * Math.PI);
  ctx.stroke();

  const masses = massesOf(params);
  const placed = masses.map((item) => ({ item, at: endPoint(l, item.radius, turn + item.angle) }));
  for (const { item, at } of placed) line(ctx, withAlpha(t.muted, 0.8), item.side === 'middle' ? 3 : 1, [[x, y], at]);
  // φ yayı sağdaki fazlalıktan soldakine, saat yönünün tersine
  const phi = (params.angle * Math.PI) / 180;
  if (phi > 0) line(ctx, t.text, 1.5, arc(x, y, 0.68 * ROTOR.radius * l.perMm, turn - phi, turn));
  dot(ctx, t.muted, x, y, SHAFT);
  for (const { item, at } of placed) drawMass(ctx, item, ...at, t);

  const [sx, sy] = unbalance(masses);
  const unit = (EXAGGERATED * l.perMm * 1000) / ((2 * ROTOR.excess) / 1000);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const centre = [x + unit * (sx * cos - sy * sin), y - unit * (sx * sin + sy * cos)] as const;
  dot(ctx, BACKDROP, ...centre, 6);
  dot(ctx, t.text, ...centre, 4.5);

  if (params.speed > 0) {
    // Dönme yönü: saat yönünün tersine. Yay yerinde durur, rotorla dönmez.
    const radius = disc + TURN_GAP;
    const end = 1.25;
    line(ctx, t.text, 1.5, arc(x, y, radius, 0.45, end));
    const head = [end + 9 / radius, end - 1 / radius, end - 1 / radius];
    ctx.fillStyle = t.text;
    ctx.beginPath();
    head.forEach((angle, i) => {
      const r = radius + [0, 4, -4][i]!;
      if (i === 0) ctx.moveTo(x + r * Math.cos(angle), y - r * Math.sin(angle));
      else ctx.lineTo(x + r * Math.cos(angle), y - r * Math.sin(angle));
    });
    ctx.closePath();
    ctx.fill();
  }
}

/** Milin yatağı çekişinin düşey parçası: kuyruğu eksende, ucu çekişin yanında; kısa okun ucu da küçülür. */
function pullArrow(ctx: CanvasRenderingContext2D, x: number, y: number, up: number, color: string): void {
  const length = Math.abs(up);
  if (length < 1) return;
  const head = Math.min(14, 0.6 * length);
  const [wide, thin] = [0.6 * head, 0.22 * head];
  const way = -Math.sign(up);
  const neck = y + way * (length - head);
  const shape = new Path2D();
  shape.moveTo(x, y + way * length);
  shape.lineTo(x + wide, neck);
  shape.lineTo(x + thin, neck);
  shape.lineTo(x + thin, y);
  shape.lineTo(x - thin, y);
  shape.lineTo(x - thin, neck);
  shape.lineTo(x - wide, neck);
  shape.closePath();
  ctx.fillStyle = color;
  ctx.fill(shape);
}

/** Yandan bakış: diskler, mil, yataklar ve milin yatakları çekişi */
function drawSide(ctx: CanvasRenderingContext2D, l: Layout, { params, turn, locked }: SceneFrame, t: Theme): void {
  const { y } = l.side;
  const at = (mm: number) => stationX(l, mm / 1000);
  const bearings = [at(0), at(ROTOR.span)] as const;
  const { left, right } = pullsOf(params);
  const pulls = [left, right] as const;
  if (!locked) {
    // Okun ucunun bir turda gezdiği şerit: boyu çekişin kendisi, okunki o andaki düşey parçası
    ctx.fillStyle = withAlpha(t.staticColor, 0.22);
    pulls.forEach((pull, i) => {
      const reach = Math.hypot(...pull) * l.perN;
      if (reach > 0) ctx.fillRect(bearings[i]! - 7, y - reach, 14, 2 * reach);
    });
  }

  const placed = massesOf(params).map((item) => ({ item, x: stationX(l, item.station), y: sideY(l, item.radius, turn + item.angle), near: inFront(turn + item.angle) }));
  for (const { item, x, y: top, near } of placed) if (!near && item.side !== 'middle') drawMass(ctx, item, x, top, t);
  const disc = DISC * l.perMm;
  for (const x of [at(ROTOR.left), at(ROTOR.right)]) {
    ctx.fillStyle = BACKDROP;
    ctx.fillRect(x - PLATE / 2, y - disc, PLATE, 2 * disc);
    ctx.fillStyle = withAlpha(t.muted, 0.4);
    ctx.fillRect(x - PLATE / 2, y - disc, PLATE, 2 * disc);
    ctx.strokeStyle = t.muted;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x - PLATE / 2, y - disc, PLATE, 2 * disc);
  }
  const single = placed.find(({ item }) => item.side === 'middle');
  if (single) line(ctx, t.muted, 3, [[single.x, y], [single.x, single.y]]);
  if (single && !single.near) drawMass(ctx, single.item, single.x, single.y, t);
  ctx.fillStyle = t.loss;
  ctx.fillRect(bearings[0] - 14, y - SHAFT, bearings[1] - bearings[0] + 28, 2 * SHAFT);
  ctx.fillStyle = t.muted;
  for (const x of bearings) {
    ctx.fillRect(x - HOUSING, y - SHAFT - 7, 2 * HOUSING, 6);
    ctx.fillRect(x - HOUSING, y + SHAFT + 1, 2 * HOUSING, 6);
  }
  for (const { item, x, y: top, near } of placed) if (near) drawMass(ctx, item, x, top, t);
  if (!locked) pulls.forEach((pull, i) => pullArrow(ctx, bearings[i]!, y, verticalOf(pull, turn) * l.perN, t.staticColor));

  // Ölçü çizgisi: yataklar ve diskler arası [mm]
  const base = l.text.dims;
  const ticks = [0, ROTOR.left, ROTOR.right, ROTOR.span].map(at);
  line(ctx, t.muted, 1, [[ticks[0]!, base], [ticks[3]!, base]]);
  for (const x of ticks) line(ctx, t.muted, 1, [[x, base - 4], [x, base + 4]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, theme: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  drawEnd(ctx, l, frame, theme);
  drawSide(ctx, l, frame, theme);
  const tones: Record<Label['tone'], string> = { text: theme.text, muted: theme.muted, weight: theme.elevation, pull: theme.staticColor };
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
