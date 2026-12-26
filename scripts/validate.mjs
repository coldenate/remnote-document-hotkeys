import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// Same validator as remnote-plugin validate, without the CLI's Git-root requirement.
const { parseManifest } = createRequire(import.meta.url)('@remnote/plugin-sdk/dist/lib');
const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const result = parseManifest(manifest);
if (!result.success) throw new Error(JSON.stringify(result.errors));
const { major, minor, patch } = result.data.version;
if (result.data.id !== pkg.name || `${major}.${minor}.${patch}` !== pkg.version) {
  throw new Error('Package and manifest must agree on ID and version.');
}
console.log(`SDK manifest OK: ${pkg.name} ${pkg.version}`);
