# Evolvent dişli simülasyonu (`involute`)

## Neden yeni simülasyon

Var olan simülasyonların hiçbirinde birbirini iten iki dönen cisim, diş profili ya da değme noktası yoktur. Burada görüntünün kendisi hesaptan gelir: dişler nokta nokta evolventtir, değme noktaları iki profilin gerçekten buluştuğu yerdir.

## Kapsam ve model

- Düz dişli çifti, modül 4 mm, profil kaydırma yok. Diş başı m, diş dibi 1,25m. Bölüm dairesinde diş kalınlığı hatvenin yarısıdır; bu yüzden anma eksen aralığında diş boşluğu sıfırdır.
- `r_b = r·cos α`, `cos α′ = (r_b1 + r_b2)/a′`, `ε = [√(r_a1² − r_b1²) + √(r_a2² − r_b2²) − a′·sin α′]/p_b`, `p_b = π·m·cos α`. Diş boşluğu çalışma yuvarlanma dairesinde ölçülür: `j = 2a′(inv α′ − inv α)`.
- 20 ve 40 dişte, 20° takımla: r_b1 = 37,59 mm, r_b2 = 75,18 mm, p_b = 11,81 mm, ε = 1,635. Eksenler 2 mm ayrılınca α′ = 22,4°, ε = 1,167.
- Kavrama oranı AŞAĞI yuvarlanarak yazılır (1,63 ve 1,16). Olağan yuvarlamada 0,998 "1,00" yazılır, "1'in altında" uyarısıyla çelişirdi.
- ε < 1 iken çevrim oranı yoktur ("—"): model sabit oranı ancak kesintisiz kavramada söyler.
- Birim testleri iki dişlinin çevresini bütün bir hatve boyunca gezer: dişler iç içe girmez, değme noktası iki yüzde birdendir, ortak normal hep aynı doğrudur.

## Aralıklar

z₁ 18-27, z₂ 28-45, sapma 0-4 mm (0,2 mm adım), takım 20° ya da 25°. 20° takımla alt kesme sınırı 17 diş olduğundan ızgaranın hiçbir durumunda alt kesme girişimi yoktur; 14,5° takım bu aralıktaki birçok çiftte (ör. 20 ve 40 diş) girişime düştüğü için seçenek değildir. Sapmanın üst ucunda kavrama oranı her çiftte 1'in altındadır.

## Çizim ve renkler

- İki pencere: dişlilerin bütünü ve yuvarlanma noktasının çevresi (27 mm yüksekliğinde). Ölçekler en büyük çiftten gelir ve sabittir. Yakın pencerenin yeri bütünün üstünde ince çerçeveyle gösterilir.
- Mavi: küçük, döndüren dişli. Yeşil: büyük dişli. Pembe: kavrama hattı; kalın parçası değme yolu. Beyaz nokta: değme yeri. Turuncu ok: dişin itiş yönü; boyu kuvvet değildir.
- "İpi göster": dişler kalkar, temel daireler ile aralarındaki ip kalır. İpin düğümleri temel hatve aralıklıdır; her düğümde iki evolvent buluşur. Düğümler değme noktalarıyla aynı yerdedir; ip baş daireleriyle sınırlı olmadığından düğüm sayısı değen çift sayısından çoktur, bu yüzden bu çizimde "değen çift" yazılmaz. İp benzetmesi yalnızca geometri içindir: ip çeker, dişler iter.
- Dişliler durmadan döner, bir temel hatve 3 saniye sürer. Hareket azaltılmışsa kare durağandır ve sonraki çiftin yeni değdiği andadır.
- Gösteride (0 → 2 mm) hat yalnızca 2,4° eğilir; gözle görülen ana etki kalın değme yolunun kısalması (telefonda en az 40 piksel) ve dişlerin ayrılmasıdır.

## Bilinen sınırlar

- Diş esnemesi, sürtünme, profil hatası, uç kırma ve dip yuvarlatması yoktur. Temel dairenin altındaki yan yüz radyal düz çizgidir.
- ε < 1 iken çizim yine sabit oranla döner; gerçekte dişler arada boşta kalıp vururdu. Uyarı bunu söyler, değen nokta da o anlarda kaybolur.
- Helis, iç dişli, kremayer ve profil kaydırma modelde yoktur.
