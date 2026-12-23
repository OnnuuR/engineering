# Simülasyon notu: `tmd` (ayarlı kütle sönümleyici)

Ayarlı Kütle Sönümleyici sayfasının simülasyonu (2026-12-23): rüzgârın harmonik kuvvetiyle itilen ince bir kule, tepesinde raylı bir blok ve kulenin genlik eğrisi.

**Neden yeni simülasyon.** `resonance` tek serbestlik derecelidir: ikinci kütle, ona özgü bir ayar ve eğrinin iki tepesi onda yoktur. Var olan modellerin hiçbiri iki kütleyi birlikte çözmez.

**Karar.** Fizik `src/lib/physics/tmd.ts`, tanım `src/lib/sim/tmd.sim.ts`, görünüm `src/components/sims/tmd/`. Kontroller: tepedeki blok (yok, kilitli, serbest), ayar oranı f (0,80-1,20, adım 0,02; yalnızca serbest blokta etkili), frekans oranı r (0,80-1,20, adım 0,01). Ayrı durum sayısı 943'tür ve hepsinde model geçerlidir; uyarı yoktur.

**Model.** Kule tek kiplidir (m₁, c₁, k₁), blok m₂ = μm₁ yay ve sönümleyiciyle ona bağlıdır; kuvvet yalnızca kuleye etkir, çözüm kalıcı rejimdir. Yer değiştirmeler denge konumundan, zemine göre, sağa artı ölçülür. Genlikler durgun yer değiştirmeye (F₀/k₁) bölünür: Rezonans ve Faz sayfasındaki genlik oranının aynısıdır. Sabitler: kütle oranı 0,02, kulenin sönüm oranı 0,02, bağlantınınki 0,086 (en iyi değer 0,0857'nin yuvarlanmışı; c₂/(2m₂ω₂) olarak, bloğun kendi frekansıyla tanımlı).

**Çekiş.** Bağlantının kuleye uyguladığı kuvvet her an bloğun bulunduğu yanadır ve genliği F₀'ın μr²M₂ katıdır. Kule, rüzgâr ile çekişin toplamına bloksuz kule gibi cevap verir. Ayarın kaçması çekişi her zaman küçültmez: r = 1'de f 0,98'den 1,20'ye çıkınca çekiş 0,74'te kalır, ama faz açısı 181°'den 152°'ye iner ve kulenin genlik oranı 6,6'dan 12,3'e çıkar. İkinci görev bunu buldurur.

**"En kötü frekans".** Kaydırıcının 41 frekansı içindeki en büyük değerdir: öğrenci tablodaki sayıyı kaydırıcıyla bulur. Sürekli eğrinin tepesi en çok %2 daha yüksektir (ayarlı blokta 7,65; tablo 7,6 yazar).

**Çizim.** Kulenin tepesi, blok ve bantlar aynı ve sabit ölçektedir (390 px'te birim 2,3 px). Ölçeği rayın ucu belirler: kule yana açılmış, blok rayın sonundayken de sahne tuvale sığar. Bant, tepe katının ya da bloğun ortasının gidip geldiği aralıktır; genişliğe katın ve bloğun eni katılmaz, bu yüzden bantların oranı genliklerin oranıdır. Gri bandın altındaki iki çentik, blok kilitliyken tepenin vardığı yerdir. Ray kuleyle birlikte gider; kilitli blokta ray, yay ve sönümleyici çizilmez.

**Hareket.** Kalıcı rejim, ağır çekimde: kulenin doğal frekansında iki saniyede bir tur. Hareket azaltılmışsa kare, rüzgârın sağa en güçlü olduğu andan 30° sonradır: ayarlı blokta rüzgâr oku sağa, çekiş oku sola bakar ve blok bandının sol ucuna yakındır.

**Telefonda ana etki.** Ayarlı blokta bloğun bandı 390 px'te yaklaşık 170, 320 px'te 130 pikseldir; kuleninki 30 ve 23, bloksuz kuleninki 114 ve 87 piksel.

**Renklerin anlamı.** Mavi (`--c-static`) kule, turuncu (`--c-dynamic`) blok ve çekişi, gri (`--muted`) aynı rüzgârda bloksuz kule, pembe (`--c-mark`) rüzgârın kuvveti. Adlar tuvalde de yazar.

**Kilit.** Kapı kapalıyken kule dik, blok rayın ortasındadır; bant, çentik, ok, eğri ve sayı çizilmez, tablo "—" yazar.

**Bilinen sınırlar.** Geçici rejim, rayın ucundaki tampon, kulenin öbür kipleri, sarkaç gibi asılı blok ve tabandan zorlama modelde yoktur; Derinleş'te anılır. Kütle oranı ve bağlantının sönümü kontrol değildir: sönümsüz bağlantı yalnızca metinde ve birim testindedir. Doğal frekansın uzağında (r ≤ 0,93 ve r ≥ 1,07) ayarlı blok kuleyi bloksuz hâlinden en çok 1,27 kat fazla sallar; sayfanın cümleleri bu yüzden frekansı söyler.
