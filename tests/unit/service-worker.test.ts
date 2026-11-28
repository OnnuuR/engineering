import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import katex from 'katex';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { unusedFontFiles } from '../../integrations/font-usage';
import { generateServiceWorker } from '../../integrations/service-worker';

const FONT_CSS = `
@font-face{font-family:Govde;src:url(/_astro/Govde.aaa.woff2)format("woff2"),url(/_astro/Govde.bbb.woff)format("woff")}
@font-face{font-family:Susleme;font-weight:400;src:url(/_astro/Susleme-Regular.ccc.woff2)format("woff2")}
@font-face{font-family:Susleme;font-weight:700;src:url(/_astro/Susleme-Bold.ddd.woff2)format("woff2")}
@font-face{font-family:Boyut1;src:url(/_astro/Boyut1.eee.woff2)format("woff2")}
.formul{font:1.2em/1.2 Govde,serif}
.formul .susle,.formul .yazi-susle{font-family:Susleme}
.formul .ayrac.boyut1{font-family:Boyut1}
`;

describe('unusedFontFiles', () => {
  it('seçicisi hiçbir belgede karşılık bulmayan ailenin bütün dosyalarını verir', () => {
    const page = '<p class="formul"><span class="ayrac boyut1">(</span></p>';
    expect(unusedFontFiles(FONT_CSS, [page])).toEqual(['Susleme-Regular.ccc.woff2', 'Susleme-Bold.ddd.woff2']);
  });

  it('bileşik seçicide sınıfların hepsini arar', () => {
    // `boyut1` tek başına başka bir kuralın sınıfı olabilir; `.ayrac.boyut1` ikisini birden ister.
    const page = '<p class="formul"><span class="susle boyut1">x</span></p>';
    expect(unusedFontFiles(FONT_CSS, [page])).toEqual(['Boyut1.eee.woff2']);
  });

  it('sınıf adını tırnak biçiminden bağımsız bulur: ada özelliği, JSON, betik', () => {
    const islandProps = '<astro-island props="{&quot;html&quot;:&quot;&lt;i class=\\&quot;formul susle\\&quot;&gt;&quot;}">';
    const json = '{"back":"<i class=\\"formul yazi-susle\\">"}';
    const script = 'el.classList.add("formul","susle")';
    for (const document of [islandProps, json, script]) {
      expect(unusedFontFiles(FONT_CSS, [document])).toEqual(['Boyut1.eee.woff2']);
    }
  });

  it('kuşkuda aileyi kullanılıyor sayar', () => {
    const css = `
      @font-face{font-family:"Site Yazisi";src:url(site.woff2)}
      @font-face{font-family:Sahipsiz;src:url(sahipsiz.woff2)}
      @font-face{font-family:Degil;src:url(degil.woff2)}
      @font-face{font-family:Kacisli;src:url(kacisli.woff2)}
      body{font-family:"Site Yazisi",sans-serif}
      .a :not(.b){font-family:Degil}
      .md\\:baslik{font-family:Kacisli}
    `;
    expect(unusedFontFiles(css, ['<p>sınıfsız</p>'])).toEqual([]);
    // Sınıf üzerinden değil, adıyla istenen aile: satır içi stil ya da Canvas yazısı.
    expect(unusedFontFiles(FONT_CSS, ['context.font = "600 12px Susleme"'])).toEqual(['Govde.aaa.woff2', 'Boyut1.eee.woff2']);
  });

  it('gerçek KaTeX stil dosyasında formülün kullandığı aileleri tutar', async () => {
    const katexCss = await readFile(createRequire(import.meta.url).resolve('katex/dist/katex.min.css'), 'utf8');
    const families = ['AMS', 'Caligraphic', 'Fraktur', 'Main', 'Math', 'SansSerif', 'Script', 'Size1', 'Size2', 'Size3', 'Size4', 'Typewriter'];
    const without = (...used: string[]) => new Set(families.filter((family) => !used.includes(family)));
    const unusedFamilies = (tex: string, displayMode = false) => {
      const files = unusedFontFiles(katexCss, [katex.renderToString(tex, { displayMode })]);
      return new Set(files.map((file) => /^KaTeX_([A-Za-z0-9]+)-/.exec(file)?.[1]));
    };

    expect(unusedFamilies('p + \\tfrac{1}{2}\\rho v^2')).toEqual(without('Main', 'Math'));
    expect(unusedFamilies('\\mathbb{R}')).toEqual(without('Main', 'AMS'));
    expect(unusedFamilies('\\mathcal{L}')).toEqual(without('Main', 'Caligraphic'));
    expect(unusedFamilies('\\sum_{i=1}^{n} x_i', true)).toEqual(without('Main', 'Math', 'Size2'));
    expect(unusedFamilies('\\Bigl( x \\Bigr)')).toEqual(without('Main', 'Math', 'Size2'));
  });
});

describe('generateServiceWorker', () => {
  let dist: string;

  beforeEach(async () => {
    dist = await mkdtemp(path.join(tmpdir(), 'atlas-sw-'));
    const files: Record<string, string> = {
      'index.html': '<h1 class="formul">Ana sayfa</h1>',
      'cevrimdisi/index.html': '<h1>Çevrim dışısın</h1>',
      '404.html': '<h1>Sayfa bulunamadı</h1>',
      '_astro/site.abc.css': FONT_CSS,
      '_astro/Govde.aaa.woff2': 'govde',
      '_astro/Susleme-Regular.ccc.woff2': 'susleme',
      '_astro/Susleme-Bold.ddd.woff2': 'susleme kalın',
      '_astro/Boyut1.eee.woff2': 'boyut',
    };
    for (const [file, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dist, file)), { recursive: true });
      await writeFile(path.join(dist, file), content);
    }
  });

  afterEach(async () => {
    await rm(dist, { recursive: true, force: true });
  });

  const precached = async () =>
    Array.from((await readFile(path.join(dist, 'sw.js'), 'utf8')).matchAll(/url:"([^"]+)"/g), ([, url]) => url).sort();

  it('sayfaları ve kullanılan yazı tiplerini ön-önbelleğe alır; 404 sayfası ve kullanılmayan yazı tipleri dışarıda kalır', async () => {
    const { count } = await generateServiceWorker(dist);
    expect(await precached()).toEqual(['_astro/Govde.aaa.woff2', '_astro/site.abc.css', 'cevrimdisi/index.html', 'index.html']);
    expect(count).toBe(4);
  }, 30_000);

  it('boyut sınırını aşan dosya sessizce atlanmaz, derlemeyi durdurur', async () => {
    await writeFile(path.join(dist, '_astro/dev.xyz.js'), Buffer.alloc(3 * 1024 * 1024 + 1, 0x20));
    await expect(generateServiceWorker(dist)).rejects.toThrow(/dev\.xyz\.js/);
  }, 30_000);
});
