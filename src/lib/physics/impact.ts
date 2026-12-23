/**
 * İki cismin doğrusal ve merkezi çarpışması. Çarpışma anlıktır: dış kuvvetlerin itkisi hesaba girmez, cisimler dönmez.
 * Sağa artı; hızlar işaretlidir. Kütleler tek bir birimde verilir, momentum ve enerji o birimde çıkar.
 */
export interface Body {
  mass: number;
  velocity: number;
}

export const momentum = (...bodies: readonly Body[]): number => bodies.reduce((sum, { mass, velocity }) => sum + mass * velocity, 0);

export const kineticEnergy = (...bodies: readonly Body[]): number => bodies.reduce((sum, { mass, velocity }) => sum + (mass * velocity * velocity) / 2, 0);

/** Ortak kütle merkezinin hızı: toplam momentum / toplam kütle */
export const centreVelocity = (a: Body, b: Body): number => momentum(a, b) / (a.mass + b.mass);

/**
 * Çarpışmadan sonraki hızlar. Kütle merkezinin hızı değişmez; ondan bakınca iki cisim de geldiği yöne, hızının e katıyla
 * döner. Momentumun korunumu ile e = (v_B′ − v_A′)/(v_A − v_B) tanımının ortak çözümü budur.
 */
export function collide(a: Body, b: Body, e: number): [a: Body, b: Body] {
  const centre = centreVelocity(a, b);
  const after = ({ mass, velocity }: Body): Body => ({ mass, velocity: centre - e * (velocity - centre) });
  return [after(a), after(b)];
}

/** Çarpışmanın harcayabileceği kinetik enerji: cisimlerin kütle merkezine göre hareketindeki pay. e² katı kalır. */
export const spendableEnergy = (a: Body, b: Body): number => kineticEnergy(a, b) - ((a.mass + b.mass) * centreVelocity(a, b) ** 2) / 2;
