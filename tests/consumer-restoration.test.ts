import assert from 'node:assert/strict';
import test, { beforeEach, afterEach } from 'node:test';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Catalog, HostAdapter } from '../src/contracts.ts';
import { CatalogApp } from '../src/ui/index.tsx';
import { consumerTitle, consumerSummary } from '../src/ui/consumer-resource-detail.tsx';

const catalog = JSON.parse(await readFile(new URL('../site/catalog.json', import.meta.url), 'utf8')) as Catalog;
const resource = catalog.resources.resources.find(item => item.classification.category === 'templates')!;
const originalFetch=globalThis.fetch;
beforeEach(()=>{globalThis.fetch=(async()=>new Response('# Resource guide\n\nReadable resource instructions.')) as typeof fetch;});
afterEach(()=>{globalThis.fetch=originalFetch;});
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

test('consumer copy does not expose file names, source-platform descriptions or model labels',()=>{
  const translate=(_key:string,fallback?:string)=>fallback??'';
  for(const title of ['仓库 AGENTS.md','HTML Deck 内容与框架','gpt-image-2']){
    assert.doesNotMatch(consumerTitle({...resource,title},translate),/\.md|HTML|gpt/i);
  }
  for(const summary of ['包含tokens/CSS、组件与system kit。','来源：创作平台；模型：gpt-image-2']){
    assert.doesNotMatch(consumerSummary({...resource,summary},translate),/tokens|CSS|来源|模型|gpt/i);
  }
});

test('consumer preview cards open their own resource detail inside the store',async()=>{
  const {host}=makeHost();const ui=await mount(host,'#/');
  try{
    const preview=ui.container.querySelector<HTMLAnchorElement>('.pas-consumer-card-image');
    assert.ok(preview,'the real catalog must contain an image preview');
    assert.match(preview.getAttribute('href')??'',/^#\/resource\//);
    assert.equal(preview.getAttribute('target'),null);
  }finally{ui.close();}
});

test('consumer detail reuses the pinned raw image URL instead of loading an upstream file page',async()=>{
  const {host}=makeHost();const ui=await mount(host,'#/resource/opendesign.social-carousel');
  try{
    const image=ui.container.querySelector<HTMLImageElement>('.pas-consumer-detail-preview img');
    assert.ok(image);
    assert.match(image.getAttribute('src')??'',/^https:\/\/raw\.githubusercontent\.com\//);
  }finally{ui.close();}
});

test('approved featured cards keep their motion and collection artwork when there is no image',async()=>{
  const {host}=makeHost();const ui=await mount(host,'#/');
  try{
    await act(async()=>ui.root.render(React.createElement(CatalogApp,{catalog,host,accountKey:'account-a',experience:'consumer',featuredResourceIds:['remotion.best-practices','thusdesign.cli']})));
    assert.equal(Boolean(ui.container.querySelector('[data-feature-art="motion"]')),true);
    await act(async()=>{ui.container.querySelector<HTMLButtonElement>('.pas-feature-controls button:last-child')!.click();await tick();});
    assert.equal(Boolean(ui.container.querySelector('[data-feature-art="browser"]')),true);
    assert.equal(ui.container.querySelector('[data-feature-art]')?.getAttribute('aria-hidden'),'true');
  }finally{ui.close();}
});

test('zero ratings and reviews do not appear as real consumer statistics',async()=>{
  const {host}=makeHost();const ui=await mount(host,'#/library');
  try{
    await act(async()=>ui.root.render(React.createElement(CatalogApp,{catalog,host,accountKey:'account-a',experience:'consumer',resourceStatistics:{[resource.id]:{rating:0,reviewCount:0,installs:0}}})));
    assert.equal(Boolean(ui.container.querySelector('.pas-resource-statistics')),false);
  }finally{ui.close();}
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return {promise, resolve};
}

function makeHost() {
  let added = false;
  const applied: string[] = [];
  const host: HostAdapter = {
    hostId:'restoration-test',
    account:{status:async()=> 'signed-in',login:async()=>{}},
    assetStatus:async()=>({added,installed:false,applied:false,builtIn:false,requiresConfiguration:false,nativeActions:added?['apply']:[]}),
    operations:{
      add:async item=>{assert.equal(item, resource);added=true;},
      install:async()=>{},
      apply:async item=>{assert.equal(item, resource);applied.push(item.id);},
      configure:async()=>{},
    },
    library:{list:async()=>[{resourceId:resource.id}],remove:async()=>{}},
    theme:{get:()=> 'light',set:()=>{}},
    i18n:{locale:'zh-CN',translate:key=>key},
    links:{open:()=>{}},preview:{open:()=>{}},
  };
  return {host, applied};
}

async function mount(host:HostAdapter, hash:string) {
  const dom = new JSDOM('<div id="root"></div>',{url:'https://restoration.test/'+hash});
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,MouseEvent:dom.window.MouseEvent,HashChangeEvent:dom.window.HashChangeEvent,IS_REACT_ACT_ENVIRONMENT:true});
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:dom.window.navigator});
  dom.window.scrollTo=()=>{};
  const container=dom.window.document.getElementById('root')!;
  const root=createRoot(container);
  await act(async()=>root.render(React.createElement(CatalogApp,{catalog,host,accountKey:'account-a',experience:'consumer',theme:'light'})));
  return {dom,container,root,close:()=>{act(()=>root.unmount());dom.window.close();}};
}

