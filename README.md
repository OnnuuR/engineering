# Mühendislik Atlası (çalışma adı)

Mühendislik teorisini etkileşimli simülasyon, yanılgı çürütme ve aralıklı tekrarla öğreten, Türkçe öncelikli bir öğrenme sitesi. Tek kod tabanından web sitesi, kurulabilir PWA ve Android uygulaması çıkar. İlk disiplin Makine Mühendisliği, ilk kavram Bernoulli Denklemi.

> "Mühendislik Atlası" bir yer tutucudur. Ad kararı verilince yalnızca `src/config/site.ts` ve `public/` altındaki simgeler değişir.

## Durum

Bu depo, [docs/PLAN.md](docs/PLAN.md) içindeki planın **Faz 0 iskeleti** ile **ilk dikey dilimini** içerir.

| Parça | Durum |
| --- | --- |
| İçerik şeması, taksonomi (12 ders), derleme anında içerik doğrulama | Hazır |
| Bernoulli Denklemi sayfası (tahmin kapısı, Venturi simülasyonu, görevler, türetim, yanılgılar, çözümlü örnek, quiz) | Hazır, **hakem bekliyor** |
| Aralıklı tekrar kuyruğu (FSRS, cihazda saklanır) | Hazır |
| PWA: manifest, simgeler, çevrim dışı çalışan servis çalışanı | Hazır |
| Birim testleri, uçtan uca testler (masaüstü + mobil) ve erişilebilirlik taraması (axe-core) | Hazır |
| Android paketi (TWA) | Adımlar yazılı, alan adı ve Play hesabı bekliyor: [docs/android.md](docs/android.md) |
| Arama, site haritası, paylaşım görselleri, İngilizce, kısa video dışa aktarımı | Planlandı, henüz yok |

Bernoulli sayfasının durumu bilinçli olarak `review`: simülasyon, çözümlü örnek ve hesaplanan cevaplar birim testli fizik modelinden gelir, ama anlatım ve metindeki sabit sayılar henüz bir akışkanlar uzmanı tarafından incelenmedi. Şema, hakemsiz içeriğin `published` olmasına izin vermez.

## Çalıştırma

Node 24 ve pnpm 10 gerekir (`.nvmrc` ve `packageManager` alanı sürümleri sabitler).

```bash
pnpm install
```

```bash
pnpm dev
```

Geliştirme sunucusu `http://localhost:4321` adresinde açılır. Servis çalışanı yalnızca üretim derlemesinde devrededir.

| Komut | Ne yapar |
| --- | --- |
| `pnpm dev` | Geliştirme sunucusu |
| `pnpm build` | `dist/` altına statik site + `sw.js` |
| `pnpm preview` | Derlenmiş siteyi `http://localhost:4322` adresinde sunar. Geliştirme sunucusundan ayrı köken: servis çalışanı `pnpm dev` ile karışmaz |
| `pnpm check` | Tip denetimi (Astro + Svelte) |
| `pnpm test` | Birim testleri (Vitest) |
| `pnpm test:e2e` | Uçtan uca testler (Playwright; önce `pnpm build`) |
| `pnpm verify` | check + test + build |
| `pnpm icons` | `public/icons/` altındaki simgeleri yeniden üretir |

Uçtan uca testler için tarayıcı bir kez kurulur:

```bash
pnpm exec playwright install chromium
```

Bu komut, `@playwright/test` sürümüne bağlı Chromium derlemesini indirir; CI da aynısını kullanır. Testleri başka bir Chromium sürümüyle koşarsan sonuç ayrışabilir: örneğin başarısız olan bir dinamik `import()` kimi sürümde sayfa kapanana dek hatırlanır, kimi sürümde yeniden indirilir. Bu yüzden indirilemeyen bir parça için arayüz "yeniden dene" demez, sayfayı yenilemeyi söyler; testler de bunu sınar.

