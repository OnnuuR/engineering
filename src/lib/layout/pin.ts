/**
 * Geniş ekranda laboratuvarın sol bölmesinin (çizim, araç satırı, açıklama, uyarılar) yapışma kararı.
 *
 * Karar bölmenin kalıcı kısmına bakar: çizim, araç satırı ve açıklama. Uyarılar öğrencinin
 * yaptığıyla çıkıp kaybolur; karara girselerdi bir hazır ayar bölmeyi yapışkanlıktan düşürür,
 * çizim sebep ile sonucun tam ortasında yerinden sıçrardı. Çizimin en çok yüksekliği kalıcı
 * kısmın geri kalanını (`rest`, CSS'te `--pane-rest`) ve iki satırlık bir uyarının yerini
 * (`--alert-room`) bütçeye katar: ekran yetiyorsa bölme tek uyarıyla da sığar.
 *
 * Yapışık bölme uyarılarla yine ekrandan uzarsa (birden çok uyarı ya da çizimin alt sınırı bütçeyi
 * aştı) yalnızca taşan kadar yukarı kayar (`top`): uyarı görünür, çizimin üst kenarı çubukların
 * altına o kadar girer.
 */
export interface PaneMeasure {
  /** Bölmenin o anki yüksekliği [px] (uyarılar dahil). */
  pane: number;
  /** Çizim alanının içerik yüksekliği [px] (kenarlıksız; CSS'in en çok yüksekliği buna uygulanır). */
  stage: number;
  /** Görünen uyarı kutularının yüksekliği, her birinin üstündeki satır aralığı dahil [px]. */
  alerts: number;
  /** Okurun gördüğü alanın üst kenarı [px]: sayfanın kaydırma payı (yapışkan çubukların altı). */
  readerTop: number;
  /** Pencerenin yüksekliği [px]. */
  viewport: number;
  /** Bölmenin altında ekranın kenarına kadar kalan boşluk [px]. */
  gap: number;
}

export interface PaneFit {
  /** Bölme yapışır: kalıcı kısmı çubukların altında ekrana sığıyor. */
  pinned: boolean;
  /** Yapışık bölmenin üst kenarı [px]; bölme ekrandan uzunsa çubukların üstüne kayar. */
  top: number;
  /** Bölmenin kalıcı kısmında çizimin dışında kalan yükseklik [px, yukarı yuvarlanmış]. */
  rest: number;
}

export function paneFit(m: PaneMeasure): PaneFit {
  const base = m.pane - m.alerts;
  const rest = Math.max(0, Math.ceil(base - m.stage));
  // Yarım piksellik pay: CSS bütçesi ile ölçülen kutu yuvarlamada ayrışabilir.
  const pinned = m.readerTop + base + m.gap <= m.viewport + 0.5;
  const top = Math.min(m.readerTop, m.viewport - m.gap - m.pane);
  return { pinned, top, rest };
}
