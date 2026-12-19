import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { callTrace } from './support/call-trace';
import { closedPathDigests } from './support/venturi-trace';

const GOLDEN = JSON.parse(
  readFileSync(new URL('./support/venturi-closed-path.json', import.meta.url), 'utf8'),
) as Record<string, string>;

describe('sayfa düzeyindeki seçenek kapalıyken Venturi çizimi', () => {
  it('her durumda, genişlikte ve çizim biçiminde tuvale 2b0813c ile aynı çağrıları aynı sırayla yapar', () => {
    expect(closedPathDigests()).toEqual(GOLDEN);
  });

  it('döküm, çizimdeki tek bir farkı yakalar', () => {
    const a = callTrace();
    const b = callTrace();
    a.ctx.fillRect(0, 0, 10, 10);
    b.ctx.fillRect(0, 0, 10, 10.001);
    expect(a.digest()).not.toBe(b.digest());
    a.ctx.globalAlpha = 0.5;
    expect(a.entries.at(-1)).toEqual(['=', 'globalAlpha', 0.5]);
  });
});