test('my assets continues using the original resource without another detail-page click',async()=>{
  const {host,applied}=makeHost();
  host.assetStatus=async()=>({added:true,installed:false,applied:false,builtIn:false,requiresConfiguration:false,nativeActions:['apply']});
  const ui=await mount(host,'#/library');
  try {
    const use=ui.container.querySelector<HTMLButtonElement>('[data-use-resource]');
    assert.ok(use);
    await act(async()=>{use.click();await tick();});
    assert.deepEqual(applied,[resource.id]);
    assert.equal(ui.dom.window.location.hash,'#/library');
  } finally {ui.close();}
});

test('finishing a use action unlocks my assets when same-account presentation callbacks changed',async()=>{
  const {host}=makeHost();
  const pending=deferred<void>();
  host.assetStatus=async()=>({added:true,installed:true,applied:false,builtIn:false,requiresConfiguration:false,nativeActions:['apply']});
  host.operations.apply=()=>pending.promise;
  const ui=await mount(host,'#/library');
  try {
    await act(async()=>{ui.container.querySelector<HTMLButtonElement>('[data-use-resource]')!.click();await tick();});
    const next={...host};
    await act(async()=>ui.root.render(React.createElement(CatalogApp,{catalog,host:next,accountKey:'account-a',experience:'consumer'})));
    await act(async()=>{pending.resolve();await tick();});
    assert.equal(ui.container.querySelector<HTMLButtonElement>('[data-use-resource]')!.disabled,false);
  } finally {pending.resolve();ui.close();}
});

test('consumer discovery resources never expose historical platforms or technical metadata',async()=>{
  const entry=catalog.discovery!.entries.find(item=>!item.mapped_resource_id)!;
  const {host}=makeHost();
  const ui=await mount(host,'#/resource/'+encodeURIComponent(entry.id));
  try {
    assert.ok(ui.container.querySelector('[data-consumer-discovery]'));
    assert.equal(ui.container.querySelector('[data-verification-badge]'),null);
    assert.equal(ui.container.querySelector('[data-discovery-source]'),null);
    assert.equal(ui.container.querySelector('code'),null);
    assert.ok(!ui.container.textContent?.includes('历史目录记录'));
  } finally {ui.close();}
});

