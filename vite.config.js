import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const demoDir = path.join(here, 'client/src/demo');

// Frontend: client/ (React + Tailwind CSS v4) → dist/ ; server dist/ papkasini tarqatadi
// Supabase rejimi: client/.env.local da VITE_SUPABASE_URL bo'lsa, dev serverda /api → Edge Function `api`
// DEMO rejimi: VITE_DEMO=1 (masalan, Vercel'dagi alohida loyihada) — backend brauzer ichida, soxta ma'lumotlar bilan.
//   Bu holatda hech qanday .env fayli o'qilmaydi: demo build'ga haqiqiy Supabase manzili/kaliti umuman tushmaydi.
export default defineConfig(({ mode }) => {
  const DEMO = true; // bu repozitoriy — faqat demo
  const env = DEMO ? {} : loadEnv(mode, 'client');
  const supa = env.VITE_SUPABASE_URL?.replace(/\/$/, '');
  return {
    root: 'client',
    envDir: DEMO ? demoDir : undefined, // demo: .env fayllari yo'q papka
    plugins: [
      react(),
      tailwindcss(),
      DEMO && {
        // server/api.js brauzerda: './auth.js' (node:crypto scrypt) o'rniga demo varianti
        name: 'theone-demo-auth',
        enforce: 'pre',
        resolveId(source, importer) {
          if (source === './auth.js' && importer && /[\\/]server[\\/]api\.js$/.test(importer)) return path.join(demoDir, 'shims/auth.js');
          return null;
        },
      },
    ].filter(Boolean),
    resolve: {
      alias: [
        { find: '@demo', replacement: path.join(demoDir, DEMO ? 'index.js' : 'off.js') },
        ...(DEMO
          ? [
            { find: /^express$/, replacement: path.join(demoDir, 'shims/express.js') },
            { find: /^node:crypto$/, replacement: path.join(demoDir, 'shims/crypto.js') },
          ]
          : []),
      ],
    },
    define: DEMO
      ? { 'import.meta.env.VITE_DEMO': JSON.stringify('1'), 'process.env.TZ_NAME': JSON.stringify('Asia/Tashkent') }
      : {},
    build: { outDir: '../dist', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 900 },
    server: {
      port: 5173,
      proxy: DEMO
        ? undefined
        : {
          '/api': supa
            ? { target: `${supa}/functions/v1`, changeOrigin: true } // /api/me → /functions/v1/api/me
            : 'http://localhost:3000',
        },
    },
  };
});
