import type { Resource } from '../contracts.js';
import { externalRawUrl } from './preview-url.js';

export function safeExternalUrl(url: string) {
  try { return ['http:', 'https:'].includes(new URL(url).protocol); }
  catch { return false; }
}

function rawGithubPinnedRoot(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'raw.githubusercontent.com') return null;
    const [owner, repository, revision] = parsed.pathname.split('/').filter(Boolean);
    if (!owner || !repository || !revision || !/^[a-f0-9]{40}$/i.test(revision)) return null;
    return `${parsed.origin}/${owner}/${repository}/${revision}/`;
  } catch { return null; }
}

async function prepareHTMLPreview(html: string, sourceUrl: string, signal?: AbortSignal) {
  if (typeof window === 'undefined' || !safeExternalUrl(sourceUrl)) return html;
  const parsed = new window.DOMParser().parseFromString(html, 'text/html');
  parsed.querySelectorAll('base').forEach((base) => base.remove());
  const base = parsed.createElement('base');
  const sourceDirectory = new URL('.', sourceUrl).href;
  base.href = sourceDirectory;
  parsed.head.insertBefore(base, parsed.head.firstChild);
  const pinnedRoot = rawGithubPinnedRoot(sourceUrl);
  if (pinnedRoot) {
    for (const link of parsed.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]')) {
      const href = link.getAttribute('href');
      if (!href) continue;
      const cssUrl = new URL(href, sourceDirectory);
      if (!cssUrl.href.startsWith(pinnedRoot)) continue;
      const response = await (signal ? fetch(cssUrl.href, { signal }) : fetch(cssUrl.href));
      if (!response.ok) throw new Error(`${response.status} ${response.statusText} while loading preview stylesheet`);
      const style = parsed.createElement('style');
      style.dataset.sourceUrl = cssUrl.href;
      style.textContent = (await response.text()).replace(/</g, '\\3C ');
      link.replaceWith(style);
    }
  }
  const doctype = parsed.doctype ? `<!doctype ${parsed.doctype.name}>` : '';
  return `${doctype}${parsed.documentElement.outerHTML}`;
}

/** Shared by detail and card previews, including the existing pinned CSS boundary. */
export async function readPreviewText(preview: Resource['previews'][number], signal?: AbortSignal) {
  const url = externalRawUrl(preview.url);
  if (!safeExternalUrl(url)) throw new Error('Unsupported preview URL');
  const response = await (signal ? fetch(url, { signal }) : fetch(url));
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const body = await response.text();
  return preview.kind.toLowerCase() === 'html' || /\.html?(?:\?|$)/i.test(url)
    ? prepareHTMLPreview(body, url, signal)
    : body;
}
