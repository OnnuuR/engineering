/**
 * Yerçekimi ivmesi [m/s²], site genelinde tek değer. Standart değer 9,80665'tir; burada ders
 * kitaplarının ve elle hesabın kullandığı 9,81 durur: "her metre su 9,81 kPa ekler" cümlesi
 * ekrandaki sayıyla basamağına kadar tutmalı, her sayfa da aynı basıncı aynı sıvı sütununa
 * çevirmelidir.
 */
export const G = 9.81;

/** Standart atmosfer basıncı [Pa] */
export const P_ATM = 101_325;

/** Milimetre cıva [Pa] */
export const MMHG = 133.322;

/** Kanın yoğunluğu [kg/m³]. Simülasyon akışkanı değildir (`FLUIDS`): hiçbir sahnede seçilemez. */
export const BLOOD_DENSITY = 1060;
