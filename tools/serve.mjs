import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';

const types = { '.woff2': 'font/woff2', '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.py': 'text/plain', '.whl': 'application/octet-stream', '.zip': 'application/zip' };

// Serve just the demo assets. In particular, never expose .git or a local environment.
export async function serve(port = 0) {
  const localPackages = existsSync('node_modules/pyodide/pyodide.mjs') && existsSync('node_modules/mathjax');
  const server = createServer(async (request, response) => {
    const path = request.url.split('?')[0].slice(1) || 'index.html';
    try {
      if (!/^(index\.html|benchmark\.html|sw\.js|[\w-]+\.css|(?:src|workers|schemas|examples|py\/glcapp|vendor|wheels|node_modules\/(?:pyodide|mathjax|@mathjax\/mathjax-stix2-font))\/[\w./-]+)$/.test(path)
          || path.includes('..') || !types[extname(path)]) throw new Error();
      const data = localPackages && path === 'src/packages.js'
        ? 'export const localPackages = true;' : await readFile(path);
      response.writeHead(200, { 'Content-Type': types[extname(path)], 'Cache-Control': 'no-store' });
      response.end(data);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await serve(Number(process.env.PORT || 8000));
  console.log(url);
}
