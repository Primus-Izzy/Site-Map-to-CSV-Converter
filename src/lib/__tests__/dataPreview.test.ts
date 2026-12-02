import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DataPreview } from '@/components/DataPreview';

describe('DataPreview', () => {
  it('only renders http and https URLs as links', () => {
    // Regression: every <loc> became an <a href>, so a sitemap carrying a
    // javascript: URL produced a link that runs script in this page when
    // clicked, and a relative URL navigated within the app.
    const html = renderToStaticMarkup(
      createElement(DataPreview, {
        entries: [
          { loc: 'https://example.com/ok' },
          { loc: 'javascript:alert(document.domain)' },
          { loc: '/relative/path' },
          { loc: 'data:text/html,<script>alert(1)</script>' },
        ],
        totalUrls: 4,
      })
    );
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['https://example.com/ok']);
    expect(html).toContain('javascript:alert(document.domain)');
    expect(html).toContain('/relative/path');
  });
});
