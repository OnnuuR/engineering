import { CEMENTITE_IN_PEARLITE, EUTECTOID_C, EUTECTOID_T, FERRITE_MAX, IRON_T, ROOM_T, type Phase } from '@/lib/physics/ironcarbon';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  BOX_FULL, BOX_W, C_FULL, LAMELLA_PITCH, T_BOTTOM, coreRadius, fulcrumX, grainCentres, hatch, hexagon, place, type Layout, type Pixel,
} from './geometry';
import { AUSTENITE_FIELD, BOUNDARIES, POINT_R, placeLabels, type Placed, type Scene, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'ferrite', text: 'Ferrit (α)' },
  { swatch: 'austenite', text: 'Östenit (γ)' },
  { swatch: 'cementite', text: 'Sementit (Fe₃C)' },
  { swatch: 'pearlite', text: 'Perlit: ferrit ile sementitin katmanları' },
  { swatch: 'first', text: 'İlk ferrit, ilk sementit: perlitten önce ayrılan; tahterevallideki pay perlitin içindekini de sayar' },
  { swatch: 'arm', text: 'Kolun rengi: payını verdiği fazın rengi' },
  { swatch: 'arrow', text: "Ok: sementitin ucu %6,70'te, çizimin dışında; alttaki tahterevalli bütün çizgidir" },
] as const;

function path(ctx: CanvasRenderingContext2D, points: readonly Pixel[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, ...points: Pixel[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  path(ctx, points);
  ctx.closePath();
  ctx.fill();
}

function dot(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, radius: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

export const phaseColors = (theme: Theme): Record<Phase, string> => ({ ferrit: theme.staticColor, östenit: theme.dynamic, sementit: theme.text });

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const colors = phaseColors(theme);
  drawDiagram(ctx, l, s, theme, colors);
  if (s) drawSeesaw(ctx, l, s, theme, colors);
  drawMicrostructure(ctx, l, s, theme, colors);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, ...colors };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawDiagram(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, colors: Record<Phase, string>): void {
  const { plot } = l;
  shape(ctx, withAlpha(colors.östenit, 0.16), AUSTENITE_FIELD.map(([c, t]) => place(l, c, t)));
  // Ferritin bölgesi gerçekten bu kadar dardır: en geniş yerinde %0,022 karbon.
  const foot = (FERRITE_MAX * (T_BOTTOM - ROOM_T)) / (EUTECTOID_T - ROOM_T);
  shape(ctx, colors.ferrit, [place(l, 0, IRON_T), place(l, FERRITE_MAX, EUTECTOID_T), place(l, foot, T_BOTTOM), place(l, 0, T_BOTTOM)]);
  for (const [[c1, t1], [c2, t2]] of BOUNDARIES) line(ctx, theme.muted, 1.5, place(l, c1, t1), place(l, c2, t2));
  dot(ctx, theme.muted, place(l, EUTECTOID_C, EUTECTOID_T), 3);
  const bottom = plot.y + plot.h;
  line(ctx, theme.muted, 1.5, [plot.x, plot.y - 4], [plot.x, bottom], [plot.x + plot.w, bottom]);
  if (!s) return;
  const [left, right] = s.ends;
  const at = place(l, s.c, s.t);
  if (right) {
    // Her kol, payını verdiği fazın rengindedir: soldaki fazınki sağ koldur.
    const seen = Math.min(right.c, C_FULL);
    const [from, to] = [place(l, left.c, s.t), place(l, seen, s.t)];
    line(ctx, colors[right.phase], 3, from, at);
    line(ctx, colors[left.phase], 3, at, to);
    dot(ctx, colors[left.phase], from, 4);
    if (right.c <= C_FULL) dot(ctx, colors[right.phase], to, 4);
    // Sementitin ucu diyagramın dışındadır (%6,70): çizgi sağ kenarda okla sürer.
    else shape(ctx, colors[right.phase], [[to[0] + 4, to[1]], [to[0] - 6, to[1] - 5], [to[0] - 6, to[1] + 5]]);
  }
  dot(ctx, BACKDROP, at, POINT_R);
  dot(ctx, theme.text, at, POINT_R - 2);
}

function drawSeesaw(ctx: CanvasRenderingContext2D, l: Layout, s: Scene, theme: Theme, colors: Record<Phase, string>): void {
  const [left, right] = s.ends;
  if (!right) return;
  const { x1, x2, y } = l.beam;
  const f = fulcrumX(l, left.c, s.c, right.c);
  line(ctx, colors[right.phase], 4, [x1, y], [f, y]);
  line(ctx, colors[left.phase], 4, [f, y], [x2, y]);
  for (const [end, x] of [[left, x1], [right, x2]] as const) {
    const h = end.share * BOX_FULL;
    ctx.fillStyle = colors[end.phase];
    ctx.fillRect(x - BOX_W / 2, y - 2 - h, BOX_W, h);
  }
  shape(ctx, theme.muted, [[f, y + 2], [f + 8, y + 13], [f - 8, y + 13]]);
}

/** Katmanların doğrultusu taneden taneye değişir; rastgele değildir, aynı durum aynı kareyi verir. */
const grainAngle = (i: number): number => (i * 2.4) % Math.PI;

function drawMicrostructure(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, colors: Record<Phase, string>): void {
  const { micro } = l;
  const soft = (phase: Phase): string => (phase === 'sementit' ? colors.sementit : withAlpha(colors[phase], 0.6));
  ctx.save();
  ctx.beginPath();
  ctx.rect(micro.x, micro.y, micro.w, micro.h);
  ctx.clip();
  if (s) {
    ctx.fillStyle = BACKDROP;
    ctx.fillRect(micro.x, micro.y, micro.w, micro.h);
    ctx.fillStyle = soft(s.structure.shell);
    ctx.fillRect(micro.x, micro.y, micro.w, micro.h);
  }
  grainCentres(l).forEach((centre, i) => {
    if (s && s.structure.core > 0) {
      const core = hexagon(centre, coreRadius(micro.radius, s.structure.core));
      shape(ctx, BACKDROP, core);
      shape(ctx, soft(s.structure.coreKind === 'perlit' ? 'ferrit' : 'östenit'), core);
      if (s.structure.coreKind === 'perlit') {
        for (const [from, to] of hatch(core, centre, grainAngle(i), LAMELLA_PITCH)) line(ctx, colors.sementit, LAMELLA_PITCH * CEMENTITE_IN_PEARLITE, from, to);
        // Perlitin ferriti ile çevresindeki ferrit aynı renktedir: adanın kenarı ince çizgiyle ayrılır.
        if (s.structure.shell === 'ferrit') line(ctx, BACKDROP, 1, ...core, core[0]!);
      }
    }
    // Tane sınırı: ağ yoksa (tek yapı) ve kilitliyken taneler ince çizgiyle ayrılır.
    if (!s || s.structure.core === 0 || s.structure.core === 1) {
      const edge = hexagon(centre, micro.radius);
      line(ctx, s ? BACKDROP : theme.border, 1.5, ...edge, edge[0]!);
    }
  });
  ctx.restore();
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(micro.x, micro.y, micro.w, micro.h);
}
