import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { z } from 'astro/zod';
import { collections } from '@/content.config';
import { cardKey, conceptUrl } from '@/lib/content/paths';
import { readingTime, type ReadingTime } from '@/lib/content/reading-time';
import { ROOT } from './dist';

/**
 * Gerçek içerik koleksiyonu, derlemenin kullandığı şemadan (`src/content.config.ts`) geçmiş
 * olarak: elle yazılmış metindeki değer-birim bağları (`tieUnits`) uygulanmış, varsayılanlar
 * doldurulmuş. Astro'nun içerik katmanı burada yoktur; dosyalar doğrudan okunur ve şemayla
 * ayrıştırılır (`astro:content` birim testlerindeki karşılığına yönlendirilir).
 *
 * YAML ayrıştırıcısı projenin doğrudan bağımlılığı değildir; içerik katmanını ayrıştıran
 * Astro'nun kendi kopyası kullanılır.
 */
export const yaml = createRequire(createRequire(import.meta.url).resolve('astro'))('yaml') as { parse(text: string): unknown };

export const CONTENT = path.join(ROOT, 'src/content');

type Schema<K extends keyof typeof collections> = (typeof collections)[K]['schema'];
type Data<K extends keyof typeof collections> = z.output<Exclude<Schema<K>, undefined | ((...args: never[]) => unknown)>>;

export type ConceptData = Data<'concepts'>;
export type CardsData = Data<'cards'>;
export type MisconceptionData = Data<'misconceptions'>;

function schemaOf<K extends keyof typeof collections>(name: K) {
  const { schema } = collections[name];
  if (!schema || typeof schema === 'function') throw new Error(`${name}: şema bir Zod nesnesi olmalı`);
  return schema as unknown as z.ZodType<Data<K>>;
}

function filesUnder(directory: string, extension: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith(extension))
    .sort();
}

function parseWith<K extends keyof typeof collections>(name: K, file: string, raw: unknown): Data<K> {
  const result = schemaOf(name).safeParse(raw);
  if (!result.success) throw new Error(`${file}: şemadan geçmedi: ${result.error.message}`);
  return result.data;
}

export interface MisconceptionEntry {
  id: string;
  file: string;
  /** Şemadan geçmemiş, dosyadaki hâliyle */
  raw: unknown;
  data: MisconceptionData;
}

/** Gövdedeki sayfa bağı: `[sözcük](/makine/…/)`. Yalnızca site içi adres aranır; formüllerdeki ayraçlara dokunulmaz. */
const BODY_LINK = /\[([^\]]+)\]\((\/[^)\s]+)\)/gu;

export interface ConceptEntry {
  /** Dosya yolundan türeyen kimlik (`tr/makine/…/bernoulli-denklemi`) */
  id: string;
  url: string;
  file: string;
  /** Şemadan geçmemiş, dosyadaki hâliyle */
  raw: unknown;
  data: ConceptData;
  /** Öğrencinin okuduğu gövde: bağların yalnızca metni durur. Sayfa testleri cümleleri bağın yerinden bağımsız sınar. */
  body: string;
  /** Gövdedeki sayfa bağları, sırasıyla: görünen metin ve yazılan adres. Nereye gittiklerini `dist.test.ts` sınar. */
  links: Array<{ text: string; href: string }>;
  cardsFile: string;
  cardsRaw: unknown;
  cards: CardsData;
  misconceptions: MisconceptionEntry[];
  /** Kartların tekrar kuyruğundaki anahtarları */
  cardKeys: string[];
  /** Derlemenin başlıkta ve "Derinleş"te yazdığı süreler */
  time: ReadingTime;
}

export function loadMisconceptions(): MisconceptionEntry[] {
  const directory = path.join(CONTENT, 'misconceptions');
  return filesUnder(directory, '.yaml').map((name) => {
    const file = path.join('src/content/misconceptions', name);
    const raw = yaml.parse(readFileSync(path.join(directory, name), 'utf8'));
    return { id: name.replace(/\.yaml$/, ''), file, raw, data: parseWith('misconceptions', file, raw) };
  });
}

/** Yayımlanan bütün kavram sayfaları (taslaklar dahil, şablon hepsini derler). */
export function loadConcepts(): ConceptEntry[] {
  const misconceptions = new Map(loadMisconceptions().map((entry) => [entry.id, entry]));
  const directory = path.join(CONTENT, 'concepts');
  return filesUnder(directory, '.mdx').map((name) => {
    const id = name.replace(/\.mdx$/, '').split(path.sep).join('/');
    const file = path.join('src/content/concepts', name);
    const source = readFileSync(path.join(directory, name), 'utf8');
    const [, front = '', mdx = ''] = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(source) ?? [];
    const raw = yaml.parse(front);
    const data = parseWith('concepts', file, raw);
    const cardsFile = path.join('src/content/cards', `${id}.yaml`);
    const cardsRaw = yaml.parse(readFileSync(path.join(ROOT, cardsFile), 'utf8'));
    const cards = parseWith('cards', cardsFile, cardsRaw);
    const own = data.misconceptions.map(({ id: key }) => {
      const entry = misconceptions.get(key);
      if (!entry) throw new Error(`${file}: "${key}" yanılgısı yok`);
      return entry;
    });
    const time = readingTime({
      concept: data,
      body: mdx,
      cards,
      misconceptions: own.map((entry) => ({ id: entry.id, ...entry.data })),
    });
    return {
      id,
      url: conceptUrl(id),
      file,
      raw,
      data,
      body: mdx.replace(BODY_LINK, '$1'),
      links: Array.from(mdx.matchAll(BODY_LINK), ([, text = '', href = '']) => ({ text: text.replaceAll('**', ''), href })),
      cardsFile,
      cardsRaw,
      cards,
      misconceptions: own,
      cardKeys: cards.flashcards.map((card) => cardKey(data.canonical_id, card.id)),
      time,
    };
  });
}

/** Öğrencinin okumadığı alanlar: formüller, adresler, kimlikler ve kimliğe giden bağlar. */
export const NOT_TEXT =
  /latex(?:Narrow)?$|(?:^|\.)(?:url|canonical_id|short_id|id|component|topic|see|preset|unlocks|quantity|param|misconception|after|course|discipline)$|(?:requires|misconceptions|primary|secondary|stops|laterNo)\[/;

/** Bir YAML/ön bilgi ağacındaki bütün dizgeler, yollarıyla (`predict.options[1].feedback`). */
export function stringsIn(value: unknown, at = ''): Array<{ at: string; text: string }> {
  if (typeof value === 'string') return [{ at, text: value }];
  if (Array.isArray(value)) return value.flatMap((item, index) => stringsIn(item, `${at}[${index}]`));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) => stringsIn(item, at ? `${at}.${key}` : key));
  }
  return [];
}
