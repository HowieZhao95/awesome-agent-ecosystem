import React, { createContext, useContext } from 'react';
import type { AgentProfile, BrowseResource, Resource } from '../contracts.js';
import { ConsumerContentText } from './consumer-content.js';
import { useText } from './text-context.js';

export type AgentDisplay = {
  locale?: string;
  renderAgentPortrait?: (id: string, profile: AgentProfile) => React.ReactNode;
};
export const AgentDisplayContext = createContext<AgentDisplay>({});

function useAgentCopy(resource: BrowseResource | Resource) {
  const t = useText();
  const { locale = 'zh', renderAgentPortrait } = useContext(AgentDisplayContext);
  const profile = resource.agent!;
  const copy = profile.translations[locale.split('-')[0]!] ?? resource;
  const author = resource.publisher.identities[0]?.name ?? resource.authors.identities[0]?.name;
  const source = resource.provenance.content_source === 'community'
    ? t('agent.community', '社区') : author;
  const avatar = <span data-agent-avatar aria-hidden="true">
    {renderAgentPortrait?.(resource.id, profile) ?? copy.title.slice(0, 1)}
  </span>;
  return { copy, avatar, author, source, profile, t };
}

export function AgentCard({ resource, href }: { resource: BrowseResource; href: string }) {
  const { copy, avatar, author, source, t } = useAgentCopy(resource);
  return <article className="pas-consumer-card pas-agent-card" data-resource-card data-resource-id={resource.id} data-category="agents">
    <div className="pas-consumer-card-copy">
      {avatar}
      <h3><a href={href}>{copy.title}</a></h3>
      <p>{copy.summary}</p>
      <div className="pas-agent-byline">
        <span>{source}{author && author !== source ? ' · ' + author : ''}</span>
        <a href={href} aria-label={t('consumer.openResource','查看资源') + ' ' + copy.title}>↗</a>
      </div>
    </div>
  </article>;
}

/** The host owns all project choices and mutations. The catalog only presents text. */
export function AgentDetail({resource, action, available, onHostLink}: {
  onHostLink: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void;
  resource: Resource;
  action?: React.ReactNode;
  available: boolean;
}) {
  const { copy, avatar, source, author, profile, t } = useAgentCopy(resource);
  const url = resource.provenance.upstream.url;
  const link = /^https:\/\//.test(url) ? url : undefined;
  const skills = profile.skillNames ?? [];
  const connectors = profile.connectorNames ?? [];
  return <article data-resource-detail className="pas-detail pas-consumer-detail pas-agent-detail">
    <button className="pas-back-link" type="button" onClick={() => window.history.back()}>{t('consumer.detail.back', '← 返回资源列表')}</button>
    <header className="pas-detail-heading">
      {avatar}
      <div><p className="pas-eyebrow">{source}{author && source !== author ? ' · ' + author : ''}</p>
        <h2>{copy.title}</h2><p className="pas-detail-summary">{copy.summary}</p>
      </div>
    </header>
    <div className="pas-consumer-detail-layout">
      <div className="pas-consumer-detail-body">
        {profile.instructions && <>
          <h3>{t('agent.work', '工作方式')}</h3>
          <ConsumerContentText content={profile.instructions} compact />
          <details><summary>{t('agent.instructions','完整角色指令')}</summary>
            <pre dir="auto">{profile.instructions}</pre>
          </details>
        </>}
        {!!(skills.length || connectors.length) && <section>
          <h3>{t('agent.requirements','所需资源')}</h3>
          {!!skills.length && <p>{t('category.skills','技能')} · {skills.join(' · ')}</p>}
          {!!connectors.length && <p>{t('agent.connectors','连接器')} · {connectors.join(' · ')}</p>}
        </section>}
        <div className="pas-agent-byline">
          {link && <a target="_blank" rel="noreferrer" href={link} onClick={event=>onHostLink(event,link)}>{t('agent.source','查看来源')} ↗</a>}
          <span>{t('agent.version','版本')} {profile.version.slice(0, 12)}</span>
        </div>
        {profile.notice && <details><summary>{t('agent.license','署名与许可')} · {resource.license.expression}</summary>
          <pre dir="auto">{profile.notice}</pre></details>}
      </div>
      <aside className="pas-consumer-detail-actions">
        {available && profile.instructions && action ? action : <p role="status">{t('consumer.resourceUnavailable','这项资源目前无法使用。')}</p>}
      </aside>
    </div>
  </article>;
}