Site kendi yazı tipini taşımaz; metin cihazın sistem yazı tipiyle çizilir ve genişliği makineden makineye değişir. Yerleşim testleri bu yüzden tek bir yazı tipine güvenmez: aynı senaryolar genişletilmiş metin aralığıyla da koşar. Yeni bir yerleşim testi yazarken aynı yolu izle; yoksa test senin makinende geçip CI'da kırılır. Stili teste kendin ekleme, `tests/e2e/support/wide-text.ts` içindeki iki yardımcıyı kullan: `applyWideText(page)` metin aralığını genişletir, `enlargeText(page, yüzde)` yazıyı büyütür. İkisi de stil sayfaya uygulanana dek bekler. Kavram sayfasını süren ortak adımlar (adres, kaydırıcılar, tahmin kapısını geçmek, quizi bitirmek) `tests/e2e/support/concept.ts` içindedir; spec dosyasına kopyalama. Hareket azaltılmışken site her stil değişikliğini bir karelik geçişe çevirir; stili ekleyip hemen ölçen test kimi koşuda eski yerleşimi ölçer.

Spec dosyaları `test` ile `expect`i `@playwright/test` yerine `tests/e2e/support/test.ts` içinden alır. Oradaki ortak denetim, sayfada yakalanmamış bir hata (bir adada fırlayan istisna, sahipsiz kalan reddedilmiş söz) varsa testi düşürür; yoksa böyle bir hata çoğu zaman arayüzde iz bırakmaz ve testler yeşil kalır.

`tests/e2e/a11y-axe.spec.ts` her sayfayı ve kavram sayfasının öğrencinin ulaşabildiği durumlarını (kapı kapalı, uyarılar açık, yanlış cevaplar, biten quiz, tekrar kartının iki yüzü) axe-core ile tarar: WCAG 2.2 A ve AA kuralları, iki projede de. Kural kapatılmaz; gerçek ihlal kodda düzeltilir. Yeni bir sayfa ya da ada durumu eklediğinde taramaya da ekle.

CI'da başarısız test bir kez yeniden denenir, ama ikinci denemede geçen (kararsız) test de işi kırar: yarış yeşil görünüp birikmesin. Ekran görüntüsü ve yeniden denemenin izi, işin `playwright-sonuclari` çıktısında bir hafta saklanır.

Yayın alan adı belli olunca kanonik bağlantılar için `SITE_URL` ortam değişkeni verilir:

```bash
SITE_URL=https://ornek.com pnpm build
```

## Barındırma

`dist/` klasörünü sunan her statik barındırıcı yeter. Servis çalışanı barındırıcıdan dört şey ister:

- `sw.js` ve HTML uzun süre önbelleklenmez. Yoksa yeni sürüm fark edilmez.
- `/_astro/*` kalıcı önbelleklenebilir. Dosya adlarında içerik özeti vardır.
- Bilinmeyen adres `404.html` ile ve 404 koduyla yanıtlanır. Ana sayfayı 200 ile döndüren "tek sayfa uygulaması" ayarı kapalı olmalıdır.
- Adresler sondaki eğik çizgili biçime yönlendirilir (`/tekrar` → `/tekrar/`).

`sw.js` ile `/_astro/*` kuralları ve temel güvenlik başlıkları `public/_headers` dosyasındadır; Cloudflare statik varlıkları bu dosyayı kendiliğinden okur ve HTML'i zaten her seferinde yeniden doğrular. Dosyada HTML için ayrı bir kural yoktur; başka bir barındırıcıda bu kural da onun yapılandırmasına yazılır. Son iki madde barındırıcının kendi ayarıdır. İçerik güvenlik politikası (CSP) henüz yok; eklenirken Astro'nun `security.csp` seçeneği kullanılmalıdır. Ayrıntı: [docs/android.md](docs/android.md), "Barındırma".

## Mimari

Ayrıntı ve gerekçeler: [docs/adr/0001-mimari.md](docs/adr/0001-mimari.md).

