import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Taksonominin testlerin okuduğu küçük kesiti: konu dosyalarındaki kavram sırası ve hangi
 * kavramın sayfasının yazıldığı. Testler "henüz yazılmamış kavram"ı elle yazmaz, buradan türetir;
 * bir sayfa yazılınca test başka bir yazılmamış kavrama geçer.
 *
 * YAML'ın yalnızca `concepts:` listesindeki `canonical_id` ve `title` satırları okunur; şema bu
 * dosyaları derlemede ayrıca doğrular.
 */
const CONTENT = fileURLToPath(new URL('../../../src/content', import.meta.url));

function filesUnder(directory: string, extension: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith(extension))
    .map((file) => path.join(directory, file));
}

const unquote = (value: string): string => value.trim().replace(/^(['"])(.*)\1$/, '$2');

/** Her konunun kavramları, dosyadaki sırayla. */
function topicConcepts(): Array<Array<{ id: string; title: string }>> {
  return filesUnder(path.join(CONTENT, 'topics'), '.yaml').map((file) => {
    const items: Array<{ id: string; title: string }> = [];
    let inList = false;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (/^concepts:\s*$/.test(line)) {
        inList = true;
        continue;
      }
      if (inList && /^\S/.test(line)) inList = false;
      if (!inList) continue;
      const id = /^\s*-\s*canonical_id:\s*(.+)$/.exec(line)?.[1];
      if (id) items.push({ id: unquote(id), title: '' });
      const title = /^\s+title:\s*(.+)$/.exec(line)?.[1];
      const current = items.at(-1);
      if (title && current && current.title === '') current.title = unquote(title);
    }
    return items;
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
    const index = concepts.findIndex((concept) => concept.id === conceptId);
    if (index === -1) continue;
    const next = concepts[index + 1];
    return next ? { ...next, written: written.has(next.id) } : null;
  }
  throw new Error(`${conceptId}: hiçbir konu dosyasında yok`);
}
