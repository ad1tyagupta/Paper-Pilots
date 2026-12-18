// Make a separate file for offline play. Leave the smaller jam build unchanged.
import fs from 'node:fs';
import path from 'node:path';
const read = file => fs.readFileSync(path.join('dist', file), 'utf8');
const types = { '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.exr': 'application/octet-stream', '.mp3': 'audio/mpeg' };
const files = {};
for (const file of fs.readdirSync('dist/assets', { recursive: true })) {
  const mime = types[path.extname(file)];
  if (!mime) continue;
  const name = 'assets/' + file.split(path.sep).join('/');
  files[name] = 'data:' + mime + ';base64,' + fs.readFileSync('dist/' + name).toString('base64');
}
const html = read('index.html')
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, file) => {
    const css = read(file).replace(/url\(\.\.\/(assets\/[^)]+)\)/g, (_, key) => 'url(' + files[key] + ')');
    return '<style>' + css + '</style>';
  })
  .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, file) =>
    '<script>window.paperFiles=' + JSON.stringify(files) + '</script><script type="module">' +
    read(file).replace(/<\/script/gi, '<\\/script') + '</script>');
if (!html.includes('window.paperFiles=') || html.includes('rel="stylesheet"')) throw Error('Expected one script and one stylesheet');
fs.writeFileSync('Paper-Pilots-Offline.html', html);
