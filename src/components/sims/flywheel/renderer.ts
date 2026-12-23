import { STROKE } from '@/lib/physics/flywheel';
import type { FlywheelParams } from '@/lib/sim/flywheel.sim';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { SPEED_TICKS, levelY, powerY, ramAt, rpmAt, tankWidth, tapReach, timeX, type Layout, type Moment } from './geometry';
import type { Label } from './labels';

/**
 * Volan sahnesinin çizimi. Mavi volan ve sakladığı enerji, turuncu vuruş ve aldığı, yeşil motor ve verdiğidir: preste,
 * depoda ve güç grafiğinde aynı renkler. Taralı alan iki yerde de vuruşun volandan aldığı enerjidir. Kilitliyken motorun
 * verdiği, kova ve vuruşun sonundaki hız çizilmez.
 */
interface SceneFrame {
  labels: readonly Label[];
  params: FlywheelParams;
  moment: Moment;
  /** Grafikte şimdiki anın çizgisi; yalnızca hareketli sahnede vardır */
  cursor: boolean;
  /** Vuruşun gücü [kW] */
  strokeKw: number;
  /** Vuruşun sonundaki hız [d/dk] ve motorun gücü [kW]; `null`: kapı kilitli */
  live: { slowest: number; motorKw: number } | null;
}

/** Çember kalınlığı [birim], 1 kg·m² için: yarıçap sabitken kütle, kütleyle birlikte de I kalınlıkla orantılıdır. */
const RIM = 0.15;
const WHEEL = { u: 46, v: 36, radius: 33, hub: 5, spokes: 5 } as const;
const MOTOR = { u: 11, v: 94, radius: 8 } as const;
/** Zımbanın ucu yukarıdayken ve parçaya değerken [birim] */
const PUNCH = { up: 104, touch: 124 } as const;