test('consumer reviews appear only when real review statistics exist',async()=>{
  const {host}=makeHost();
  const ui=await mount(host,'#/resource/'+encodeURIComponent(resource.id));
  try {
    assert.equal(ui.container.querySelector('#consumer-tab-reviews'),null);
    await act(async()=>ui.root.render(React.createElement(CatalogApp,{catalog,host,accountKey:'account-a',experience:'consumer',renderResourceSupplement:()=>null,resourceStatistics:{[resource.id]:{rating:4,reviewCount:2}}})));
    assert.equal(ui.container.querySelector('#consumer-tab-reviews')?.textContent,'评价');
  } finally {ui.close();}
});

test('formal consumer detail starts from previews and three consumer information tabs without developer metadata',async()=>{
  const {host}=makeHost();
  const ui=await mount(host,'#/resource/'+encodeURIComponent(resource.id));
  try {
    const labels=[...ui.container.querySelectorAll('[role="tab"]')].map(node=>node.textContent);
    assert.deepEqual(labels,['介绍','使用方法','包含内容']);
    assert.equal(ui.container.querySelector('[data-verification-badge]'),null);
    assert.equal(ui.container.querySelector('.pas-source-reference'),null);
    assert.equal(ui.container.querySelector('code'),null);
    assert.equal(ui.container.querySelector('a[href*="github.com"]'),null);
  } finally {ui.close();}
});

test('formal consumer has one primary add action then continues through the original apply callback',async()=>{
  const {host,applied}=makeHost();
  const ui=await mount(host,'#/resource/'+encodeURIComponent(resource.id));
  try {
    const primary=ui.container.querySelector<HTMLButtonElement>('[data-consumer-primary-action]');
    assert.ok(primary);
    assert.equal(primary.textContent,'添加到我的资产');
    assert.equal(ui.container.querySelectorAll('[data-consumer-primary-action]').length,1);
    await act(async()=>{primary.click();await tick();});
    const use=ui.container.querySelector<HTMLButtonElement>('[data-consumer-primary-action]');
    assert.equal(use?.textContent,'继续使用');
    await act(async()=>{use?.click();await tick();});
    assert.deepEqual(applied,[resource.id]);
  } finally {ui.close();}
});

test('refreshing the same account keeps its known asset count while the next library read is pending',async()=>{
  const {host}=makeHost();
  const pending=deferred<{resourceId:string}[]>();
  let reads=0;
  host.library!.list=()=>++reads===1?Promise.resolve([{resourceId:resource.id}]):pending.promise;
  const ui=await mount(host,'#/library');
  try {
    await act(async()=>{await tick();});
    const count=()=>ui.container.querySelector<HTMLAnchorElement>('a[href="#/library"]')?.textContent;
    assert.ok(count()?.includes('1'));
    await act(async()=>{ui.dom.window.dispatchEvent(new ui.dom.window.Event('focus'));await tick();});
    assert.ok(count()?.includes('1'),'the known count cannot turn into zero during a same-account refresh');
    await act(async()=>{pending.resolve([{resourceId:resource.id}]);await tick();});
  } finally {ui.close();}
});

test('replacing presentation callbacks for the same explicit account retains its known asset count',async()=>{
  const {host}=makeHost();
  const ui=await mount(host,'#/library');
  const pending=deferred<{resourceId:string}[]>();
  try {
    await act(async()=>ui.root.render(React.createElement(CatalogApp,{catalog,host,experience:'consumer',accountKey:'account-a'})));
    await act(async()=>{await tick();});
    const next={...host,library:{...host.library!,list:()=>pending.promise}};
    act(()=>ui.root.render(React.createElement(CatalogApp,{catalog,host:next,experience:'consumer',accountKey:'account-a'})));
    await act(async()=>{await tick();});
    assert.ok(ui.container.querySelector('a[href="#/library"]')?.textContent?.includes('1'));
    await act(async()=>pending.resolve([{resourceId:resource.id}]));
  } finally {pending.resolve([]);ui.close();}
});

