import type { Page } from '@playwright/test';

/**
 * Site kendi yazı tipini taşımaz: metin, cihazın sistem yazı tipiyle çizilir ve
 * genişliği makineden makineye değişir (CI'daki DejaVu Sans, Inter'den yaklaşık
 * %10 geniştir). Yerleşim testleri tek bir makinenin yazı tipine güvenmesin diye
 * aynı senaryolar bu stille de koşar.
 *
 * Değerler WCAG 1.4.12 (Metin Aralığı) ölçütünün genişliği etkileyen ikisidir:
 * harf aralığı 0,12 em, sözcük aralığı 0,16 em. Her makinede aynı sonucu verir
 * ve en geniş sistem yazı tipinden daha zorlayıcıdır.
 *
 * Sabit dışa açılmaz: stili `addStyleTag` ile kendi ekleyen test, aşağıdaki
 * yarışa düşer. Testler `applyWideText` ve `enlargeText` kullanır.
 */
const WIDE_TEXT = '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }';

/**
 * Eklenen stil geçişleri kapatır ki değişiklik tek adımda otursun. Hareket
 * azaltılmışken global.css geçişleri zaten kapatır; eskiden her geçişe 0,01 ms
 * veriyordu (özellik `all`) ve sonradan eklenen stil bir sonraki karede, kalıtılan
 * değerler (kök yazı boyutu) her karede bir düzey aşağı inerek oturuyordu. Kural
 * yine de burada durur: testin ölçtüğü yerleşim sitenin geçiş kurallarına bağlı kalmasın.
 */
const NO_TRANSITION = '*, *::before, *::after { transition: none !important; }';

/**
 * Metin aralığını genişletir ve stil uygulanana dek bekler; dönüşte yerleşim
 * ölçülmeye hazırdır. `extra`, aynı adımda uygulanacak ek CSS'tir.
 */
export async function applyWideText(page: Page, extra = ''): Promise<void> {
  await page.addStyleTag({ content: `${NO_TRANSITION} ${WIDE_TEXT} ${extra}` });
  await page.waitForFunction(() => {
    const widened = (element: Element) => getComputedStyle(element).letterSpacing !== 'normal';
    // Yalnızca gövde değil en derindeki öğe de: kalıtımın dibe indiğini o gösterir.
    const all = document.body.querySelectorAll('*');
    return widened(document.body) && (all.length === 0 || widened(all[all.length - 1]!));
  });
}

/**
 * Kök yazı boyutunu yüzdeyle büyütür (Android yazı ölçeğinin, tarayıcıdaki metin
 * yakınlaştırmasının kaba karşılığı) ve yeni boyut uygulanana dek bekler.
 */
export async function enlargeText(page: Page, percent: number): Promise<void> {
  // `medium`, tarayıcının varsayılan yazı boyutudur; kökteki yüzde ona göre hesaplanır.
  const base = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.fontSize = 'medium';
    document.documentElement.append(probe);
    const size = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    return size;
  });
  await page.addStyleTag({ content: `${NO_TRANSITION} html { font-size: ${percent}% !important; }` });
  await page.waitForFunction(
    (expected) => Math.abs(parseFloat(getComputedStyle(document.documentElement).fontSize) - expected) < 0.01,
    (base * percent) / 100,
  );
}