```
src/
├─ content.config.ts        Zod şeması: şema ihlali derleme hatasıdır
├─ content/                 İçerik (Git'te MDX + YAML)
│  ├─ disciplines/ courses/ topics/      taksonomi
│  ├─ concepts/tr/…/*.mdx                kavram sayfaları (dosya yolu = URL)
│  ├─ cards/tr/…/*.yaml                  akılda kalacak veriler, tekrar kartları, quiz
│  └─ misconceptions/*.yaml              paylaşılan yanılgı kaydı
├─ lib/
│  ├─ physics/              saf TypeScript fizik modelleri (DOM yok, birim testli)
│  ├─ sim/                  simülasyon sözleşmesi, kayıt defteri, paylaşılan durum
│  ├─ content/              içerik sorguları ve dosyalar arası doğrulama
│  ├─ srs/                  aralıklı tekrar (FSRS) ve IndexedDB
│  └─ format.ts             Türkçe sayı biçimi
├─ components/
│  ├─ ui/                   Astro bileşenleri (istemciye JavaScript göndermez)
│  ├─ learn/                Svelte adaları: laboratuvar, quiz, tekrar kuyruğu
│  └─ sims/venturi/         Venturi görünümü: Canvas çizimi + ölçek
├─ pages/                   rotalar
└─ scripts/                 ada dışı HTML'i simülasyona bağlayan küçük betikler
integrations/
├─ service-worker.ts         derleme sonunda sw.js üretir (workbox-build)
└─ font-usage.ts             hiçbir sayfanın kullanmadığı yazı tiplerini ön-önbellek dışında bırakır
tests/unit  tests/e2e
```

Üç ilke:

1. **İçerik veridir.** Kavram sayfası bir MDX dosyası ve bir YAML dosyasıdır. Sayfa düzenini şablon belirler; yazar sırayı bozamaz.
2. **Hesaplanan sayılar elle yazılmaz.** Çözümlü örnek, "Sıra sende" ve canlı quiz cevapları derleme anında fizik modelinden hesaplanır ve modelle çelişemez. Düz metindeki sabit sayılar (akılda kalacak veriler, sabit cevaplı quiz maddeleri) elle yazılır ve hakem kontrolüne tabidir.
3. **Fizik ve içerik çerçeveden bağımsızdır.** `src/lib/physics` ve `src/content` Astro ya da Svelte bilmez. Çerçeve değişse de bu iki varlık kalır.

## Kavram sayfası nasıl davranır

Şablon (`src/pages/[discipline]/[course]/[topic]/[concept].astro`) her kavramda aynı sırayı kurar: tahmin ve simülasyon, açıklama, formül, türetim, gerçek dünya, yanılgılar, çözümlü örnek ve "Sıra sende", quiz, "Akılda kalsın", kaynaklar. Aşağıdaki davranışların her biri bilinçli bir karardır; değiştirmeden önce gerekçesini oku.

