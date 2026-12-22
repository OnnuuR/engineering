/**
 * Sınıflandırma şemalarının anahtarları (`classify.items[].figure`). Çizimler `ClassifyFigure.svelte`
 * içindedir; liste ayrı durur, çünkü içerik doğrulayıcı onu bileşeni yüklemeden okur.
 */
export const CLASSIFY_FIGURES = ['fan', 'valve', 'spin', 'jet', 'nozzle'] as const;
export type ClassifyFigureName = (typeof CLASSIFY_FIGURES)[number];
