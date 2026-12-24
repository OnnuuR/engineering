# ADR-0009: Alt simge LaTeX'teki gibi yazılır, her yüzeyde gerçek alt simge çizilir

Tarih: 2026-12-24. Durum: kabul edildi.

## Bağlam

Aynı büyüklük formülde alt simgeli, kaydırıcıda ve kartta bitişik ("TH"), çizimde alt çizgili ("T_H"), rakam taşıyorsa Unicode ile ("v₁") yazılıyordu. Öğrenci dördünün aynı şey olduğunu kendisi çıkarıyor, ekran okuyucu "alt çizgi" diyordu. On görünüm `<sub>` öğesini kendi başına yazıyordu; birinin (Kavitasyon) ayrı bir ayrıştırıcısı vardı.

## Karar

- **Yazım LaTeX'inkidir.** Harf ve sözcük alt çizgiyle (`T_H`, `σ_akma`, `r_b1`), tek başına rakam `₁` ile (`v₁`, `Fe₃C`), virgül, boşluk ya da üssü taşıyan süslü parantezle (`σ_{x′}`). Yerleşik adlar bitişik kalır: Re, Ma, COP, `ρg`, `ΔT`.
- **Yazımı tek yer bilir:** `src/lib/symbols.ts`. Bütün yüzeyler ondan geçer:

| Yüzey | Çizen |
| --- | --- |
| Şablon, canlı değerli metin | `SymbolText.astro`, `renderLiveText` |
| MDX gövdesi | `remark-subscripts.ts`; formüle, koda ve adrese dokunmaz |
| Ada, tablo, lejant | `{@render symbols(…)}` (`src/components/ui/symbols.svelte.ts`) |
| Tuval | `writeLabel`; genişliği aynı parçalardan `measureIn` verir |
| SVG | `svgText`, `svgHalo`, `svgMeasure` (yalnızca SVG çizen sayfalar indirir) |
| Ekran okuyucu metni | `symbolText`: görünen yazının `textContent`i ("TH") |
| `<title>`, meta, fare ipucu | `symbolPlain`: Unicode'da karşılığı varsa `v₁`, yoksa bitişik |

- **Kavramın adı düz yazıdır.** Kırıntı, listeler ve sayfa bağları onu işaretlemeden basar; şema bu yüzden adda alt çizgi kabul etmez, alt simge orada Unicode ile yazılır ("Rulman Ömrü: L₁₀").
- **Adın ardındaki boşluk metnin içindedir.** Svelte `{@render}`in ardına bir yorum düğümü bırakır; Chromium onun yanında tek başına duran boşluğu ekran okuyucuya vermez ("Kütle m" yerine "Kütlem").

## Neden

Yazım yeni değildir: içerikte 154 satır zaten böyleydi. Okuma süresi kaynak metindeki sözcükten, kart anahtarı ve kayıtlı ilerleme kimlikten hesaplandığı için yazım değişince ikisi de aynı kaldı. Aynı dizge cümlede, tabloda ve tuvalde işler; testler de çizimin kaydını kaynaktaki yazımıyla okur. Bitişik yazım makineyle ayrılamaz ("en" bir sözcük de olabilir, `e_n` de): bir kez elle düzeltildi, geri dönüşünü bekçiler yakalar.

## Reddedilen yollar

- **Veride `{ taban, altSimge }` alanları.** Yalnızca tabloda işler. Görev, quiz, kart ve gövde düz dizge taşır; `P/P_kr` ya da `(p_atm − p_v)/(ρg)` bu kalıba sığmaz. Görünümlerdeki üç ayrı satır türü böyle doğmuştu.
- **Her yerde KaTeX.** İstemcide 273 KB (gzip 77 KB) eder; derlemede çizilse simge başına yaklaşık 1 KB HTML. Tuvale, `aria-label`a ve `<title>`a giremez.
- **Her yerde Unicode.** Büyük harflerin ve b, c, ç, d, g gibi harflerin alt simgesi yoktur: `T_H`, `F_c`, `σ_ç` yazılamaz. Rakamlar da yazı tipine göre başka boyda ve başka yükseklikte durur.
- **Kaynakta `<sub>`.** Okuma süresinin sözcük sayısını değiştirir, YAML ve TypeScript dizgelerinde ham HTML ister; tuval yine ayrıştırıcı isterdi.
- **Çizilen sayfayı sonradan dönüştürmek.** Laboratuvar ve quiz derlenen HTML'de yoktur; canlı DOM'u değiştirmek Svelte'in yazdığı düğümleri bozar.

