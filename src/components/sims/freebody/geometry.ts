import { ARM, cable, solveArm } from '@/lib/physics/arm';
import { balancedOf, faultOf, isolated, PULL_RANGE, CUTS, type Fault, type FreebodyParams, type SiteId } from '@/lib/sim/freebody.sim';
import { arrow, type Pt } from '../statics/geometry';

/** Sahne yerleşimi [px]. Dar tuvalde diyagram gerçek sahnenin altında, geniş tuvalde yanındadır. */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** 1 m [px] */
  metre: number;
  /** 1 N [px]; sabit: en büyük kuvvet (460 N) ve A_x'in en uzun hâli (368 N) iki tuvale de sığar */
  newton: number;
  /** Mafsal: gerçek sahnede ve diyagramda */
  scene: Pt;
  body: Pt;
}

/** Büyüklüğü daha bilinmeyen okun boyu [px]: ölçekli değildir, bu yüzden kesik çizilir. */
export const UNKNOWN = 48;
/** Kolun yarı kalınlığı ve sınırın kola uzaklığı [px] */
export const HALF = 6;
export const MARGIN = 12;
/** Duvarın yüzü mafsaldan [px]; askının boyu; tabela */
export const WALL = 14;
export const HANGER = 34;
export const SIGN = { width: 54, height: 24 };
const COMPACT_LEFT = 106;
const COMPACT_RIGHT = 20;
/** Diyagramdaki mafsalın altında kalan yer: tabelanın 240 N'luk oku ve düşen kolun payı */
const BELOW = 88;