- **Önce tahmin.** Simülasyon, tahmin sorusu cevaplanana dek kilitlidir. Cevaptan sonra gösteri bir kez oynar; hareket azaltılmışsa tek adımda biter.
- **Dönüş ziyareti gösterinin bittiği durumda açılır.** Tahmin kayıtlıysa gösteri yeniden oynamaz, simülasyon gösterinin vardığı değerle başlar. Böylece açıklama, çözümlü örnek ve canlı quiz maddesi düz boruyu değil daralmış boruyu anlatır. "Sıfırla" yine düz boruya döner.
- **Görev, öğrencinin kendi ulaştığı durumda sayılır.** Hedef durum bir hazır ayarla ya da karttaki "Simülasyonda göster" düğmesiyle hazır gelirse görev tamamlanmaz; öğrenci bir değeri değiştirip hedefe kendisi ulaşır. Hazır ayarlar ve kart düğmeleri hiçbir zaman kilitli değildir.
- **Hedef çizimin yanındadır.** Öğrenci kaydırıcıyı oynatırken o anki görevin kısa hali (içerikteki `short` alanı, en çok 28 karakter) ve tamamlanınca kısa bir onay, çizimin hemen yanındaki satırda görünür. Görev o an sayılamıyorsa satır hedefi değil engeli söyler: "önce soruyu cevapla" (görevin sorusu bekliyor) ya da "hedefe kendin ulaş" (hedef durum hazır geldi). Tam hedef, ipucu ve açıklama görev listesinde kalır; cevaplanan görev sorusunun sonucu ve açıklaması da görev tamamlandıktan sonra orada durur.
- **Formül ile çizim bağlıdır.** Formülde bir enerji terimi seçilince "Simülasyonda gör" düğmesi çizime götürür ve aynı renkli öğe öne çıkar; çizimin yanındaki "Vurgu: … ✕" düğmesi vurguyu kaldırır. Düğme kullanım ipucunun yerini alır, görev satırı ise altına iner: vurguyu açık bırakan öğrenci de hedefi ve onayı çizimin yanında görür. Üçü birlikteyken de 360x740 telefonda çizim ile iki kaydırıcı aynı ekrandadır.
- **Özet quizden sonra gelir.** "Akılda kalsın" quizin altındadır; üstünde dursaydı cevaplar sorularla aynı ekranda olurdu.
- **İlk tekrar ertesi güne kalır.** Quizden sonra tekrar kuyruğuna eklenen kartın ilk vadesi yaklaşık 20 saat sonradır (`src/lib/srs/scheduler.ts`). Quiz aynı günün geri çağırması sayılır; hemen sorulan kart hafızayı değil az önce okunanı ölçerdi.
- **Site başlığı yalnızca geniş ekranda yapışkandır** (48rem ve üstü). Telefonda ve büyütülmüş yazıda başlık sayfayla birlikte kayar; yapışkan kalsaydı alt satıra inen menü, gidilen başlığı ve klavyeyle odaklanan denetimi örterdi. İçindekiler şeridi de aynı genişlikten itibaren yapışır.

## Yeni kavram eklemek

1. Kavramı ilgili konunun listesine ekle: `src/content/topics/<disiplin>/<ders>/<konu>.yaml` içindeki `concepts`.
2. Sayfayı yaz: `src/content/concepts/tr/<disiplin>/<ders>/<konu>/<kavram>.mdx`. Örnek olarak `bernoulli-denklemi.mdx` dosyasını kullan.
3. Kartları yaz: aynı yolda `src/content/cards/tr/…/<kavram>.yaml`.
4. `pnpm build` çalıştır. Eksik ya da tutarsız içerik, dosya adı ve nedeniyle birlikte derlemeyi durdurur.

Derlemenin denetlediği kurallardan bazıları:

- Her yanılgı en az bir quiz maddesiyle sınanır.
- Akılda kalacak veriler 3 ile 5 arasındadır ve en az üç farklı türdedir.
- Simülasyona yüklenen varsayılan ve hazır ayar değerleri kaydırıcı aralığındadır (sessiz kırpma olmaz).
- Hazır ayarlar her parametreyi sayar ve değerleri kaydırıcı adımına oturur.
- Bir görevin koşulu sayfa açılışında ya da gösterinin bittiği durumda zaten sağlanmış olamaz.
- İçerik dosyasındaki tanınmayan anahtar (yazım hatası dahil) derleme hatasıdır.
- Taksonomi bağlantıları (konu → ders → disiplin) var olan dosyaları gösterir.
- Canlı metindeki `{{kimlik}}` belirteçleri simülasyonun gerçek bir büyüklüğüne karşılık gelir.
- Hakemsiz içerik `published` olamaz.
- Ön koşul ilişkilerinde döngü yoktur.

Şu anki sayfa şablonu simülasyonlu kavramlar içindir (Katman A ve B). Yalnızca okuma içeren Katman C sayfaları için şablon henüz yazılmadı.

## Yeni simülasyon eklemek

1. Fizik modelini `src/lib/physics/` altına saf fonksiyon olarak yaz ve test et.
2. `src/lib/sim/<ad>.sim.ts` içinde bir `SimDefinition` tanımla ve `registry.ts` dosyasına ekle.
3. Görünümü `src/components/sims/<ad>/` altına yaz ve `ConceptLab.svelte` içindeki `VIEWS` kaydına bir satır ekle. Görünüm `SimViewProps` sözleşmesine uyar (`src/components/learn/types.ts`). Çizim alanını `data-sim-stage` ile işaretle; tahmin sonrası gösteri o alan ekrana girince başlar.

