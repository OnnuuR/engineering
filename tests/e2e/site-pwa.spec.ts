import { expect, MOBIL, test, type Page } from './support/test';
import { CONCEPTS } from './support/concepts';

/**
 * Kurulu uygulamanın (PWA, Android paketi) çevrim dışı davranışı: manifestin
 * gösterdiği adresler ön-önbellekten açılır, cihazda olmayan adres açıklayıcı
 * sayfaya düşer, formül yazı tipleri ağ olmadan yüklenir.
 */
const OFFLINE_HEADING = 'Çevrim dışısın';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/** İlk ziyarette servis çalışanı kurulur ve sayfayı yenilemeden devralır (clientsClaim). */
async function installServiceWorker(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test('manifestteki açılış adresi ve kısayollar çevrim dışı açılır', async ({ page, context, request }) => {
  const manifest = (await (await request.get('/manifest.webmanifest')).json()) as {
    start_url: string;
    shortcuts: { url: string }[];
  };
  const launchUrls = [manifest.start_url, ...manifest.shortcuts.map((shortcut) => shortcut.url)];

  // Çevrim içi başlıklar ölçüttür: çevrim dışıyken aynı sayfa açılmalı.
  const headings = new Map<string, string>();
  for (const url of launchUrls) {
    const response = await page.goto(url);
    expect(response?.ok(), url).toBe(true);
    headings.set(url, await heading(page).innerText());
  }

  await installServiceWorker(page);
  await context.setOffline(true);
  for (const [url, text] of headings) {
    await page.goto(url);
    await expect(heading(page), url).toHaveText(text);
  }
});

test('sorgu dizgisi ön-önbellekteki sayfayı gizlemez', async ({ page, context }) => {
  await installServiceWorker(page);
  await context.setOffline(true);
  await page.goto('/tekrar/?kaynak=kisayol');
  await expect(heading(page)).toHaveText('Tekrar');
  for (const concept of CONCEPTS) {
    await page.goto(`${concept.url}?ref=paylasim#formul`);
    await expect(heading(page)).toHaveText(concept.title);
  }
});

test('cihazda olmayan adres çevrim dışıyken açıklayıcı sayfaya düşer', async ({ page, context }) => {
  await installServiceWorker(page);
  await context.setOffline(true);
  await page.goto('/boyle-bir-sayfa-yok/?kaynak=pwa');
  await expect(heading(page)).toHaveText(OFFLINE_HEADING);
  await expect(page).toHaveTitle(new RegExp(`^${OFFLINE_HEADING}`));

  await page.getByRole('link', { name: 'Ana sayfa', exact: true }).click();
  await expect(heading(page)).not.toHaveText(OFFLINE_HEADING);
  await expect(page).toHaveURL(/\/$/);
});

test('ön-önbellekteki her sayfa çevrim dışı açılır ve yazı tiplerini ağ olmadan yükler', { tag: MOBIL }, async ({ page, context }) => {
  // Ön-önbellek kullanılmayan yazı tiplerini dışarıda bırakır (integrations/font-usage.ts).
  // Bir sayfanın istediği yazı tipi yanlışlıkla dışarıda kalırsa bu test yakalar.
  await installServiceWorker(page);
  const pages = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        const { pathname } = new URL(request.url);
        if (pathname.endsWith('/index.html')) urls.push(pathname.slice(0, -'index.html'.length));
      }
    }
    return urls;
  });
  for (const concept of CONCEPTS) expect(pages).toContain(concept.url);

  await context.setOffline(true);
  const loaded = new Set<string>();
  for (const url of pages) {
    await page.goto(url);
    if (url !== '/cevrimdisi/') await expect(heading(page), url).not.toHaveText(OFFLINE_HEADING);
    const fonts = await page.evaluate(async () => {
      // Kapalı <details> içindeki formüller de yazı tipi istesin.
      for (const details of document.querySelectorAll('details')) details.open = true;
      await document.fonts.ready;
      return Array.from(document.fonts, (font) => ({ family: font.family, status: font.status }));
    });
    expect(fonts.filter((font) => font.status === 'error'), url).toEqual([]);
    for (const font of fonts) if (font.status === 'loaded') loaded.add(font.family);
  }
  // Boş geçmiş olmasın: en az bir sayfa formül yazı tipi yüklemiş olmalı.
  expect([...loaded]).toContain('KaTeX_Main');
});
