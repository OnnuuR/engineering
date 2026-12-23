import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { ARC_GAP, DISC, bearingsOf, markOnFace, markOnRim, nearBand, onEnd, poseOf, shaftLine, speedX, type Layout, type Point, type Pose } from './geometry';
import { ICON, sceneLabels, type Label, type SceneState, type Tone } from './labels';

/**
 * Milin iki bakışı ve hız şeridi. Mavi mil ve eğilmesi, turuncu ağır yan (kütle merkezi G ve φ açısı da onundur), soluk
 * mavi kavisin dönerken taradığı yer, beyaz dönme ekseni, pembe kritik hız. Kilitliyken turuncu hiçbir şey çizilmez.
 */
export const LEGEND = [
  { swatch: 'shaft', text: 'Mil; y, ortasının eksenden uzaklığı' },
  { swatch: 'heavy', text: 'Ağır yan (arkadaysa halka) ve kütle merkezi G; φ, kavisle ağır yanın arasındaki açı' },
  { swatch: 'whirl', text: 'Kavisin dönerken taradığı yer' },
  { swatch: 'axis', text: 'Dönme ekseni O' },
  { swatch: 'critical', text: 'Kritik hız; soluk bant ona çok yakın devirler' },
] as const;

const colorOf = (tone: Tone, t: Theme): string =>
  ({ text: t.text, muted: t.muted, shaft: t.staticColor, heavy: t.dynamic, critical: t.mark })[tone];

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, ...points: Point[]): void {
  path(ctx, points);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function polygon(ctx: CanvasRenderingContext2D, color: string, points: readonly Point[]): void {
  path(ctx, points);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function dot(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, fill: string, outline: string | null = BACKDROP): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  if (!outline) return;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** Merkezi `at`, yarıçapı `r` olan yayın noktaları; açılar saat yönünün tersine artar */
const arc = ([x, y]: Point, r: number, from: number, to: number): Point[] =>
  Array.from({ length: 33 }, (_, i) => {
    const a = from + ((to - from) * i) / 32;
    return [x + r * Math.cos(a), y - r * Math.sin(a)];
  });

function drawSide(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, pose: Pose, t: Theme): void {
  const { side } = l;
  if (s.bend * l.unit > 0.5) polygon(ctx, withAlpha(t.staticColor, 0.16), [...shaftLine(l, s.span, s.bend), ...shaftLine(l, s.span, -s.bend).toReversed()]);
  ctx.setLineDash([10, 4, 2, 4]);
  line(ctx, t.text, 1, [side.left - 10, side.y], [side.right + 10, side.y]);
  ctx.setLineDash([]);

  const thickness = (s.diameter / 1000) * side.scale;
  line(ctx, t.staticColor, thickness, ...shaftLine(l, s.span, pose.shaft[1]));
  // Yatak: milin altında ve üstünde birer kutu
  const [w, h] = l.compact ? [14, 9] : [18, 12];
  for (const x of bearingsOf(l, s.span)) {
    for (const sign of [-1, 1]) {
      const top = side.y + sign * (thickness / 2 + 1 + h / 2) - h / 2;
      ctx.fillStyle = BACKDROP;
      ctx.fillRect(x - w / 2, top, w, h);
      line(ctx, t.muted, 1.5, [x - w / 2, top], [x + w / 2, top + h]);
      line(ctx, t.muted, 1.5, [x - w / 2, top + h], [x + w / 2, top]);
      ctx.strokeRect(x - w / 2, top, w, h);
    }
  }
  const [discW, discH] = [DISC.width * side.scale, 2 * DISC.radius * side.scale];
  const [x, y] = [side.x - discW / 2, side.y - pose.shaft[1] * l.unit - discH / 2];
  ctx.fillStyle = t.border;
  ctx.fillRect(x, y, discW, discH);
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, discW, discH);
  if (s.locked) return;
  const { at, front } = markOnRim(l, pose);
  // Arkaya geçen işaret içi boş çizilir.
  dot(ctx, at, l.compact ? 5 : 6, front ? t.dynamic : t.border, front ? BACKDROP : withAlpha(t.dynamic, 0.6));
}

function drawStrip(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, t: Theme): void {
  const { x, y, w, h } = l.strip;
  ctx.fillStyle = withAlpha(t.muted, 0.25);
  ctx.fillRect(x, y, w, h);
  const [from, to] = nearBand(l, s.critical);
  ctx.fillStyle = withAlpha(t.mark, 0.4);
  ctx.fillRect(from, y - 2, to - from, h + 4);
  const now = speedX(l, s.speed);
  ctx.fillStyle = t.text;
  ctx.fillRect(x, y + h / 2 - 1.5, now - x, 3);
  const flag = speedX(l, s.critical);
  ctx.fillStyle = t.mark;
  ctx.fillRect(flag - 1.5, y - 2, 3, h + 4);
  polygon(ctx, t.mark, [[flag, y + h], [flag - 5, y + h + 6], [flag + 5, y + h + 6]]);
  polygon(ctx, t.text, [[now, y], [now - 5, y - 6], [now + 5, y - 6]]);
}

/** Dönüş yönü: köşede, saat yönünün tersine dönen küçük ok */
function drawSpin(ctx: CanvasRenderingContext2D, l: Layout, t: Theme): void {
  const at: Point = [l.end.x - 0.86 * l.end.reach, l.end.y - 0.86 * l.end.reach];
  const r = l.compact ? 8 : 11;
  const end = (200 * Math.PI) / 180;
  line(ctx, t.muted, 2, ...arc(at, r, (-60 * Math.PI) / 180, end));
  const [x, y] = arc(at, r, end, end)[0]!;
  const [ux, uy] = [-Math.sin(end), -Math.cos(end)];
  polygon(ctx, t.muted, [[x + 6 * ux, y + 6 * uy], [x - 4 * uy, y + 4 * ux], [x + 4 * uy, y - 4 * ux]]);
}

function drawEnd(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, pose: Pose, t: Theme): void {
  const axis: Point = [l.end.x, l.end.y];
  const shaft = onEnd(l, pose.shaft);
  if (s.bend * l.unit > 0.5) dot(ctx, axis, s.bend * l.unit, withAlpha(t.staticColor, 0.16), withAlpha(t.staticColor, 0.5));
  if (s.speed > 0) drawSpin(ctx, l, t);
  dot(ctx, shaft, l.end.disc, withAlpha(t.muted, 0.2), t.muted);
  const rim = l.end.disc + ARC_GAP;
  const toward = (angle: number): Point => [shaft[0] + rim * Math.cos(angle), shaft[1] - rim * Math.sin(angle)];
  if (!s.locked && s.place) {
    ctx.setLineDash([3, 3]);
    line(ctx, t.muted, 1.5, shaft, toward(pose.bow));
    ctx.setLineDash([]);
    line(ctx, t.dynamic, 2, ...arc(shaft, rim, pose.bow, pose.heavy));
  }
  if (!s.locked) line(ctx, t.dynamic, 1.5, shaft, toward(pose.heavy));
  line(ctx, t.staticColor, 3, axis, shaft);
  const arm = l.compact ? 10 : 14;
  line(ctx, t.text, 2, [axis[0] - arm, axis[1]], [axis[0] + arm, axis[1]]);
  line(ctx, t.text, 2, [axis[0], axis[1] - arm], [axis[0], axis[1] + arm]);
  dot(ctx, shaft, l.compact ? 4 : 5, t.staticColor);
  if (s.locked) return;
  dot(ctx, markOnFace(l, pose), l.compact ? 5 : 6, t.dynamic);
  const centroid = onEnd(l, pose.centroid);
  const r = l.compact ? 6 : 8;
  dot(ctx, centroid, r, t.dynamic);
  ctx.font = `700 ${1.5 * r}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = BACKDROP;
  ctx.fillText('G', centroid[0], centroid[1] + 0.5);
}

/** Satırdaki yazının sağında, lejanttaki işaretin küçüğü */
function drawIcon(ctx: CanvasRenderingContext2D, { id, x, y }: Label, t: Theme): void {
  if (id === 'heavy') dot(ctx, [x + ICON - 5, y], 4, t.dynamic, null);
  if (id !== 'axis') return;
  line(ctx, t.text, 2, [x + ICON - 10, y], [x + ICON, y]);
  line(ctx, t.text, 2, [x + ICON - 5, y - 5], [x + ICON - 5, y + 5]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, angle: number, t: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.textBaseline = 'middle';
  const pose = poseOf(s.bend, s.lead, angle);
  drawSide(ctx, l, s, pose, t);
  drawStrip(ctx, l, s, t);
  drawEnd(ctx, l, s, pose, t);
  const labels = sceneLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  for (const label of labels) {
    drawIcon(ctx, label, t);
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colorOf(label.tone, t);
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
