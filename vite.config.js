import { defineConfig } from 'vite';

/**
 * Lines of the first <address> on the page LEGAL_SOURCE points to: name and postal address.
 * Read while building, so they never enter this repository. Errors never show what was found,
 * because build logs are public.
 */
async function readNotice(url) {
  const page = await fetch(url, { signal: AbortSignal.timeout(20000) });
  const block = page.ok && (await page.text()).match(/<address[^>]*>(.*?)<\/address>/s)?.[1];
  const lines = (block || '').replace(/<[^>]*>/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3 || lines.length > 5 || lines.join().includes('@')) {
    throw new Error(`No name and address found at ${url}, so the legal notice can't be built.`);
  }
  return lines.join('<br>');
}

export default defineConfig(async () => {
  // Set when deploying. Without it, the legal page and its link are left out.
  const notice = process.env.LEGAL_SOURCE ? await readNotice(process.env.LEGAL_SOURCE) : '';
  return {
    base: './', // relative paths, so the built site works from any folder or host
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: { input: ['index.html', ...(notice ? ['legal.html'] : [])] },
    },
    plugins: [{
      name: 'legal-notice',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) => html
          .replace(/<!-- legal -->.*?<!-- \/legal -->/gs, (link) => (notice ? link : ''))
          .replace('<!-- legal notice -->', () => notice),
      },
    }],
  };
});
