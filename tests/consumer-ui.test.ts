import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Catalog, HostAdapter } from '../src/contracts.ts';
import { CatalogApp } from '../src/ui/index.tsx';
import { filterBrowseResources } from '../src/catalog.ts';

const catalog = JSON.parse(await readFile(new URL('../site/catalog.json', import.meta.url), 'utf8')) as Catalog;

async function mount(props: React.ComponentProps<typeof CatalogApp>, hash = '', waitForAsyncEffects = true) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: `https://catalog.test/${hash}` });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Event: dom.window.Event,
    MouseEvent: dom.window.MouseEvent,
    HashChangeEvent: dom.window.HashChangeEvent,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
  dom.window.scrollTo=()=>{};
  const container = dom.window.document.getElementById('root')!;
  const root: Root = createRoot(container);
  if (waitForAsyncEffects) {
    await act(async () => root.render(React.createElement(CatalogApp, props)));
  } else {
    act(() => root.render(React.createElement(CatalogApp, props)));
  }
  return { dom, container, root, close: () => { act(() => root.unmount()); dom.window.close(); } };
}

function hostWithLibrary(list: () => Promise<{ resourceId: string }[]>, remove: (resourceId: string) => Promise<void>): HostAdapter {
  return {
    hostId: 'consumer-test',
    account: { status: async () => 'signed-in', login: async () => {} },
    assetStatus: async () => ({ added: false, installed: false, applied: false, builtIn: false, requiresConfiguration: false }),
    operations: { add: async () => {}, install: async () => {}, apply: async () => {}, configure: async () => {} },
    library: { list, remove },
    theme: { get: () => 'light', set: () => {} },
    i18n: { locale: 'zh-CN', translate: (key) => key },
    links: { open: () => {} },
    preview: { open: () => {} },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function hostWithDeferredAccountStatus(host: HostAdapter, status: Promise<'signed-in' | 'signed-out'>): HostAdapter {
  return { ...host, account: { ...host.account, status: () => status } };
}

test('consumer mode opens discovery, exposes catalog-driven category and domain paths, and hides governance filters', async () => {
  const ui = await mount({ catalog, experience: 'consumer', theme: 'dark', accent: 'rebeccapurple' });
  try {
    assert.ok(ui.container.querySelector('[data-consumer-home]'));
    assert.ok(ui.container.textContent?.includes('找到好方法，让灵感往前一步。'));
    assert.equal(ui.container.querySelectorAll('h1').length, 1, 'consumer discovery has the single approved hero');
    assert.ok(ui.container.querySelector('.pas-consumer-header .pas-consumer-nav'));
    assert.equal(ui.container.querySelector('.pas-sidebar'), null, 'consumer uses top navigation, not directory sidebar');
    assert.equal(ui.container.querySelector('.pas-topbar'), null, 'the directory headline is not duplicated above discovery');
    assert.equal(ui.container.querySelectorAll('#theme-select').length, 1, 'existing theme control remains reachable once');
    const style = ui.dom.window.document.createElement('style');
    style.textContent = await readFile(new URL('../src/ui/styles.css', import.meta.url), 'utf8');
    ui.dom.window.document.head.append(style);
    const computed = (selector: string) => ui.dom.window.getComputedStyle(ui.container.querySelector(selector)!);
    assert.equal(computed('.pas-app').getPropertyValue('--pas-bg'), '#141416');
    assert.equal(ui.container.querySelector<HTMLElement>('.pas-app')?.style.getPropertyValue('--catalog-accent'), 'rebeccapurple');
    assert.equal(computed('.pas-layout').display, 'block');
    assert.equal(computed('.pas-consumer-header').display, 'flex');
    assert.equal(computed('.pas-discover-hero').flexDirection, 'column');
    assert.equal(computed('.pas-discover-hero').textAlign, 'center');
    assert.equal(computed('.pas-discover-copy h1').fontFamily, 'inherit');
    assert.equal(computed('.pas-discover-copy h1').fontSize, 'clamp(28px, 3vw, 38px)');
    assert.equal(ui.container.querySelector('.pas-resource-grid'), null, 'the discovery home is not the all-resources listing');
    assert.ok(ui.container.querySelector<HTMLAnchorElement>('a[href="#/browse"]'));
  } finally { ui.close(); }
  const browse = await mount({ catalog, experience: 'consumer' }, '#/browse');
  try {
    assert.ok(browse.container.querySelector('[data-consumer-browse]'));
    assert.ok(browse.container.querySelector('select[name="domain"]'));
    for (const name of ['source', 'verification', 'lifecycle', 'origin']) {
      assert.equal(browse.container.querySelector(`select[name="${name}"]`), null, `${name} is a directory governance filter`);
    }
  } finally { browse.close(); }
});

test('consumer browse hash restores category, subtype, domain, and query filters from catalog identities', async () => {
  const target = catalog.resources.resources.find((item) => item.classification.category === 'templates' && item.classification.subtype && item.classification.domains.length > 0)!;
  const query = encodeURIComponent(target.title);
  const hash = `#/browse?category=${encodeURIComponent(target.classification.category)}&subtype=${encodeURIComponent(target.classification.subtype!)}&domain=${encodeURIComponent(target.classification.domains[0]!)}&q=${query}`;
  const ui = await mount({ catalog, experience: 'consumer' }, hash);
  try {
    assert.equal(ui.container.querySelector<HTMLSelectElement>('select[name="subtype"]')?.value, target.classification.subtype);
    assert.equal(ui.container.querySelector<HTMLSelectElement>('select[name="domain"]')?.value, target.classification.domains[0]);
    assert.equal(ui.container.querySelector<HTMLInputElement>('input[type="search"]')?.value, target.title);
    const cards = [...ui.container.querySelectorAll<HTMLElement>('[data-resource-card]')];
    assert.ok(cards.length > 0);
    assert.ok(cards.every((card) => card.dataset.resourceId === target.id));
  } finally { ui.close(); }
});

test('consumer featured carousel uses only supplied resource identities and never invents popularity metrics', async () => {
  const resource = catalog.resources.resources.find((item) => item.previews.some((preview) => ['image', 'carousel', 'screenshot'].includes(preview.kind.toLowerCase())))!;
  const ui = await mount({ catalog, experience: 'consumer', featuredResourceIds: [resource.id] });
  try {
    const featured = ui.container.querySelector('[data-featured-carousel]');
    assert.ok(featured);
    assert.ok(featured.querySelector(`a[href="#/resource/${encodeURIComponent(resource.id)}"]`));
    assert.equal(featured.querySelectorAll('[data-feature-card]').length, 1);
    assert.ok(!featured.textContent?.match(/\b\d+\s*(?:评分|安装|次使用|stars?)\b/i));
    const image = featured.querySelector('img');
    assert.ok(image, 'real supplied preview is displayed');
    assert.equal(image?.style.aspectRatio, '', 'source image keeps its natural ratio');
  } finally { ui.close(); }
});

test('consumer cards show only supplied rating and install statistics', async () => {
  const resource = catalog.resources.resources[0]!;
  const ui = await mount({ catalog, experience: 'consumer', resourceStatistics: { [resource.id]: { rating: 4.8, reviewCount: 23, installs: 541 } } });
  try {
    const card = ui.container.querySelector(`[data-resource-id="${resource.id}"]`);
    assert.ok(card);
    assert.ok(card.textContent?.includes('4.8'));
    assert.ok(card.textContent?.includes('541'));
    assert.ok(card.textContent?.includes('23'));
  } finally { ui.close(); }
});

test('consumer library preserves unknown saved identities and removes them through the host', async () => {
  const unknownId = 'legacy.prompt.removed-from-directory';
  const removed: string[] = [];
  let saved = true;
  const host = hostWithLibrary(async () => saved ? [{ resourceId: unknownId }] : [], async (resourceId) => { removed.push(resourceId); saved = false; });
  const ui = await mount({ catalog, host, experience: 'consumer' }, '#/library');
  try {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    assert.ok(ui.container.querySelector('.pas-consumer-library'));
    assert.ok(ui.container.querySelector('[data-library-resource="'+unknownId+'"]'));
    assert.equal(ui.container.textContent?.includes(unknownId), false);
    const remove = ui.container.querySelector<HTMLButtonElement>(`button[data-remove-resource="${unknownId}"]`);
    assert.ok(remove, 'missing directory records remain removable by stable identity');
    await act(async () => { remove.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    assert.deepEqual(removed, [unknownId]);
    assert.ok(!ui.container.textContent?.includes(unknownId));
  } finally { ui.close(); }
});

test('consumer library refreshes account and saved identities on window focus', async () => {
  const resource = catalog.resources.resources[0]!;
  let signedIn = false;
  let saved = false;
  let statusReads = 0;
  const host: HostAdapter = {
    ...hostWithLibrary(async () => saved ? [{ resourceId: resource.id }] : [], async () => { saved = false; }),
    account: { status: async () => { statusReads += 1; return signedIn ? 'signed-in' : 'signed-out'; }, login: async () => {} },
  };
  const ui = await mount({ catalog, host, experience: 'consumer' }, '#/library');
  try {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    const readsBeforeFocus = statusReads;
    signedIn = true;
    saved = true;
    await act(async () => {
      ui.dom.window.dispatchEvent(new ui.dom.window.Event('focus'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.ok(statusReads > readsBeforeFocus);
    assert.ok(ui.container.textContent?.includes(resource.title));
  } finally { ui.close(); }
});

test('unfollowing a native asset keeps its management entry without offering a second removal', async () => {
  const resource = catalog.resources.resources[0]!;
  let following = true;
  const removed: string[] = [];
  const host = hostWithLibrary(
    async () => [{ resourceId: resource.id, removable: following }],
    async (id) => { removed.push(id); following = false; },
  );
  const ui = await mount({ catalog, host, experience: 'consumer' }, '#/library');
  try {
    const remove = ui.container.querySelector<HTMLButtonElement>(`button[data-remove-resource="${resource.id}"]`);
    assert.ok(remove);
    await act(async () => { remove.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    assert.deepEqual(removed, [resource.id]);
    const row = ui.container.querySelector(`[data-library-resource="${resource.id}"]`);
    assert.ok(row, 'existing native content remains accessible');
    assert.ok(row.querySelector(`a[href="#/resource/${encodeURIComponent(resource.id)}"]`));
    assert.ok(row.querySelector('[data-remove-resource]') === null, 'native ownership alone is not removable by unfollow');
  } finally { ui.close(); }
});

test('consumer library ignores a delayed list response from the previous host', async () => {
  const resourceA = catalog.resources.resources[0]!;
  const resourceB = catalog.resources.resources[1]!;
  const listStarted = deferred<void>();
  const delayedList = deferred<{ resourceId: string }[]>();
  const hostAStatus = deferred<'signed-in' | 'signed-out'>();
  const hostA = hostWithDeferredAccountStatus(hostWithLibrary(() => {
    listStarted.resolve();
    return delayedList.promise;
  }, async () => {}), hostAStatus.promise);
  const hostB = hostWithLibrary(async () => [{ resourceId: resourceB.id }], async () => {});
  const ui = await mount({ catalog, host: hostA, experience: 'consumer' }, '#/library', false);
  try {
    await act(async () => {
      hostAStatus.resolve('signed-in');
      await listStarted.promise;
    });
    await act(async () => {
      ui.root.render(React.createElement(CatalogApp, { catalog, host: hostB, experience: 'consumer' }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.ok(ui.container.querySelector(`[data-library-resource="${resourceB.id}"]`));

    await act(async () => {
      delayedList.resolve([{ resourceId: resourceA.id }]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.ok(ui.container.querySelector(`[data-library-resource="${resourceB.id}"]`));
    assert.equal(ui.container.querySelector(`[data-library-resource="${resourceA.id}"]`), null);
  } finally { ui.close(); }
});

test('a delayed previous-host library error cannot replace the current host state', async () => {
  const resourceA = catalog.resources.resources[0]!;
  const resourceB = catalog.resources.resources[1]!;
  const listStarted = deferred<void>();
  const delayedList = deferred<{ resourceId: string }[]>();
  const hostAStatus = deferred<'signed-in' | 'signed-out'>();
  const hostA = hostWithDeferredAccountStatus(hostWithLibrary(() => {
    listStarted.resolve();
    return delayedList.promise;
  }, async () => {}), hostAStatus.promise);
  const hostB = hostWithLibrary(async () => [{ resourceId: resourceB.id }], async () => {});
  const ui = await mount({ catalog, host: hostA, experience: 'consumer' }, '#/library', false);
  try {
    await act(async () => {
      hostAStatus.resolve('signed-in');
      await listStarted.promise;
    });
    await act(async () => {
      ui.root.render(React.createElement(CatalogApp, { catalog, host: hostB, experience: 'consumer' }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.ok(ui.container.querySelector(`[data-library-resource="${resourceB.id}"]`));

    await act(async () => {
      delayedList.reject(new Error("Previous account read failed"));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.ok(ui.container.querySelector(`[data-library-resource="${resourceB.id}"]`));
    assert.equal(ui.container.querySelector('[data-consumer-library] [role="alert"]'), null);
    assert.equal(ui.container.textContent?.includes("Previous account read failed"), false);
  } finally { ui.close(); }
});

test('a previous-host remove completion cannot refresh over the current host library', async () => {
  const resourceA = catalog.resources.resources[0]!;
  const resourceB = catalog.resources.resources[1]!;
  const removeStarted = deferred<void>();
  const removeCompletion = deferred<void>();
  let savedA = true;
  const hostA = hostWithLibrary(
    async () => savedA ? [{ resourceId: resourceA.id }] : [],
    async () => {
      removeStarted.resolve();
      await removeCompletion.promise;
      savedA = false;
    }
  );
  const hostB = hostWithLibrary(async () => [{ resourceId: resourceB.id }], async () => {});
  const ui = await mount({ catalog, host: hostA, experience: 'consumer' }, '#/library');
  try {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    const remove = ui.container.querySelector<HTMLButtonElement>(`button[data-remove-resource="${resourceA.id}"]`);
    assert.ok(remove);
    await act(async () => {
      remove.click();
      await removeStarted.promise;
    });

    await act(async () => {
      ui.root.render(React.createElement(CatalogApp, { catalog, host: hostB, experience: 'consumer' }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.ok(ui.container.querySelector(`[data-library-resource="${resourceB.id}"]`));

    await act(async () => {
      removeCompletion.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.ok(ui.container.querySelector(`[data-library-resource="${resourceB.id}"]`));
    assert.equal(ui.container.querySelector(`[data-library-resource="${resourceA.id}"]`), null);
  } finally { ui.close(); }
});

test('a delayed detail operation cannot overwrite the next account asset state', async () => {
  const resource = catalog.resources.resources[0]!;
  const started = deferred<void>();
  const completion = deferred<void>();
  let addedA = false;
  const hostA = hostWithLibrary(async () => [], async () => {});
  hostA.assetStatus = async () => ({ added: addedA, installed: false, applied: false, builtIn: false, requiresConfiguration: false });
  hostA.operations.add = async () => { started.resolve(); await completion.promise; addedA = true; };
  const hostB = hostWithLibrary(async () => [], async () => {});
  const ui = await mount({ catalog, host: hostA, experience: 'consumer' }, `#/resource/${encodeURIComponent(resource.id)}`);
  try {
    const add = ui.container.querySelector<HTMLButtonElement>('button[data-action="add"]');
    assert.ok(add && !add.disabled);
    await act(async () => { add.click(); await started.promise; });
    await act(async () => { ui.root.render(React.createElement(CatalogApp, { catalog, host: hostB, experience: 'consumer' })); });
    await act(async () => { completion.resolve(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    const currentAdd = ui.container.querySelector<HTMLButtonElement>('button[data-action="add"]');
    assert.ok(currentAdd && !currentAdd.disabled, 'the new account remains unadded after the old operation finishes');
  } finally { ui.close(); }
});

test('a delayed detail operation error does not appear for the next account', async () => {
  const resource = catalog.resources.resources[0]!;
  const started = deferred<void>();
  const completion = deferred<void>();
  const hostA = hostWithLibrary(async () => [], async () => {});
  hostA.operations.add = async () => { started.resolve(); await completion.promise; throw new Error('previous-account-write-error'); };
  const hostB = hostWithLibrary(async () => [], async () => {});
  const ui = await mount({ catalog, host: hostA, experience: 'consumer' }, `#/resource/${encodeURIComponent(resource.id)}`);
  try {
    const add = ui.container.querySelector<HTMLButtonElement>('button[data-action="add"]');
    assert.ok(add && !add.disabled);
    await act(async () => { add.click(); await started.promise; });
    await act(async () => { ui.root.render(React.createElement(CatalogApp, { catalog, host: hostB, experience: 'consumer' })); });
    await act(async () => { completion.resolve(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    assert.ok(!ui.container.textContent?.includes('previous-account-write-error'), 'an error from the previous account must not replace the current account view');
  } finally { ui.close(); }
});

test('consumer host facets extend canonical browse results and render in the shared controls', async () => {
  const seen: string[][] = [];
  const expected = filterBrowseResources(catalog, { category: 'skills' }).slice(0, 2).reverse();
  const ui = await mount({
    catalog, experience: 'consumer',
    browseControls: React.createElement('div', { 'data-product-facet': true }, 'Original product model filter'),
    transformBrowseResources: (resources) => {
      seen.push(resources.map((resource) => resource.classification.category));
      return resources.slice(0, 2).reverse();
    },
  }, '#/browse?category=skills');
  try {
    assert.ok(ui.container.querySelector('[data-product-facet]'), 'host browse controls appear inside the shared browse view');
    assert.ok(seen.length && seen.every((categories) => categories.every((category) => category === 'skills')), 'host filters receive canonical category-filtered resources');
    const ids = [...ui.container.querySelectorAll<HTMLElement>('[data-resource-card]')].map((card) => card.dataset.resourceId);
    assert.deepEqual(ids, expected.map((resource) => resource.id));
  } finally { ui.close(); }
});

test('consumer pagination restores the hash page and retains product facets when moving', async () => {
  const resources = filterBrowseResources(catalog, { category: 'skills' });
  const ui = await mount({ catalog, experience: 'consumer', pageSize: 2 }, '#/browse?category=skills&promptModel=seedance&page=2');
  try {
    const ids = [...ui.container.querySelectorAll<HTMLElement>('[data-resource-card]')].map((card) => card.dataset.resourceId);
    assert.deepEqual(ids, resources.slice(2, 4).map((resource) => resource.id));
    const next = [...ui.container.querySelectorAll<HTMLButtonElement>('.pas-pagination button')].at(-1);
    assert.ok(next && !next.disabled, 'restored page can move forward');
    await act(async () => { next.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    const params = new URLSearchParams(ui.dom.window.location.hash.split('?')[1]);
    assert.equal(params.get('page'), '3');
    assert.equal(params.get('promptModel'), 'seedance');
    assert.equal(params.get('category'), 'skills');
  } finally { ui.close(); }
});

test('host paged results use the shared cards and total without downloading the entire directory', async () => {
  const resources = filterBrowseResources(catalog, { category: 'prompts' }).slice(10, 12);
  const requested: number[] = [];
  const ui = await mount({ catalog, experience: 'consumer', browsePage: {
    resources, total: 5000, page: 4, pageSize: 2, onPage: (page) => requested.push(page),
  } }, '#/browse?category=prompts&page=4');
  try {
    const ids = [...ui.container.querySelectorAll<HTMLElement>('[data-resource-card]')].map((card) => card.dataset.resourceId);
    assert.deepEqual(ids, resources.map((resource) => resource.id));
    assert.ok(ui.container.textContent?.includes('5000'), 'the server total is shown without faking loaded resource counts');
    const next = [...ui.container.querySelectorAll<HTMLButtonElement>('.pas-pagination button')].at(-1);
    assert.ok(next && !next.disabled, 'server-backed pagination remains available');
    await act(async () => { next.click(); });
    assert.deepEqual(requested, [5]);
  } finally { ui.close(); }
});

test('host paged loading and errors do not display stale result cards', async () => {
  const resources = filterBrowseResources(catalog, { category: 'prompts' }).slice(0, 2);
  const ui = await mount({ catalog, experience: 'consumer', browsePage: {
    resources, total: 5000, page: 1, pageSize: 2, loading: true, onPage: () => {},
  } }, '#/browse?category=prompts');
  try {
    assert.equal(ui.container.querySelectorAll('[data-resource-card]').length, 0);
    assert.ok(ui.container.querySelector('[data-browse-loading]'), 'server page loading is visible');
    await act(async () => { ui.root.render(React.createElement(CatalogApp, {
      catalog, experience: 'consumer', browsePage: { resources, total: 5000, page: 1, pageSize: 2, error: 'Original page service failed', onPage: () => {} },
    })); });
    assert.equal(ui.container.querySelectorAll('[data-resource-card]').length, 0);
    assert.ok(ui.container.textContent?.includes('Original page service failed'), 'page failure does not become an empty success');
  } finally { ui.close(); }
});

test('an unavailable public source keeps the original owned asset management action', async () => {
  const resourceId = 'thusdesign.prompt.source-no-longer-public';
  const managed: string[] = [];
  const host = hostWithLibrary(async () => [{ resourceId, removable: false, manageable: true }], async () => {});
  host.library = { ...host.library!, manage: async (id) => { managed.push(id); } };
  const ui = await mount({ catalog, host, experience: 'consumer' }, '#/library');
  try {
    const manage = ui.container.querySelector<HTMLButtonElement>(`[data-manage-resource="${resourceId}"]`);
    assert.ok(manage, 'owned private content remains manageable when the public source is missing');
    await act(async () => { manage.click(); });
    assert.deepEqual(managed, [resourceId]);
    assert.equal(ui.container.querySelector('[data-remove-resource]'), null);
  } finally { ui.close(); }
});

test('roles use the same category, localized search, publisher filter and host action on the detail route', async () => {
  const host = hostWithLibrary(async () => [], async () => {});
  const role = catalog.resources.resources.find(item => item.id === 'agent_aa_ui_designer')!;
  const ui = await mount({ catalog, host, experience: 'consumer', locale:'zh-CN' }, '#/browse?category=agents&source=agency-agents');
  try {
    const expected = catalog.resources.resources.filter(item => item.agent && item.provenance.content_source === 'agency-agents').length;
    assert.equal(ui.container.querySelectorAll('[data-resource-card]').length, expected);
    assert.equal(ui.container.querySelector<HTMLSelectElement>('select[name=source]')?.value, 'agency-agents');
    assert.match(ui.container.textContent!, /界面设计师/);
    assert.equal(filterBrowseResources(catalog,{category:'agents',query:'界面设计师'})[0]?.id,role.id);
    assert.equal(filterBrowseResources(catalog,{category:'agents',query:'UI Designer'})[0]?.id,role.id);
    assert.equal(filterBrowseResources(catalog,{category:'agents',query:'ブランド管理者'})[0]?.id,'agent_aa_brand_guardian');
    assert.equal(ui.container.querySelectorAll('[data-agent-avatar]').length,expected);
  } finally { ui.close(); }
  const full = {...catalog, availability:{ ...catalog.availability, [role.id]:[host.hostId] }};
  const saved:string[]=[];
  host.operations.add=async (item)=>{saved.push(item.id);};
  const initialStatus = host.assetStatus;
  host.assetStatus=async id => ({...await initialStatus(id),added:saved.includes(id)});
  const detail = await mount({ catalog:full, host, experience:'consumer', locale:'zh-CN',
    renderResourceSupplement: (item) => React.createElement('button',null,'Recruit '+item.id)
  }, '#/resource/'+role.id);
  try {
    assert.match(detail.container.textContent!, /Recruit agent_aa_ui_designer/);
    assert.match(detail.container.textContent!, /Agency Agents/);
    assert.match(detail.container.textContent!, /MIT License/);
    assert.match(detail.container.textContent!, /Your Core Mission/);
    assert.equal(detail.container.querySelector('[data-action=install],[data-action=apply]'),null);
    const bookmark=detail.container.querySelector<HTMLButtonElement>('[data-action=add]');
    assert.ok(bookmark);
    assert.deepEqual(saved,[]);
    await act(async()=>{bookmark.click();});
    assert.deepEqual(saved,[role.id]);
    assert.ok(detail.container.querySelector('aside a[href="#/library"]'));
    assert.match(detail.container.textContent!, /Recruit agent_aa_ui_designer/);
  } finally { detail.close(); }
});

test('withdrawn and summary-only roles cannot expose recruitment', async () => {
  const role = catalog.resources.resources.find(item => item.id === 'agent_oc_product_manager')!;
  assert.equal(role.provenance.upstream.url,'https://docs.clawhub.ai/openclaw/templates/product-manager');
  for (const copy of [{...role, lifecycle:{...role.lifecycle,state:'withdrawn' as const}}, {...role,agent:{...role.agent!,instructions:undefined}}]){
    const feed={...catalog, resources:{...catalog.resources,resources:[copy]},availability:{[role.id]:['consumer-test']}};
    const ui=await mount({catalog:feed,host:hostWithLibrary(async()=>[],async()=>{}),experience:'consumer',
      renderResourceSupplement:()=>React.createElement('button',null,'recruit-invalid')
    },'#/resource/'+role.id);
    try { assert.doesNotMatch(ui.container.textContent!,/recruit-invalid/); } finally {ui.close();}
  }
});
