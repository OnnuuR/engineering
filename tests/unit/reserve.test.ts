import { readdir, readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import data from '@/data/island-reserve.json';
import { reserveFor, reserveStyle } from '@/lib/layout/reserve';
import { RESERVE_WIDTHS } from '@/lib/layout/reserve-ladder';

const ROOT = new URL('../../', import.meta.url);
const CONCEPTS = new URL('src/content/concepts/', ROOT);
const TEMPLATE = new URL('src/pages/[discipline]/[course]/[topic]/[concept].astro', ROOT);

/** Derlenen (taslak olmayan) kavramların kimlikleri; ön bilgi düz metin olarak okunur. */
async function builtConceptIds(): Promise<string[]> {
  const files = (await readdir(CONCEPTS, { recursive: true })).filter((file) => file.endsWith('.mdx'));
  const ids: string[] = [];
  for (const file of files) {
    const frontMatter = /^---\n([\s\S]*?)\n---/.exec(await readFile(new URL(file, CONCEPTS), 'utf8'))?.[1] ?? '';
    const id = /^canonical_id:\s*(\S+)\s*$/m.exec(frontMatter)?.[1];
    expect(id, `${file}: canonical_id`).toBeDefined();
    if (!/^status:\s*draft\s*$/m.test(frontMatter)) ids.push(id!);
  }
  return ids;
}

describe('adalar için ayrılan yer', () => {
  it('ölçüm dosyası merdivenin genişlikleriyle yazılmıştır', () => {
    // Merdiven değişip dosya yeniden ölçülmediyse değerler yanlış kademelere düşer.
    expect(data.widths).toEqual([...RESERVE_WIDTHS]);
  });

  it('merdiven artan sıradadır ve telefonun en dar genişliğinden başlar', () => {
    // Betik ve şablon "genişliği aşmayan en büyük kademe"yi seçer; sıra bozulursa değerler kayar.
    expect(RESERVE_WIDTHS[0]).toBe(320);
    for (const [rung, width] of RESERVE_WIDTHS.entries()) {
      if (rung > 0) expect(width, `${width} px`).toBeGreaterThan(RESERVE_WIDTHS[rung - 1]!);
    }
  });

  it('iki sütunlu tezgâhın kırılma noktası (60rem) bir kademedir', async () => {
    // Laboratuvarın boyu 960 px'te tek sütundan iki sütuna geçerken birden değişir; alttaki kademenin
    // değeri 960-1279 px'te tek sütunlu boyu ayırır ve sözleşmeyi bozardı.
    const lab = await readFile(new URL('src/components/learn/ConceptLab.svelte', ROOT), 'utf8');
    expect(lab).toContain("WIDE_QUERY = '(min-width: 60rem)'");
    expect(RESERVE_WIDTHS).toContain(60 * 16);
  });

  it('her kaydın iki adası için kademe başına bir pozitif değer vardır', () => {
    const entries = Object.entries(data.concepts);
    expect(entries.length).toBeGreaterThan(0);
    for (const [id, entry] of entries) {
      for (const island of ['lab', 'quiz'] as const) {
        expect(entry[island], `${id} ${island}`).toHaveLength(RESERVE_WIDTHS.length);
        for (const rem of entry[island]) {
          expect(Number.isFinite(rem) && rem > 0, `${id} ${island}: ${rem}`).toBe(true);
        }
      }
    }
  });

  it('derlenen her kavram ölçülmüştür; kavramı olmayan kayıt yoktur', async () => {
    // Eksik kayıt derlemeyi kırmaz (ölçüm derlenmiş sayfayı ister): sayfa yer ayırmadan çıkar ve
    // çapayla açıldığında zıplar. Düzeltmesi: `pnpm build && pnpm reserve`.
    const ids = await builtConceptIds();
    expect(ids.length).toBeGreaterThan(0);
    expect(Object.keys(data.concepts).sort()).toEqual(ids.sort());
  });

  it('şablonda ilkinden sonraki her kademe için bir medya sorgusu vardır; fazlası yoktur', async () => {
    const template = await readFile(TEMPLATE, 'utf8');
    const selected = [...template.matchAll(/--reserve: var\(--reserve-(\d+), auto\)/g)].map((match) => Number(match[1]));
    expect(selected).toEqual(RESERVE_WIDTHS.map((_, rung) => rung));
    for (const [rung, width] of RESERVE_WIDTHS.entries()) {
      if (rung === 0) continue;
      const query = `@media (min-width: ${width / 16}rem) {\n    .lab-slot,\n    .quiz-slot {\n      --reserve: var(--reserve-${rung}, auto);`;
      expect(template, `${width} px`).toContain(query);
    }
  });

  it('ölçülmüş kavramın değerlerini verir, ölçülmemiş kavram için null döner', () => {
    const [id, entry] = Object.entries(data.concepts)[0]!;
    expect(reserveFor(id)).toEqual(entry);
    expect(reserveFor('me.olmayan.kavram')).toBeNull();
    // Nesnenin kendi anahtarı olmayan adlar da kayıt sayılmaz.
    expect(reserveFor('constructor')).toBeNull();
  });

  it('kademe başına bir özel özellik yazar', () => {
    expect(reserveStyle([123, 109.5])).toBe('--reserve-0:123rem;--reserve-1:109.5rem');
    expect(reserveStyle([])).toBe('');
  });
});
