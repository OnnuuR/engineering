/**
 * Ayrılan yüksekliğin ölçüldüğü görünüm genişlikleri [px]. Şablondaki medya sorguları bunlarla eşleşir.
 * 960 px (60rem) iki sütunlu tezgâhın kırılma noktasıdır: laboratuvarın boyu orada birden değişir.
 *
 * Kendi modülünde ve içe aktarmasız durur: ölçüm betiği ile Playwright testleri de bunu okur ve
 * Node'un modül yükleyicisi ardından gelecek düz bir JSON içe aktarmasını kabul etmez.
 */
export const RESERVE_WIDTHS = [320, 360, 375, 384, 412, 480, 504, 600, 640, 768, 960, 1280] as const;

/** Ayrılan yüksekliğin adanın gerçek yüksekliğinden en çok sapabileceği oran (her iki yönde). */
export const RESERVE_TOLERANCE = 0.15;
