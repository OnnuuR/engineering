/**
 * Ayrılan yüksekliğin ölçüldüğü görünüm genişlikleri [px]. Şablondaki medya sorguları bunlarla eşleşir.
 *
 * Kendi modülünde ve içe aktarmasız durur: ölçüm betiği ile Playwright testleri de bunu okur ve
 * Node'un modül yükleyicisi ardından gelecek düz bir JSON içe aktarmasını kabul etmez.
 */
export const RESERVE_WIDTHS = [320, 360, 375, 412, 480, 600, 768, 1280] as const;
