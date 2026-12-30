import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Classic script + relative asset plugin so index.html works over BOTH http(s):// and File Explorer (file://)
function fileExplorerCompatiblePlugin() {
  return {
    name: 'file-explorer-compatible-html',
    enforce: 'post',
    transformIndexHtml(html) {
      return html
        .replace(/<script\s+type="module"\s+crossorigin\s+src="([^"]+)"\s*><\/script>/g, '<script defer src="$1"></script>')
        .replace(/<link\s+rel="stylesheet"\s+crossorigin\s+href="([^"]+)"\s*>/g, '<link rel="stylesheet" href="$1">');
    },
  };
}

export default defineConfig({
  plugins: [react(), fileExplorerCompatiblePlugin()],
  base: process.env.VITE_BASE_PATH || './',
  build: {
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        name: 'NeuraChatApp',
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
    },
  },
});
