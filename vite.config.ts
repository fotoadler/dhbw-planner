/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function requireProductionFeed(mode: string) {
  if (process.env.DHBW_REQUIRE_PRODUCTION_FEED !== '1') return;
  const env = loadEnv(mode, process.cwd());
  const missing = ['API_KEY', 'APP_ID', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET']
    .map((key) => `VITE_CAMPUS_FEED_FIREBASE_${key}`)
    .filter((key) => !env[key]?.trim());
  if (missing.length) throw new Error(`Fehlende Firebase-Konfiguration für den Campus-Feed: ${missing.join(', ')}`);
  if (env.VITE_CAMPUS_FEED_ENABLED !== 'true' || env.VITE_CAMPUS_FEED_EMULATOR_HOST?.trim() ||
      env.VITE_CAMPUS_FEED_FIREBASE_PROJECT_ID !== 'dhbw-planner' || env.VITE_APPSTORE_DEMO?.trim()) {
    throw new Error('Das Store-Paket benötigt den produktiven Campus-Feed ohne Emulator- oder Demo-Modus.');
  }
}

const plannerConfig = defineConfig({
  plugins: [react()],
  // Keep the browser targets used before Vite 7, including the older iOS WebView.
  build: { target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'] },
  server: {
    // Nur für die Web-Entwicklung: Rapla sendet keine CORS-Header, deshalb
    // proxied der Vite-Dev-Server Anfragen an /rapla/* zum echten Server.
    // In der nativen App (iOS/Android) läuft alles über CapacitorHttp — ohne Proxy.
    proxy: {
      '/rapla': {
        target: 'https://rapla.dhbw.de',
        changeOrigin: true,
        secure: true,
        // Rapla leitet /calendar → /internal_calendar (307). Nativ folgt
        // CapacitorHttp automatisch; im Dev-Proxy müssen wir dem Redirect
        // serverseitig folgen, sonst käme er cross-origin beim Browser an (CORS).
        followRedirects: true,
      },
      '/dualis': {
        target: 'https://dualis.dhbw.de',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/dualis/, ''),
      },
      '/seezeit': {
        target: 'https://seezeit.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/seezeit/, ''),
      },
      '/dhbw-api': {
        target: 'https://api.dhbw.app',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/dhbw-api/, ''),
      },
      '/my-mensa': {
        target: 'https://zuf.my-mensa.de',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/my-mensa/, ''),
      },
      '/stw-heidelberg': {
        target: 'https://www.stw.uni-heidelberg.de',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/stw-heidelberg/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});

export default defineConfig(({ mode }) => {
  requireProductionFeed(mode);
  return plannerConfig;
});
