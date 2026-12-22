import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  appType: 'mpa',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(rootDir, 'index.html'),
        comoOrganizar: resolve(rootDir, 'como-organizar-una-tanda/index.html'),
        formato: resolve(rootDir, 'formato-de-tanda/index.html'),
        preguntasFrecuentes: resolve(rootDir, 'preguntas-frecuentes/index.html'),
        privacidad: resolve(rootDir, 'privacidad/index.html'),
        terminos: resolve(rootDir, 'terminos/index.html'),
        contacto: resolve(rootDir, 'contacto/index.html'),
        notFound: resolve(rootDir, '404.html'),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
