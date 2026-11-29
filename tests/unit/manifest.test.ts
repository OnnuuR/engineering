import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { GET } from '@/pages/manifest.webmanifest';

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface Manifest {
  start_url: string;
  scope: string;
  icons: ManifestIcon[];
  shortcuts: { name: string; url: string; icons?: ManifestIcon[] }[];
}

/** Bubblewrap'in kısayol simgesi için kabul ettiği en küçük kenar (ShortcutInfo, MIN_SHORTCUT_ICON_SIZE). */
const MIN_SHORTCUT_ICON = 96;

async function manifest(): Promise<Manifest> {
  const response = await GET({} as Parameters<typeof GET>[0]);
  return (await response.json()) as Manifest;
}

/** PNG başlığındaki (IHDR) gerçek piksel boyutu. */
async function pngSize(src: string): Promise<string> {
  const png = await readFile(new URL(`../../public${src}`, import.meta.url));
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

describe('web uygulama manifesti', () => {
  it('her kısayol, Android paketine girebilmesi için yeterince büyük bir simge taşır', async () => {
    const { shortcuts } = await manifest();
    expect(shortcuts.length).toBeGreaterThan(0);
    for (const shortcut of shortcuts) {
      const usable = (shortcut.icons ?? []).filter(
        (icon) => (icon.purpose ?? 'any') !== 'maskable' && Number.parseInt(icon.sizes, 10) >= MIN_SHORTCUT_ICON,
      );
      expect(usable, shortcut.name).not.toHaveLength(0);
    }
  });

  it('bildirilen her simge dosyası vardır ve bildirilen boyuttadır', async () => {
    const { icons, shortcuts } = await manifest();
    for (const icon of [...icons, ...shortcuts.flatMap((shortcut) => shortcut.icons ?? [])]) {
      expect(icon.type, icon.src).toBe('image/png');
      expect(await pngSize(icon.src), icon.src).toBe(icon.sizes);
    }
  });

  it('açılış adresi ve kısayollar uygulamanın kapsamı içindedir', async () => {
    const { scope, start_url, shortcuts } = await manifest();
    for (const url of [start_url, ...shortcuts.map((shortcut) => shortcut.url)]) {
      expect(url.startsWith(scope), url).toBe(true);
    }
  });
});