export function layoutOf(width: number, height: number): Layout {
  const compact = width < 520;
  if (compact) {
    const metre = Math.min((width - COMPACT_LEFT - COMPACT_RIGHT) / ARM.length, (height - 20 - HANGER - SIGN.height - 74 - BELOW) / ARM.rise);
    return { width, height, compact, metre, newton: 0.23, scene: { x: COMPACT_LEFT, y: 20 + ARM.rise * metre }, body: { x: COMPACT_LEFT, y: height - BELOW } };
  }
  const y = height * 0.68;
  const metre = Math.min(140, (y - 50) / ARM.rise, (width - 220) / (2 * ARM.length));
  return { width, height, compact, metre, newton: 0.27, scene: { x: 46, y }, body: { x: width - 40 - ARM.length * metre, y } };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Gösterinin iki bölümü: sınırın çizilen payı ve kolun çekilme payı (0-1). */
export const progress = (pull: number) => ({
  traced: clamp01(pull / CUTS),
  moved: clamp01((pull - CUTS) / (PULL_RANGE.max - CUTS)),
});

/** Eksik tepkinin sonucu: kol hangi ucu çevresinde döner [derece, saat yönü artı] ya da nereye gider [px]. */
export const FALL = 7;
export const SLIDE = 22;
/** İki tepki de yoksa kolun bütünü iner: hiçbir ucu yerinde tutulmaz. */
export const DROP = 22;
const MOTION: Partial<Record<Fault, 'free' | 'pin' | 'slide' | 'drop'>> = { bothNone: 'drop', ropeNone: 'free', pinNone: 'pin', pinUp: 'slide' };

export type MarkId = 'ax' | 'ay' | 'm' | 't' | 'p' | 'pUp' | 'g' | 'w';
export interface ForceMark {
  id: MarkId;
  /** Hangi seçimden geldiği: ikinci bırakışta o okun üstü çizilir */
  site: SiteId;
  tone: 'load' | 'reaction';
  at: Pt;
  ux: number;
  uy: number;
  anchor: 'tail' | 'tip';
  length: number;
  /** Bilinen büyüklük [N]; `null`: daha bilinmiyor, kesik ve ölçeksiz çizilir */
  value: number | null;
}

export interface Body {
  /** Mafsal ucu, boştaki uç, orta, askı noktası: kol düşerken de kolun üstündedir */
  a: Pt;
  b: Pt;
  c: Pt;
  h: Pt;
  /** Kolun eğimi [derece] */
  turn: number;
  marks: ForceMark[];
}

/** Diyagramdaki kol ve okları. `fall`: 0 bırakıldığı an, 1 son kare. */
export function bodyOf(l: Layout, p: FreebodyParams, fall = 1): Body {
  const { moved } = progress(p.pull);
  const start = { x: l.scene.x + (l.body.x - l.scene.x) * moved, y: l.scene.y + (l.body.y - l.scene.y) * moved };
  const len = ARM.length * l.metre;
  const fault = isolated(p) && p.release ? faultOf(p) : null;
  const motion = fault ? MOTION[fault] : undefined;
  const turn = motion === 'free' ? FALL * fall : motion === 'pin' ? -FALL * fall : 0;
  const rad = (turn * Math.PI) / 180;
  const u = { x: Math.cos(rad), y: Math.sin(rad) };
  const end = { x: start.x + len, y: start.y };
  const a = motion === 'pin' ? { x: end.x - u.x * len, y: end.y - u.y * len } : { x: start.x - (motion === 'slide' ? SLIDE * fall : 0), y: start.y + (motion === 'drop' ? DROP * fall : 0) };
  const on = (s: number): Pt => ({ x: a.x + u.x * s, y: a.y + u.y * s });
  const [b, c, h] = [on(len), on(len / 2), on(p.d * l.metre)];

  const marks: ForceMark[] = [];
  if (isolated(p)) {
    const known = balancedOf(p);
    const q = solveArm(p.d);
    const { sin, cos } = cable(ARM);
    const px = (n: number | null) => (n === null ? UNKNOWN : n * l.newton);
    const add = (id: MarkId, site: SiteId, at: Pt, dir: readonly [number, number], anchor: 'tail' | 'tip', value: number | null) =>
      marks.push({ id, site, tone: site === 'hang' || site === 'other' ? 'load' : 'reaction', at, ux: dir[0], uy: dir[1], anchor, value, length: px(value) });
    if (p.pin === 'two' || p.pin === 'moment') add('ax', 'pin', a, [1, 0], 'tip', known ? q.ax : null);
    if (p.pin !== 'none') add('ay', 'pin', a, [0, -1], 'tail', known ? q.ay : null);
    if (p.pin === 'moment') add('m', 'pin', a, [0, 0], 'tail', null);
    if (p.rope === 'along') add('t', 'rope', b, [-cos, -sin], 'tail', known ? q.tension : null);
    if (p.rope === 'push') add('t', 'rope', b, [cos, sin], 'tip', null);
    if (p.rope === 'vertical') add('t', 'rope', b, [0, -1], 'tail', null);
    if (p.rope === 'axial') add('t', 'rope', { x: b.x, y: b.y - HALF - 7 }, [-1, 0], 'tail', null);
    if (p.hang === 'down' || p.hang === 'both') add('p', 'hang', { x: h.x, y: h.y + 5 }, [0, 1], 'tail', ARM.load);
    if (p.hang === 'up' || p.hang === 'both') add('pUp', 'hang', h, [0, -1], 'tail', ARM.load);
    if (p.other === 'arm') add('g', 'other', c, [0, 1], 'tip', ARM.weight);
    if (p.other === 'sign') add('w', 'other', { x: h.x + (p.hang === 'none' || p.hang === 'up' ? 0 : 14), y: h.y + 5 }, [0, 1], 'tail', ARM.load);
  }
  return { a, b, c, h, turn, marks };
}

/** Çizilen okun iki ucu (M yayının okları yoktur). */
export function segmentOf(m: ForceMark): { from: Pt; to: Pt } {
  const { tail, tip } = arrow(m.at, m.ux, m.uy, m.length, m.anchor);
  return { from: tail, to: tip };
}

/** Gerçek sahnedeki üç kesimin numaraları: mesnedin üstünde değil, sınırın dışında durur. */
export function sceneCuts(l: Layout, d: number): Pt[] {
  const { x, y } = l.scene;
  return [
    { x: x - 2, y: y + 23 },
    { x: Math.min(x + ARM.length * l.metre + 14, l.width - 12), y: y - 21 },
    { x: x + d * l.metre + 13, y: y + 22 },
  ];
}
