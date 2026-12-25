// Folds dist/ into one dependency-free HTML file that runs from disk or any static host.
import { readFileSync, writeFileSync } from 'node:fs';
let html = readFileSync('dist/index.html', 'utf8');
const read = p => readFileSync(`dist/${p.replace(/^\.?\//, '')}`, 'utf8');
let script = '';
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, p) => { script = `<script type="module">${read(p).replace(/<\/script/g, '<\\/script')}</script>`; return ''; });
html = html.replace(/<link rel="stylesheet"[^>]*href="(\.\/[^"]+)"[^>]*>/, (_, p) => `<style>${read(p)}</style>`);
html = html.replace('</body>', () => `${script}\n</body>`);
writeFileSync('dist/fordhold.html', html);
// Same page without the document shell, for hosts that supply their own.
writeFileSync('dist/fordhold.fragment.html', html.replace(/<!doctype html>|<\/?(html|head|body)[^>]*>|<meta (charset|name="viewport")[^>]*>/gi, '').trim());
