import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readingTime, type MisconceptionForTiming, type PageForTiming, type ReadingTime } from '@/lib/content/reading-time';

/**
 * Bir kavram sayfasının içerikten hesaplanan süresi, derlemenin kullandığı modülle
 * (`src/lib/content/reading-time.ts`). Sayfanın gösterdiği dakikalar buna karşı sınanır: başlık,
 * "Derinleş" başlığı ya da JSON-LD modülden kopup kendi sayısını yazarsa test düşer.
 *
 * İçerik dosyaları doğrudan okunur. YAML ayrıştırıcısı projenin doğrudan bağımlılığı değildir;
 * içerik katmanını ayrıştıran Astro'nun kendi kopyası kullanılır.
 */
const yaml = createRequire(createRequire(import.meta.url).resolve('astro'))('yaml') as { parse(text: string): unknown };

const CONTENT = fileURLToPath(new URL('../../../src/content', import.meta.url));

type Frontmatter = PageForTiming['concept'] & { canonical_id: string; misconceptions?: string[] };

/** `canonical_id`si verilen kavramın süresi. */
export function conceptTime(canonicalId: string): ReadingTime {
  const concepts = path.join(CONTENT, 'concepts');
  const files = readdirSync(concepts, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.mdx'));
  for (const file of files) {
    const source = readFileSync(path.join(concepts, file), 'utf8');
    const [, front = '', body = ''] = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(source) ?? [];
    const concept = yaml.parse(front) as Frontmatter;
    if (concept.canonical_id !== canonicalId) continue;
    const cards = yaml.parse(readFileSync(path.join(CONTENT, 'cards', file.replace(/\.mdx$/, '.yaml')), 'utf8')) as PageForTiming['cards'];
    const misconceptions = (concept.misconceptions ?? []).map(
      (id) =>
        ({
          id,
          ...(yaml.parse(readFileSync(path.join(CONTENT, 'misconceptions', `${id}.yaml`), 'utf8')) as object),
        }) as MisconceptionForTiming,
    );
    return readingTime({ concept, body, cards, misconceptions });
  }
  throw new Error(`${canonicalId}: içerik dosyası bulunamadı`);
}
