import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONCEPTS } from './support/page';

/**
 * "Önce izle" düzeni: sözlüğü olan dersin her sayfası gerçek nesnelerle anlatılan bir sahneyle açılır, her formülünün günlük
 * dille bir cümlesi vardır. Açıklamasız sembolü derlemenin kendisi durdurur (`src/lib/explain/explain.ts`).
 */
const ROOT = path.resolve(import.meta.dirname, '../..');
const courses = readdirSync(path.join(ROOT, 'src/content/glossary/makine')).map((file) => `makine/${path.basename(file, '.yaml')}/`);
const pages = CONCEPTS.filter(({ file }) => courses.some((course) => file.includes(`/${course}`))).map((concept) => ({ slug: path.basename(concept.file, '.mdx'), data: concept.data }));

describe('canlı anlatım', () => {
  it('sözlüğü olan her derste sayfa vardır', () => {
    expect(pages.length).toBeGreaterThan(0);
  });

  it.each(pages)('$slug: sahnesi, altyazıları ve her formülünün günlük dilde cümlesi var', ({ slug, data }) => {
    expect(data.story?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(existsSync(path.join(ROOT, `src/components/story/scenes/${slug}.svelte`))).toBe(true);
    expect(data.formulas.filter(({ says }) => !says).map(({ id }) => id)).toEqual([]);
  });

  it('sahnesi olup sayfası olmayan dosya yok', () => {
    const scenes = readdirSync(path.join(ROOT, 'src/components/story/scenes')).map((file) => path.basename(file, '.svelte'));
    expect(scenes.filter((scene) => !CONCEPTS.some(({ file, data }) => path.basename(file, '.mdx') === scene && data.story))).toEqual([]);
  });
});