Sözleşmenin iki yolu bilinçli olarak ayrıdır: `normalize` kullanıcı etkileşimini arayüz aralığına sıkıştırır, `solve` ise verilen değeri olduğu gibi çözer. İçerikteki "10 m/s", kaydırıcı 6'da bitiyor diye 6 olmaz.

Bu üç adım bugün yetmez. Tek simülasyon Venturi olduğu için genel sayılan katmanın birkaç yeri onu tanıyor; ikinci simülasyonda şunlar da elden geçer:

- **Modelin geçerliliği.** `src/scripts/concept-page.ts` geçersiz ve şüpheli durumu Venturi'nin `cavitating`, `unphysical` ve `compressibilityWarning` büyüklüklerinden okur. Şablon geçersiz durumda yalnızca `p2`, `deltaP` ve `headDrop` canlı değerlerinin üstünü çizer; çözümlü örnekteki model notu da nedeni simülasyonun kendi uyarısına bırakır.
- **Vurgulanan terimler.** Statik, dinamik ve yükseklik terimleri beş yerde ayrı ayrı yazılıdır: şablondaki `HIGHLIGHT_TERMS`, `src/lib/math/katex-options.ts` içindeki `KATEX_MACROS`, `src/styles/global.css` içindeki `data-hl` renkleri, Venturi görünümünün kendi vurgu türü (`renderer.ts` içindeki `Highlight`) ve aynı görünümdeki `PIN_LABELS` (çizimin yanındaki "Vurgu" düğmesinin yazısı; şablondaki adlarla aynı olmalıdır, bir uçtan uca test ikisini karşılaştırır).
- **Ayrılan yükseklik.** Adalar canlanmadan önce sayfanın zıplamaması için şablonda ayrılan yer (`--reserve`) bu sayfanın laboratuvarı ve quizi ölçülerek yazıldı. Görev ya da quiz maddesi sayısı farklı olan bir kavramda yeniden ölçülür.
- **Uçtan uca testler.** `tests/e2e` altındaki dosyalar Bernoulli sayfasının adresine ve metinlerine bağlıdır; yeni kavram kendi testlerini ister.

Bunlar için soyutlama bilinçli olarak yazılmadı: tek örnekten çıkarılan sözleşme ikinci simülasyona uymayabilir. İkinci simülasyon başlarken geçerlilik ve vurgu terimleri `SimDefinition` içine taşınacak.

## Bilinen sınırlar

- Tek kavram hazır (hakem bekliyor). İçerik üretimi, teknoloji değil, bu projenin darboğazıdır (bkz. plan, "Planındaki Zayıf Noktalar").
- Venturi modeli tek boyutlu, daimi ve sıkıştırılamazdır. Geçersiz olduğu yerde (kavitasyon, Ma > 0,3) uyarı verir, sonucu düzeltmez. Çizim, geçersiz bölgede buhar basıncı ya da mutlak vakum çizgisinde durur; tablodaki değerin üstü çizilir.
- "Gerçek akışkan" anahtarındaki kalıcı kayıp temsilidir: giriş-boğaz basınç farkının sabit %10'u. Boru sürtünmesi modellenmez; düz boruda kayıp sıfırdır.
- Tekrar verisi yalnızca tarayıcı deposundadır (IndexedDB). Tarayıcı verisi silinirse ya da Safari'de site 7 gün hiç açılmazsa kaybolabilir; dışa aktarma ve hesapla eşitleme henüz yok. Aynı tarayıcıdaki sekmeler birbirini ezmez: tekrar kuyruğu sekmeye her dönüşte depoyu yeniden okur, görev ve cevap kayıtları yazılmadan önce depodaki güncel haliyle birleştirilir.
- Tekrar hatırlatması yok. PWA ve TWA yerel bildirim zamanlayamaz; bu, Capacitor aşamasının gerekçesidir.
- Koyu tema tek temadır. Renkler `src/styles/global.css` içindeki belirteçlerdedir.
