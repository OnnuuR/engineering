import { BACKDROP, FONT, haloText, withAlpha, type Measure, type Theme } from '../shared/canvas';
import {
  BREAK_HALF,
  HANDLE_R,
  WORLD,
  breakTop,
  breakX,
  ceilingGap,
  crestHandle,
  crestMid,
  dropBarX,
  holeJetStart,
  hoseWidth,
  jetPoint,
  nozzleX,
  px,
  py,
  siphonJetStart,
  tankLeft,
  waterWidth,
  type Layout,
} from './geometry';
import { hasCeiling, placeLabels, type LabelState, type Placed, type Tone } from './labels';

export { computeLayout, crestHandle, outletHandle, type Layout } from './geometry';

/**
 * Sifon sahnesinin çizimi. Sahne durağandır: parametre, boyut ya da kilit değişince bir kez
 * yeniden çizilir. Yerleşim `geometry.ts`, yazıların yeri `labels.ts` içindedir; burada yalnızca
 * çizim sırası ve renkler var.
 */
/** Deliğin üst kenarı ile çeperin ağzı arasında en az kalan çeper [px]. */
const HOLE_RIM_GAP = 2;

export interface SceneState extends LabelState {
  vHole: number;
  vSiphon: number;
}

function hosePath(ctx: CanvasRenderingContext2D, l: Layout, crest: number, drop: number): void {
  const xa = px(l, WORLD.intakeX);
  const xb = px(l, WORLD.downX);
  const top = py(l, crest);
  const rad = WORLD.bend * l.scale;
  const outY = py(l, -drop);
  ctx.beginPath();
  ctx.moveTo(xa, py(l, WORLD.intakeZ));
  ctx.lineTo(xa, top + rad);
  ctx.arcTo(xa, top, xa + rad, top, rad);
  ctx.lineTo(xb - rad, top);
  ctx.arcTo(xb, top, xb, top + rad, rad);
  ctx.lineTo(xb, outY - rad * 0.6);
  ctx.quadraticCurveTo(xb, outY, xb + rad * 0.6, outY);
  ctx.lineTo(nozzleX(l), outY);
}