## Ölçülen bedel

72 kavram sayfası, bu çalışmadan önceki sürüme (6d4e25d) göre:

- **JavaScript.** Sayfa başına ortalama +962 bayt (gzip +891); en az +574, en çok +1828 (SVG çizen üç sayfa ayrı bir parça indirir, öbürlerinde yeni istek yoktur). Tuval yardımcıları görünümlerdeki kopyaların yerini aldı: `src/components/sims` 421 satır kısaldı.
- **HTML.** Ortalama +216 bayt (gzip +52).
- **Satır yüksekliği değişmedi** (`sub { line-height: 0 }`; 320, 390 ve 1280 px'te 732 blokta fark 0 px); ayrılan yer sözleşmesi bütün sayfalarda tuttu.
- **Tuvalde ölçüm çoğaldı.** Etiketin her parçası kendi boyuyla ölçülür: Süreklilik'te kare başına 13 yerine 84 ölçüm, kare süresi yüklü makinede 0,6 yerine 1,1 ms.
- **Alt simge küçüktür.** 12 px yazıda 9 px (tuvalde alt sınır). İnişi yazının kutusundan 1,4 px taşar; kaydeden tuval kutuyu buna göre büyütür.

## Bekçiler

Hepsi aynı yargıyı kullanır (`tests/build/support/symbols.ts`): hangi büyüklüğün alt simgeli olduğunu sayfanın kendi LaTeX'i ve yazıları söyler.

- `tests/build/content.test.ts`: kaynakta (kavram, kartlar, yanılgılar, simülasyonun adları) bitişik yazım.
- `tests/build/dist.test.ts`: derlenmiş bütün sayfalarda ham alt çizgi (öznitelik, meta ve JSON-LD dahil), işaretlenmemiş `₁` ve bitişik yazım. Simgeyle aynı yazılan sözcükler sayfa adıyla bağışlanır (`SAME_AS_WORD`); kullanılmayan bağış testi düşürür.
- `tests/e2e/a11y-axe.spec.ts`: aynı yargı, yürüyüşün uğradığı her durumda, tuvalin yazıları dahil. Yalnızca istemcide çizilen laboratuvarı, quizi ve tekrar kartını bu görür. Tekrar testinin ilk kartı iki yüzünde de alt simge taşır; alt simgesiz kartta yargı hiçbir şey sınamazdı.
- Yürüyüşün uğramadığı iki yazı: quizin yanılgı etiketleri, yanlış cevapların hepsi açıkken `tests/e2e/site-text-spacing.spec.ts` içinde aynı yargıdan geçer; görevin başarı cümlesi `tests/e2e/carnot-lab.spec.ts` içinde, görev bitince sınanır.
- `tests/unit/sim-contract.test.ts`: tanımdaki simgede yan yana iki harf ancak nedeni yazılı listeyle durur.
- Kaydeden tuvaller (`tests/unit/support/label-runs.ts`): `writeLabel`dan geçmeden çizilen `F_c` ya da `v₁` hatadır.
- `tests/e2e/support/concepts.spec.ts`: lejant ve tablonun son satırı fikstürdeki yazımla birebir karşılaştırılır.

Yargı iki şeyi göremez: sayfanın hiçbir yerinde alt simgeli yazılmamış büyüklüğü ve alt simgesi düşürülmüş olanı. Formülün `η_C` dediğine tabloda `η` demek bitişik yazım değildir; ama Carnot'nun türetiminde yalın `η` herhangi bir makinenin verimidir. Carnot (`η_C`) ve PID (`e_∞`) elle düzeltildi, tablodaki simgeyi formüle iki sayfanın kendi derleme testi bağlar. Yeni sayfada bunu yazan denetler (rehber, 3.12).
