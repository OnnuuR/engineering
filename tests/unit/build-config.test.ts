import { readdir, readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../', import.meta.url);

/** Derlemeyi ve testleri yöneten, Node'da çalışan dosyalar. */
async function buildFiles(): Promise<string[]> {
  const inDirectory = async (directory: string, extension: RegExp) =>
    (await readdir(new URL(directory, ROOT))).filter((file) => extension.test(file)).map((file) => `${directory}${file}`);
  return [
    ...(await inDirectory('./', /\.config\.ts$/)),
    ...(await inDirectory('integrations/', /\.ts$/)),
    ...(await inDirectory('scripts/', /\.mjs$/)),
  ];
}

describe('derleme yapılandırması', () => {
  it('dosya yolunu URL.pathname ile üretmez', async () => {
    // `new URL(..., import.meta.url).pathname` yüzde kodludur; deponun yolunda
    // boşluk ya da Türkçe harf varsa ("Masaüstü") var olmayan bir dizini gösterir
    // ve derleme yalnızca o makinede kırılır. Doğrusu `fileURLToPath`.
    const files = await buildFiles();
    expect(files).toContain('./astro.config.ts');
    for (const file of files) {
      const source = await readFile(new URL(file, ROOT), 'utf8');
      expect(source, file).not.toMatch(/import\.meta\.url\s*\)\s*\.pathname/);
    }
  });
});
