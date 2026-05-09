import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';
import { resolve } from 'path';
import { copyFileSync } from 'fs';

export default defineConfig({
  plugins: [
    react(),
    dts({
      include: ['src'],
      outDir: 'dist',
    }),
    {
      // Vite library mode emits CSS as a side asset only when imported from
      // an entry; we keep our stylesheet decoupled so consumers opt in
      // explicitly. Easiest path: copy it verbatim into dist on build.
      name: 'crxpay-copy-stylesheet',
      closeBundle() {
        copyFileSync(
          resolve(__dirname, 'src/styles.css'),
          resolve(__dirname, 'dist/styles.css'),
        );
      },
    },
  ],
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      formats: ['es', 'cjs'],
      fileName: (format) => `index.${format === 'es' ? 'esm' : 'cjs'}.js`,
    },
    rollupOptions: {
      external: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'framer-motion',
        '@crxpay/sdk',
        '@crxpay/types',
      ],
      output: {
        globals: { react: 'React', 'react-dom': 'ReactDOM', 'framer-motion': 'FramerMotion' },
      },
    },
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
  },
});
