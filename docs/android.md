# Android uygulaması

Android uygulaması ayrı bir kod tabanı değildir: sitenin kendisidir. Site kurulabilir bir PWA'dır; Play Store paketi, o PWA'yı tam ekran açan bir Trusted Web Activity (TWA) kabuğudur. İçerik güncellemesi siteyle birlikte yayımlanır, mağaza incelemesi beklemez.

## Bu depoda hazır olanlar

- Web manifesti: `/manifest.webmanifest` (`src/pages/manifest.webmanifest.ts`)
- Simgeler: 192, 512 ve maskelenebilir 512 (`public/icons/`, `pnpm icons` ile üretilir)
- Çevrim dışı çalışan servis çalışanı: `integrations/service-worker.ts`
- Çevrim dışı açılış uçtan uca testle doğrulanır: manifestteki açılış adresi ve kısayollar dahil (`tests/e2e/site-pwa.spec.ts`)

## Senden beklenenler

Bunlar kod değil karar ve hesap işleridir; ilk üçü takvimi belirler, bu yüzden erken başlat.

1. **Alan adı.** TWA, HTTPS üzerinden yayımlanan gerçek bir alan adına bağlanır.
2. **Play geliştirici hesabı** (tek seferlik 25 USD). Kimlik doğrulaması birkaç iş günü sürebilir.
3. **Kapalı test.** Kişisel hesaplarda üretime çıkmadan önce en az 12 test kullanıcısıyla 14 gün kesintisiz kapalı test zorunludur. Boş kabukla bile başlatılabilir; içerikle paralel akar.
4. **Barındırma.** Statik `dist/` klasörünü sunan herhangi bir yer. Plan Cloudflare öneriyor; ayrıntı aşağıda, "Barındırma" başlığında.

## Adımlar (Aşama A: TWA)

Site alan adında yayındayken, Android SDK kurulu bir makinede:

```bash
npm install --global @bubblewrap/cli
```

Bubblewrap, Gradle projesini ve derleme çıktılarını bulunduğu klasöre yazar. Depo kökünü kirletmemesi için sonraki iki komut `android/` klasöründe çalıştırılır:

```bash
mkdir -p android && cd android
```

```bash
bubblewrap init --manifest https://ALAN-ADIN/manifest.webmanifest
```

```bash
bubblewrap build
```

Çıktı, Play Console'a yüklenecek bir `.aab` ve cihazda denenecek imzalı bir `.apk` dosyasıdır. İkisi de, derleme klasörleriyle birlikte, `.gitignore` içindedir; `android/twa-manifest.json` ise depoya eklenir (kabuğun ayarları odur).

Ardından alan adı ile uygulamayı birbirine bağlayan dosyayı yayımla: `public/.well-known/assetlinks.json`. Buradaki parmak izi **Play App Signing** anahtarının SHA-256 değeridir, yükleme anahtarının değil. Yanlış anahtar yazılırsa uygulama tam ekran yerine adres çubuklu açılır. Değer Play Console içinde, uygulama bütünlüğü sayfasındadır.

İmza anahtarı dosyaları (`*.keystore`, `*.jks`) `.gitignore` içindedir; depoya eklenmemelidir.

## Barındırma

Servis çalışanının doğru çalışması barındırıcıdan dört şey ister:

- **`sw.js` ve HTML uzun süre önbelleklenmez.** Yeni sürüm, `sw.js` her seferinde sunucuya sorulduğu için fark edilir.
- **`/_astro/*` kalıcı önbelleklenebilir.** Dosya adlarında içerik özeti vardır.
- **Bilinmeyen adres `404.html` ile ve 404 koduyla yanıtlanır.** Ana sayfayı 200 ile döndüren "tek sayfa uygulaması" ayarı kapalı olmalı; yoksa eksik bir dosya ön-önbelleğe ana sayfa olarak girer ve kurulum hata vermez.
- **Adresler sondaki eğik çizgiye yönlendirilir** (`/tekrar` → `/tekrar/`). Site bağlantıları ve ön-önbellek bu biçimi kullanır.

`sw.js` ile `/_astro/*` kuralları ve temel güvenlik başlıkları `public/_headers` dosyasındadır; Cloudflare statik varlıkları bu dosyayı kendiliğinden okur ve HTML'i zaten her seferinde yeniden doğrular. Başka bir barındırıcıda aynı kurallar onun yapılandırmasına yazılır.

İçerik güvenlik politikası (CSP) henüz yok. Eklenirken özetler elle yazılmaz: Astro'nun satır içi betiklerinin özetleri sürümle değişir; bunları `astro.config.ts` içindeki `security.csp` seçeneği üretir. KaTeX satır içi `style` öznitelikleri yazdığı için `style-src` tarafında `'unsafe-inline'` gerekir.

## Bilinen kısıtlar

- **Hatırlatma yok.** TWA yerel bildirim zamanlayamaz. Tekrar kuyruğu şimdilik kullanıcı açınca çalışır. Bu, Aşama B'nin (Capacitor) gerekçesidir.
- **Chrome bağımlılığı.** TWA cihazdaki tarayıcıyı kullanır. Google servisleri olmayan cihazlarda sorun çıkabilir.
- **Yıllık bakım.** Play her yıl hedef API seviyesini yükseltir; `bubblewrap update` ile kabuk güncellenir.
- **"Yalnızca web sitesi" reddi riski.** Uygulamanın gerçek işlevi olmalı: çevrim dışı çalışma, tekrar kuyruğu ve ilerleme bunun içindir.

## Aşama B: Capacitor

