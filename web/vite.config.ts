/**
 * Feature: Vite Configuration for Munim Web UI (`web/vite.config.ts`)
 * Use Cases:
 * - Enables React + Tailwind CSS v4 (`@tailwindcss/vite`) for fast dev and production builds.
 * - Proxies `/api/*` calls to Express backend (`http://localhost:8080`) during local development.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
});
