import React, { useEffect, useState } from 'react';
import type { BrowseResource, Catalog, HostAdapter, Resource } from '../contracts.js';
import { externalRawUrl } from './preview-url.js';
import { useText } from './text-context.js';
import { AssetSkeleton, ConsumerContentText, consumerProse } from './consumer-content.js';

type AssetState = Awaited<ReturnType<HostAdapter['assetStatus']>>;
export type ConsumerDetailTab = 'overview' | 'usage' | 'contents' | 'reviews';
type Props = {
  resource: Resource;
  catalog: Catalog;
  host?: HostAdapter;
  assetState: AssetState | null;
  accountState: 'signed-in' | 'signed-out' | 'loading' | 'error';
  withdrawn: boolean;
  canInstall: boolean;
  canApply: boolean;
  canConfigure: boolean;
  error: boolean;
  reviewCount?: number;
  onLogin(): Promise<void>;
  invoke(action: 'add' | 'install' | 'apply' | 'configure'): Promise<AssetState | undefined>;
  previewState: Record<string, 'loading' | 'error' | 'ready'>;
  previewText: Record<string, string>;
  loadPreview(resource: Resource, index: number, preview: Resource['previews'][number]): Promise<void>;
  supplement?(resource: Resource, tab?: ConsumerDetailTab): React.ReactNode;
};

const technicalBrand = /(?:opendesign|open.?design|remotion|playwright|anthropic|microsoft|openai|claude|gemini|gpt|nano.?banana|mcp|cli|sdk|api|skill|agent|frontend.design|canvas.design|html|css|jsx|tsx|typescript|javascript|manifest|tokens|system.?kit|github|火山|腾讯|阿里云|可灵|代码|接口|上游|框架|模型[:：]|来源[:：]|参数)/ig;

export function consumerTitle(resource: Pick<Resource, 'title' | 'classification'>, translate: (key: string, fallback?: string) => string) {
  const category = resource.classification.category;
  technicalBrand.lastIndex = 0;
  const hasTechnicalBrand = technicalBrand.test(resource.title);
  technicalBrand.lastIndex = 0;
  if (!hasTechnicalBrand && !/[@/\\]|\.md\b|\.json\b|\.css\b/i.test(resource.title)) return resource.title;
  const creativeNames: [RegExp,string,string][] = [
    [/frontend.design/i,'consumer.resource.interfaceAssistant','界面设计助手'],
    [/canvas.design/i,'consumer.resource.visualAssistant','视觉创作助手'],
    [/poster|海报/i,'consumer.resource.posterAssistant','海报创作助手'],
    [/image|图片|图像/i,'consumer.resource.imageAssistant','图像创作助手'],
    [/browser|playwright|浏览器/i,'consumer.resource.browserAssistant','网页操作助手'],
  ];
  const creativeName=category==='skills' ? creativeNames.find(([pattern])=>pattern.test(resource.title)) : undefined;
  if (creativeName) return translate(creativeName[1],creativeName[2]);
  const title = resource.title.replace(technicalBrand, '').replace(/^[\s@/._·:-]+|[\s/._·:-]+$/g, '').trim();
  if (title && !/\.(?:md|json|css)\b|框架/i.test(title)) return title;
  const names: Record<string, [string, string]> = {
    templates: ['consumer.resource.template', '创作模板'],
    'design-systems': ['consumer.resource.style', '设计风格'],
    skills: ['consumer.resource.skill', '创作助手'],
    prompts: ['consumer.resource.prompt', '创作提示词'],
    plugins: ['consumer.resource.plugin', '创作工具'],
  };
  if (category === 'skills' && resource.classification.domains.includes('motion-video')) return translate('consumer.resource.videoAssistant', '短片叙事助手');
  if (category === 'skills' && resource.classification.domains.includes('visual-design')) return translate('consumer.resource.designAssistant', '作品润色助手');
  const [key, fallback] = names[category] ?? ['consumer.resource.item', '创作资源'];
  return translate(key, fallback);
}

export function consumerSummary(resource: Pick<Resource, 'summary' | 'classification'>, translate: (key: string, fallback?: string) => string) {
  return consumerProse(resource.summary,translate);
}

function isImage(preview: Resource['previews'][number]) {
  return ['image','carousel','screenshot'].includes(preview.kind.toLowerCase()) || /\.(png|jpe?g|webp|gif)(?:\?|$)/i.test(preview.url);
}

function safeURL(url:string) { try { return ['http:','https:'].includes(new URL(url).protocol); } catch { return false; } }

