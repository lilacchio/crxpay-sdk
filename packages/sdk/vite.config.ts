import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import { resolve } from 'path';

const entries = {
  index: resolve(__dirname, 'src/index.ts'),
  background: resolve(__dirname, 'src/contexts/background.ts'),
  content: resolve(__dirname, 'src/contexts/content.ts'),
  react: resolve(__dirname, 'src/contexts/ui.ts'),
  server: resolve(__dirname, 'src/server/index.ts'),
};

export default defineConfig({
  plugins: [
    dts({
      include: ['src'],
      outDir: 'dist',
    }),
  ],
  build: {
    lib: {
      entry: entries,
      formats: ['es', 'cjs'],
      fileName: (format, entryName) =>
        `${entryName}.${format === 'es' ? 'esm' : 'cjs'}.js`,
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'xstate'],
      output: {
        preserveModules: false,
      },
    },
    target: 'es2022',
    sourcemap: false,
  },
});
