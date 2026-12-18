/**
 * Sayfa yüklendi: kökte `data-loaded`. Yumuşak kaydırma (global.css) ancak bundan sonra geçerlidir.
 * Tarayıcı yenilemede ve geri/ileri gezinmede eski kaydırma konumunu yükleme bitene dek geri
 * yükler; o sırada yumuşak kaydırma açık olsaydı sayfa başından oraya kayarak inerdi. İşaret bir
 * kare sonra konur: yükleme olayında yapılan son geri yükleme de anında kalır.
 */
const mark = (): void => {
  requestAnimationFrame(() => document.documentElement.setAttribute('data-loaded', ''));
};

if (document.readyState === 'complete') mark();
else addEventListener('load', mark, { once: true });
