import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { symbols } from '@/components/ui/symbols.svelte';

/** Tarayıcıdaki davranışı (canlanma, değişen metin) uçtan uca testler yürütür. */
describe('adadaki yazı (`symbols`)', () => {
  // Sunucuda bileşen de parçacık da yazıcıyı ilk bağımsız değişken olarak alan birer işlevdir.
  const write = symbols as unknown as (writer: unknown, text: string) => void;
  /** `{@render symbols(text)}`in sunucudaki çıktısı. */
  const markup = (text: string): string => render(((writer: unknown) => write(writer, text)) as unknown as Component).body.replace(/<!--.*?-->/g, '');

  it('metni tek bir `<span>` sarar: esnek kutuda da tek parçadır', () => {
    expect(markup("σ_D'nin dörtte üçü")).toBe("<span>σ<sub>D</sub>'nin dörtte üçü</span>");
    expect(markup('L₁₀ ömrü')).toBe('<span>L<sub>10</sub> ömrü</span>');
    expect(markup('düz <b>yazı</b>')).toBe('<span>düz &lt;b&gt;yazı&lt;/b&gt;</span>');
    // Canlı değerin iki yanındaki parçalar kendi boşluklarını taşır; boşluk sarmalın içindedir.
    expect(markup('A₁/A₂ = ')).toBe('<span>A<sub>1</sub>/A<sub>2</sub> = </span>');
  });
});
