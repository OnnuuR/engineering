import { expect, type Page } from '@playwright/test';

/**
 * Derinleş katmanının kapıları (`details[data-door]`) kapalı başlar. Kapalı kapının içi tarayıcı
 * için yok gibidir: erişilebilirlik ağacında, sekme sırasında ve belgenin genişliğinde sayılmaz,
 * tıklanamaz; yine de `getBoundingClientRect` gerçek bir kutu verir. Sayfanın bütününe bakan
 * denetimler (erişilebilirlik taraması, yana taşma, klavyeyle dolaşma) kapılar kapalıyken sessizce
 * daha azını sınar; kapı içeriğine dokunan testler de önce kapıyı açmalıdır.
 */
export const DOOR = 'details[data-door]';

/**
 * Sayfadaki bütün kapıları açar. Gezinme yapmaz (adres ve kaydırma konumu değişmez) ve
 * JavaScript kapalıyken de çalışır: `open` özniteliğini Playwright'ın kendi bağlamından koyar.
 * JavaScript açıksa sayfa betiği `toggle` olayıyla açık kapıları geçmiş kaydına yazar.
 */
export async function openDoors(page: Page): Promise<void> {
  const count = await page.evaluate((selector) => {
    const doors = [...document.querySelectorAll<HTMLDetailsElement>(selector)];
    for (const door of doors) door.open = true;
    return doors.length;
  }, DOOR);
  // Sayfada kapı yoksa seçici şablondan kopmuştur; test kapalı sayfayı açık sanmasın.
  expect(count, 'sayfada Derinleş kapısı yok').toBeGreaterThan(0);
  await expect(page.locator(`${DOOR}:not([open])`)).toHaveCount(0);
}
