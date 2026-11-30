import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const BALANCE_FILE = fileURLToPath(new URL('./src/balance/balance.json', import.meta.url));

/**
 * Balance Editor (`npm run balance`): «Lagre» i editoren sender tallene hit,
 * og de skrives til balance.json. Finnes bare i utviklingsserveren, ikke i
 * det publiserte spillet.
 */
function balanceEditor(): Plugin {
  return {
    name: 'balance-editor',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__balance', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (c: Buffer) => (body += c.toString('utf8')));
        req.on('end', () => {
          try {
            const data: unknown = JSON.parse(body);
            if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('Forventet et objekt');
            writeFileSync(BALANCE_FILE, JSON.stringify(data, null, 2) + '\n');
            res.end('ok');
          } catch (e) {
            res.statusCode = 400;
            res.end(String(e));
          }
        });
      });
    },
  };
}

// base './' gjør at bygget fungerer både lokalt og under en undermappe på GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [balanceEditor()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