function line(ctx: CanvasRenderingContext2D, color: string, width: number, x0: number, y0: number, x1: number, y1: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** Turuncu tarama: depodaki kova ile grafikteki kulenin volandan gelen parçası */
function hatch(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, theme: Theme): void {
  // Dönemin başında kova doludur; kayan nokta artığı bir çizgi çizmesin.
  if (h < 0.01) return;
  ctx.save();
  ctx.fillStyle = withAlpha(theme.dynamic, 0.22);
  ctx.fillRect(x, y, w, h);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.clip();
  ctx.strokeStyle = theme.dynamic;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let d = -h; d < w; d += 6) {
    ctx.moveTo(x + d, y + h);
    ctx.lineTo(x + d + h, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawPress(ctx: CanvasRenderingContext2D, l: Layout, { params, moment }: SceneFrame, t: Theme): void {
  const { x, y, scale } = l.press;
  const box = (color: string, u0: number, v0: number, u1: number, v1: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + u0 * scale, y + v0 * scale, (u1 - u0) * scale, (v1 - v0) * scale);
  };
  const frame = withAlpha(t.muted, 0.45);
  box(frame, 22, 62, 70, 82);
  box(frame, 22, 82, 29, 136);
  box(frame, 63, 82, 70, 136);
  box(frame, 14, 136, 78, 152);
  // Kalıbın deliği: zımba parçayı buraya deler.
  box(BACKDROP, 40, 136, 52, 152);

  // Motor ve kayışı: iki daireye dıştan teğet iki doğru
  const wheel = { x: x + WHEEL.u * scale, y: y + WHEEL.v * scale, r: WHEEL.radius * scale };
  const motor = { x: x + MOTOR.u * scale, y: y + MOTOR.v * scale, r: MOTOR.radius * scale };
  const along = Math.atan2(wheel.y - motor.y, wheel.x - motor.x);
  const lean = Math.acos((motor.r - wheel.r) / Math.hypot(wheel.x - motor.x, wheel.y - motor.y));
  for (const side of [along + lean, along - lean]) {
    const [cos, sin] = [Math.cos(side), Math.sin(side)];
    line(ctx, t.muted, 1.5, motor.x + motor.r * cos, motor.y + motor.r * sin, wheel.x + wheel.r * cos, wheel.y + wheel.r * sin);
  }
  ctx.fillStyle = t.elevation;
  ctx.beginPath();
  ctx.arc(motor.x, motor.y, motor.r, 0, 2 * Math.PI);
  ctx.fill();

  // Delinen sac, önünde koç ve zımba
  const tip = PUNCH.up + (PUNCH.touch - PUNCH.up) * ramAt(moment.time);
  box(t.text, 10, 124, 82, 130);
  box(t.dynamic, 43, 82, 49, tip - 24);
  box(t.dynamic, 32, tip - 24, 60, tip - 10);
  box(t.dynamic, 41, tip - 10, 51, tip);

  // Volan: kolları modelin açısındadır, saat yönünün tersine döner.
  const rim = RIM * params.inertia * scale;
  ctx.fillStyle = BACKDROP;
  ctx.beginPath();
  ctx.arc(wheel.x, wheel.y, wheel.r, 0, 2 * Math.PI);
  ctx.fill();
  for (let i = 0; i < WHEEL.spokes; i++) {
    const angle = moment.angle + (2 * Math.PI * i) / WHEEL.spokes;
    line(ctx, t.staticColor, 2.5 * scale, wheel.x, wheel.y, wheel.x + (wheel.r - rim / 2) * Math.cos(angle), wheel.y - (wheel.r - rim / 2) * Math.sin(angle));
  }
  ctx.strokeStyle = t.staticColor;
  ctx.lineWidth = rim;
  ctx.beginPath();
  ctx.arc(wheel.x, wheel.y, wheel.r - rim / 2, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = t.staticColor;
  ctx.beginPath();
  ctx.arc(wheel.x, wheel.y, WHEEL.hub * scale, 0, 2 * Math.PI);
  ctx.fill();
}

function drawTank(ctx: CanvasRenderingContext2D, l: Layout, { params, moment, live }: SceneFrame, t: Theme): void {
  const { x, base } = l.tank;
  const w = tankWidth(l, params.inertia);
  const top = levelY(l, 300);
  const before = levelY(l, params.speed);
  const now = levelY(l, rpmAt(params, moment.time));

  for (const rpm of SPEED_TICKS) line(ctx, t.muted, 1.5, x - 5, levelY(l, rpm), x, levelY(l, rpm));
  ctx.fillStyle = withAlpha(t.staticColor, 0.6);
  ctx.fillRect(x, now, w, base - now);
  line(ctx, t.staticColor, 2, x, now, x + w, now);
  if (live) {
    hatch(ctx, x, before, w, now - before, t);
    const after = levelY(l, live.slowest);
    ctx.strokeStyle = t.dynamic;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, before, w, after - before);
    // Musluk ve hep aynı kalınlıkta akan su: kalınlık motorun gücüyle orantılıdır.
    const reach = tapReach(l);
    const pipe = l.compact ? 5 : 7;
    const spout = top - (l.compact ? 14 : 17);
    ctx.fillStyle = withAlpha(t.staticColor, 0.85);
    const stream = live.motorKw * 1.2;
    ctx.fillRect(x + reach - stream / 2, spout, stream, now - spout);
    ctx.fillStyle = t.elevation;
    ctx.fillRect(x - 2, spout - 2 * pipe, reach + 2 + pipe / 2, pipe);
    ctx.fillRect(x + reach - pipe / 2, spout - 2 * pipe, pipe, 2 * pipe);
  }
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, top - 4);
  ctx.lineTo(x, base);
  ctx.lineTo(x + w, base);
  ctx.lineTo(x + w, top - 4);
  ctx.stroke();

  // Seviyelerin uzantısı: hız yazıları bu çizgilerin üstünde ve altındadır.
  ctx.save();
  ctx.setLineDash([3, 4]);
  for (const y of live ? [before, levelY(l, live.slowest)] : [before]) line(ctx, t.text, 1.2, x + w, y, l.tank.right, y);
  ctx.restore();
}

function drawStrip(ctx: CanvasRenderingContext2D, l: Layout, { moment, cursor, strokeKw, live }: SceneFrame, t: Theme): void {
  const { x, right, base } = l.strip;
  const tower = timeX(l, STROKE);
  const top = powerY(l, strokeKw);
  if (live) {
    const motor = powerY(l, live.motorKw);
    ctx.fillStyle = t.elevation;
    ctx.fillRect(x, motor, right - x, base - motor);
    hatch(ctx, x, top, tower - x, motor - top, t);
  } else hatch(ctx, x, top, tower - x, base - top, t);
  ctx.strokeStyle = t.dynamic;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, top, tower - x, base - top);
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, powerY(l, 30));
  ctx.lineTo(x, base);
  ctx.lineTo(right, base);
  ctx.stroke();
  if (cursor) line(ctx, t.text, 1.5, timeX(l, moment.time), base + 4, timeX(l, moment.time), powerY(l, 30));
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, theme: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  drawPress(ctx, l, frame, theme);
  drawTank(ctx, l, frame, theme);
  drawStrip(ctx, l, frame, theme);
  const tones: Record<Label['tone'], string> = { text: theme.text, muted: theme.muted, motor: theme.elevation, stroke: theme.dynamic };
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