function Preview({resource, state, text, load}: {
  resource:Resource; state:Props['previewState']; text:Props['previewText']; load:Props['loadPreview'];
}) {
  const t=useText();
  const [index,setIndex]=useState(0);
  const [failed,setFailed]=useState(false);
  const media=resource.previews.filter(preview=>(isImage(preview)||preview.kind.toLowerCase()==='video')&&safeURL(preview.url));
  if(media.length){
    const preview=media[Math.min(index,media.length-1)]!;
    return <section className="pas-consumer-detail-preview" aria-label={t('consumer.preview','资源预览')}>
      {failed?<div className="pas-consumer-image-fallback" role="img" aria-label={t('consumer.previewUnavailable','图片暂时无法显示。')}>▧</div>:preview.kind.toLowerCase()==='video'?<video key={preview.url} className="pas-consumer-video-preview" controls playsInline preload="metadata" src={externalRawUrl(preview.url)} onError={()=>setFailed(true)} />:<img key={preview.url} src={externalRawUrl(preview.url)} alt={consumerTitle(resource,t)} onError={()=>setFailed(true)} />}
      {media.length>1&&<div className="pas-consumer-image-controls"><button type="button" aria-label={t('preview.previous','上一张')} onClick={()=>{setIndex((index+media.length-1)%media.length);setFailed(false);}}>‹</button><span>{index+1} / {media.length}</span><button type="button" aria-label={t('preview.next','下一张')} onClick={()=>{setIndex((index+1)%media.length);setFailed(false);}}>›</button></div>}
    </section>;
  }
  const html=resource.previews.find(preview=>preview.kind.toLowerCase()==='html'&&safeURL(preview.url));
  if(!html)return null;
  return <HTMLPreview resource={resource} preview={html} state={state} text={text} load={load} />;
}

function HTMLPreview({resource,preview:html,state,text,load}:{resource:Resource;preview:Resource['previews'][number];state:Props['previewState'];text:Props['previewText'];load:Props['loadPreview']}) {
  const t=useText();
  const htmlIndex=resource.previews.indexOf(html),key=resource.id+':'+htmlIndex;
  useEffect(()=>{if(!state[key])void load(resource,htmlIndex,html);},[key,state[key],load]);
  if(state[key]==='ready')return <iframe className="pas-consumer-html-preview" title={consumerTitle(resource,t)} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={text[key]} />;
  if(!state[key]||state[key]==='loading')return <AssetSkeleton detail />;
  return <div className="pas-consumer-preview-load"><button type="button" onClick={()=>void load(resource,htmlIndex,html)}>{t('state.retry','重试')}</button>{state[key]==='error'&&<p role="status">{t('consumer.previewUnavailable','暂时无法显示预览，请稍后重试。')}</p>}</div>;
}

function ResourceDocument({resource,state,text,load,selected}:{resource:Resource;state:Props['previewState'];text:Props['previewText'];load:Props['loadPreview'];selected?:Resource['previews'][number]}) {
 const t=useText();
 const entry=selected??resource.previews.find(preview=>['text','markdown','skill','prompt','design-md'].includes(preview.kind.toLowerCase()));
 const index=entry?resource.previews.indexOf(entry):-1,key=resource.id+':'+index;
 useEffect(()=>{if(entry&&!state[key])void load(resource,index,entry);},[key,state[key],load]);
 if(!entry)return null;
 if(state[key]==='ready')return <ConsumerContentText content={text[key]??''} compact />;
 if(state[key]==='error')return <div className="pas-document-error" role="status"><p>{t('consumer.previewUnavailable','暂时无法显示预览，请稍后重试。')}</p><button type="button" onClick={()=>void load(resource,index,entry)}>{t('state.retry','重试')}</button></div>;
 return <AssetSkeleton detail />;
}

