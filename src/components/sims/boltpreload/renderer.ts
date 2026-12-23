import { PROOF_LOAD } from '@/lib/physics/boltpreload';
import type { BoltParams } from '@/lib/sim/boltpreload.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { BACKDROP, FONT, haloText, mix, parseHex, withAlpha, type Theme } from '../shared/canvas';
import { FORCE_MAX, TICK, forceX, sectionOf, type Layout, type Section } from './geometry';
import { placeLabels, type Placed } from './labels';
import type { Texts } from './text';

/**
 * Cıvatalı bağlantının çizimi. Turuncu cıvatadaki çekme, mavi parçalardaki basma, pembe dış yük; renk koyuluğu ve çubuk
 * boyu kuvvetle orantılıdır. Altta iki çubuk bir denge denklemidir: cıvatadaki çekme = parçalardaki basma + dış yük.
 * Kilitliyken kesit açılıştaki hâliyle, çubuklar boş çizilir.
 */
export const LIGHT = '#ffe08a';
/** Yüksüz parçanın ve cıvatanın rengi */
export const PLATE = '#34415f';
export const STEEL = '#66728f';
/** İki rengin de doyduğu kuvvet [kN]: aynı kuvvet cıvatayı ve parçaları aynı oranda boyar */
const FULL = 40;

export const clampColor = (kn: number, theme: Theme): string => mix(parseHex(PLATE), parseHex(theme.staticColor), kn / FULL);
export const boltColor = (kn: number, theme: Theme): string => (kn > PROOF_LOAD ? theme.bad : mix(parseHex(STEEL), parseHex(theme.dynamic), kn / FULL));

