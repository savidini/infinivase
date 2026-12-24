import { defineConfig } from 'vite';

// The name and address for the legal notice, one line each. It comes from the
// environment (a repository secret when deploying), so it never enters this repository.
// Without it, the site is built with no legal page and no link to one.
const notice = (process.env.LEGAL_NOTICE ?? '').trim();
if (!notice && process.env.CI) console.log('::warning::LEGAL_NOTICE is not set, so the site has no legal notice.');

const escape = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const legal = {
  name: 'legal-notice',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html
      .replace(/<!-- legal -->.*?<!-- \/legal -->/gs, (link) => (notice ? link : ''))
      .replace('<!-- legal notice -->', () => notice.split(/\r?\n/).map((l) => escape(l.trim())).join('<br>')),
  },
};

export default defineConfig({
  base: './', // relative paths, so the built site works from any folder or host
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: ['index.html', ...(notice ? ['legal.html'] : [])] },
  },
  plugins: [legal],
});