Yerel bildirim ya da uygulama içi satın alma gerektiğinde aynı `dist/` klasörü Capacitor ile sarılır. Bilinen tuzak: Capacitor'ın Android yerel sunucusu uzantısız yollarda kök `index.html` dosyasını döndürür; Astro'nun varsayılan dizin çıktısı uygulamada her rotada ana sayfayı gösterir. Uygulama derlemesinde `build.format: 'file'` kullanılmalı ve bağlantılar buna göre üretilmelidir. Ayrıntı: [docs/PLAN.md](PLAN.md), "APK aynı kod tabanından nasıl çıkar".

## Gerçek telefonda sınama

Testler masaüstündeki tarayıcıda koşar; dokunuşun gecikmesini, ekran klavyesini, adres çubuğuyla kısalan ekranı ve telefonun kare hızını göstermez. Bunun için telefonu USB ile bağla, siteyi derle, sonra sınamayı başlat:

```bash
pnpm build
```

```bash
pnpm phone
```

Komut, telefonun Chrome'unda bir sekme açar ve öğrencinin yolunu yürür: kapıya dokunur, gösteriyi izler, kaydırıcıyı parmakla sürükler (simülasyonsuz sayfada alıştırmayı cevaplar), quizi ve "Sıra sende"yi cevaplar, kartları kuyruğa ekler, sonunda siteyi çevrim dışı açar. Bulguları terminale, ekran görüntülü raporu `.phone-check/rapor.html` dosyasına yazar; bir hata bulursa sıfırdan farklı bir kodla çıkar. Ölçemediği şeyi (örneğin hiç açılmayan klavyeyi) sorunsuz saymaz, "ÖLÇÜLMEDİ" diye yazar.

- **Gerekenler:** bilgisayarda Node 24, pnpm ve `adb`; telefonda Chrome, açık "USB hata ayıklama" ve kilidi açık ekran. Biri eksikse komut ne yapılacağını söyler.
- **Hangi sayfalar:** bayraksız koşu her dersin ilk sayfasını gezer. `--all` hepsini, `--page <kavram>` adı verilenleri (yinelenebilir).
- **Telefonda neye dokunur:** yalnızca kendi açtığı sekmeyi sürer ve hiçbir ayarı değiştirmez. Bitince kendi verisini siler, sekmesini kapatır; gezilen `localhost` adresleri tarayıcı geçmişinde kalır. Kablo koşu ortasında çıkarsa sekmeyi elle kapatman gerekir.
- **Uygulamada:** `pnpm phone --app <paket adı>` aynı yolu telefonda kurulu uygulamanın `WebView`'unda yürür (çevrim dışı adımı dışında: uygulama zaten internetsiz çalışır). Uygulama hata ayıklamaya açık derlenmiş olmalıdır. İçinde kayıtlı ilerleme varsa komut başlamadan durur ve hiçbir şeye dokunmaz.
- **Rapor klasörü:** `--out <klasör>`. Dolu bir klasörü silmez: içinde önceki bir rapor varsa yalnızca o raporun dosyalarını yeniler, başka bir şey varsa durur.
- **Birden çok telefon:** `--serial <seri no>`.
- **Betiğin kendisini telefonsuz denemek:** `--cdp http://127.0.0.1:9222`, bu bilgisayarda `--remote-debugging-port=9222` ile açılmış bir tarayıcıya bağlanır. Raporun ilk satırı bunun telefon olmadığını söyler; kare hızı da o bilgisayarındır.

## Emülatörde deneme

Donanım sanallaştırması olmayan bir bulut makinesinde yapılan bir denemenin bulguları; tekrarlanmasın diye kayıtlıdır.

- **TWA denenemez.** Trusted Web Activity, sitenin herkese açık bir HTTPS alan adında yayında olmasını ister; yayın olmadan denenemez.
- **Capacitor 9.0.0 tek başına yapılandırmayla bu çok sayfalı siteyi sunamaz.** Yerel sunucusu uzantısız her yolu kök `index.html` ile yanıtlar (`html5mode` varsayılan olarak açıktır; kapatılınca yol hiçbir şeyle eşleşmez). Site dosya biçimli adreslerle (`build.format: 'file'`) derlenmelidir.
- **Küçük bir yerel kabuk değiştirilmemiş `dist/` klasörünü sunar.** Tek `Activity`, bir `WebView` ve bir dizini kendi `index.html` dosyasına eşleyen işleyicili `androidx.webkit` `WebViewAssetLoader` yeter; hata ayıklama APK'sı yaklaşık 2,5 MB tutar. Kabuk depoda yoktur; benimsemek açık bir karardır.
- **KVM olmayan makinede Android emülatörü (37.3.10) yalnızca yazılımla çalışır.** Orada sistem `WebView` her sayfada çöker (emülatörün bir SIMD komutundaki hata bir sağlama toplamı denetimini bozar), hiçbir şey çizilmediği için ekran görüntüsü alınamaz ve geçici bir çözümle bile sitenin etkileşimli adaları başlamadı. Bunların hiçbiri gerçek bir telefon hakkında bir şey söylemez.
- **Sonuç:** `WebView` testleri gerçek bir cihaz ya da donanım sanallaştırmalı bir koşucu ister. Gerçek telefonda açık kalan soru, simülasyonun ve quizin uygulama içinde başlayıp başlamadığıdır.

## Bu ortamda neden derlenmedi

Bu depo hazırlanırken çalışılan bulut ortamında Android SDK yoktu ve indirme adresi ağ kurallarıyla kapalıydı. Ayrıca TWA yayında bir alan adı ister. Paketleme adımı bu yüzden senin makinene ya da CI'a bırakıldı.
