import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function readSpriteSheetDataUrl(): string {
  const sheetPath = path.resolve(__dirname, 'public/assets/aistudio/image__1__4acd59be.png');
  if (!fs.existsSync(sheetPath)) return '';
  const buf = fs.readFileSync(sheetPath);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

export default defineConfig(({command}) => {
  const isBuild = command === 'build';
  return {
    base: './',
    define: isBuild
      ? {
          __SPRITE_SHEET_DATA_URL__: JSON.stringify(readSpriteSheetDataUrl()),
        }
      : {},
    build: {
      // Inline all ES-imported images (commander portraits) into the bundle
      assetsInlineLimit: 100 * 1024 * 1024,
      cssCodeSplit: false,
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Inline built CSS and JS into dist/index.html so double-clicking it opens
      // the complete game offline directly over file:// with zero external asset files.
      {
        name: 'inline-standalone-singlefile',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          const htmlPath = path.resolve(distDir, 'index.html');
          if (!fs.existsSync(htmlPath)) return;

          let html = fs.readFileSync(htmlPath, 'utf-8');

          // Remove modulepreload links for chunks we inline
          html = html.replace(/<link[^>]+rel=["']modulepreload["'][^>]*>\s*/gi, '');

          // Inline stylesheets
          html = html.replace(
            /<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi,
            (match, href: string) => {
              if (/^https?:\/\//i.test(href)) return match;
              const cleanHref = href.replace(/^\.?\//, '');
              const cssPath = path.resolve(distDir, cleanHref);
              if (!fs.existsSync(cssPath)) return match;
              const css = fs.readFileSync(cssPath, 'utf-8');
              return `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`;
            }
          );

          // Inline module scripts
          html = html.replace(
            /<script\s+[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*><\/script>/gi,
            (match, src: string) => {
              if (/^https?:\/\//i.test(src)) return match;
              const cleanSrc = src.replace(/^\.?\//, '');
              const jsPath = path.resolve(distDir, cleanSrc);
              if (!fs.existsSync(jsPath)) return match;
              const js = fs.readFileSync(jsPath, 'utf-8').replace(/<\/script/gi, '<\\/script');
              return `<script type="module">${js}</script>`;
            }
          );

          fs.writeFileSync(htmlPath, html, 'utf-8');
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
