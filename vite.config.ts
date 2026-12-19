import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),

    VitePWA({
      registerType: 'autoUpdate',

      includeAssets: [
        'pwa-192.png',
        'pwa-512.png',
      ],

      manifest: {
        id: '/',
        name: 'Naksha Paintings | PainterTrack',
        short_name: 'PainterTrack',
        description:
          'Attendance, Leave and Salary Management for Naksha Paintings.',
        theme_color: '#101923',
        background_color: '#101923',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',

        icons: [
          {
            src: '/pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
        ],
      },

      workbox: {
        globPatterns: [
          '**/*.{js,css,html,ico,png,svg,webp,woff2}',
        ],

        navigateFallback: 'index.html',

        // Never cache private Supabase requests.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],

  server: {
    watch: {
      ignored: ['**/supabase/**'],
    },
  },
});