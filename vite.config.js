import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative base so the same build works on GitHub Pages (/birdle-after-dark/)
  // and inside the Capacitor Android WebView (file://).
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: {
        enabled: true
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,webp,svg,jpg,jpeg,mp3,mp4,webmanifest}'],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        navigateFallback: 'index.html'
      },
      manifest: {
        name: 'Birdle After Dark',
        short_name: 'Birdle Dark',
        description: 'Find nocturnal birds in the dark forest before time runs out!',
        id: '/birdle-after-dark/',
        start_url: '/birdle-after-dark/',
        scope: '/birdle-after-dark/',
        theme_color: '#0a0a0a',
        background_color: '#0a0a0a',
        display: 'fullscreen',
        display_override: ['fullscreen', 'standalone'],
        orientation: 'landscape',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ]
});