/** Yatay çıkan jet: uçuş süresi `WORLD.jetTime` boyunca, sabit ölçekte (boyu hızla orantılı). */
function jet(ctx: CanvasRenderingContext2D, l: Layout, x0: number, z0: number, v: number, dir: 1 | -1, color: string): void {
  const steps = 24;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2.5, 0.1 * l.scale);
  for (let i = 0; i < steps; i++) {
    const a = jetPoint(l, x0, z0, v, dir, (i / steps) * WORLD.jetTime);
    const b = jetPoint(l, x0, z0, v, dir, ((i + 1) / steps) * WORLD.jetTime);
    ctx.strokeStyle = withAlpha(color, 1 - (i / steps) * 0.7);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Deponun "daha da geniş" olduğunu söyleyen kesik: suyun içinden geçen iki zikzak çizgi. Şerit
 * zemin rengiyle (`BACKDROP`) açılır; yüzeyin hemen üstünden başlar ki alçak tepede tepe tutamacı
 * zikzağın ucunu örtmesin.
 */
function tankBreak(ctx: CanvasRenderingContext2D, l: Layout, theme: Theme): void {
  const xc = breakX(l);
  const top = breakTop(l);
  const bottom = py(l, WORLD.tankBottom) + 6;
  const amp = 4;
  const step = 8;
  const zig = (dx: number) => {
    ctx.moveTo(xc + dx, top);
    for (let y = top, i = 0; y < bottom; y += step, i++) ctx.lineTo(xc + dx + (i % 2 ? amp : -amp), Math.min(bottom, y + step));
  };
  ctx.save();
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(xc - 3, top, 6, bottom - top);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  zig(-(BREAK_HALF - amp - 1));
  zig(BREAK_HALF - amp - 1);
  ctx.stroke();
  ctx.restore();
}

/**
 * Tavan çizgisi: sahnenin kendi metre ölçeğinde, tepe basıncının buhar basıncına indiği yükseklikte
 * (yüzeyin (p_atm − p_v)/ρg − h üstünde) yatay kırmızı çizgi. Tepe ile çizgi arasındaki düşey
 * açıklık, tepedeki basıncın buhar basıncından payıdır (pay = ρg × açıklık); tepe kıvrımından
 * çizgiye kesikli bir okla gösterilir. Akış yokken hortum dolu değildir: çizgi de yoktur.
 * Tepe tutamacı çizginin üstüne gelince çizgi tutamacın iki yanında kesilir: tutamaç çizgiyi örtmez,
 * çizgi tutamacın arkasından geçer gibi okunur.
 */
function drawCeiling(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  if (!hasCeiling(s.region)) return;
  const y = py(l, s.ceiling);
  ctx.save();
  ctx.strokeStyle = theme.bad;
  ctx.lineWidth = 2;
  for (const [from, to] of ceilingSegments(l, s)) {
    ctx.beginPath();
    ctx.moveTo(from, y);
    ctx.lineTo(to, y);
    ctx.stroke();
  }
  const mid = crestMid(l, s.crest);
  const top = py(l, s.crest) - hoseWidth(l) / 2;
  if (ceilingGap(l, s.crest, s.ceiling) > hoseWidth(l) / 2 + 8) {
    ctx.strokeStyle = withAlpha(s.region === 'nearLimit' ? theme.warn : theme.staticPale, 0.85);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(mid.x, top - 2);
    ctx.lineTo(mid.x, y + 3);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(mid.x - 4, y + 7);
    ctx.lineTo(mid.x, y + 2);
    ctx.lineTo(mid.x + 4, y + 7);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Tavan çizgisinin parçaları [x başı, x sonu] (px). Kilit açıkken tepe tutamacının dairesi çizgiye
 * değiyorsa çizgi tutamacın çevresinde (yarıçap + 3 px) kesilir.
 */
export function ceilingSegments(l: Layout, s: Pick<SceneState, 'crest' | 'ceiling' | 'locked'>): Array<[number, number]> {
  const left = px(l, -l.tankWidth - WORLD.leftRoom) + 2;
  const right = px(l, WORLD.rightRoom) - 2;
  const handle = crestHandle(l, s.crest);
  if (s.locked || Math.abs(handle.y - py(l, s.ceiling)) > HANDLE_R + 2) return [[left, right]];
  return [
    [left, handle.x - HANDLE_R - 3],
    [handle.x + HANDLE_R + 3, right],
  ];
}

function toneColor(theme: Theme, tone: Tone): string {
  return { pale: theme.staticPale, dynamic: theme.dynamic, text: theme.text, muted: theme.muted, warn: theme.warn, bad: theme.bad }[
    tone
  ];
}

const fontOf = (size: number, bold: boolean) => `${bold ? 'bold ' : ''}${size}px ${FONT}`;

function canvasMeasure(ctx: CanvasRenderingContext2D): Measure {
  return (text, size, weight) => {
    ctx.font = fontOf(size, weight >= 600);
    return ctx.measureText(text).width;
  };
}

/** Sahneyi çizer; tuvale yazılan yazıları (yerleşimleriyle) döndürür. */
export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  const water = theme.staticColor;
  const flowing = s.region !== 'noFlow';
  const running = s.region === 'flowing' || s.region === 'nearLimit';
  const surfaceY = py(l, 0);
  const holeY = py(l, -s.drop);
  const wl = tankLeft(l);
  const wr = px(l, 0);

  // Yüzey çizgisi (kesikli): h ve H buradan ölçülür.
  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = withAlpha(theme.staticPale, 0.45);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(wl, surfaceY);
  ctx.lineTo(px(l, WORLD.rightRoom) - 4, surfaceY);
  ctx.stroke();
  ctx.restore();

  // Depo: su, çeperler ve "daha da geniş" kesiği; sol çeperde delik.
  ctx.fillStyle = withAlpha(water, 0.55);
  ctx.fillRect(wl, surfaceY, wr - wl, py(l, WORLD.tankBottom) - surfaceY);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = Math.max(2, WORLD.wall * l.scale);
  ctx.beginPath();
  ctx.moveTo(wl, py(l, WORLD.rim));
  ctx.lineTo(wl, py(l, WORLD.tankBottom));
  ctx.lineTo(wr, py(l, WORLD.tankBottom));
  ctx.lineTo(wr, py(l, WORLD.rim));
  ctx.stroke();
  tankBreak(ctx, l, theme);
  // Delik çeperde her zaman açıktır; akış yokken de (yüzeyin üstünde ya da düzeyinde) boş görünür.
  // Ağzın hemen altındaki delik (h −0,5 ve −0,4) çeperin tepesini silmez: üst kenarı ağzın 2 px altında kırpılır.
  const holeTop = Math.max(holeY - 3, py(l, WORLD.rim) + HOLE_RIM_GAP);
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(wl - 4, holeTop, 8, holeY + 3 - holeTop);

  drawCeiling(ctx, l, s, theme);

  // Hortum ve içindeki su.
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  hosePath(ctx, l, s.crest, s.drop);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = hoseWidth(l);
  ctx.stroke();
  ctx.lineWidth = waterWidth(l);
  if (running) {
    hosePath(ctx, l, s.crest, s.drop);
    ctx.strokeStyle = water;
    ctx.stroke();
  } else if (s.region === 'invalid') {
    // Model bu bölgeyi hesaplamaz: hortumdaki su soluk ve kesikli, sifon jeti yok.
    hosePath(ctx, l, s.crest, s.drop);
    ctx.setLineDash([5, 6]);
    ctx.strokeStyle = withAlpha(water, 0.45);
    ctx.stroke();
  } else {
    // Akış yok: hortum dolu değil; depodaki kolda su yüzey düzeyinde.
    const xa = px(l, WORLD.intakeX);
    ctx.strokeStyle = water;
    ctx.beginPath();
    ctx.moveTo(xa, py(l, WORLD.intakeZ));
    ctx.lineTo(xa, surfaceY);
    ctx.stroke();
  }
  ctx.restore();

  // Jetler: uçuş süresi boyunca, yatay boyu V·T (sabit ölçek).
  if (flowing) jet(ctx, l, holeJetStart(l), -s.drop, s.vHole, -1, theme.staticPale);
  if (running) jet(ctx, l, siphonJetStart, -s.drop, s.vSiphon, 1, theme.staticPale);

  // Delik ile sifonun ağzı aynı derinlikte: kesikli düzey çizgisi.
  ctx.save();
  ctx.setLineDash([2, 4]);
  ctx.strokeStyle = withAlpha(theme.dynamic, 0.75);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(wl, holeY);
  ctx.lineTo(px(l, WORLD.downX) - 6, holeY);
  ctx.stroke();
  ctx.restore();

  // h ölçüsü: depo içinde, sol çeperin yanında.
  if (s.drop > 0) {
    const dx = dropBarX(l);
    ctx.strokeStyle = theme.dynamic;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(dx, surfaceY);
    ctx.lineTo(dx, holeY);
    ctx.moveTo(dx - 4, surfaceY);
    ctx.lineTo(dx + 4, surfaceY);
    ctx.moveTo(dx - 4, holeY);
    ctx.lineTo(dx + 4, holeY);
    ctx.stroke();
  }

  // Yazılar
  const labels = placeLabels(l, s, canvasMeasure(ctx));
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = fontOf(label.size, label.bold);
    ctx.textAlign = label.align;
    ctx.fillStyle = toneColor(theme, label.tone);
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Renk anahtarı (görünümün altındaki liste). */
export const LEGEND = [
  { swatch: 'water', text: 'Jetler 0,35\u202fs uçuş boyunca çizilir: boyu hızla orantılı' },
  { swatch: 'drop', text: 'h: yüzeyden çıkışa düşü; delik ve sifonun ucu aynı derinlikte' },
  { swatch: 'ceiling', text: 'Kırmızı çizgi: tepe buraya çıkarsa basıncı buhar basıncına iner. Aradaki açıklık basınç payıdır' },
] as const;