function StylePalette({resource,state,text,load}:{resource:Resource;state:Props['previewState'];text:Props['previewText'];load:Props['loadPreview']}) {
 const t=useText();const entry=resource.previews.find(p=>p.kind==='css');
 const index=entry?resource.previews.indexOf(entry):-1,key=resource.id+':'+index;
 useEffect(()=>{if(entry&&!state[key])void load(resource,index,entry);},[key,state[key],load]);
 if(!entry||state[key]!=='ready')return null;
 const colors=[...new Set((text[key]??'').match(/#[\da-f]{3,8}\b/gi)??[])].slice(0,10);
 if(!colors.length)return null;
 return <section className="pas-style-palette" data-color-palette aria-label={t('consumer.content.style','色彩与排版')}><h3>{t('consumer.content.style','色彩与排版')}</h3><div>{colors.map(color=><div key={color}><span style={{background:color}} /><small>{color}</small></div>)}</div></section>;
}

function IncludedContent({resource,state,text,load}:{resource:Resource;state:Props['previewState'];text:Props['previewText'];load:Props['loadPreview']}) {
 const t=useText();
 const files=resource.previews.filter(p=>['text','markdown','skill','prompt','design-md'].includes(p.kind.toLowerCase()));
 const [index,setIndex]=useState(0);
 if(!files.length)return <ConsumerContentText content={resource.purpose||resource.summary} />;
 return <div className="pas-content-files"><div className="pas-content-file-tabs" role="tablist">{files.map((file,i)=><button type="button" role="tab" data-content-file key={file.url} aria-selected={i===index} onClick={()=>setIndex(i)}>{t('consumer.content.guide','使用说明')}{files.length>1?' '+(i+1):''}</button>)}</div><ResourceDocument resource={resource} state={state} text={text} load={load} selected={files[index]} /></div>;
}

function contents(resource:Resource) {
  const files=resource.template?.files ?? resource.design_system?.files ?? [];
  const roles=[...new Set(files.map(file=>file.role))];
  const labels:Record<string,[string,string]>={
    manifest:['consumer.content.overview','内容说明'],
    rules:['consumer.content.guide','使用说明'],
    instructions:['consumer.content.guide','使用说明'],
    support:['consumer.content.help','配套内容'],
    'tokens-css':['consumer.content.style','色彩与排版'],
    framework:['consumer.content.structure','内容结构'],
    seed:['consumer.content.start','创作起点'],
    example:['consumer.content.example','参考示例'],
    helper:['consumer.content.help','配套工具'],
    asset:['consumer.content.asset','配套素材'],
    component:['consumer.content.component','组件示例'],
  };
  return roles.map(role=>labels[role]??['consumer.content.help','配套内容']) as [string,string][];
}

export function ConsumerResourceDetail(props:Props) {
  const {resource,assetState,accountState,host}=props;
  const t=useText();
  const [tab,setTab]=useState<ConsumerDetailTab>('overview');
  const [busy,setBusy]=useState(false);
  const owned=Boolean(assetState?.added||assetState?.installed||assetState?.builtIn);
  const canUse=props.canApply||props.canInstall||props.canConfigure;
  const categoryLabel=t('category.'+resource.classification.category,props.catalog.categories.categories.find(category=>category.id===resource.classification.category)?.label);
  const tabs:[ConsumerDetailTab,string,string][]=[['overview','consumer.detail.overview','介绍'],['usage','consumer.detail.usage','使用方法'],['contents','consumer.detail.contents','包含内容']];
  if ((props.reviewCount ?? 0) > 0 && props.supplement) tabs.push(['reviews','consumer.detail.reviews','评价']);
  const included=contents(resource);
  const supplement=props.supplement?.(resource,tab);
  async function primary(){
    setBusy(true);
    try{
      if(accountState==='signed-out'){await props.onLogin();return;}
      if(!owned){await props.invoke('add');return;}
      if(props.canInstall&&!assetState?.installed&&!assetState?.builtIn){
        const next=await props.invoke('install');
        if(next?.nativeActions?.includes('apply'))await props.invoke('apply');
        return;
      }
      if(props.canApply){await props.invoke('apply');return;}
      if(props.canConfigure)await props.invoke('configure');
    }finally{setBusy(false);}
  }
  const primaryLabel=accountState==='signed-out'?t('consumer.loginContinue','登录后继续'):owned?t('consumer.continue','继续使用'):t('consumer.add','添加到我的资产');
  return <article data-resource-detail className="pas-detail pas-consumer-detail">
    <button type="button" className="pas-back-link" onClick={()=>window.history.back()}>{t('consumer.detail.back','← 返回资源列表')}</button>
    <header className="pas-detail-heading"><div><p className="pas-eyebrow">{categoryLabel}</p><h2>{consumerTitle(resource,t)}</h2><p className="pas-detail-summary">{consumerSummary(resource,t)}</p></div></header>
    <div className="pas-consumer-detail-layout">
      <div className="pas-consumer-detail-body">
        <Preview resource={resource} state={props.previewState} text={props.previewText} load={props.loadPreview} /><StylePalette resource={resource} state={props.previewState} text={props.previewText} load={props.loadPreview} />
        <div className="pas-consumer-detail-tabs" role="tablist" aria-label={t('consumer.detail.information','资源介绍')}>{tabs.map(([value,key,label])=><button key={value} type="button" role="tab" id={'consumer-tab-'+value} aria-selected={tab===value} aria-controls="consumer-detail-panel" onClick={()=>setTab(value)}>{t(key,label)}</button>)}</div>
        <section id="consumer-detail-panel" role="tabpanel" aria-labelledby={'consumer-tab-'+tab} className="pas-consumer-detail-panel">
          {tab==='overview'&&<><h3>{t('consumer.detail.help','它能为你的创作带来什么？')}</h3><p>{consumerProse(resource.purpose,t)}</p>{!supplement&&<ResourceDocument resource={resource} state={props.previewState} text={props.previewText} load={props.loadPreview} />}</>}
          {tab==='usage'&&<><h3>{t('consumer.detail.start','开始使用')}</h3>{!canUse?<p role="status">{t('consumer.resourceUnavailable','这项资源目前无法使用。')}</p>:<ol><li><strong>{t('consumer.add','添加到我的资产')}</strong><p>{t('consumer.detail.saveDescription','与你的账号一起保存，下次需要时随时找到。')}</p></li><li><strong>{t('consumer.continue','继续使用')}</strong><p>{t('consumer.detail.useDescription','需要时选择项目与画布，再按自己的内容继续创作。')}</p></li></ol>}{!supplement&&<ResourceDocument resource={resource} state={props.previewState} text={props.previewText} load={props.loadPreview} />}</>}
          {tab==='contents'&&<><h3>{t('consumer.detail.includes','你会得到什么')}</h3>{included.length>0&&<div className="pas-content-badges">{included.map(([key,label],index)=><span key={key+index}>{t(key,label)}</span>)}</div>}{!supplement&&<IncludedContent resource={resource} state={props.previewState} text={props.previewText} load={props.loadPreview} />}</>}
          {supplement}
          {tab==='overview'&&<details className="pas-consumer-about"><summary>{t('consumer.detail.about','关于这项资源')}</summary><p>{t('consumer.detail.rights','使用范围请以作者的授权说明为准。')}</p></details>}
        </section>
      </div>
      <aside className="pas-consumer-detail-actions">
        <h3>{t('consumer.detail.keep','把好资源留在手边')}</h3><p>{t('consumer.detail.saved','添加后，随时从我的资产继续使用。')}</p>
        <button type="button" data-consumer-primary-action data-action={!owned?'add':props.canInstall&&!assetState?.installed?'install':props.canApply?'apply':'configure'} disabled={!host||busy||accountState==='loading'||accountState==='error'||props.withdrawn||(owned&&!canUse)} onClick={()=>void primary()}>{primaryLabel}</button>
        {owned&&<p>{t('consumer.alreadyAdded','已添加到我的资产')}</p>}
        {props.error&&<p role="alert">{t('consumer.operationError','暂时无法完成操作，请稍后重试。')}</p>}
        {props.withdrawn&&<p>{t('consumer.resourceUnavailable','这项资源目前无法使用。')}</p>}
        {owned&&<a href="#/library">{t('consumer.viewLibrary','查看我的资产')}</a>}
        {owned&&(props.canConfigure||props.canInstall)&&<details className="pas-consumer-more"><summary>{t('consumer.moreActions','更多操作')}</summary>{props.canConfigure&&<button type="button" onClick={()=>void props.invoke('configure')}>{t('consumer.settings','设置')}</button>}{props.canInstall&&assetState?.installed&&!assetState.builtIn&&<button type="button" onClick={()=>void props.invoke('install')}>{t('action.reinstall','重新安装')}</button>}</details>}
      </aside>
    </div>
  </article>;
}

export function ConsumerDiscoveryDetail({resource}: {resource:BrowseResource}) {
  const t=useText();
  return <article data-consumer-discovery className="pas-detail pas-consumer-detail">
    <button type="button" className="pas-back-link" onClick={()=>window.history.back()}>{t('consumer.detail.back','← 返回资源列表')}</button>
    <header className="pas-detail-heading"><div><p className="pas-eyebrow">{t('category.'+resource.classification.category,'')}</p><h2>{consumerTitle(resource,t)}</h2><p className="pas-detail-summary">{consumerSummary(resource,t)}</p></div></header>
    <section className="pas-consumer-detail-panel"><h3>{t('consumer.detail.help','它能为你的创作带来什么？')}</h3><p>{consumerSummary(resource,t)}</p><p role="status">{t('consumer.resourceUnavailable','这项资源目前无法使用。')}</p><a href="#/browse">{t('consumer.browseAll','浏览全部资源')}</a></section>
  </article>;
}