test('changing an explicit account key hides the previous private library even if the host object is reused',async()=>{
  const {host}=makeHost();
  const ui=await mount(host,'#/library');
  const pending=deferred<{resourceId:string}[]>();
  try {
    await act(async()=>ui.root.render(React.createElement(CatalogApp,{catalog,host,experience:'consumer',accountKey:'account-a'})));
    await act(async()=>{await tick();});
    host.library!.list=()=>pending.promise;
    act(()=>ui.root.render(React.createElement(CatalogApp,{catalog,host,experience:'consumer',accountKey:'account-b'})));
    await act(async()=>{await tick();});
    assert.equal(ui.container.querySelector('[data-library-resource]'),null);
    assert.ok(!ui.container.querySelector('a[href="#/library"]')?.textContent?.includes('1'));
    await act(async()=>pending.resolve([]));
  } finally {pending.resolve([]);ui.close();}
});


test('consumer overview preserves the actual purpose and distinct resource description',async()=>{
 const {host}=makeHost();const ui=await mount(host,'#/resource/opendesign.web-prototype');
 try { assert.match(ui.container.textContent??'',/可复用|网页原型/); assert.match(ui.container.textContent??'',/起始|组装/); }
 finally {ui.close();}
});
test('consumer HTML preview starts automatically and exposes actual rendered content',async()=>{
 const previous=globalThis.fetch;const requests:string[]=[];
 globalThis.fetch=(async(url)=>{requests.push(String(url));return new Response('<!doctype html><html><body><h1>Actual prototype preview</h1></body></html>');}) as typeof fetch;
 const {host}=makeHost();const ui=await mount(host,'#/resource/opendesign.web-prototype');
 try { await act(async()=>{await tick();}); assert.ok(requests.length>0); assert.match(ui.container.querySelector('iframe')?.getAttribute('srcdoc')??'',/Actual prototype preview/); }
 finally {ui.close();globalThis.fetch=previous;}
});
test('consumer Skill reads its registered document automatically without requiring a native binding',async()=>{
 const previous=globalThis.fetch;
 globalThis.fetch=(async()=>new Response('# Motion workflow\n\nPlan the scenes around the message.\n\n## Timing\nKeep the reveal readable.')) as typeof fetch;
 const {host}=makeHost();const ui=await mount(host,'#/resource/remotion.best-practices');
 try {await act(async()=>{await tick();}); assert.match(ui.container.textContent??'',/Plan the scenes around the message/);}
 finally {ui.close();globalThis.fetch=previous;}
});
test('consumer first load uses a page skeleton with accessible loading state',async()=>{
 const {host}=makeHost();const ui=await mount(host,'#/');
 try {await act(async()=>ui.root.render(React.createElement(CatalogApp,{host,status:'loading',experience:'consumer'}))); assert.ok(ui.container.querySelector('[data-asset-skeleton]')); assert.ok(ui.container.querySelector('[aria-busy="true"]'));}
 finally {ui.close();}
});

test('consumer content files can be read inside the details rather than only counted',async()=>{
 const {host}=makeHost();const ui=await mount(host,'#/resource/opendesign.design-system.tom-modern');
 try {
  await act(async()=>{ui.container.querySelector<HTMLButtonElement>('#consumer-tab-contents')!.click();await tick();});
  assert.ok(ui.container.querySelector('[data-content-file]'),'files are actionable inside the store');
  assert.match(ui.container.textContent??'',/Readable resource instructions/);
 }finally{ui.close();}
});

test('consumer mixed image and video previews allow selecting the video without autoplay',async()=>{
 const {host}=makeHost();const ui=await mount(host,'#/resource/opendesign.social-carousel');
 const current=catalog.resources.resources.find(r=>r.id==='opendesign.social-carousel')!;
 const changed={...catalog,resources:{...catalog.resources,resources:catalog.resources.resources.map(r=>r===current?{...r,previews:[{kind:'image',url:'https://example.com/image.png',status:'reference' as const,evidence:[]},{kind:'video',url:'https://example.com/clip.mp4',status:'reference' as const,evidence:[]}]}:r)}};
 try {
  await act(async()=>ui.root.render(React.createElement(CatalogApp,{catalog:changed,host,experience:'consumer'})));
  await act(async()=>{ui.container.querySelector<HTMLButtonElement>('[aria-label="下一张"]')!.click();await tick();});
  const video=ui.container.querySelector('video');assert.ok(video);assert.equal(video.getAttribute('src'),'https://example.com/clip.mp4');assert.equal(video.autoplay,false);
 }finally{ui.close();}
});

