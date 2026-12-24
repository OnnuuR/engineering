import { createHash } from 'node:crypto';
import { refuseRawSub } from './label-runs';

/**
 * Tuvale yapılan her şeyin sırasıyla dökümü: yöntem çağrıları, özellik atamaları, `Path2D`
 * ve renk geçişi çağrıları. İki çizimin döküm özeti aynıysa tuvale aynı şeyi, aynı sırayla
 * çizmişlerdir. Sayılar 1e-6'ya yuvarlanır: özet kayan nokta artığına değil çizime bağlıdır.
 */
type Entry = readonly unknown[];

function normalize(value: unknown): unknown {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 1e6) / 1e6 : String(value);
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    const id = (value as { traceId?: number }).traceId;
    if (id !== undefined) return `#${id}`;
  }
  return value;
}

export interface CallTrace {
  ctx: CanvasRenderingContext2D;
  /** `Path2D` yerine `vi.stubGlobal('Path2D', ...)` ile konacak sınıf */
  Path2D: new () => object;
  entries: Entry[];
  /** Dökümün SHA-256 özeti */
  digest(): string;
}

export function callTrace(charWidth = 7.2): CallTrace {
  const entries: Entry[] = [];
  let next = 0;
  const log = (...entry: unknown[]) => entries.push(entry.map(normalize));
  let font = '10px sans-serif';

  const traced = (kind: string, extra: Record<string, unknown> = {}) => {
    const id = next++;
    const target: Record<string, unknown> = { traceId: id, ...extra };
    return new Proxy(target, {
      get(object, key) {
        if (typeof key === 'symbol' || key in object) return object[key as string];
        return (...args: unknown[]) => log(`${kind}#${id}`, key, ...args);
      },
    });
  };

  const ctx = new Proxy({} as Record<string, unknown>, {
    get(state, key) {
      if (typeof key === 'symbol') return undefined;
      if (key in state) return state[key];
      return (...args: unknown[]) => {
        if (key === 'createLinearGradient') {
          const gradient = traced('gradient');
          log(key, ...args, gradient);
          return gradient;
        }
        log(key, ...args);
        if (key.endsWith('Text')) refuseRawSub(String(args[0]));
        if (key === 'measureText') {
          const px = Number(/([\d.]+)px/.exec(font)?.[1] ?? 10);
          return { width: [...String(args[0])].length * charWidth * (px / 11) };
        }
        return undefined;
      };
    },
    set(state, key, value) {
      if (typeof key === 'symbol') return false;
      if (key === 'font') font = String(value);
      state[key] = value;
      log('=', key, value);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;

  const PathClass = class {
    constructor() {
      const path = traced('path');
      log('new Path2D', path);
      return path;
    }
  };

  return {
    ctx,
    Path2D: PathClass,
    entries,
    digest: () => createHash('sha256').update(JSON.stringify(entries)).digest('hex'),
  };
}
