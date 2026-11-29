import { z } from 'astro/zod';

/**
 * `astro:content` sanal modülünün birim testlerindeki karşılığı. Gerçeği yalnızca
 * Astro'nun derleme hattında vardır; şema (`src/content.config.ts`) onu içe
 * aktardığı için Vitest'te bu dosyaya yönlendirilir (bkz. `vitest.config.ts`).
 *
 * Yalnızca şemanın kullandığı iki işlev vardır ve ikisi de gerçeğiyle aynı
 * sözleşmeyi taşır: `defineCollection` yapılandırmayı olduğu gibi döndürür,
 * `reference` bir kimliği `{ id, collection }` kaydına çevirir (hedefin var
 * olduğunu gerçeği de denetlemez; o iş `validate.ts` içindedir).
 */
export function defineCollection<T>(config: T): T {
  return config;
}

export function reference(collection: string) {
  return z.string().transform((id) => ({ id, collection }));
}
