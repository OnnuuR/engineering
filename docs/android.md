# Android uygulaması

Android uygulaması ayrı bir kod tabanı değildir: sitenin kendisidir. Site kurulabilir bir PWA'dır; Play Store paketi, o PWA'yı tam ekran açan bir Trusted Web Activity (TWA) kabuğudur. İçerik güncellemesi siteyle birlikte yayımlanır, mağaza incelemesi beklemez.

## Bu depoda hazır olanlar

- Web manifesti: `/manifest.webmanifest` (`src/pages/manifest.webmanifest.ts`)
- Simgeler: 192, 512 ve maskelenebilir 512 (`public/icons/`, `pnpm icons` ile üretilir)
- Çevrimdışı çalışan servis çalışanı: `integrations/service-worker.ts`
- Çevrimdışı açılış uçtan uca testle doğrulanır (`tests/e2e/concept.spec.ts`)

## Senden beklenenler

Bunlar kod değil karar ve hesap işleridir; ilk üçü takvimi belirler, bu yüzden erken başlat.

1. **Alan adı.** TWA, HTTPS üzerinden yayımlanan gerçek bir alan adına bağlanır.
2. **Play geliştirici hesabı** (tek seferlik 25 USD). Kimlik doğrulaması birkaç iş günü sürebilir.
3. **Kapalı test.** Kişisel hesaplarda üretime çıkmadan önce en az 12 test kullanıcısıyla 14 gün kesintisiz kapalı test zorunludur. Boş kabukla bile başlatılabilir; içerikle paralel akar.
4. **Barındırma.** Statik `dist/` klasörünü sunan herhangi bir yer. Plan Cloudflare öneriyor.

## Adımlar (Aşama A: TWA)

Site alan adında yayındayken, Android SDK kurulu bir makinede:

```bash
npm install --global @bubblewrap/cli
```

```bash
bubblewrap init --manifest https://ALAN-ADIN/manifest.webmanifest
```

```bash
bubblewrap build
```

Çıktı, Play Console'a yüklenecek bir `.aab` ve cihazda denenecek imzalı bir `.apk` dosyasıdır.

Ardından alan adı ile uygulamayı birbirine bağlayan dosyayı yayımla: `public/.well-known/assetlinks.json`. Buradaki parmak izi **Play App Signing** anahtarının SHA-256 değeridir, yükleme anahtarının değil. Yanlış anahtar yazılırsa uygulama tam ekran yerine adres çubuklu açılır. Değer Play Console içinde, uygulama bütünlüğü sayfasındadır.

İmza anahtarı dosyaları (`*.keystore`, `*.jks`) `.gitignore` içindedir; depoya eklenmemelidir.

## Bilinen kısıtlar

- **Hatırlatma yok.** TWA yerel bildirim zamanlayamaz. Tekrar kuyruğu şimdilik kullanıcı açınca çalışır. Bu, Aşama B'nin (Capacitor) gerekçesidir.
- **Chrome bağımlılığı.** TWA cihazdaki tarayıcıyı kullanır. Google servisleri olmayan cihazlarda sorun çıkabilir.
- **Yıllık bakım.** Play her yıl hedef API seviyesini yükseltir; `bubblewrap update` ile kabuk güncellenir.
- **"Yalnızca web sitesi" reddi riski.** Uygulamanın gerçek işlevi olmalı: çevrimdışı çalışma, tekrar kuyruğu ve ilerleme bunun içindir.

## Aşama B: Capacitor

Yerel bildirim ya da uygulama içi satın alma gerektiğinde aynı `dist/` klasörü Capacitor ile sarılır. Bilinen tuzak: Capacitor'ın Android yerel sunucusu uzantısız yollarda kök `index.html` dosyasını döndürür; Astro'nun varsayılan dizin çıktısı uygulamada her rotada ana sayfayı gösterir. Uygulama derlemesinde `build.format: 'file'` kullanılmalı ve bağlantılar buna göre üretilmelidir. Ayrıntı: [docs/PLAN.md](PLAN.md), "APK aynı kod tabanından nasıl çıkar".

## Bu ortamda neden derlenmedi

Bu depo hazırlanırken çalışılan bulut ortamında Android SDK yoktu ve indirme adresi ağ kurallarıyla kapalıydı. Ayrıca TWA yayında bir alan adı ister. Paketleme adımı bu yüzden senin makinene ya da CI'a bırakıldı.
