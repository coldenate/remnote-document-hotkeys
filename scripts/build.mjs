import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { strToU8, zipSync } from 'fflate';

await rm('PluginZip.zip', { force: true });
await rm('dist', { recursive: true, force: true });
await mkdir('dist');
const files = {};
for (const name of ['index.html', 'manifest.json', 'logo.svg', 'logo.png', 'screenshot.png', 'App.css']) {
  files[name] = await readFile(`public/${name}`);
}
const readme = await readFile('README.md', 'utf8');
files['LICENSE.txt'] = await readFile('LICENSE.txt');
files['README.md'] = strToU8(readme.replaceAll('](public/', ']('));
files['THIRD-PARTY-NOTICES.txt'] = await readFile('THIRD-PARTY-NOTICES.txt');
for (const [name, ext] of [['index', 'ts'], ['manager', 'tsx']]) {
  const { outputFiles: [bundle] } = await build({
    entryPoints: [`src/${name}.${ext}`],
    write: false,
    bundle: true,
    format: 'iife',
    minify: true,
    target: 'es2020',
    legalComments: 'inline',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  files[`${name}-sandbox.js`] = bundle.contents;
  // The SDK uses IMPORT_META to distinguish module entry points from sandbox scripts.
  files[`${name}.js`] = strToU8(`const IMPORT_META=import.meta;\n${bundle.text}`);
}
for (const [name, bytes] of Object.entries(files)) await writeFile(`dist/${name}`, bytes);
await writeFile('PluginZip.zip', zipSync(files, { level: 9 }));
console.log('Built dist/ and PluginZip.zip');
