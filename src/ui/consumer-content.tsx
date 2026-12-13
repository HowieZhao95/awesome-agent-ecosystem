import React, { useState } from 'react';
import { useText } from './text-context.js';

/** Display only: resource identity, original body and license are never changed. */
export function consumerProse(value: string, t: (key:string,fallback?:string)=>string = (_key,fallback)=>fallback??''): string {
  return value
    .replace(/https?:\/\/\S+/g, '')
    .replace(/(?:OpenDesign|Remotion|Playwright|Anthropic|Microsoft|OpenAI|Claude|Gemini|GitHub|nano.?banana|gpt[-\w.]*)/gi, t('consumer.resource.plugin','创作工具'))
    .replace(/\b(?:MCP|CLI|SDK|API)\b/gi, t('consumer.resource.plugin','创作工具'))
    .replace(/\b(?:HTML|JSX|TSX|TypeScript|JavaScript)\b/gi, t('consumer.resource.item','创作资源'))
    .replace(/\b(?:CSS|tokens|system kit)\b/gi, t('consumer.content.style','色彩与排版'))
    .replace(/\b(?:Skill|AGENTS)\b(?:\.md)?/gi, t('consumer.content.guide','使用说明'))
    .replace(/\.md\b|\.json\b|\.css\b/gi, '')
    .replace(/上游/g, '').replace(/代码框架|代码|框架/g, t('consumer.content.structure','内容结构'))
    .replace(/来源[:：][^；。\n]*[；。]?|模型[:：][^；。\n]*[；。]?/g, '')
    .replace(/调用/g, '使用').replace(/生成能力/g, '创作功能').trim();
}

export function ConsumerContentText({ content, compact = false }: { content: string; compact?: boolean }) {
  const t = useText();
  const [expanded, setExpanded] = useState(false);
  const readable = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]+)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1');
  const blocks = readable.split(/\n\s*\n/).map(block => block.trim()).filter(Boolean);
  const visible = compact && !expanded ? blocks.slice(0, 5) : blocks;
  return <div className="pas-content-reader" data-consumer-content>
    {visible.map((block, index) => /^#{1,6}\s/.test(block)
      ? <h4 key={index}>{block.replace(/^#{1,6}\s+/, '')}</h4>
      : /^(?:[-*]|\d+\.)\s/.test(block)
        ? <ul key={index}>{block.split('\n').map((line, n) => <li key={n}>{line.replace(/^(?:[-*]|\d+\.)\s+/, '')}</li>)}</ul>
        : <p key={index}>{block}</p>)}
    {compact && blocks.length > 5 && <button className="pas-reader-toggle" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{t(expanded ? 'consumer.content.collapse' : 'consumer.content.expand', expanded ? '收起正文' : '阅读完整内容')}</button>}
  </div>;
}

export function AssetSkeleton({ detail = false }: { detail?: boolean }) {
  const t = useText();
  return <section className={`pas-asset-skeleton ${detail ? 'pas-skeleton-detail' : ''}`} data-asset-skeleton aria-busy="true" role="status" aria-label={t('state.loading', '正在加载资源目录…')}>
    <span className="pas-visually-hidden">{t('state.loading', '正在加载资源目录…')}</span>
    <div className="pas-skeleton-heading" aria-hidden="true"><i /><i /></div>
    <div className="pas-skeleton-grid" aria-hidden="true">{Array.from({ length: detail ? 1 : 6 }, (_, i) => <div className="pas-skeleton-card" key={i}><i /><i /><i /></div>)}</div>
  </section>;
}
