import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile } from 'svelte/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as canvas from '@/components/sims/shared/canvas';
import type { Measure } from '@/components/sims/shared/canvas';
import * as grammar from '@/lib/symbols';
import { recordingCanvas } from './support/recording-canvas';

/** Derlenmiş sunucu kodunun içe aktardığı iç modül; tip bildirimi yoktur. */
const internal = (await import('svelte/internal/server' as string)) as object;

/** Vitest'te Svelte eklentisi yoktur: dosya burada derlenir, işaretleme sunucu çıktısından okunur. */
describe('SVG çizimindeki yazı (`SvgText.svelte`)', () => {
  const file = fileURLToPath(new URL('../../src/components/sims/shared/SvgText.svelte', import.meta.url));
  const source = readFileSync(file, 'utf8');
  const { js, warnings } = compile(source, { filename: file, generate: 'server' });
  /** Derlenmiş kod işlev olarak koşar: içe aktardıkları gerçek modüllerdir, adıyla dışa aktardığını döndürür. */
  const run = new Function(
    'modules',
    js.code
      .replace(/^import (?:\* as )?(.+) from '(.+)';$/gm, "const $1 = modules['$2'];")
      .replace(/^export default /m, '')
      .replace(/^export (\{.+\});$/m, '') + `\nreturn ${/^export (\{.+\});$/m.exec(js.code)![1]};`,
  );
  type Snippet = (writer: { push(part: string): void }, value: string) => void;
  const { svgHalo, svgMeasure, svgText } = run({ 'svelte/internal/server': internal, '@/lib/symbols': grammar, './canvas': canvas }) as {
    svgHalo: Snippet;
    svgMeasure(root: Element): Measure;
    svgText: Snippet;
  };
  const markup = (value: string, snippet = svgText): string => {
    const parts: string[] = [];
    snippet({ push: (part) => parts.push(part) }, value);
    return parts.join('').replace(/<!--.*?-->/g, '').trim();
  };

  it('alt simge küçük boyla iner, ardındaki yazı satırına geri çıkar', () => {
    expect(markup('F_c = 5 N')).toBe('<tspan>F</tspan><tspan dy="0.2em" font-size="75%">c</tspan><tspan dy="-0.15em"> = 5 N</tspan>');
    expect(markup('gerçek sahne')).toBe('<tspan>gerçek sahne</tspan>');
    // `dy` parçanın kendi boyuyla ölçülür: iniş 0,2 × 0,75 em, çıkış 0,15 em.
    const shifts = [...markup('A₁/A₂ ile B₃ ve C').matchAll(/dy="(-?[\d.]+)em"( font-size)?/g)].map(([, dy, small]) => Number(dy) * (small ? 0.75 : 1));
    expect(shifts).toHaveLength(6);
    expect(shifts.reduce((sum, dy) => sum + dy, 0)).toBeCloseTo(0, 9);
  });

  it('hale yazının ayrı çizilen kopyasıdır: çizgi kopyanındır, tuvaldeki haleyle aynı renk ve kalınlıktadır', () => {
    expect(markup('s1-hand', svgHalo)).toBe(`<use href="#s1-hand" stroke="${canvas.BACKDROP}" stroke-width="4" stroke-linejoin="round"></use>`);
    expect(markup('F_c = 5 N')).not.toContain('stroke');
  });

  it('uyarısız derlenir ve tarayıcıda SVG öğesi olarak kurulur', () => {
    expect(warnings).toEqual([]);
    // HTML ad alanında kurulan `tspan` ile `use` çizilmez.
    const { code } = compile(source, { filename: file, generate: 'client' }).js;
    for (const tag of ['tspan', 'use']) expect(code).toMatch(new RegExp(`\\$\\.from_svg\\(\`<${tag}[ >]`));
  });

  describe('ölçüsü', () => {
    const { ctx } = recordingCanvas();
    const page = (context: CanvasRenderingContext2D | null, letterSpacing: string, wordSpacing: string) => {
      vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
      vi.stubGlobal('getComputedStyle', () => ({ letterSpacing, wordSpacing }));
      return svgMeasure({} as Element);
    };
    afterEach(() => vi.unstubAllGlobals());

    it('tuval açılamazsa kaba bir ölçü verir', () => {
      expect(page(null, 'normal', '0px')('T_H', 10, 400)).toBeCloseTo(2 * 10 * 0.7, 9);
    });

    it('tuvalin ölçüsüdür; açılmış harf aralığı görünen harf, sözcük aralığı boşluk başına eklenir', () => {
      const plain = canvas.measureIn(ctx)('T_H = 5', 14, 700);
      expect(page(ctx, 'normal', '0px')('T_H = 5', 14, 700)).toBeCloseTo(plain, 9);
      // "TH = 5": altı harf, iki boşluk
      expect(page(ctx, '2px', '3px')('T_H = 5', 14, 700)).toBeCloseTo(plain + 6 * 2 + 2 * 3, 9);
    });
  });
});
