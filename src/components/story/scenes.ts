import type { Component } from 'svelte';
import type { SceneProps } from './engine';

/** Sayfanın adı -> sahnesi. Kayıt satırı yoktur: `scenes/<sayfa>.svelte` dosyası kendiliğinden kayıtlıdır. */
export const SCENES: Record<string, () => Promise<{ default: Component<SceneProps> }>> = Object.fromEntries(
  Object.entries(import.meta.glob<{ default: Component<SceneProps> }>('./scenes/*.svelte')).map(([path, load]) => [path.slice('./scenes/'.length, -'.svelte'.length), load]),
);
