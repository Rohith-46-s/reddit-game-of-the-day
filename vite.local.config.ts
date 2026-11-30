import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/client',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
});
