import React, { useEffect, useRef, useState } from 'react';
import type { Resource } from '../contracts.js';
import { consumerTitle } from './consumer-resource-detail.js';
import { externalRawUrl } from './preview-url.js';
import { readPreviewText, safeExternalUrl } from './preview-document.js';
import { useText } from './text-context.js';

type CardResource = Pick<Resource, 'id' | 'title' | 'classification' | 'previews'>;

export function cardPreview(resource: CardResource) {
  const image = resource.previews.find((preview) => safeExternalUrl(preview.url) && (
    ['image', 'carousel', 'screenshot'].includes(preview.kind.toLowerCase()) ||
    /\.(png|jpe?g|webp|gif)(?:\?|$)/i.test(preview.url)
  ));
  if (image) return image;
  if (!['design-systems', 'templates'].includes(resource.classification.category)) return undefined;
  return resource.previews.find((preview) => preview.kind.toLowerCase() === 'html' && safeExternalUrl(preview.url));
}

function PreviewUnavailable() {
  const t = useText();
  return <span className="pas-consumer-image-fallback" role="img" aria-label={t('consumer.previewUnavailable', '图片暂时无法显示。')}>▧</span>;
}

function ImagePreview({url}: {url: string}) {
  const [failed, setFailed] = useState(false);
  return failed ? <PreviewUnavailable /> : <img src={externalRawUrl(url)} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

function HTMLCardPreview({resource, preview}: {resource: CardResource; preview: Resource['previews'][number]}) {
  const t = useText();
  const container = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [content, setContent] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    readPreviewText(preview, controller.signal).then((text) => {
      if (!controller.signal.aborted) setContent(text);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [visible, preview.url, preview.kind]);
  return <span className="pas-card-preview-viewport" ref={container} aria-busy={!content && !failed}>
    {failed ? <PreviewUnavailable /> : content ? <iframe
      className="pas-card-preview-frame"
      title={consumerTitle(resource, t)}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      tabIndex={-1}
      srcDoc={content}
    /> : <span className="pas-card-preview-skeleton" aria-hidden="true" />}
  </span>;
}

/** Links stay in the parent document; embedded examples never capture card clicks. */
export function ConsumerCardPreview({resource, href, className}: {resource: CardResource; href: string; className: string}) {
  const t = useText();
  const preview = cardPreview(resource);
  if (!preview) return null;
  const html = preview.kind.toLowerCase() === 'html';
  return <a
    className={`${className}${html ? ' pas-card-html-preview' : ''}`}
    href={href}
    aria-label={consumerTitle(resource, t)}
    data-card-preview={html ? 'html' : 'image'}
  >{html ? <HTMLCardPreview key={`${resource.id}:${preview.url}`} resource={resource} preview={preview} /> : <ImagePreview key={preview.url} url={preview.url} />}</a>;
}
