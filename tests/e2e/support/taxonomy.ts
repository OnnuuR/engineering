import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeInList } from '@/lib/content/listing';

/**
 * Taksonominin testlerin okuduğu küçük kesiti: konu dosyalarındaki kavram sırası ve hangi
 * kavramın sayfasının yazıldığı. Testler "henüz yazılmamış kavram"ı elle yazmaz, buradan türetir;
 * bir sayfa yazılınca test başka bir yazılmamış kavrama geçer.
 *
 * YAML'ın yalnızca `concepts:` listesindeki `canonical_id` ve `title` satırları, sayfaların ön bilgisinden de
 * kendi yerini bildirenler (`listing.after`) okunur; şema bu dosyaları derlemede ayrıca doğrular.
 */
const CONTENT = fileURLToPath(new URL('../../../src/content', import.meta.url));

function filesUnder(directory: string, extension: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith(extension))
    .map((file) => path.join(directory, file));
}

const unquote = (value: string): string => value.trim().replace(/^(['"])(.*)\1$/, '$2');

/** Konusunun yaml listesinde olmayan, yerini ön bilgisinde bildiren yayımlanmış sayfalar. */
function placedConcepts(): Array<{ topic: string; canonical_id: string; title: string; after: string }> {
  return filesUnder(path.join(CONTENT, 'concepts'), '.mdx').flatMap((file) => {
    const front = /^---\n([\s\S]*?)\n---/.exec(readFileSync(file, 'utf8'))?.[1] ?? '';
    const field = (name: string) => unquote(new RegExp(`^${name}:\\s*(.+)$`, 'm').exec(front)?.[1] ?? '');
    const after = /^listing:[\s\S]*?\bafter:\s*([\w.-]+)/m.exec(front)?.[1];
    if (!after || field('status') === 'draft') return [];
    return [{ topic: field('topic'), canonical_id: field('canonical_id'), title: field('title'), after }];
  });
}

/** Her konunun kavramları, sitedeki sırayla. */
function topicConcepts(): Array<Array<{ canonical_id: string; title: string }>> {
  const placed = placedConcepts();
  const directory = path.join(CONTENT, 'topics');
  return filesUnder(directory, '.yaml').map((file) => {
    const items: Array<{ canonical_id: string; title: string }> = [];
    let inList = false;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (/^concepts:\s*$/.test(line)) {
        inList = true;
        continue;
      }
      if (inList && /^\S/.test(line)) inList = false;
      if (!inList) continue;
      const id = /^\s*-\s*canonical_id:\s*(.+)$/.exec(line)?.[1];
      if (id) items.push({ canonical_id: unquote(id), title: '' });
      const title = /^\s+title:\s*(.+)$/.exec(line)?.[1];
      const current = items.at(-1);
      if (title && current && current.title === '') current.title = unquote(title);
    }
    const topic = path.relative(directory, file).replace(/\.yaml$/, '').split(path.sep).join('/');
    return placeInList(items, placed.filter((concept) => concept.topic === topic));
  });
}

/** Yayımlanan (taslak olmayan) kavram sayfalarının kimlikleri. */
function writtenConcepts(): Set<string> {
  const written = new Set<string>();
  for (const file of filesUnder(path.join(CONTENT, 'concepts'), '.mdx')) {
    const front = /^---\n([\s\S]*?)\n---/.exec(readFileSync(file, 'utf8'))?.[1] ?? '';
    const id = /^canonical_id:\s*(.+)$/m.exec(front)?.[1];
    const status = /^status:\s*(.+)$/m.exec(front)?.[1];
    if (id && unquote(status ?? '') !== 'draft') written.add(unquote(id));
  }
  return written;
}

/** Kavramın konusunda kendisinden sonra gelen kavram ve sayfasının yazılıp yazılmadığı; sonuncuysa `null`. */
export function nextInTopic(conceptId: string): { id: string; title: string; written: boolean } | null {
  const written = writtenConcepts();
  for (const concepts of topicConcepts()) {
    const index = concepts.findIndex((concept) => concept.canonical_id === conceptId);
    if (index === -1) continue;
    const next = concepts[index + 1];
    return next ? { id: next.canonical_id, title: next.title, written: written.has(next.canonical_id) } : null;
  }
  throw new Error(`${conceptId}: hiçbir konu dosyasında yok`);
}
