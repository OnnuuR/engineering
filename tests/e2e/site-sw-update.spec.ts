import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, MOBIL, test as base, type Page } from './support/test';

/**
 * Sürüm güncellemesi: yeni yayın çıkınca açık sekmelerin davranışı.
 *
 * Güncelleme iki ayrı yayın ister. Ortak önizleme sunucusundaki `sw.js`
 * değiştirilemez (koşan öbür testlerin sayfaları da güncelleme görürdü) ve
 * Playwright servis çalışanı betiğinin isteğini araya girip değiştiremez. Bu
 * yüzden her test `dist/` kopyasını kendi geçici sunucusundan yayımlar ve
 * ikinci sürümü o kopyaya yazar.
 */
const DIST = fileURLToPath(new URL('../../dist', import.meta.url));

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

interface Site {
  url: string;
  /** Yeni sürüm yayımlar: ana sayfa işaretlenir, servis çalışanı onu yeniden ön-önbelleğe alır. */
  publishNewVersion(): Promise<void>;
}

const test = base.extend<{ site: Site }>({
  site: async ({}, use) => {
    const root = await mkdtemp(path.join(tmpdir(), 'atlas-yayin-'));
    await cp(DIST, root, { recursive: true });

    const server = createServer((request, response) => {
      const { pathname } = new URL(request.url ?? '/', 'http://localhost');
      const file = path.join(root, pathname, pathname.endsWith('/') ? 'index.html' : '');
      readFile(file).then(
        (body) => {
          const type = CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream';
          response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body);
        },
        () => response.writeHead(404).end(),
      );
    });
    // Port 0: işletim sistemi boş bir port verir; paralel koşan projeler çakışmaz.
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;

    await use({
      url: `http://127.0.0.1:${port}/`,
      async publishNewVersion() {
        const edit = async (file: string, pattern: RegExp, replacement: string) => {
          const before = await readFile(path.join(root, file), 'utf8');
          const after = before.replace(pattern, replacement);
          expect(after, `${file} değişmedi`).not.toBe(before);
          await writeFile(path.join(root, file), after);
        };
        await edit('index.html', /<html/, '<html data-surum="yeni"');
        await edit('sw.js', /(url:"index\.html",revision:")[^"]+/, '$1yeni-surum');
      },
    });

    // Tarayıcının açık tuttuğu bağlantılar kapanışı bekletmesin.
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  },
});

const toast = (page: Page) => page.locator('#sw-toast');
const STALE_MESSAGE = 'Site güncellendi. Sayfayı yenileyene kadar bazı bölümler çalışmayabilir.';
const reloadButton = (page: Page) => page.getByRole('button', { name: 'Yenile' });
const newVersion = (page: Page) => page.locator('html[data-surum="yeni"]');
/** Belgeye konan işaret yeniden yüklemede kaybolur: sayfanın yenilenmediğini gösterir. */
const mark = (page: Page) => page.evaluate(() => document.documentElement.setAttribute('data-belge', 'eski'));
const marked = (page: Page) => page.locator('html[data-belge="eski"]');

// Servis çalışanını kuran sekme ile onun denetiminde açılan sekme farklı yollardan
// geçer (ilkinde devralma bir kez de kurulumda olur); onay her ikisinden de gelebilir.
// Telefonda bildirimin yerleşimi için bir yol yeter: iki yolun farkı servis çalışanındadır, ekranda değil.
for (const accepting of ['kuran', 'sonradan açılan'] as const) {
  test(`yeni sürümü ${accepting} sekme onaylar: o yenilenir, öbürü çekilmez ve kendi düğmesiyle yenilenir`, accepting === 'kuran' ? { tag: MOBIL } : {}, async ({
    context,
    site,
  }) => {
    const installer = await context.newPage();
    await installer.goto(site.url);
    await installer.waitForFunction(() => navigator.serviceWorker.controller !== null);
    const later = await context.newPage();
    await later.goto(site.url);
    await later.waitForFunction(() => navigator.serviceWorker.controller !== null);

    // İlk kurulum bir güncelleme değildir.
    await expect(toast(installer)).toBeHidden();
    await expect(toast(later)).toBeHidden();

    await site.publishNewVersion();
    await later.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update();
    });
    await expect(toast(installer)).toBeVisible();
    await expect(toast(later)).toBeVisible();
    await expect(toast(installer)).toContainText('Yeni sürüm hazır.');
    await expect(toast(later)).toContainText('Yeni sürüm hazır.');

    const [accepter, other] = accepting === 'kuran' ? [installer, later] : [later, installer];
    await mark(accepter);
    await mark(other);
    let otherNavigations = 0;
    other.on('framenavigated', () => {
      otherNavigations += 1;
    });

    await reloadButton(accepter).click();
    await expect(newVersion(accepter)).toBeAttached();
    await expect(marked(accepter)).not.toBeAttached();
    await expect(toast(accepter)).toBeHidden();

    // Öbür sekme artık yeni çalışanın denetiminde ama belgesi eski: kullanıcının
    // altından çekilmez, bildirimi ve düğmesi çalışır durumda kalır.
    await other.waitForFunction(async () => !(await navigator.serviceWorker.getRegistration())?.waiting);
    await expect(marked(other)).toBeAttached();
    await expect(newVersion(other)).not.toBeAttached();
    await expect(toast(other)).toBeVisible();
    // Eski belgenin sonradan isteyeceği dosyalar artık önbellekte yok; bildirim bunu söyler.
    await expect(toast(other)).toContainText(STALE_MESSAGE);
    // Uzun uyarı düğmenin yanında dar bir sütuna sıkışmaz: düğme metnin altına iner.
    const text = await toast(other).locator('[data-sw-message]').boundingBox();
    const button = await reloadButton(other).boundingBox();
    expect(button?.y).toBeGreaterThanOrEqual((text?.y ?? 0) + (text?.height ?? Infinity));
    await expect(reloadButton(other)).toBeEnabled();
    expect(otherNavigations).toBe(0);

    await reloadButton(other).click();
    await expect(newVersion(other)).toBeAttached();
    await expect(toast(other)).toBeHidden();
    expect(otherNavigations).toBe(1);
  });
}
