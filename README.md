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
| Birim testleri ve uçtan uca testler (masaüstü + mobil) | Hazır |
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

Site kendi yazı tipini taşımaz; metin cihazın sistem yazı tipiyle çizilir ve genişliği makineden makineye değişir. Yerleşim testleri bu yüzden tek bir yazı tipine güvenmez: aynı senaryolar genişletilmiş metin aralığıyla da koşar (`tests/e2e/support/wide-text.ts`). Yeni bir yerleşim testi yazarken aynı yolu izle; yoksa test senin makinende geçip CI'da kırılır.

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

İlk iki kural ve temel güvenlik başlıkları `public/_headers` dosyasındadır; Cloudflare statik varlıkları bu dosyayı kendiliğinden okur. İçerik güvenlik politikası (CSP) henüz yok; eklenirken Astro'nun `security.csp` seçeneği kullanılmalıdır. Ayrıntı: [docs/android.md](docs/android.md), "Barındırma".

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
3. Görünümü `src/components/sims/<ad>/` altına yaz ve `ConceptLab.svelte` içindeki `VIEWS` kaydına bir satır ekle. Görünümde çizim alanını `data-sim-stage` ile işaretle; tahmin sonrası gösteri o alan ekrana girince başlar.

Sözleşmenin iki yolu bilinçli olarak ayrıdır: `normalize` kullanıcı etkileşimini arayüz aralığına sıkıştırır, `solve` ise verilen değeri olduğu gibi çözer. İçerikteki "10 m/s", kaydırıcı 6'da bitiyor diye 6 olmaz.

## Bilinen sınırlar

- Tek kavram hazır (hakem bekliyor). İçerik üretimi, teknoloji değil, bu projenin darboğazıdır (bkz. plan, "Planındaki Zayıf Noktalar").
- Venturi modeli tek boyutlu, daimi ve sıkıştırılamazdır. Geçersiz olduğu yerde (kavitasyon, Ma > 0,3) uyarı verir, sonucu düzeltmez. Çizim, geçersiz bölgede buhar basıncı ya da mutlak sıfır çizgisinde durur; tablodaki değerin üstü çizilir.
- "Gerçek akışkan" anahtarındaki kalıcı kayıp temsilidir: giriş-boğaz basınç farkının sabit %10'u. Boru sürtünmesi modellenmez; düz boruda kayıp sıfırdır.
- Tekrar verisi yalnızca tarayıcı deposundadır (IndexedDB). Tarayıcı verisi silinirse ya da Safari'de site 7 gün hiç açılmazsa kaybolabilir; dışa aktarma ve hesapla eşitleme henüz yok.
- Tekrar hatırlatması yok. PWA ve TWA yerel bildirim zamanlayamaz; bu, Capacitor aşamasının gerekçesidir.
- Koyu tema tek temadır. Renkler `src/styles/global.css` içindeki belirteçlerdedir.