test('design system details turn the registered palette into visible swatches',async()=>{
 const previous=globalThis.fetch;
 globalThis.fetch=(async url=>new Response(String(url).endsWith('.css')?'--canvas:#fafafa;--ink:#27272a;--accent:#ff5a00;':'# Design guide\n\nKeep the layout calm.')) as typeof fetch;
 const {host}=makeHost();const ui=await mount(host,'#/resource/opendesign.design-system.tom-modern');
 try {await act(async()=>{await tick();});assert.ok(ui.container.querySelector('[data-color-palette]'));assert.match(ui.container.textContent??'',/#ff5a00/);}
 finally{ui.close();globalThis.fetch=previous;}
});

test('consumer return to a loaded document reuses its body instead of flashing or fetching again',async()=>{
 const previous=globalThis.fetch;let reads=0;
 let documentUrl:string|undefined;
 globalThis.fetch=(async(input)=>{documentUrl??=String(input);if(String(input)===documentUrl)reads++;return new Response('# Saved body\n\nThe document remains readable when returning.');}) as typeof fetch;
 const {host}=makeHost();const ui=await mount(host,'#/resource/remotion.best-practices');
 try {
  await act(async()=>{await tick();});const initialReads=reads;assert.ok(initialReads>0);
  await act(async()=>{ui.dom.window.location.hash='#/browse';ui.dom.window.dispatchEvent(new ui.dom.window.HashChangeEvent('hashchange'));await tick();});
  await act(async()=>{ui.dom.window.location.hash='#/resource/remotion.best-practices';ui.dom.window.dispatchEvent(new ui.dom.window.HashChangeEvent('hashchange'));await tick();});
  assert.equal(reads,initialReads);assert.match(ui.container.textContent??'',/The document remains readable when returning/);
 }finally{ui.close();globalThis.fetch=previous;}
});

test('a readable reference without a host binding does not promise project application in usage',async()=>{
 const {host}=makeHost();const ui=await mount(host,'#/resource/remotion.best-practices');
 try {await act(async()=>{ui.container.querySelector<HTMLButtonElement>('#consumer-tab-usage')!.click();await tick();});const panel=ui.container.querySelector('[role="tabpanel"]')!;assert.ok(!panel.textContent?.includes('需要时选择项目与画布'));assert.match(panel.textContent??'',/目前无法使用/);}
 finally{ui.close();}
});

test('drilling into a detail starts at the top and returning restores the previous browse position',async()=>{
 const {host}=makeHost();const ui=await mount(host,'#/browse');
 Object.defineProperty(ui.dom.window,'scrollY',{configurable:true,writable:true,value:480});
 ui.dom.window.scrollTo=((_x:number,y:number)=>{Object.defineProperty(ui.dom.window,'scrollY',{configurable:true,writable:true,value:y});}) as typeof ui.dom.window.scrollTo;
 try {
  await act(async()=>{ui.dom.window.location.hash='#/resource/remotion.best-practices';ui.dom.window.dispatchEvent(new ui.dom.window.HashChangeEvent('hashchange'));await tick();});
  assert.equal(ui.dom.window.scrollY,0);
  await act(async()=>{ui.dom.window.location.hash='#/browse';ui.dom.window.dispatchEvent(new ui.dom.window.HashChangeEvent('hashchange'));await tick();});
  assert.equal(ui.dom.window.scrollY,480);
 }finally{ui.close();}
});