type Point = readonly [number, number];
function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}
function line(ctx: CanvasRenderingContext2D, color: string, width: number, ...points: Point[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  trace(ctx, points);
  ctx.stroke();
}

function drawPlates(ctx: CanvasRenderingContext2D, l: Layout, s: Section, p: BoltParams, q: SimQuantities, theme: Theme): void {
  ctx.fillStyle = PLATE;
  ctx.fillRect(l.cx - l.half, s.top, 2 * l.half, s.upper - s.top);
  ctx.fillRect(l.cx - l.half, s.lower, 2 * l.half, s.bottom - s.lower);
  ctx.fillStyle = clampColor(q.clamp as number, theme);
  for (const side of s.cushion) {
    trace(ctx, side);
    ctx.closePath();
    ctx.fill();
  }
  // Dış yükten önceki yastık: aradaki şerit, boşalan basmadır.
  ctx.setLineDash([4, 4]);
  for (const side of s.before) line(ctx, withAlpha(theme.staticPale, 0.75), 1.5, ...side.slice(1, -1));
  ctx.setLineDash([]);
  if (q.open) drawLight(ctx, l, s);
  else line(ctx, BACKDROP, 1.5, [l.cx - l.half, l.cy], [l.cx + l.half, l.cy]);
}

/** Ayrılan parçaların arasından sızan ışık: parlak bant ve iki yanında sönen hale */
function drawLight(ctx: CanvasRenderingContext2D, l: Layout, s: Section): void {
  const reach = 20;
  for (const [from, to] of [[s.upper, s.upper - reach], [s.lower, s.lower + reach]] as const) {
    const glow = ctx.createLinearGradient(0, from, 0, to);
    glow.addColorStop(0, withAlpha(LIGHT, 0.55));
    glow.addColorStop(1, withAlpha(LIGHT, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, Math.min(from, to), l.width, reach);
  }
  ctx.fillStyle = LIGHT;
  ctx.fillRect(0, s.upper, l.width, s.lower - s.upper);
}

function drawBolt(ctx: CanvasRenderingContext2D, l: Layout, s: Section, color: string): void {
  const { shank, hole, head, headH, nutH, tail } = l.bolt;
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(l.cx - hole, s.top, 2 * hole, s.bottom - s.top);
  ctx.fillStyle = color;
  ctx.fillRect(l.cx - shank, s.top, 2 * shank, s.bottom - s.top + nutH + tail);
  for (const [y, h] of [[s.top - headH, headH], [s.bottom, nutH]] as const) {
    ctx.beginPath();
    ctx.roundRect(l.cx - head, y, 2 * head, h, 3);
    ctx.fill();
  }
  const dark = withAlpha(BACKDROP, 0.55);
  // Dişler: gövdenin alt yarısında ve somunun altında
  for (let y = s.bottom - 4; y > s.bottom - l.thick * 0.7; y -= 5) line(ctx, dark, 1, [l.cx - shank, y], [l.cx + shank, y - 2]);
  for (let y = s.bottom + nutH + tail - 2; y > s.bottom + nutH; y -= 5) line(ctx, dark, 1, [l.cx - shank, y], [l.cx + shank, y - 2]);
  // Başın ve somunun parçaya oturduğu yüzeyler ile somunun köşe çizgileri
  for (const y of [s.top, s.bottom]) line(ctx, BACKDROP, 1.5, [l.cx - head, y], [l.cx + head, y]);
  for (const x of [l.cx - head * 0.45, l.cx + head * 0.45]) {
    line(ctx, dark, 1, [x, s.top - headH], [x, s.top]);
    line(ctx, dark, 1, [x, s.bottom], [x, s.bottom + nutH]);
  }
}

function drawArrows(ctx: CanvasRenderingContext2D, l: Layout, s: Section, theme: Theme): void {
  const [most, shaft] = l.bolt.head > 30 ? [16, 7] : [12, 5];
  for (const { x, from, to } of s.arrows) {
    // Kısa okta uç da küçülür: gövde her boyda görünür.
    const tip = Math.min(most, 0.6 * Math.abs(to - from));
    const wing = 0.66 * tip;
    const neck = to + Math.sign(from - to) * tip;
    const stem = Math.min(shaft, wing);
    ctx.fillStyle = theme.mark;
    ctx.fillRect(x - stem / 2, Math.min(from, neck), stem, Math.abs(from - neck));
    trace(ctx, [[x, to], [x - wing, neck], [x + wing, neck]]);
    ctx.closePath();
    ctx.fill();
  }
}

/** Üstte cıvatadaki çekme, altta basma ve ardından dış yük: iki çubuk aynı yerde biter. Kesikli çizgi ön yüktür. */
function drawBars(ctx: CanvasRenderingContext2D, l: Layout, p: BoltParams, q: SimQuantities, locked: boolean, theme: Theme): void {
  const { x, top, h, gap } = l.bars;
  const second = top + h + gap;
  const bottom = second + h;
  ctx.fillStyle = withAlpha(theme.muted, 0.16);
  for (const y of [top, second]) ctx.fillRect(x, y, forceX(l, FORCE_MAX) - x, h);
  for (let kn = 0; kn <= FORCE_MAX; kn += TICK) line(ctx, theme.muted, 1, [forceX(l, kn), bottom + 1], [forceX(l, kn), bottom + 5]);
  if (!locked) {
    const [bolt, clamp] = [forceX(l, q.bolt as number), forceX(l, q.clamp as number)];
    ctx.fillStyle = theme.dynamic;
    ctx.fillRect(x, top, bolt - x, h);
    ctx.fillStyle = theme.staticColor;
    ctx.fillRect(x, second, clamp - x, h);
    ctx.fillStyle = theme.mark;
    ctx.fillRect(clamp, second, bolt - clamp, h);
  }
  // Koyu kılıf, iki çizgiyi dolu çubuğun üstünde de okutur.
  const limit = forceX(l, PROOF_LOAD);
  line(ctx, BACKDROP, 5, [limit, top - 3], [limit, top + h]);
  line(ctx, theme.bad, 2, [limit, top - 3], [limit, top + h]);
  const at = forceX(l, p.preload);
  line(ctx, BACKDROP, 5, [at, top - 4], [at, bottom + 4]);
  ctx.setLineDash([5, 3]);
  line(ctx, theme.text, 2, [at, top - 4], [at, bottom + 4]);
  ctx.setLineDash([]);
}

export interface Scene {
  params: BoltParams;
  q: SimQuantities;
  texts: Texts;
  locked: boolean;
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, { params, q, texts, locked }: Scene, theme: Theme): Placed[] {
  const section = sectionOf(l, params);
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  drawPlates(ctx, l, section, params, q, theme);
  drawArrows(ctx, l, section, theme);
  drawBolt(ctx, l, section, boltColor(q.bolt as number, theme));
  drawBars(ctx, l, params, q, locked, theme);
  const labels = placeLabels(l, params, q, texts, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Placed['tone'], string> = { bolt: theme.dynamic, clamp: theme.staticColor, load: theme.mark, text: theme.text, muted: theme.muted };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
  return labels;
}
