import { requireFreshDist } from './dist';

/** Her `pnpm test:dist` koşusundan önce: derleme çıktısı yoksa ya da eskiyse hiçbir test koşmaz. */
export default function setup(): void {
  requireFreshDist();
}
