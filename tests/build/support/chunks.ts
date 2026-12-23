import { readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { DIST, distFile, distPage } from './dist';
import { attr } from './html';

/**
 * Derlenmiş JavaScript parçaları (`dist/_astro/*.js`) ve aralarındaki içe aktarmalar. Parçalar çalıştırılmaz,
 * söz dizimi ağacından okunur: küçültülmüş kodda aranan bir dizge hem yanlış yerde bulunabilir hem de
 * paketleyicinin tırnağı ya da boşluğu değişince sessizce bulunmaz olur.
 */
export interface Chunk {
  /** Durağan içe aktardığı parçalar: bu parça istenince hepsi iner. */
  imports: string[];
  /** Dinamik içe aktardığı parçalar: kod istemedikçe inmez. */
  dynamicImports: string[];
  /** Dışa aktardığı adlar */
  exports: string[];
  /** Taşıdığı simülasyon tanımlarının anahtarları: `key` alanı düz metin, `solve`u olan nesneler */
  sims: string[];
  /** Modülün üst düzeyinde `await` var mı? */
  topLevelAwait: boolean;
}

const nameOf = (member: ts.ObjectLiteralElementLike): string | undefined =>
  member.name && (ts.isIdentifier(member.name) || ts.isStringLiteralLike(member.name)) ? member.name.text : undefined;

function simKeyOf(node: ts.ObjectLiteralExpression): string | undefined {
  const key = node.properties.find((member) => nameOf(member) === 'key');
  if (!key || !ts.isPropertyAssignment(key) || !ts.isStringLiteralLike(key.initializer)) return undefined;
  return node.properties.some((member) => nameOf(member) === 'solve') ? key.initializer.text : undefined;
}

export function readChunk(file: string, source: string): Chunk {
  const chunk: Chunk = { imports: [], dynamicImports: [], exports: [], sims: [], topLevelAwait: false };
  const resolve = (specifier: string) => path.posix.join(path.posix.dirname(file), specifier);
  const visit = (node: ts.Node, nested: boolean): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      chunk.imports.push(resolve(node.moduleSpecifier.text));
    }
    if (ts.isExportSpecifier(node)) chunk.exports.push(node.name.text);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [target] = node.arguments;
      if (target && ts.isStringLiteralLike(target)) chunk.dynamicImports.push(resolve(target.text));
    }
    if (ts.isObjectLiteralExpression(node)) {
      const key = simKeyOf(node);
      if (key !== undefined && !chunk.sims.includes(key)) chunk.sims.push(key);
    }
    if (!nested && (ts.isAwaitExpression(node) || (ts.isForOfStatement(node) && node.awaitModifier))) chunk.topLevelAwait = true;
    ts.forEachChild(node, (child) => visit(child, nested || ts.isFunctionLike(node)));
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, false, ts.ScriptKind.JS), false);
  return chunk;
}

/** Bütün parçalar, `dist/` köküne göre yoluyla (`_astro/store.X.js`). */
export function readChunks(): Map<string, Chunk> {
  const files = readdirSync(path.join(DIST, '_astro')).filter((file) => file.endsWith('.js'));
  return new Map(files.map((file) => [`_astro/${file}`, readChunk(`_astro/${file}`, distFile(`_astro/${file}`))]));
}

const localPath = (url: string): string => url.replace(/^\//, '');

/** Sayfanın kendiliğinden istediği parçalar: modül betikleri, ön yüklemeler, adaların bileşeni ve kurucusu. */
export function entryChunks(url: string): string[] {
  const html = distPage(url);
  const asked = (selector: string, name: string) => html.all(`${selector}[${name}]`).map((element) => localPath(attr(element, name)!));
  return [
    ...asked('script[type="module"]', 'src'),
    ...asked('link[rel="modulepreload"]', 'href'),
    ...['component-url', 'renderer-url', 'before-hydration-url'].flatMap((name) => asked('astro-island', name)),
  ];
}

/** Verilen parçalar ve durağan içe aktarmalarla ulaştıkları: hiçbir kod çalışmadan inenlerin hepsi. */
export function staticGraph(chunks: ReadonlyMap<string, Chunk>, entries: Iterable<string>): string[] {
  const reached = new Set<string>();
  const queue = [...entries];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (reached.has(file)) continue;
    const chunk = chunks.get(file);
    if (!chunk) throw new Error(`${file}: içe aktarılan parça derleme çıktısında yok`);
    reached.add(file);
    queue.push(...chunk.imports);
  }
  return [...reached].sort();
}
