import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Folds the bundled JS and CSS into `index.html` so the production build is a
 * single self-contained file. A single file works fully offline — including
 * when opened straight from disk via `file://`, where browsers refuse to load
 * external ES-module scripts.
 */
function inlineIntoSingleHtml(): Plugin {
  const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const decode = (source: string | Uint8Array): string =>
    typeof source === 'string' ? source : new TextDecoder().decode(source);

  return {
    name: 'latimer:inline-single-html',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const htmlFile of Object.values(bundle)) {
        if (htmlFile.type !== 'asset' || !htmlFile.fileName.endsWith('.html')) continue;
        let html = decode(htmlFile.source);

        for (const [fileName, output] of Object.entries(bundle)) {
          const name = escapeRegExp(fileName);
          if (output.type === 'chunk' && fileName.endsWith('.js')) {
            const tag = new RegExp(`<script[^>]*\\ssrc="[^"]*${name}"[^>]*></script>`);
            if (!tag.test(html)) continue;
            // `</script` inside the code would terminate the inline element early.
            const code = output.code.replace(/<\/(script)/gi, '<\\/$1');
            // Function replacers: bundled code may contain `$&`-style sequences.
            html = html.replace(tag, () => `<script type="module">${code}</script>`);
            delete bundle[fileName];
          } else if (output.type === 'asset' && fileName.endsWith('.css')) {
            const tag = new RegExp(`<link[^>]*\\shref="[^"]*${name}"[^>]*>`);
            if (!tag.test(html)) continue;
            const css = decode(output.source).replace(/<\/(style)/gi, '<\\/$1');
            html = html.replace(tag, () => `<style>${css}</style>`);
            delete bundle[fileName];
          }
        }

        htmlFile.source = html;
      }
    },
  };
}

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    reportCompressedSize: false,
    sourcemap: false,
  },
  plugins: [inlineIntoSingleHtml()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
