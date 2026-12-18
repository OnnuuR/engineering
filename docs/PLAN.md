# Mühendislik Öğrenme Platformu: Mimari ve İçerik Planı

Tarih: 2026-11-28. Okuyucu: depo sahibi (solo geliştirici). Dört bağımsız mimari önerisi, beş araştırma raporu, üç jüri değerlendirmesi ve bir eleştirmen turunun sentezi. Bu depodaki iskeletin plandan bilinçli sapmaları `docs/adr/0001-mimari.md` içinde. Durum (2026-11-30): iki kavram sayfası hazır ve hakem bekliyor (Hidrostatik Basınç, Bernoulli Denklemi); ikinci simülasyonla alınan kararlar `docs/adr/0002-ikinci-simulasyon.md` içinde. Sözlük: "Aşama A/B" yalnızca Android paketleme yolu (önce TWA, sonra Capacitor); "Faz 0-4" yol haritası. Oturum ağı remotion.dev, rive.app, support.google.com gibi siteleri engelledi; o kaynaklı rakamlar "doğrula" notlu. Sürümler bugün npm kayıt defterinden doğrulandı.

## Özet ve Karar

Önerilen mimari: tek kod tabanlı, web-öncelikli statik site. Astro 7 (statik çıktı, Zod doğrulamalı MDX içerik koleksiyonları) kabuk ve içerik hattıdır; her kavramın simülasyonu kendi JavaScript'ini yükleyen bir Svelte 5 adasıdır (island); fizik modeli saf TypeScript, görsel Canvas 2D/SVG, anlatımlı sahneler GSAP 3.15 zaman çizelgesi (timeline), formüller derleme anında KaTeX. Site kurulabilir bir PWA'dır; Android uygulaması aynı derlemenin Bubblewrap ile paketlenmiş Trusted Web Activity (TWA) sürümüdür (Aşama A); tekrar kuyruğunda ilk düzenli kullanıcılar görüldüğünde aynı `dist/` Capacitor 8 ile sarılır (Aşama B; Faz 0'da prototiplenir). İlerleme ve aralıklı tekrar (spaced repetition) verisi cihazda (IndexedDB + ts-fsrs); hesap, arka uç, senkron yok. Kısa videolar (reel) aynı zaman çizelgelerinden Playwright + ffmpeg ile türetilen pazarlama çıktısıdır, ürün değil. "Animasyon hafızaya kazır" önkabul değil, ilk 7 kavramda 7 gün gecikmeli hatırlama testiyle sınanacak hipotezdir.

| Karar | Seçim | Neden | Alternatif |
|---|---|---|---|
| Web çatısı | Astro 7.4.x + Svelte 5 adaları | Sıfır-JS içerik sayfaları; Zod doğrulamalı MDX ve `reference()` çizgesi; yerleşik i18n; statik çıktı doğrudan TWA/Capacitor'a girer | SvelteKit (içerik koleksiyonu yok); Next.js (statik dışa aktarımda özellik kaybı); Flutter web (canvas, indekslenmez) |
| Animasyon | Kod olarak içerik: saf TS model + Canvas/SVG + GSAP 3.15 | Parametrik, kB ölçeğinde, metin DOM'da; GSAP 2025'ten beri tümüyle ücretsiz | Video (metin gömülü, etkileşim yok); Rive (0,5-1,1 MB, ücretsiz planda açılış logosu, https://rive.app/docs/editor/exporting); Motion Canvas (Şubat 2025'ten beri kod değişikliği yok, https://github.com/motion-canvas/motion-canvas/commits/main) |
| Pazarlama videosu | Aynı sahneden Playwright + ffmpeg, 9:16 ve 16:9 | Ek lisans yok, tek kaynak | Remotion: 3 kişiye kadar ücretsiz, üstünde Player gömmek "Automators" min. 100 USD/ay (https://www.remotion.dev/docs/license/faq; doğrula) |
| Android paketi | Aşama A: PWA + TWA (Bubblewrap 1.28.0); Aşama B: Capacitor 8.6.x | TWA sıfır yerel kod; Capacitor yerel bildirim ve SQLite getirir | Hemen Capacitor (Gradle bakımı erken); Flutter/RN/KMP (ikinci çizim (render) kod tabanı) |
| İçerik formatı | Git'te MDX + YAML, Zod, CI içerik denetimi (lint) | Yazar geliştiricinin kendisi; şema ihlali derleme hatası | Headless CMS (sunucu, fatura); Decap CMS yalnızca geliştirici olmayan yazar gelirse |
| Matematik | KaTeX 0.19 derleme anında | İstemciye yalnızca CSS + font; SEO için gerçek HTML | MathJax 4 (ağır; ekran okuyucu şartı ağırlaşırsa) |
| Tekrar motoru | ts-fsrs 6 (FSRS-7), sadece-ekle (append-only) günlük | En iyi kalibre açık planlayıcı (https://raw.githubusercontent.com/open-spaced-repetition/ts-fsrs/main/README.md); kart durumu günlükten hesaplanır | SM-2; sabit aralıklar |
| Barındırma | Cloudflare Workers statik varlıklar + R2 | Statik istekler ücretsiz; Cloudflare Astro'yu Ocak 2026'da aldı (https://www.cloudflare.com/press/press-releases/2026/cloudflare-acquires-astro-to-accelerate-the-future-of-high-performance-web-development/); R2 çıkış ücreti sıfır | Netlify (kredi tabanlı); Vercel Hobby (ticari kullanım yasak); GitHub Pages (ticari kullanımda kısıtlı) |

Jürinin anlaşamadığı iki nokta: (1) Kafaya kazınacak veri (sticky fact) sınırı: 3, en fazla 5. Yedi kart x 170 kavram = ~1.200 tekrar kartı sürdürülemez; Miller'in 7±2'si anlık bellek içindir, Cowan (2001) çalışma belleğini ~4 öbek sayar (https://doi.org/10.1017/S0140525X01003922). (2) Capacitor'a ne zaman: TWA ile başla; tetikleyici "tekrar kuyruğunda ilk düzenli kullanıcılar" (başlangıç değeri 14 gün üst üste tekrar yapan 30 kullanıcı; keyfi eşik, Faz 1 verisiyle gözden geçirilir), çünkü PWA/TWA yerel bildirim zamanlayamaz ve bu plan Aşama A'da hatırlatma kanalı kurmaz.

## Planındaki Zayıf Noktalar

**"Tüm mühendislik" ürün kapsamı değil, çok yıllık yayın programıdır.** Dört müfredatın (İTÜ, ODTÜ, Boğaziçi, MIT) çapraz kontrolü makine çekirdeğini 14 ders x 10-15 = ~170 kavram veriyor; 400-1.000 diyenler seçmelileri sayıyor. 170 x gerçekçi 12-18 saat (Katman A/B/C karışımı ortalaması) = 2.000-3.000 saat içerik. Haftada 40 saatle 12-18 ay; bu planın varsaydığı 25-30 saatle 20-28 ay, altyapı dahil 2-2,5 yıl. Üç disiplin 6.000-9.000 saat, tek kişiyle 5-7 yıl. Elektrik için fazör ve yarı iletkeni site yaparken öğrenemezsin; her disiplin ortak yazar ister.

**"Animasyon hafızaya kazır" yarı doğru; yanlış yarısı projeyi batırır.** Animasyonun statik grafiğe üstünlüğü mütevazı (Höffler ve Leutner 2007, d≈0,37; Berney ve Bétrancourt 2016, g≈0,23) ve yalnızca dinamiğin kendisi öğrenilecekse var; sürekli animasyon "geçicilik etkisi" (transient information) yüzünden acemilere zarar verir, çözüm parçalama ve öğrenen kontrolü (https://link.springer.com/article/10.1007/s11251-021-09541-w). Kalıcı belleği izledikten sonra yapılan şey üretir: geri çağırma pratiği (g≈0,5), aralıklı tekrar (g≈0,74), çözümlü ve ipuçları aşamalı kaldırılan örnek (faded, g≈0,48), kendi kendine açıklama (g≈0,4-0,7), yanılgı çürütme (g≈0,41), "yapan etkisi" (pratik izlemenin ~6 katı yordayıcı) (https://www.nature.com/articles/s44159-022-00089-1 ; https://link.springer.com/article/10.1007/s10648-021-09656-z). Daha tehlikelisi: cilalı sunum öğrenme hissini artırır, ölçülen öğrenmeyi artırmaz (Deslauriers 2019, https://pubmed.ncbi.nlm.nih.gov/31484770/); izlenme, beğeni ve "anladım" öz-raporu ölçüt olamaz. Sayfa tahmin, görev, geri çağırma ve tekrar kuyruğuyla bitmezse insanlar keyif alır, unutur.

**"Site + APK" iki ürün olarak düşünülürse her şey ikiye katlanır.** İki arayüz, iki sürüm süreci, yıllık Play targetSdk zorunluluğu (API 36, https://developer.android.com/google/play/requirements/target-sdk). Doğru çerçeve: APK sitenin dağıtım kanalı; bir yıl "sadece uygulamada" özellik yok. Play gerçeği: yeni uygulamalar AAB ister, kişisel hesaplar 12 test kullanıcısıyla 14 gün kapalı test yapar (https://support.google.com/googleplay/android-developer/answer/14151465), geliştirici doğrulaması 2027'de Play dışı kurulumlara yayılıyor (https://developer.android.com/developer-verification/guides). Ham .apk kaçış yolu değil.

**İçerik üretimi darboğazdır, teknoloji değil.** Efficient Engineer el yapımı 3B ile yedi yılda ~46 video üretti; Blender tarzı 3B sanatçı olmayan için kavram başına 1-3 hafta. Kod tabanlı, parametrik sahne tek gerçekçi yol.

**Yalnız Türkçe pazar gerçek ama küçük.** ~516 bin mühendislik öğrencisi (YÖK 2025-26), Android ~%75, ama Udemy'deki Türkçe mühendislik kursları yüzlerle ölçülen öğrenci sayısında. Türkçe-öncelik doğru kama; Türkçe-sadece tavan koyar. Çözüm ucuz: dil-bağımsız `canonical_id` ve yerel ayar bazlı slug'lar ilk günden.

**"Instagram videosu gibi" kanalı ürünle karıştırıyor.** Reels izlenme süresini optimize eder; türetim, geçerlilik sınırı, geri çağırma içermez ve fiziği sık yanlıştır. "Baştan çıkarıcı detay" meta-analizi süs öğelerinin öğrenmeyi düşürdüğünü gösterir (https://news.wsu.edu/2020/03/19/seductive-details-inhibit-learning/). İlk 3 saniyeyi kopyala, klipleri simülasyondan türet; ürün etkileşimli, aranabilir, sınanabilir sayfadır.

**Kesilecekler:** 3'ü (en fazla 5'i) aşan kafaya kazınacak veri; uygulamaya özel özellik; hesap, arka uç, senkron ve Web Push sunucusu (KVKK yükü gelmesin; bedeli: Aşama A'da hatırlatma yok); 3B/WebGL ve video-ilk hat; ikinci disiplin; doğrusal ders sırası (müfredat yönlü çevrimsiz çizgedir, DAG).

## Mimari

### Seçilen yığın

- **Astro 7.4.x** (7.4.13, Node >= 22.23.4; güncel sürümü kontrol et). İçerik koleksiyonları (`glob()`, Zod, `reference()`) solo geliştiricinin CMS'idir: eksik quiz derleme hatasıdır. Dikkat: Astro 7'nin varsayılan Markdown işleyicisi Rust tabanlı Sätteri; remark-math/rehype-katex için `@astrojs/markdown-remark` kurup MDX'te `processor: unified({ remarkPlugins, rehypePlugins })` ayarla (https://raw.githubusercontent.com/withastro/docs/main/src/content/docs/en/guides/markdown-content.mdx). Zod `astro/zod`'dan. Astro yılda 1-2 majör çıkarıyor (6.0 Mart 2026, 7.0 Haziran 2026); yükseltme bütçesi buna göre.
- **Svelte 5 (runes)** adalar için tek UI çatısı. **Saf TypeScript fizik modelleri** (`src/lib/physics`): `venturi({v1, d1, d2, rho, p1}) -> {v2, p2, dp}`, Vitest ile test; aynı fonksiyonu simülasyon, çözümlü örnek ve quiz kullanır.
- **Canvas 2D** parçacık/akım, **SVG** göstergeler, **GSAP 3.15.1** (28 KB gz, https://github.com/greensock/GSAP) vuruş (beat) zaman çizelgeleri. Matter.js (2024'ten beri sürüm yok) ve p5 (308 KB, LGPL) yok; rijit cisim gerekirse Planck.js.
- **Her simülasyon veri sözleşmesi dışa aktarır**: `{ params, derived, presets, challenges, reveals, invariants, a11y, perf }`. Kavramlar katmanlıdır (tier): Katman A yeni sahne (ilk sahnelerde 30-45 saat, sonra 20-30), Katman B mevcut sahnenin ön ayarı/varyantı (`extends`, 8-12 saat), Katman C düzyazı + küçük bileşen (4-6 saat). Venturi, Pitot, Torricelli Bernoulli sahnesinin ön ayarı (preset) olur; pedagojik değişiklik tüm kavramlara tek değişiklik kaydı (commit). Faz 0'da motor yazılmaz.
- **Erişilebilirlik ve performans** şablonda: WCAG 2.2.2 duraklat/kaydır, `prefers-reduced-motion`, DOM/SVG etiketler, ekran dışında rAF durur, parçacık sayısı cihaza göre.

### Reddedilenler ve ne zaman doğru olurlardı

- **SvelteKit**: `csr = false` ile sıfır-JS rota verebilir, "tam sayfa hidrasyon" karşı argüman değil; asıl fark Astro'nun tipli içerik koleksiyonları ve MDX hattı (mdsvex daha zayıf). Doğru olurdu: içerik az, uygulama mantığı çoksa.
- **Flutter**: web çıktısı canvas; kendi SSS'si içerik sayfalarını ayrı HTML yapmayı öneriyor (https://docs.flutter.dev/platform-integration/web/faq); ilk boyama öncesi 1,5-3 MB. Doğru olurdu: uygulama-öncelikli ürün ve Dart akıcılığı.
- **React Native / Expo**: web ikinci sınıf, yılda üç SDK yükseltmesi; doğru olurdu dokunma hareketi (gesture) tabanlı yerel his siteden önemliyse. **Compose Multiplatform**: web Beta, canvas; doğru olurdu hiç web yoksa.
- **Video-öncelikli (Manim/Remotion)**: 60-90 s klip 480p'de ~5 MB, 1080p'de 15-22 MB (düz renkli anlatım, 2-4 Mbps H.264 varsayımı; YouTube'un 8 Mbps yükleme oranıyla 60-90 MB olurdu, ilk rakama güven); metin gömülü, İngilizce yeniden işleme (render); Remotion 3 kişiden sonra lisans uçurumu. Doğru olurdu: ürün YouTube kanalıysa.
- **Kendi motorunu yazmak**: pedagojik olarak en güçlü öneri, ama ilk içerikten önce 300-400 saat motor. Doğru olurdu: iki kişi, 12 ay bütçe. Fikirlerini aşılıyoruz, motorunu değil.

### Depo düzeni

```
engineering/                 pnpm, Node 24 LTS (ts-fsrs 6 ve Capacitor 9 >= 24 ister), TS strict
├─ src/content.config.ts     Zod: disciplines, courses, topics, concepts, cards, misconceptions
├─ src/content/  taxonomy/*.yaml (tam liste ~170)  concepts/tr/makine/akiskanlar-mekanigi/bernoulli/*.mdx
│                cards/tr/...yaml  _misconceptions/*.yaml  _glossary.yaml  _units.yaml  _sources.yaml
├─ src/components/  ui/ (Astro)  learn/ (Svelte: PredictGate, Formula, Steps, Sticky, WorkedExample, Quiz, ReviewQueue)
│                   sims/fluids/VenturiSim.svelte  sims/primitives/ (Pipe, Particles, Manometer, VectorArrow, Plot, EnergyBar)
├─ src/lib/  physics/  anim/  srs/ (ts-fsrs)  store/ (Dexie; Aşama B SQLite)  search/  i18n/ (href() hedef-bilinçli)
├─ src/pages/  [discipline]/[course]/[topic]/[concept].astro  en/...  tekrar/  ara/  c/[short_id].ts  og/[...slug].png.ts
├─ public/.well-known/assetlinks.json         Play App Signing SHA-256 (yükleme anahtarı değil)
├─ android/twa/ (Bubblewrap)   android/capacitor/ (Aşama B)
├─ scripts/  new-concept.ts  content-lint.ts  reel.ts (Playwright+ffmpeg)  build-offline-manifest.ts
├─ tests/  unit/  e2e/  visual/ (altın görüntüler)
└─ docs/adr/  yazim-rehberi.md  pedagoji.md
```

### APK aynı kod tabanından nasıl çıkar

Aşama A: `bubblewrap init` site manifestinden TWA üretir (Bubblewrap 1.28.0, 26 Kasım 2026, https://github.com/GoogleChromeLabs/bubblewrap/releases); çıktı AAB ve imzalı APK. Gereksinim: HTTPS, kurulabilir PWA, `assetlinks.json` içinde Play App Signing SHA-256'sı (yükleme anahtarı değil; yanlışsa URL çubuklu Custom Tab görürsün). Chrome'un çevrim dışı-ilk LauncherActivity deseni ilk açılış ağsızsa hata sayfasını önler (https://developer.chrome.com/docs/android/trusted-web-activity/offline-first). Hatırlatma: TWA Web Push gösterebilir ama gönderim için abonelik uç noktalarını saklayan sunucu gerekir; bu plan onu kurmaz. Aşama A'da tekrar döngüsü kullanıcı başlatımlıdır (ana ekran kısayolu, rozetli sayaç); bu bilinen zayıflık Capacitor tetikleyicisinin gerekçesidir. İskelet TWA Faz 0'da boş kabuktan üretilip kapalı teste yüklenir; 14 günlük saat ve üretim incelemesi içerikle paralel akar. Yılda bir `bubblewrap update` (API 37 muhtemelen Ağustos 2027); yerel kod olmadığından 16 KB sayfa kuralı otomatik sağlanır.

Aşama B: Capacitor 8.6.x aynı `dist/`'i gömer. Faz 0'da prototiplenecek tuzak: Android yerel sunucu `html5mode` ile uzantısız her yola kök `index.html`'i verir; Astro'nun varsayılan dizin çıktısı (`/bernoulli/`) uygulamada her rotada ana sayfayı gösterir (https://raw.githubusercontent.com/ionic-team/capacitor/main/android/capacitor/src/main/java/com/getcapacitor/WebViewLocalServer.java). Çözüm: uygulama derlemesinde `build.format: 'file'` + `trailingSlash: 'never'` ve `PUBLIC_TARGET=app` okuyan `href()`; Pagefind WASM'in `https://localhost`'tan yüklenmesi aynı teknik keşifte (spike) doğrulanır. İçerik ayrıca kavram JSON'u + hash'li `manifest.json` olarak yayımlanır; yeni kavramlar Play sürümü olmadan iner. `@capacitor/local-notifications` hatırlatmayı sunucusuz getirir.

### Çevrim dışı, matematik, i18n, SEO, barındırma

Çevrim dışı: Workbox ile kabuk ön-önbellek ve kullanıcı onaylı güncelleme (prompt). Not: `@vite-pwa/astro` 2.x, Ekim 2026'da çıkan 0.0.x sürümlü `@unplugin-pwa` çekirdeğine geçti; olgunlaşana dek servis çalışanı doğrudan `workbox-build` 7 ile üretilir (ADR-0001); ders başına "Çevrim dışı indir" (kavram 30-100 KB); `navigator.storage.persist()`, IndexedDB tahliye riski Aşama B'de SQLite ile kapanır. Video statik derlemede değil: Workers statik varlıklar Range isteğini desteklemez, dosya başına 25 MiB, ücretsiz planda 20.000 dosya (https://raw.githubusercontent.com/cloudflare/cloudflare-docs/production/src/content/docs/workers/static-assets/billing-and-limitations.mdx); kısa döngüler R2'de.

Matematik: KaTeX derleme anında; terimler `htmlClass` ile etiketlenir, Svelte `Formula` sayıları yerinde günceller, terime dokunmak canvas karşılığını vurgular.

i18n: `defaultLocale: 'tr'`, `prefixDefaultLocale: false` (Türkçe kökte, `/en/` sonra); çeviriler aynı `canonical_id`'li kardeş dosyalar; `hreflang` elle; çevrilmemiş İngilizce yayımlanmaz; harf dönüşümü `Intl('tr')` (noktasız i hatası).

SEO: kavram başına bir URL, öğrencinin arama ifadesiyle başlık ("Bernoulli Denklemi: Formülü, Türetimi ve Örnek Sorular"), "nedir / formülü" SSS blokları, JSON-LD (LearningResource, FAQPage), ön koşul bağlantılarıyla iç çizge, OG görselleri (Faz 2); anahtar kelime araştırması Türkçe. Arama: Pagefind 1.6, Türkçe kök bulma (stemming) destekli (https://raw.githubusercontent.com/CloudCannon/pagefind/main/docs/content/docs/multilingual.md), statik, çevrim dışı çalışır.

Barındırma: Cloudflare Workers statik varlıklar, medya R2 (10 GB ücretsiz). Cloudflare Web Analytics çerezsiz ama KVKK yine aydınlatma metni ister. Sabit maliyet: alan adı + Play hesabı (25 USD).

## İçerik Modeli

### Taksonomi ve slug şeması

Dört seviye: disiplin / ders / konu / kavram. Kavram atomik birimdir (bir sayfa; bir simülasyon veya bir ön ayar). Temel bilimler `temel-bilimler` adlı paylaşılan disiplin (Matematik, Fizik, Teknik Resim, Sayısal Yöntemler, Ölçme Tekniği); makinenin altına gömülmez.

Üç kimlik: (A) `canonical_id`: dil-bağımsız, İngilizce, değişmez: `me.fluid-mechanics.bernoulli.venturi-effect`. (B) `short_id`: 8 karakterlik opak nanoid, derin bağlantı ve QR: `/c/k7Qm2xYz` -> 301 ile yerel slug'a. (C) yerel ayar başına slug, ASCII'ye çevrilmiş Türkçe (ı->i, ş->s, ğ->g, ç->c, ö->o, ü->u): `/makine/akiskanlar-mekanigi/bernoulli/venturi-etkisi`; "makine" (TDK), "makina" eş anlamlı. Çapraz kavramlar (Mohr dairesi) tek kanonik ev + `aliases`. Müfredat DAG'dır: `requires`/`leads_to` kenarları, CI döngü reddeder; `course_refs` İTÜ/ODTÜ/Boğaziçi/MIT kodlarını plan yılıyla taşır.

### Kavram sayfası anatomisi (11 blok)

1. **Kanca + tahmin kapısı**: tek cümle, sessiz <= 8 s döngü, ardından 2-3 seçenekli zorunlu soru; simülasyon cevaba dek kilitli, yanlış seçim yanılgı kaydına bağlanır. Gerekçe: tahmin-gözlem bilgi boşluğu açar (Sinha ve Kapur 2021).
2. **Canlı simülasyon**: en fazla 3 birincil parametre (canvas tutamacı + 1-2 kaydırıcı (slider)), ön ayar çipleri. Gerekçe: PhET'in örtük iskelelemesi (implicit scaffolding, https://arxiv.org/pdf/1306.6544).
3. **Canlı açıklama** (150-300 kelime): `{{v2 | m/s | 2}}` canlı değer, `[[A2 | cm² | 0.5]]` kaydırılabilir sayı. Gerekçe: okumak ve yapmak tek edim; SEO metni budur.
4. **Formül, canlı ve renk eşleşmeli** + yığılı "enerji bütçesi" çubuğu (statik + dinamik + potansiyel = sabit). Gerekçe: işaretleme (signaling) ve uzamsal bitişiklik (d≈1,10).
5. **Hedefli görevler** (3 görev (challenge): hedef + ipucu, bazıları gerçek dünya kartı açar). Gerekçe: rehbersiz keşif eleştirisini karşılar (Kirschner, Sweller ve Clark 2006, https://doi.org/10.1207/s15326985ep4102_1).
6. **Türetim ve nerede bozulur** (katlı adımlar, varsayım çipleri, "açığa çıkar" düğmeleri). Gerekçe: parçalama (segmenting); mühendisler formülü yanlış uyguladıkları için yanar.
7. **Gerçek dünya kartları**, aynı sahnenin ön ayarı, `genuine` / `partial` / `misattributed` etiketli. Gerekçe: transfer; yanlış atfedilen örnek yanılgı ekler.
8. **Yanılgılar** (paylaşılan kayıttan; her yanılgının ön ayarı ve quiz maddesi var, içerik denetimi zorlar). Gerekçe: çürütme metni g≈0,41.
9. **Çözümlü örnek**, girdileri öğrencinin kaydırıcı değerlerinden; ardından ipuçları aşamalı kaldırılan (faded) ikinci örnek. Gerekçe: g≈0,48; uzmanlık tersine dönüşü.
10. **Kafaya kazınacak veriler** (3, en fazla 5; en az 3 tür); sürpriz anında, quiz geri bildiriminde ve tekrar kartında aynen. Gerekçe: çalışma belleği ~4 öbek.
11. **Geri çağırma ve tekrar kuyruğu**: 4-8 madde (tahmin sorusu yeniden, öğrencinin kendi simülasyon durumuna karşı notlanan sayısal madde, yanılgı, varsayım, sıralama, sıcak nokta) + tek cümle kendi kendine açıklama + "Tekrar kuyruğuna ekle" (ts-fsrs; tekrar kartı mini simülasyonu rastgele ön ayarda gösterir). Gerekçe: test etkisi ve aralıklı tekrar; hatırlama resme bağlanır.

**Güncelleme (2026-12-18, [ADR-0003](adr/0003-iki-katman.md)):** sayfa iki katmandır. 1-5., 10. ve 11. bloklar çekirdektir ve her zaman açıktır; 4. blokta yalnızca çekirdek formüller durur (ilk formül her zaman, öbürleri `depth: true` yazılmadıkça). 6-9. bloklar (türetim ve sınırlar, gerçek dünya, yanılgılar, çözümlü örnek ve "Sıra sende") ile kaynaklar derinleştedir: kapalı başlayan beş kapı. Süre elle yazılmaz (`estimated_minutes` şemadan kalktı); içerikten hesaplanır, çekirdek en çok 480 s (8 dk), derinleş en çok 720 s olabilir ve aşan sayfa derlenmez. Quiz 3-8 maddedir (yukarıdaki 4-8 eskidir).

Alt bilgi blok sayılmaz: ön koşullar, kaynaklar, hakem, sürüm, "hata bildir", paylaşım, LMS iframe'i. Mobilde sabit alt çubuk: "Sim" ve "Tekrar".

### Şema (özet; `src/content.config.ts`, Zod 4)

```ts
concept: {
  canonical_id, short_id (nanoid, 8), locale: 'tr'|'en', slug, title (<=70), hook (<=160),
  discipline: reference('disciplines'), course: reference('courses'), topic, order,
  tier: 'A'|'B'|'C', extends?: canonical_id,        // B: başka sahnenin ön ayarı
  level: 1..4, difficulty: 1..5, requires: reference('concepts')[], leads_to, aliases, tags,
  course_refs: { itu?: {code, plan_year}, metu?, boun?, mit? },
  hero: { sim?, preset?, poster, durationSec <= 8, caption },
  sim?: { component,                                 // A/B'de zorunlu (veya extends); C'de isteğe bağlı
         params: [{id, symbol, label, unit, min, max, step, default, role: 'primary'|'secondary'}],
         derived: [{id, symbol, unit, expr}], presets, challenges: [{id, goal, condition, hint, unlocks?}],
         reveals: [{id, label, overrides}], invariants: [{expr, tolerance, when?}], a11y, perf: {maxParticles, lowTier} },
  formulas: [{id, latex, terms: [{symbol, unit, colorToken, highlightKey}]}],
  assumptions: string[] (min 1),
  applications: [{title, description, preset?, verdict: 'genuine'|'partial'|'misattributed'}] (1..4),
  misconceptions: reference('misconceptions')[], sources (min 1),
  status: 'draft'|'review'|'published', reviewedBy: string[], updated, version
}
cards: { concept, sticky: 3..5 [{id, kind, text <= 140, value?, unit?}], flashcards: 3..8,
         quiz: 4..8 (6 tür: mcq | numeric{answer: expr, tol} | predict | rank | hotspot | assumption_violation),
         selfExplainPrompt }
misconceptions (paylaşılan): { id, claim, whyWrong, trappedIn: canonical_id[] }
```

CI değişmezleri: `published` için `reviewedBy >= 1` ve `sources >= 1`; Katman A/B için `sim` veya `extends`; her yanılgının ön ayarı ve quiz maddesi; `highlightKey` simülasyonda mevcut; `requires` döngüsüz; kafaya kazınacak veri 3-5 ve en az 3 tür; her `application` için `verdict`; hero <= 8 s. Kullanıcı tarafı (Dexie): `progress`, `reviewLog{cardId, rating, ts}` (sadece-ekle; kart durumu ts-fsrs ile yeniden hesaplanır), `attempts`, `challenges`.

## Örnek: Bernoulli Sayfası

URL: `/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi` (`me.fluid-mechanics.bernoulli.bernoulli-equation`, seviye 2, çekirdek 8 dk + derinleş +9 dk, Katman A). Ön koşullar: süreklilik, hidrostatik basınç, akım çizgisi, Newton 2. Devam: Pitot, Venturi, Torricelli, dik basınç gradyanı, enerji denklemi.

**Kanca:** "Basınç farkı akışkanı hızlandırır; hızlandığı yerde basınç düşüktür. Karbüratör, Pitot tüpü ve geminin karaya oturması aynı denklemdir." Kanat kancaya alınmaz: "uçağı havada tutan tek denklem" fazla iddia, "uçakları açıklamaz" yanlış ikilik.

**Storyboard** (GSAP vuruşları, kaydırılabilir; renk semantiği tüm derste sabit: hız turuncu, basınç mavi ton skalası (koyu yüksek, soluk düşük), yükseklik yeşil):
- V0 (0-2 s): yatay Venturi borusu, ~300 parçacık, üç manometre eşit.
- V1 (2-5 s): boğaz daralır (A2 tutamacı iner); parçacıklar sıklaşır ve hızlanır (süreklilik); hız okları büyür; formülde ½ρv² turuncu yanar.
- V2 (5-8 s): orta manometre düşer; boğaz duvarı koyu maviden soluk maviye solar; formülde p yanar. Kafaya kazınacak veri #3 belirir.
- V3 (8-11 s): enerji bütçesi çubuğu: mavi dilim küçülür, turuncu büyür, toplam sabit. "Toplam değişmedi, el değiştirdi." Veri #1 belirir.
- V4 (11-14 s): boru eğilir (dz), yeşil ρgz dilimi devreye girer; yatayda sıfır çipi.
- V5 (14-18 s): "Sürtünme ekle": P(x) eğilir, ideal/gerçek boşluğu, yük kaybına ok. Reduced-motion'da her vuruş statik kare.

Kanca döngüsü V1-V2'dir (6 s; şemadaki <= 8 s sınırına uyar). Tam V0-V5 `pnpm reel` ile 9:16 ve 16:9 MP4 + SRT olarak dışa aktarılır (Faz 2).

**Parametreler:** A2 (2-50 cm², canvas tutamacı), v1 (0,2-6 m/s), akışkan Su/Hava/Yağ (ρ 998 / 1,2 / 900); ikincil: dz, p1. Türetilenler: v2 = v1·A1/A2; p2 = p1 + ½ρ(v1² - v2²) - ρg·dz; Ma2 = v2/343 (0,3 üstünde amber). Ön ayarlar: Venturi, bahçe hortumu, gemi squat'ı. Pitot ayrı bir "açığa çıkar"dır: akıma durma probu konur, ucunda yerel olarak v -> 0 ve p₀ = p + ½ρv² okunur; A2'yi sonsuza açıp "v2 = 0" demek süreklilik hilesidir, gerçek Pitot tüpünü öğretmez. Değişmez: sürtünme kapalıyken toplam yük farkı < 1 Pa. Düşük katman cihazda 200 parçacık / 30 fps.

**Tahmin kapısı:** "Boru daralırsa 2 noktasında basınç ne olur? Artar / Azalır / Değişmez." "Artar" -> `faster-means-higher-pressure` işaretlenir; açılışta manometre düşer, veri #3 belirir (V2 ile aynı).

**Hedefli görevler:** (1) "2 noktasında basıncı atmosferin altına düşür" (karbüratör kartı açılır). (2) "A1/A2 = 4 yap: önce v2/v1'i tahmin et" (cevap 4; çoğu 2 der). (3) "Su için kavitasyona ulaş: p2 < 2,3 kPa mutlak" (NPSH kartı açılır). *(Güncelleme: sayfada yalnızca (2) kaldı; (1) ve (3) çekirdeğin süre bütçesi için kaldırıldı, ADR-0003.)*

**Formüller:** p + ½ρv² + ρgz = sabit (akım çizgisi boyunca, her terim Pa); yük biçimi p/(ρg) + v²/(2g) + z = H. p₀ = p + ½ρv². Venturimetre: Q = C_d·A₂·√(2Δp / (ρ(1 - (A₂/A₁)²))). Pitot: V = √(2(p₀ - p)/ρ). Torricelli: V = √(2gh). Akım çizgisine dik: ∂p/∂n = ρV²/R (kanat ve Coanda'nın anahtarı). Türetim: Newton 2 akım çizgisi boyunca integre edilir (Euler denklemi); kararlı, sıkıştırılamaz, sürtünmesiz, iş/ısı girişsiz koşullarda bu mekanik enerji dengesidir (Çengel ve Cimbala böyle yorumlar). Öğrenciye "enerji korunumu değildir" denmez; "yalnızca bu kısıtlar altında enerji korunumudur, gerçek akışta h_L'li enerji denklemi" denir.

**Nerede bozulur:** gazda Ma > 0,3; viskozite; farklı akım çizgileri (dönümsüz akış hariç); arada pompa/türbin; şok veya hidrolik sıçrama. Açığa çıkar: Darcy-Weisbach h_f = f(L/D)v²/2g.

**Gerçek dünya kartları:** `genuine`: Venturimetre, Pitot, karbüratör, kavitasyon, sifon ve 10 m emme sınırı, gemi squat etkisi (QE2 1992, https://assets.publishing.service.gov.uk/media/54c1529bed915d1594000015/MAIBReport_QueenElizabeth2-1992.pdf), kalp kapağı Doppler ΔP = 4v² mmHg. `partial`: kanat (Bernoulli tutarlı, eşit geçiş süresi yanlış), Magnus (sınır tabaka asimetrisi gerekir), fırtınada çatı. `misattributed`: sprey şişesi (piston pompa), üflenen kâğıt (Coanda), saç kurutma makinesinde top, "Venturi" maskesi (jet karışımı, Scacci 1979, https://en.wikipedia.org/wiki/Venturi_mask), duş perdesi (Schmidt 2001: damlacık sürüklemeli girdap, https://www.sciencedaily.com/releases/2001/07/010710073918.htm).

**Yanılgılar (kayıttan, her biri ön ayar + quiz ile):**
- `equal-transit-time`: "Üstten giden hava altla aynı anda varmalı." Yanlış: Babinsky'nin duman deneyi üstteki havanın DAHA ERKEN vardığını gösterir; yol farkı argümanı kaldırmanın çok azını verir; düz plaka ve ters uçuşu açıklayamaz (https://www.grc.nasa.gov/WWW/K-12/VirtualAero/BottleRocket/airplane/wrong1.html ; https://www.cam.ac.uk/research/news/how-wings-really-work). Doğrusu: kanat akışı döndürür, eğri akım çizgileri ∂p/∂n = ρV²/R gerektirir, üst yüzeyde basınç düşer; Newton ve Bernoulli aynı sürecin iki görünümü; L' = ρV∞Γ, Γ Kutta koşuluyla sabit.
- `faster-means-higher-pressure`: "Sıkışan akışkanın basıncı artar." Venturi ön ayarı tersini gösterir.
- `velocity-causes-low-pressure`: nedensellik basınç gradyanı -> ivme yönündedir (Weltner, https://www.researchgate.net/profile/Klaus-Weltner/publication/303974495_Misinterpretations_of_Bernoulli's_Law/links/5761291008ae2b8d20ed30f3/Misinterpretations-of-Bernoullis-Law.pdf); akım çizgisi boyunca birlikte değişirler. Veriler birlikte-değişim diliyle yazılır.
- `bernoulli-vs-newton`: yanlış ikilik. `free-jet-low-pressure`: serbest jet atmosfer basıncındadır (Tani 1948, https://soar-ir.repo.nii.ac.jp/record/13535/files/%E9%9C%A7%E5%90%B9%E3%81%8D%E5%9B%B3%E6%9B%B8%E9%A4%A8.pdf). `always-valid`: pompa, sınır tabaka, su darbesi (kararsız dalga, Joukowsky Δp = ρcΔv) üzerinden uygulanamaz.

**Kafaya kazınacak veriler (3):** (1) "Hız 2x -> dinamik basınç 4x. Çapı yarıya indir -> hız 4x, dinamik basınç 16x." (2) "Su için 1 m/s ≈ 0,5 kPa, 10 m/s ≈ 50 kPa; hava 10 m/s ≈ 60 Pa. Kanatların büyük olmasının sebebi bu." (3) "Basınç farkı akışkanı hızlandırır; hızlandığı yerde basınç düşüktür. Sıkışma değil." Anlatı ipuçları: Birgenair 301 (1996; büyük olasılıkla tıkalı pitot tüpü, yaban arısı yuvası hipotezi, tüp bulunamadı; 189 ölü; https://www.faa.gov/lessons_learned/transport_airplane/accidents/TC-GEN); 1 atm ≈ 10,3 m su, hiçbir emme pompası suyu daha yukarı çekemez.

**Çözümlü örnek (canlı):** su, d1 = 50 mm, d2 = 25 mm, v1 = 2 m/s -> A1/A2 = 4, v2 = 8 m/s, Δp = ½·1000·(64 - 4) = 30 kPa -> 3,06 m su. İpuçları aşamalı kaldırılan ikinci örnek: hava, aynı geometri, v1 = 10 m/s -> öğrenci v2 = 40 m/s, Δp = 900 Pa, Ma2 = 0,12 bulur.

**Quiz (7 madde, 6 tür):** q1 predict (kapı sorusu yeniden). q2 numeric: "Şu anki ayarlarda v2?" cevap `v1*A1/A2`, %5 tolerans. q3 numeric: "Aynı geometri, hava, v1 10 -> 20 m/s: 1-2 arası Δp kaç kat?" (4). q4 mcq: eşit geçiş süresi. q5 assumption_violation: "Kompresör çıkışında 200 m/s hava" -> sıkıştırılamazlık. q6 hotspot: "En düşük basınç nerede?" q7 rank: üç enerji terimini sırala. Kendi kendine açıklama: "Manometre neden düştü? Bir cümle." Bitiş: "Tekrar kuyruğuna ekle"; yanlış q4 eşit-geçiş kartını öne çeker. **Tekrar kartları (5):** denklem (boş terim); varsayımlar; "Venturi boğazında v? p?" (mini sim rastgele ön ayar); "1 atm kaç metre su?"; "Bernoulli'nin tek başına açıklamadığı şey?" (kanat: dolaşım).

**Kaynaklar:** Çengel ve Cimbala; White; NASA Glenn; Babinsky 2003; Weltner; MAIB. Hakem: akışkanlar öğretim üyesi veya MMO üyesi.

## Makine Mühendisliği İçerik Ağacı

Çekirdek zincir değil, iki gövdeli DAG'dır. Mekanik gövde: Statik -> Dinamik -> {Makine Teorisi -> Titreşimler; Kontrol} ve Statik -> Mukavemet -> Makine Elemanları. Isıl-akışkan gövde: Termodinamik I -> Termodinamik II; Termodinamik I + Akışkanlar -> Isı Transferi (Boğaziçi ME 362 ön koşulu). Planına üç düzeltme: Malzeme Bilimi 2. yılda (İmal Usulleri'nin kökü); Termodinamik I Akışkanlar'dan önce; Kontrol ve Titreşimler Dinamik'in kardeş çocukları. ABET/MÜDEK'in "ısıl ve mekanik sistemlerde yeterlilik" kriteri iki gövdeyi omurga yapar.

Liste her dersin en animasyonlanabilir 5-6 kavramıdır (TR | EN); tam liste (ders başına 10-15, toplam ~170) `taxonomy/*.yaml`'da. Teknik Resim, Sayısal Yöntemler ve Ölçme Tekniği `temel-bilimler` altındadır.

- **Statik | Statics:** serbest cisim diyagramı | free-body diagram (en çok yeniden kullanılan beceri); moment ve kuvvet çifti | couples; kafes kesim | trusses; kesme/moment diyagramları | shear and moment diagrams; sürtünme: kama, vida, kayış | friction.
- **Termodinamik | Thermodynamics:** P-v, T-v diyagramları | phase diagrams; sınır işi | boundary work; Carnot ve T-s; Rankine; Otto/Diesel P-v; buhar sıkıştırmalı soğutma (p-h) | refrigeration.
- **Malzeme Bilimi | Materials Science:** HMK/YMK/SPH | BCC/FCC/HCP; dislokasyon ve pekleşme | strain hardening; Fe-C diyagramı ve kaldıraç kuralı | lever rule; TTT ve martenzit; yorulma S-N | fatigue.
- **Dinamik | Dynamics:** n-t ve r-θ bileşenleri | curvilinear motion; iş-enerji | work-energy; çarpışma | impact; ani dönme merkezi | instantaneous center; Coriolis; jiroskopik etki | gyroscopic effect.
- **Mukavemet | Mechanics of Materials:** gerilme-şekil değiştirme | stress-strain; burulma | torsion; σ = My/I ve tarafsız eksen | flexure; Mohr dairesi | Mohr's circle; Euler burkulması | buckling.
- **Akışkanlar Mekaniği | Fluid Mechanics:** hidrostatik | hydrostatics; süreklilik | continuity; Bernoulli (amiral gemisi, 10 sayfa); Reynolds ve Moody | pipe flow; sınır tabaka ve ayrılma | separation; kanat ve perdövites | stall; kavitasyon/NPSH.
- **Makine Teorisi | Theory of Machines:** Grübler | DOF; dört çubuk ve Grashof | four-bar; kam SVAJ | cams; planet dişli | planetary trains; volan | flywheel; dengeleme | balancing.
- **Makine Elemanları | Machine Design:** Goodman | fatigue design; cıvata ön yükü | bolt preload; rulman L10 | bearing life; evolvent kavrama hattı | involute gears; mil kritik hızı | shaft critical speed.
- **Isı Transferi (İTÜ: Isı Geçişi) | Heat Transfer:** ısıl direnç devreleri | resistance networks; kanatçık | fins; toplu sistem, Biot | lumped capacitance; kaynama eğrisi | boiling curve; LMTD, ε-NTU | heat exchangers.
- **Sistem Dinamiği ve Kontrol | Control:** zaman sabiti | first-order τ; ζ, ωn, aşım | second-order response; kutup-sıfır | poles; PID (canlı kaydırıcı); Bode.
- **Mekanik Titreşimler | Vibrations:** SDOF doğal frekans; sönüm rejimleri | damping regimes; rezonans ve faz | resonance; iletilebilirlik | transmissibility; ayarlı kütle sönümleyici | tuned mass damper; vaka: Tacoma (aeroelastik flutter, basit rezonans DEĞİL).
- **İmal Usulleri | Manufacturing:** katılaşma | solidification; geri yaylanma | springback; Merchant dairesi | chip formation; Taylor takım ömrü | tool life; ITAB | HAZ.

~30 sayfalık Katman-1 seti (Bernoulli 10 + SCD, Mohr, burkulma, Coriolis, rezonans, PID, Carnot, Rankine, ısıl direnç, kaynama eğrisi, evolvent, dört çubuk, Fe-C) önce.

**İlk 10 kavram** (tek sahnenin ön ayarları, yanılgı yoğunluğu en yüksek; 1-7 Faz 1, 8-10 Faz 2): 1 Süreklilik | continuity (Katman A; Pipe + Particles doğar). 2 Hidrostatik basınç | hydrostatic pressure (A; Manometer). 3 Bernoulli denklemi (A, amiral gemisi, 35-45 saat). 4 Statik/dinamik/durma basıncı | three pressures (B). 5 Venturi | Venturi (B). 6 Pitot tüpü | Pitot tube (B). 7 Torricelli ve sifon | Torricelli, siphon (B). 8 Akım çizgisine dik basınç gradyanı ve Coanda | normal pressure gradient (A). 9 Kanat ve eşit geçiş süresi yanılgısı | airfoil and equal-transit fallacy (A; Babinsky duman darbesi). 10 Günlük hayat doğru/yanlış galerisi | everyday gallery (C). Ardından Statik'te serbest cisim diyagramı.

## Yol Haritası

Varsayım: solo, haftada 25-30 saat (yılda ~1.300-1.500). Her faz saat defteriyle planlandı: kullanılabilir saat = haftalık saat x hafta; teslimatların maliyeti yanlarında. Birim maliyetler: Katman A ilk sahnelerde 30-45 saat (öğrenme çarpanı), sonra 20-30; B 8-12; C 4-6. Dürüst not: takvim planın en az kesin kısmıdır; Faz 1 gerçekleşen saatleriyle yeniden temellendirilir (re-baseline), sonraki fazlar o çarpanla ölçeklenir.

**Faz 0, karar ve iskelet (3 hafta, 75-90 saat).** ADR-0001..0005 (çatı, Android yolu ve tetikleyici, içerik veri olarak, lisans, sim sözleşmesi): 6 s. Astro + Svelte + MDX + KaTeX + PWA iskeleti gerçek alan adında Cloudflare Workers'ta, boş kavram sayfasında Lighthouse mobil >= 95: 15 s. Tam şema, `content-lint.ts`, `pnpm new:concept`: 12 s. CI (lint, typecheck, içerik denetimi, vitest, build, Lighthouse bütçesi): 8 s. Capacitor yönlendirme teknik keşfi (`build.format: 'file'`, Pagefind WASM): 8 s. 2019 orta sınıf Android'de performans kapısı (ilk etkileşim < 2 s, 300 parçacıkla 60 fps): 4 s. **Play geliştirici hesabı 1. haftada** (25 USD, kimlik ~3 iş günü) ve boş PWA kabuğundan Bubblewrap ile **iskelet TWA** kapalı test kanalına; 15+ test kullanıcısı davet: 8 s. Sözlük ve renk semantiği stil rehberi: 4 s. **En az bir akışkanlar hakemi (öğretim üyesi veya MMO) yazılı kabul etti**; yoksa Faz 1 `review` durumuyla biter ve `published` Faz 2 kapısına kayar: 4 s. Toplam ~69 s + pay.

**Faz 1, dikey kesit: Bernoulli ailesi (10 hafta, 250-300 saat).** 7 kavram (1-7): Katman A 3 x 30-40 = 90-120 s; B 4 x 8-12 = 32-48 s. Temel bileşen kütüphanesi (primitives) v0 + öğrenme bileşenleri (PredictGate, Formula, WorkedExample, Quiz 6 tür, ReviewQueue): 60-80 s. PWA kurulabilir + Pagefind: 15-20 s. Kapalı test takibi (14 gün) ve üretim erişimi başvurusu: 6-8 s. 5-8 öğrenciyle telefonda sesli düşünme, ön test, son test ve 7 gün gecikmeli hatırlama testi: 20-25 s. Toplam 223-301 s. Kısa video dışa aktarıcı, OG görselleri ve 8-10. kavramlar Faz 2'ye kaydırıldı. **"Bitti" tanımı:** (a) 7 kavram `published` (hakemli, kaynaklı, denetim yeşil) veya hakem yoksa `review`; (b) değişmez testleri ve altın görüntüler geçiyor; (c) Lighthouse mobil >= 90; (d) orta sınıf Android'de 60 fps, ilk etkileşim < 2 s; (e) çevrim dışı e2e geçiyor; (f) gecikmeli hatırlama testi kaydedildi; (g) üç olay ölçülüyor: ilk etkileşimden önce terk, görev tamamlandı, tekrarda doğru hatırlama; (h) "yalnız animasyon" vs "animasyon + pratik" A/B varyantı hazır; (i) Play üretim erişimi başvurusu yapıldı. Gecikmeli hatırlama statik sayfa kontrolünü geçmiyorsa anatomi değişir, 100 sayfa daha yazılmaz.

**Faz 2, ilk tam ders + Play lansmanı (12-16 hafta, 300-480 saat).** Akışkanlar 25 kavrama tamamlanır (8-10. kavramlar, kaldırma, momentum, Reynolds, Moody, sınır tabaka, kavitasyon, pompa eğrisi): ~6 A = 150-210 s, ~9 B = 72-108 s, ~3 C = 12-18 s. Kısa video dışa aktarıcı 9:16 + 16:9 + SRT: 25-30 s; OG görselleri: 6-8 s. "Bugünkü tekrar" sayfası, seri (streak), veri dışa/içe aktarma, "Çevrim dışı indir": 30-40 s. **Play ön koşulları:** TWA güncellemesi (targetSdk 36), `assetlinks.json`, Veri Güvenliği formu (PII yok), gizlilik politikası, Türkçe mağaza listesi, halka açık listeleme: 10-12 s. "Statik içerik" engeline karşı uygulama gerçek işlev taşır: ilerleme, görevler, tekrar kuyruğu, çevrim dışı indirme. İlk 20 klip Shorts + Instagram, klip -> sayfa -> quiz hunisi ölçülür: 20-30 s. Toplam 325-456 s.

**Faz 3, ikinci ve üçüncü ders, katkı akışı (6-8 ay, 650-1.000 saat).** Statik + Mukavemet (~30) ve Termodinamik (~25) = 55 kavram, 30/40/30 karışımı: ~17 A = 340-476 s, ~22 B = 176-264 s, ~16 C = 64-96 s; yeni bileşenler (SCD, gerilme elemanı, P-v/T-s): 40-60 s; CONTRIBUTING ve hakem listesi, ilk dış PR: 10 s; İngilizce altyapı 5 çevrilmiş kavramla: 20 s. Toplam 650-926 s. Karar kapıları: hesap/senkron, 30 günlük tutundurmaya göre (evetse Supabase + KVKK belgeleri); Capacitor tetikleyicisi doldu mu (Aşama B geçişi ~40 s).

**Faz 4, makine çekirdeği ve genişleme (10-15 ay, 1.200-1.600 saat).** Kalan ~90 kavram (Dinamik, Isı Transferi, Makine Elemanları, Kontrol, Titreşimler, İmal Usulleri): 12-16 s x 90 = 1.080-1.440 s; yeni bileşenler 60-80 s; gelir deneyi 40 s; yıllık çerçeve yükseltmesi (Astro, Capacitor 9, Play API 37) 40 s. Gelir deneyi veriyle seçilir: üniversite lisansı ve LMS gömme, sınav hazırlık paketi, sponsorluk; web ödemesi Türk PSP; Play Billing yalnızca uygulama içi satış varsa (%15-30). Elektrik-elektronik yalnızca alan ortak yazarıyla.

Toplam: 3 + 10 + 12-16 + 26-35 + 43-65 ≈ 94-129 hafta; 170 kavramlık çekirdek altyapıyla 22-30 ay, Bölüm 2'deki "25-30 saatle 20-28 ay" içerik rakamıyla tutarlı. Hızlandıran değişken haftalık saat veya ikinci kişidir, kavram başına saat değil.

## Riskler ve Darboğazlar

| Risk | Etki | Olasılık | Önlem |
|---|---|---|---|
| İçerik üretimi darboğazı (170 x 12-18 s = 2.000-3.000 s) | Yüksek: proje yarım görünür | Çok yüksek | Katman A/B/C ve `extends`; temel bileşen kütüphanesi; bir ders bitmeden ikincisi yok; Faz 3 katkıcı akışı; motor/çerçeve işi Faz 1 sonrası saatlerin %30'u |
| Takvim iyimserliği | Yüksek: moral ve güven | Yüksek | Saat defteri; Faz 1 sonunda yeniden temellendirme; kapsam kesme sırası yazılı (önce Katman C, sonra İngilizce) |
| Öğrenme hipotezi yanlış çıkar | Yüksek | Orta | Faz 1'de 7 gün gecikmeli test ve A/B; kötüyse anatomi değişir, içerik ölçeklenmez; izlenme/beğeni asla metrik değil |
| Tekrar döngüsü hatırlatma kanalı olmadan ölür | Yüksek (tek ziyaretlik ürün) | Yüksek | Aşama A'da kanal yok, kabul edildi; Capacitor tetikleyicisi düşük eşikli, geçiş ~1 hafta; o zamana dek kısayol ve rozet |
| Play reddi ("yalnızca web sitesi") veya takvim kayması | Orta | Orta | Gerçek işlev lansmandan önce; iskelet TWA Faz 0'da kapalı testte; 15+ test kullanıcısı; Capacitor yedek |
| Hakem bulunamaz | Orta: `published` gecikir | Orta | Faz 0 teslimatı; yoksa `review` durumuyla yayın ve "hakem bekliyor" etiketi |
| Düşük sınıf Android'de takılma | Orta | Yüksek | Cihaz katmanı, parçacık sınırı, DPR <= 2, Faz 0 gerçek telefon kapısı, Lighthouse CI |
| Yanlış fizik ("akılda kalan yanlış veri") | Çok yüksek: öğretim üyeleri önermez | Orta | Zorunlu kaynak ve hakem; birim testli modeller; değişmezler; verdict etiketleri; yanılgı kaydı; AI taslakları kaynak doğrulaması olmadan geçmez |
| Capacitor yönlendirme tuzağı (html5mode) | Orta: Aşama B haftalar sürer | Yüksek (önlemsiz) | Faz 0 keşfi: `build.format: 'file'`, `href()`, Pagefind testi |
| Çerçeve değişimi (Astro yılda 1-2 majör, Svelte 6, Capacitor 9) | Düşük-orta | Yüksek | Fizik ve içerik çerçeve-bağımsız; sürümler sabit; yıllık yükseltme penceresi bütçede; ADR |
| Pazar ve gelir (Türkçe niş, düşük ödeme gücü) | Yüksek: gelirsiz tükenme | Yüksek | Faz 4 gelir deneyi şimdi seçilir (B2B/LMS ağırlıklı); i18n ilk günden; sponsorluk |
| KVKK ve hesaplar | Orta | Düşük (ertelenirse) | Yerel-öncelikli; aydınlatma metni yine yazılır; hesap gelirse veri silme uç noktası |
| Doğrulanamayan satıcı bilgileri (Remotion, Rive, Play politika metni) | Düşük-orta | Orta | Bütçe/sözleşme öncesi remotion.dev, rive.app, support.google.com doğrudan okunur |

## Açık Sorular

1. Birincil kullanıcı kim: sınava hazırlanan öğrenci (ders kodu eşlemesi, çözümlü problem) mi, teoriyi tazeleyen çalışan mühendis (kısa, arama odaklı sayfa) mi? Pratik katmanı ve gelir modeli farklı.
2. Gelir modeli ne, uygulama içinde satış olacak mı? Evetse Play Billing (%15-30); KVKK ve fatura yükü başlar.
3. Haftada gerçekten kaç saat? 25-30 saat 22-30 ay, 40 saat 15-20 ay demek; bu sayı yol haritasındaki her tarihi belirler.
4. Ekip 3 kişiyi aşacak mı? Remotion'ın ücretsiz mi 100+ USD/ay mı olduğunu ve kısa video hattının Playwright+ffmpeg'de kalacağını belirler.
5. İngilizce ilk yılda gerekli mi? Şema hazır; ama "kafaya kazınacak" içeriği iyi çevirmek kavram başına eforu ikiye katlar.
6. Kişisel mi kurumsal Play hesabı mı? Kurumsal hesap 12 test kullanıcısı kuralından muaf ama D-U-N-S numarası 30 güne kadar sürebilir.
7. Hedef cihaz tabanı ne (ör. Android 10, 3 GB RAM)? GMS'siz Huawei payı anlamlıysa TWA'nın Chrome bağımlılığı sorun olur.
8. Aşama A'da hatırlatma olmamasını kabul ediyor musun, yoksa küçük bir Web Push sunucusu (Cron Worker + abonelik deposu + aydınlatma metni) mı? İkincisi "arka uç yok" kararını bozar.
9. Fizik doğruluğunu kim hakemleyecek? Konu başına öğretim üyesi veya MMO bağlantısı var mı? Yoksa "bitti" tanımı gevşer.
10. İçerik lisansı: CC BY-NC-SA (katkıcı ve üniversite benimsemesi) mı, tescilli (B2B lisanslama) mi? İlk dış katkıcıdan önce ADR-0004'te.
