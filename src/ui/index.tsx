import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BrowseResource, Catalog, DesignSystemProfile, HostAdapter, ProfileFile, Resource, TemplateProfile } from '../contracts.js';
import { filterBrowseResources, getBrowseResource, getBrowseResources, getResource, isAvailableForHost } from '../catalog.js';
import { AgentCard, AgentDetail, AgentDisplayContext, type AgentDisplay } from './agent-role.js';
import { TextContext, type Translator, useText } from './text-context.js';
import { externalRawUrl } from './preview-url.js';
import { AssetSkeleton } from './consumer-content.js';
export { ConsumerContentText, AssetSkeleton } from './consumer-content.js';
import { FeaturedArtwork } from './featured-artwork.js';
import { ConsumerCardPreview, cardPreview } from './consumer-card-preview.js';
import { readPreviewText, safeExternalUrl } from './preview-document.js';
import { ConsumerResourceDetail, ConsumerDiscoveryDetail, type ConsumerDetailTab, consumerTitle, consumerSummary } from './consumer-resource-detail.js';

export interface CatalogAppProps extends AgentDisplay {
  catalog?: Catalog;
  host?: HostAdapter;
  accountKey?: string | null;
  status?: 'loading' | 'error' | 'ready';
  error?: string;
  locale?: string;
  messages?: Record<string, string>;
  theme?: 'light' | 'dark' | 'system';
  accent?: string;
  pageSize?: number;
  onRetry?: () => void;
  experience?: 'directory' | 'consumer';
  featuredResourceIds?: string[];
  categoryCounts?: Partial<Record<Resource['classification']['category'], number>>;
  resourceStatistics?: Record<string, { rating?: number; reviewCount?: number; installs?: number }>;
  githubUrl?: string;
  browseControls?: React.ReactNode;
  libraryControls?: React.ReactNode;
  browsePage?: {
    resources: BrowseResource[];
    total: number;
    page: number;
    pageSize: number;
    loading?: boolean;
    error?: string;
    onPage(page: number): void;
  };
  transformBrowseResources?: (resources: readonly BrowseResource[]) => BrowseResource[];
  renderResourceSupplement?: (resource: Resource, tab?: ConsumerDetailTab) => React.ReactNode;
}

type Route = { type: 'discover' | 'catalog' | 'library' } | { type: 'resource'; id: string } | { type: 'source'; id: string };
type Filters = { category: string; subtype: string; domain: string; source: string; verification: string; lifecycle: string; origin: string; query: string };

const EMPTY_FILTERS: Filters = { category: '', subtype: '', domain: '', source: '', verification: '', lifecycle: '', origin: '', query: '' };
const DEFAULT_MESSAGES: Record<string, string> = {
  'consumer.content.expand': '阅读完整内容',
  'consumer.content.collapse': '收起正文',
  'consumer.art.motion': '让画面\n动起来。',
  'consumer.art.saved': '已收藏',
  'consumer.art.work': '我的作品',
  'consumer.resource.interfaceAssistant': '界面设计助手',
  'consumer.resource.visualAssistant': '视觉创作助手',
  'consumer.resource.posterAssistant': '海报创作助手',
  'consumer.resource.imageAssistant': '图像创作助手',
  'consumer.resource.browserAssistant': '网页操作助手',

  'consumer.detail.overview': '介绍',
  'consumer.detail.usage': '使用方法',
  'consumer.detail.contents': '包含内容',
  "action.reinstall": "重新安装",
  "consumer.add": "添加到我的资产",
  "consumer.alreadyAdded": "已添加到我的资产",
  "consumer.brand": "ThusDesign 创作资源",
  "consumer.content.asset": "配套素材",
  "consumer.content.component": "组件示例",
  "consumer.content.example": "参考示例",
  "consumer.content.guide": "使用说明",
  "consumer.content.help": "配套内容",
  "consumer.content.overview": "内容说明",
  "consumer.content.start": "创作起点",
  "consumer.content.structure": "内容结构",
  "consumer.content.style": "色彩与排版",
  "consumer.continue": "继续使用",
  "consumer.description.design-systems": "让色彩、文字和排版拥有一致的表达。",
  "consumer.description.plugins": "多一种创作方式，让常用工作更顺手。",
  "consumer.description.prompts": "给创作一点启发，再按自己的需要调整。",
  "consumer.description.skills": "梳理创作步骤，把想法继续做成作品。",
  "consumer.description.templates": "从清楚的内容结构开始，制作自己的作品。",
  "consumer.detail.about": "关于这项资源",
  "consumer.detail.back": "← 返回资源列表",
  "consumer.detail.extra": "这里展示这项资源提供的补充内容。",
  "consumer.detail.help": "它能为你的创作带来什么？",
  "consumer.detail.includes": "你会得到什么",
  "consumer.detail.information": "资源介绍",
  "consumer.detail.keep": "把好资源留在手边",
  "consumer.detail.reviews": "评价",
  "consumer.detail.rights": "使用范围请以作者的授权说明为准。",
  "consumer.detail.saveDescription": "与你的账号一起保存，下次需要时随时找到。",
  "consumer.detail.saved": "添加后，随时从我的资产继续使用。",
  "consumer.detail.start": "开始使用",
  "consumer.detail.useDescription": "需要时选择项目与画布，再按自己的内容继续创作。",
  "consumer.libraryLoading": "正在读取你的资产…",
  "consumer.loginContinue": "登录后继续",
  "consumer.moreActions": "更多操作",
  "consumer.openPreview": "查看效果预览",
  "consumer.operationError": "暂时无法完成操作，请稍后重试。",
  "consumer.preview": "资源预览",
  "consumer.previewLoading": "正在准备预览…",
  "consumer.previewUnavailable": "暂时无法显示预览，请稍后重试。",
  "consumer.resource.designAssistant": "作品润色助手",
  "consumer.resource.item": "创作资源",
  "consumer.resource.plugin": "创作工具",
  "consumer.resource.prompt": "创作提示词",
  "consumer.resource.skill": "创作助手",
  "consumer.resource.style": "设计风格",
  "consumer.resource.template": "创作模板",
  "consumer.resource.videoAssistant": "短片叙事助手",
  "consumer.resourceUnavailable": "这项资源目前无法使用。",
  "consumer.savedResource": "已保存资源",
  "consumer.settings": "设置",
  "consumer.viewLibrary": "查看我的资产",
  'skip.main': '跳到主要内容', 'categories.title': '资源类别', 'category.all': '全部资源',
  'brand': 'Agent 资源目录', 'page.title': 'Agent 创作资源', 'theme.label': '界面主题', 'theme.light': '浅色', 'theme.dark': '深色',
  'catalog.eyebrow': 'PUBLIC RESOURCE CATALOG', 'catalog.intro': '从公开来源发现的模板、设计系统、Skills、提示词和插件，按真实来源与验证状态浏览。',
  'resource.count': '{count} 项资源', 'catalog.version': '目录版本 {version}', 'catalog.updated': '更新于 {date}',
  'browse.count': '{count} 个目录条目', 'browse.breakdown': '{registered} 个已登记资源 · {discovery} 条发现线索',
  'search.label': '搜索资源', 'search.placeholder': '搜索名称、用途或简介…',
  'filter.subtype': '子类型', 'filter.domain': '领域', 'filter.source': '来源', 'filter.verification': '验证', 'filter.lifecycle': '生命周期', 'filter.all': '全部',
  'result.all': '全部资源', 'result.count': '{count} 项结果', 'filter.clear': '清除筛选', 'result.empty': '没有符合条件的资源。',
  'page.previous': '上一页', 'page.next': '下一页', 'page.current': '第 {page} / {count} 页',
  'state.loading': '正在加载资源目录…', 'state.error': '目录加载失败：{error}', 'state.unavailable': '资源目录不可用', 'state.retry': '重试',
  'detail.back': '← 返回资源目录', 'detail.notFound': '找不到这个资源。', 'source.notFound': '找不到这个来源。',
  'preview.eyebrow': '预览与来源文件', 'preview.title': '资源内容', 'preview.empty': '暂无可内嵌预览；请使用下方原始来源入口。',
  'preview.loading': '正在读取…', 'preview.readText': '读取来源文本', 'preview.readHtml': '加载隔离预览', 'preview.openHost': '在宿主中打开预览',
  'preview.failed': '读取失败。你可以直接打开原始来源。', 'preview.mediaFailed': '媒体加载失败，请打开原始来源。', 'preview.external': '预览来自外部来源，浏览器会向该来源请求内容。预览状态：{status}。', 'preview.openSource': '查看原始来源 ↗',
  'preview.openImage': '打开 {title} 的图片预览', 'preview.imageAlt': '{title} 外部预览', 'preview.unsupported': '当前不支持此预览格式。',
  'preview.previous': '上一张', 'preview.next': '下一张', 'preview.gallery': '{title} 图片轮播', 'preview.image': '{title} 图片 {number}', 'preview.imageCount': '{number} / {count}',
  'detail.withdrawn': '此资源已撤回', 'detail.hostActions': '宿主操作', 'detail.signIn': '登录宿主', 'detail.notSignedIn': '未登录', 'detail.hostLoading': '读取宿主状态…', 'detail.builtIn': '宿主内置', 'detail.added': '已添加', 'detail.notAdded': '未添加', 'detail.hostUnavailable': '尚未满足此宿主的使用验证条件',
  'detail.installed': '已安装', 'detail.applied': '已应用', 'detail.needsConfiguration': '需要配置',
  'action.add': '添加到宿主', 'action.install': '安装', 'action.apply': '应用', 'action.configure': '配置',
  'section.classification': '分类与用途', 'section.sourceRights': '原始来源与权利', 'section.verification': '验证状态', 'section.components': '插件组成', 'section.dependencies': '依赖', 'section.constraints': '适配限制', 'section.evidence': '核查文件与证据', 'section.runtimes': '运行环境',
  'source.original': '打开上游文件 ↗', 'source.location': '原始位置', 'source.path': '文件路径', 'source.selector': '选择器', 'source.version': '来源版本', 'source.relation': '来源关系', 'source.author': '作者', 'source.license': '许可', 'source.content': '内容来源', 'source.public': '公开来源', 'source.restricted': '受限来源', 'source.unknown': '访问状态未知', 'source.noLicense': '获取、安装或再分发前，请在来源确认许可范围与权利状态。', 'source.distribution': '打开分发来源 ↗', 'source.openFile': '查看文件 ↗', 'source.noTestedHost': '无', 'source.noCheckDate': '尚无检查日期',
  'source.archive': '来源档案', 'source.access': '访问状态', 'source.roles': '来源角色', 'source.openWebsite': '打开来源网站 ↗', 'source.tracking': '来源追踪', 'source.resources': '目录中的资源', 'source.noResources': '当前目录没有关联资源。', 'source.accessWarning': '来源访问受限或尚未确认公开。页面只展示已登记的公开元数据，不承诺来源内容可获取。',
  'source.acquisition': '获取入口', 'source.metadataDetails': '作者、许可与来源版本', 'source.verificationDetails': '验证详情', 'source.compatibilityDetails': '运行环境、依赖与限制',
  'template.framework': '内容与代码框架', 'template.examples': '参考示例（样式不属于模板）', 'template.pending': '文件角色待补充', 'template.independent': '上游框架与风格已独立', 'template.mixed': '上游框架与风格待拆分', 'template.unknown': '上游框架与风格关系未知', 'template.policy': '风格策略', 'template.policy.external-design-system': '由独立设计系统提供', 'template.note': '来源说明',
  'designSystem.files': '设计系统文件', 'designSystem.missing': '缺少核心文件角色：{roles}', 'designSystem.role.manifest': 'manifest.json', 'designSystem.role.rules': 'DESIGN.md / 设计规范', 'designSystem.role.tokens-css': 'tokens.css', 'designSystem.role.example': '示例', 'designSystem.role.support': '辅助文件',
  'fileRole.instructions': '操作指南', 'fileRole.framework': '框架文件', 'fileRole.example': '参考示例', 'fileRole.support': '辅助文件', 'category.definition': '分类定义',
  'discovery.origin': '发现线索', 'catalog.origin': '已登记资源', 'filter.origin': '收录状态', 'discovery.kind.asset': '资源候选', 'discovery.kind.reference': '参考资料', 'discovery.kind.collection': '合集 / 库', 'discovery.kind.specification': '规范来源', 'discovery.contentKind': '历史记录内容类型', 'discovery.sourceLink': '发现线索链接 ↗', 'discovery.reason': '分类依据', 'discovery.gaps': '待核查与缺失信息', 'discovery.legacy': '原始发现记录', 'discovery.aliases': '关联发现记录', 'discovery.aliasCount': '{count} 个关联发现入口', 'discovery.sourceChannel': '收录来源', 'discovery.noSourceUrl': '尚未定位到具体内容来源链接', 'discovery.platforms': '历史来源平台', 'discovery.platformCount': '{count} 个平台来源（不计入资源数）', 'discovery.platformDisclaimer': '平台名称与来源标签保留自历史目录记录，未单独核验官方身份。', 'discovery.mappedTarget': '已关联资源：{id}', 'discovery.expected': '历史类别提示的组成类型（未核验）', 'discovery.historyDisclaimer': '历史来源标签仅保留原记录信息，不代表已核验官方身份或作者身份。', 'discovery.rightsDisclaimer': '作者、许可、上游路径和可安装性均未通过发现索引确认。',
  'legacy.category': '旧类别', 'legacy.subcat': '旧子类', 'legacy.platform': '平台', 'legacy.source_label': '历史来源标签', 'legacy.stars': '星数记录', 'legacy.installs': '安装量记录', 'legacy.last_verified': '历史核查时间', 'legacy.vmethod': '历史核查方式', 'legacy.key': '历史条目键',
  'source.viewResource': '查看关联资源 ↗', 'source.componentSource': '组件来源 ↗', 'source.hostProvided': '宿主提供 · 查看声明 ↗', 'source.type': '资源类别', 'source.testedHost': '检验宿主', 'source.verified': '已核实', 'source.reference': '来源引用', 'source.redistribution': '再分发', 'source.open': '打开',
};
const LABELS: Record<string, string> = {
  reference: '仅供参考', candidate: '候选', usable: '可用', withdrawn: '已撤回',
  unverified: '未验证', 'source-inspected': '已检查来源', 'usage-tested': '已实测',
  contained: '随资源包含', referenced: '外部引用', 'host-provided': '由宿主提供',
};

function routeFromHash(hash: string, experience: 'directory' | 'consumer' = 'directory'): Route {
  const match = hash.match(/^#\/(resource|source)\/(.+)$/);
  if (match) {
    let id = match[2] ?? '';
    try { id = decodeURIComponent(id); } catch { return { type: experience === 'consumer' ? 'discover' : 'catalog' }; }
    return { type: match[1] as 'resource' | 'source', id };
  }
  if (experience === 'consumer' && hash === '#/library') return { type: 'library' };
  if (experience === 'consumer' && (hash === '#/browse' || hash.startsWith('#/browse?'))) return { type: 'catalog' };
  if (experience === 'consumer' && (!hash || hash === '#/' || hash === '#/discover')) return { type: 'discover' };
  return { type: 'catalog' };
}

function filtersFromConsumerHash(hash: string): Filters {
  const query = hash.split('?')[1] ?? '';
  const params = new URLSearchParams(query);
  return { ...EMPTY_FILTERS, category: params.get('category') ?? '', source: params.get('category') === 'agents' ? params.get('source') ?? '' : '', subtype: params.get('subtype') ?? '', domain: params.get('domain') ?? '', query: params.get('q') ?? '' };
}

function pageFromConsumerHash(hash: string) {
  const value = Number(new URLSearchParams(hash.split('?')[1] ?? '').get('page'));
  return Number.isSafeInteger(value) && value >= 1 ? value : 1;
}

function consumerBrowseHash(filters: Filters, page = 1, previousHash = '') {
  const params = new URLSearchParams(previousHash.startsWith('#/browse?') ? previousHash.split('?')[1] : '');
  for (const key of ['category', 'source', 'subtype', 'domain', 'q', 'page']) params.delete(key);
  if (filters.category) params.set('category', filters.category);
  if (filters.category === 'agents' && filters.source) params.set('source', filters.source);
  if (filters.subtype) params.set('subtype', filters.subtype);
  if (filters.domain) params.set('domain', filters.domain);
  if (filters.query) params.set('q', filters.query);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return `#/browse${query ? `?${query}` : ''}`;
}

function stableRoute(type: 'resource' | 'source', id: string) {
  return `#/${type}/${encodeURIComponent(id)}`;
}


function unique(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b));
}

function human(value: string | null | undefined) {
  if (!value) return '';
  return LABELS[value] ?? value.replaceAll('-', ' ');
}

function linkButtonLabel(operation: string) {
  return ({ add: '添加到宿主', install: '安装', apply: '应用', configure: '配置' } as Record<string, string>)[operation] ?? operation;
}

export function CatalogApp({ catalog, host, accountKey, status = catalog ? 'ready' : 'loading', error, locale, messages = {}, theme = 'system', accent, pageSize = 12, onRetry, experience = 'directory', featuredResourceIds = [], resourceStatistics, githubUrl, browseControls, libraryControls, browsePage, transformBrowseResources, renderResourceSupplement, categoryCounts, renderAgentPortrait }: CatalogAppProps) {
  const [route, setRoute] = useState<Route>(() => typeof window === 'undefined' ? { type: experience === 'consumer' ? 'discover' : 'catalog' } : routeFromHash(window.location.hash, experience));
  const [filters, setFilters] = useState<Filters>(() => experience === 'consumer' && typeof window !== 'undefined' ? filtersFromConsumerHash(window.location.hash) : EMPTY_FILTERS);
  const [page, setPage] = useState(() => experience === 'consumer' && typeof window !== 'undefined' ? pageFromConsumerHash(window.location.hash) : 1);
  const scrollPositions=useRef(new Map<string,number>());
  const previousHash=useRef(typeof window==='undefined'?'':window.location.hash);
  const pendingScroll=useRef(false);
  const [operationError, setOperationError] = useState('');
  const [previewState, setPreviewState] = useState<Record<string, 'loading' | 'error' | 'ready'>>({});
  const [previewText, setPreviewText] = useState<Record<string, string>>({});
  const resolveTheme = () => {
    if (theme !== 'system') return theme;
    const hostTheme = host?.theme.get();
    if (hostTheme && hostTheme !== 'system') return hostTheme;
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };
  const [themeValue, setThemeValue] = useState<'light' | 'dark'>(resolveTheme);
  const [accountState, setAccountState] = useState<'loading' | 'signed-in' | 'signed-out' | 'error'>('loading');
  const [libraryIds, setLibraryIds] = useState<string[]>([]);
  const libraryScope = accountKey === undefined ? host : accountKey;
  const currentLibraryScopeRef = useRef(libraryScope);
  currentLibraryScopeRef.current = libraryScope;
  const [libraryOwner, setLibraryOwner] = useState(libraryScope);
  const [libraryKnown, setLibraryKnown] = useState(false);
  const libraryMatchesAccount = libraryOwner === libraryScope;
  const visibleLibraryIds = libraryMatchesAccount ? libraryIds : [];
  const [libraryRemovableIds, setLibraryRemovableIds] = useState<string[]>([]);
  const [libraryManageableIds, setLibraryManageableIds] = useState<string[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [removingId, setRemovingId] = useState('');
  const [usingId, setUsingId] = useState('');
  useEffect(() => { setUsingId(''); }, [libraryScope]);
  const currentHostRef = useRef(host);
  const consumerRefreshGenerationRef = useRef(0);
  const detailHostGenerationRef = useRef(0);
  if (currentHostRef.current !== host) detailHostGenerationRef.current += 1;
  currentHostRef.current = host;
  useEffect(() => () => { currentHostRef.current = undefined; consumerRefreshGenerationRef.current += 1; }, []);
  const currentRouteRef = useRef(route);
  currentRouteRef.current = route;
  useEffect(() => { setOperationError(''); }, [host, route]);

  const refreshConsumerState = useCallback(async () => {
    if (experience !== 'consumer' || !host || currentHostRef.current !== host) return;
    const generation = ++consumerRefreshGenerationRef.current;
    const isCurrentRequest = () =>
      consumerRefreshGenerationRef.current === generation && currentHostRef.current === host && currentLibraryScopeRef.current === libraryScope;
    setLibraryLoading(true);
    setAccountState('loading');
    if (accountKey === undefined) {
      setLibraryIds([]);
      setLibraryRemovableIds([]);
      setLibraryManageableIds([]);
      setLibraryKnown(false);
    }
    setLibraryError('');
    setRemovingId('');
    try {
      const account = await host.account.status();
      if (!isCurrentRequest()) return;
      setAccountState(account);
      if (account === 'signed-in' && host.library) {
        const saved = await host.library.list();
        if (!isCurrentRequest()) return;
        setLibraryIds([...new Set(saved.map((item) => item.resourceId))]);
        setLibraryOwner(libraryScope);
        setLibraryKnown(true);
        setLibraryRemovableIds(saved.filter((item) => item.removable !== false).map((item) => item.resourceId));
        setLibraryManageableIds(saved.filter((item) => item.manageable !== false).map((item) => item.resourceId));
      } else {
        if (!isCurrentRequest()) return;
        setLibraryIds([]);
        setLibraryKnown(false);
        setLibraryRemovableIds([]);
        setLibraryManageableIds([]);
      }
      if (!isCurrentRequest()) return;
      setLibraryError('');
    } catch (cause) {
      if (!isCurrentRequest()) return;
      setAccountState('error');
      setLibraryError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (isCurrentRequest()) setLibraryLoading(false);
    }
  }, [experience, host, libraryScope, accountKey]);

  useEffect(() => {
    const update = () => {
      if(experience==='consumer'&&previousHash.current!==window.location.hash) {
        scrollPositions.current.set(previousHash.current,window.scrollY);
        previousHash.current=window.location.hash;pendingScroll.current=true;
      }
      const nextRoute = routeFromHash(window.location.hash, experience);
      setRoute(nextRoute);
      if (experience === 'consumer' && nextRoute.type === 'catalog') {
        setFilters(filtersFromConsumerHash(window.location.hash));
        setPage(pageFromConsumerHash(window.location.hash));
      }
    };
    update();
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, [experience]);

  useLayoutEffect(()=>{
    if(pendingScroll.current){pendingScroll.current=false;window.scrollTo(0,scrollPositions.current.get(window.location.hash)??0);}
  },[route]);

  useEffect(() => {
    if (experience !== 'consumer') return;
    if (!host) {
      setAccountState(accountKey ? 'loading' : 'error');
      if (accountKey === undefined || accountKey === null) {
        setLibraryIds([]);
        setLibraryKnown(false);
        setLibraryRemovableIds([]);
        setLibraryManageableIds([]);
      }
      setLibraryLoading(false);
      return;
    }
    setAccountState('loading');
    setLibraryError('');
    setRemovingId('');
    const refresh = () => { void refreshConsumerState(); };
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') refresh(); };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('hashchange', refresh);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      consumerRefreshGenerationRef.current += 1;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('hashchange', refresh);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [experience, host, accountKey, refreshConsumerState]);

  useEffect(() => {
    setThemeValue(resolveTheme());
  }, [theme, host]);

  const browseResources = useMemo(() => catalog ? getBrowseResources(catalog) : [], [catalog]);
  const registeredCount = catalog?.resources.resources.length ?? 0;
  const discoveryCount = browseResources.filter((item) => item.directory_origin === 'discovery').length;
  const categories = catalog?.categories.categories ?? [];
  const dimensions = catalog?.categories.dimensions;
  const sourceRecords = catalog?.sources.sources ?? [];
  const visibleCategories = categories;
  const selectedCategory = categories.find((item) => item.id === filters.category);
  const subtypeOptions = selectedCategory?.subtypes ?? [];
  const domainOptions = dimensions?.domains ?? [];
  const filtered = useMemo(() => {
    const canonical = catalog ? filterBrowseResources(catalog, filters) : [];
    return transformBrowseResources ? transformBrowseResources(canonical) : canonical;
  }, [catalog, filters, transformBrowseResources]);
  const pagedBrowse = experience === 'consumer' ? browsePage : undefined;
  const resultTotal = pagedBrowse?.total ?? filtered.length;
  const effectivePageSize = pagedBrowse?.pageSize ?? pageSize;
  const pageCount = Math.max(1, Math.ceil(resultTotal / Math.max(1, effectivePageSize)));
  const safePage = Math.min(pagedBrowse?.page ?? page, pageCount);
  const pageResources = pagedBrowse?.resources ?? filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const browseResource = route.type === 'resource' && catalog ? getBrowseResource(catalog, route.id) : undefined;
  const resource = route.type === 'resource' && browseResource?.directory_origin === 'catalog' && catalog ? getResource(catalog, browseResource.id) : undefined;
  const source = route.type === 'source' ? sourceRecords.find((item) => item.id === route.id) : undefined;
  const t: Translator = (key, fallback = '') => {
    if (messages[key] !== undefined) return messages[key]!;
    const translated = host?.i18n.translate(key);
    if (translated && translated !== key) return translated;
    return DEFAULT_MESSAGES[key] ?? fallback;
  };

  function hostLink(event: React.MouseEvent<HTMLAnchorElement>, url: string) {
    if (!host) return;
    event.preventDefault();
    host.links.open(url);
  }

  function syncConsumerBrowseHash(nextFilters: Filters) {
    if (experience === 'consumer' && typeof window !== 'undefined') window.location.hash = consumerBrowseHash(nextFilters, 1, window.location.hash);
  }

  function selectPage(nextPage: number) {
    const next = Math.max(1, Math.min(pageCount, nextPage));
    if (pagedBrowse) { pagedBrowse.onPage(next); return; }
    setPage(next);
    if (experience === 'consumer' && typeof window !== 'undefined') window.location.hash = consumerBrowseHash(filters, next, window.location.hash);
  }

  function setFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setPage(1);
    const next = { ...filters, [key]: value };
    setFilters(next);
    if (experience === 'consumer') syncConsumerBrowseHash(next);
  }

  function selectCategory(category: string) {
    setPage(1);
    const next = { ...filters, category, source: '', subtype: '' };
    setFilters(next);
    if (experience === 'consumer') syncConsumerBrowseHash(next);
    if (route.type !== 'catalog') {
      setRoute({ type: 'catalog' });
      if (experience !== 'consumer' && typeof window !== 'undefined') window.location.hash = '#/';
    }
  }

  function showBrowse(query = '') {
    const next = { ...EMPTY_FILTERS, query };
    setFilters(next);
    setPage(1);
    setRoute({ type: 'catalog' });
    if (typeof window !== 'undefined') window.location.hash = experience === 'consumer' ? consumerBrowseHash(next) : '#/';
  }

  function selectDomain(domain: string) {
    const next = { ...filters, domain };
    setFilters(next);
    setPage(1);
    setRoute({ type: 'catalog' });
    if (experience === 'consumer') syncConsumerBrowseHash(next);
  }

  async function runOperation(action: 'add' | 'install' | 'apply' | 'configure', item: Resource) {
    if (!host || item.lifecycle.state === 'withdrawn') return false;
    setOperationError('');
    try {
      await host.operations[action](item);
      if (currentHostRef.current !== host) return false;
      if (experience === 'consumer' && (action === 'add' || action === 'install')) await refreshConsumerState();
      return true;
    }
    catch (cause) {
      const currentRoute = currentRouteRef.current;
      if (currentHostRef.current === host && currentRoute.type === 'resource' && currentRoute.id === item.id) setOperationError(cause instanceof Error ? cause.message : String(cause));
      return false;
    }
  }

  async function loginToHost() {
    const operationHost = host;
    if (!operationHost || currentHostRef.current !== operationHost) return;
    try {
      await operationHost.account.login();
      if (currentHostRef.current !== operationHost) return;
      await refreshConsumerState();
    } catch (cause) {
      if (currentHostRef.current !== operationHost) return;
      setLibraryError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function manageLibraryAsset(resourceId: string) {
    const operationHost = host;
    if (!operationHost?.library?.manage || currentHostRef.current !== operationHost) return;
    setLibraryError('');
    try { await operationHost.library.manage(resourceId); }
    catch (cause) {
      if (currentHostRef.current === operationHost) setLibraryError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function removeFromLibrary(resourceId: string) {
    const operationHost = host;
    if (!operationHost?.library || currentHostRef.current !== operationHost) return;
    setRemovingId(resourceId);
    setLibraryError('');
    try {
      await operationHost.library.remove(resourceId);
      if (currentHostRef.current !== operationHost) return;
      await refreshConsumerState();
    } catch (cause) {
      if (currentHostRef.current !== operationHost) return;
      setLibraryError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (currentHostRef.current === operationHost) setRemovingId('');
    }
  }

  async function useLibraryAsset(item: BrowseResource) {
    const operationHost = host;
    const original = catalog && getResource(catalog,item.id);
    if (!operationHost || !original || usingId || currentHostRef.current !== operationHost) return;
    setUsingId(item.id);
    setLibraryError('');
    try {
      let state = await operationHost.assetStatus(item.id);
      if (currentHostRef.current !== operationHost) return;
      const available = catalog && isAvailableForHost(catalog,item.id,operationHost.hostId);
      if ((state.nativeActions?.includes('install') || available) && !state.installed && !state.builtIn) {
        await operationHost.operations.install(original);
        if (currentHostRef.current !== operationHost) return;
        state = await operationHost.assetStatus(item.id);
      }
      if (currentHostRef.current !== operationHost) return;
      if (state.nativeActions?.includes('apply') || available) await operationHost.operations.apply(original);
      else if (state.nativeActions?.includes('configure') || state.requiresConfiguration) await operationHost.operations.configure(original);
      else window.location.hash = stableRoute('resource',item.id);
      if (currentHostRef.current === operationHost) await refreshConsumerState();
    } catch {
      if (currentHostRef.current === operationHost) setLibraryError(t('consumer.operationError','暂时无法完成操作，请稍后重试。'));
    } finally {
      if (currentLibraryScopeRef.current === libraryScope) setUsingId('');
    }
  }

  async function loadPreview(item: Resource, index: number, preview: Resource['previews'][number]) {
    const key = `${item.id}:${index}`;
    setPreviewState((previous) => ({ ...previous, [key]: 'loading' }));
    try {
      const content = await readPreviewText(preview);
      setPreviewText((previous) => ({ ...previous, [key]: content }));
      setPreviewState((previous) => ({ ...previous, [key]: 'ready' }));
    } catch (cause) {
      setPreviewState((previous) => ({ ...previous, [key]: 'error' }));
      setOperationError(`预览读取失败：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  const rootStyle = { '--catalog-accent': accent ?? 'var(--pas-accent-default)' } as React.CSSProperties;
  const consumer = experience === 'consumer';
  const brand = <a className="pas-brand" href="#/" aria-label={t(consumer ? 'consumer.brand' : 'brand', consumer ? 'ThusDesign 创作资源' : 'Agent 资源目录')}>
          <span className="pas-brand-mark" aria-hidden="true">{consumer ? 't' : 'A'}</span><span>{t(consumer ? 'consumer.brand' : 'brand', consumer ? 'ThusDesign 创作资源' : 'Agent 资源目录')}</span>
        </a>;
  const themeControl = <div className="pas-top-actions">
            <label className="pas-theme-label" htmlFor="theme-select">{t('theme.label', '界面主题')}</label>
            <select id="theme-select" value={themeValue} onChange={(event) => {
              const next = event.target.value as 'light' | 'dark'; setThemeValue(next); host?.theme.set(next);
            }}><option value="light">{t('theme.light', '浅色')}</option><option value="dark">{t('theme.dark', '深色')}</option></select>
          </div>;
  return <TextContext.Provider value={t}><AgentDisplayContext.Provider value={{locale:locale ?? host?.i18n.locale,renderAgentPortrait}}><div className="pas-app" data-theme={themeValue} data-experience={experience} data-locale={locale ?? host?.i18n.locale} style={rootStyle}>
    <a className="pas-skip-link" href="#main-content">{t('skip.main', '跳到主要内容')}</a>
    <div className="pas-layout">
      {consumer ? <header className="pas-consumer-header">
        {brand}
        <ConsumerNavigation catalog={catalog} route={route} category={filters.category} libraryCount={libraryMatchesAccount && libraryKnown ? visibleLibraryIds.length : undefined} githubUrl={githubUrl} onLinkClick={hostLink} onLogin={loginToHost} onCategory={selectCategory} accountState={accountState} />
        {themeControl}
      </header> : <aside className="pas-sidebar">
        {brand}
        <nav aria-label={t('categories.title', '资源类别')} className="pas-category-nav">
          <p className="pas-eyebrow">{t('categories.title', '资源类别')}</p>
          <button type="button" data-category="" aria-pressed={!filters.category} onClick={() => selectCategory('')}>{t('category.all', '全部资源')} <span>{browseResources.length}</span></button>
          {visibleCategories.map((category) => <button key={category.id} type="button" data-category={category.id} aria-pressed={filters.category === category.id} onClick={() => selectCategory(category.id)}>
            {t(`category.${category.id}`, category.label)}<span>{browseResources.filter((item) => item.classification.category === category.id).length}</span>
          </button>)}
        </nav>
        <div className="pas-sidebar-foot"><span className="pas-status-dot" />{t('catalog.traceable', '来源和状态可追溯')}</div>
      </aside>}

      <main id="main-content" className="pas-main">
        {!consumer && <header className="pas-topbar">
          <div><p className="pas-eyebrow">{consumer ? t('consumer.eyebrow', 'THUSDESIGN / DISCOVER') : t('catalog.eyebrow', 'PUBLIC RESOURCE CATALOG')}</p><h1>{consumer ? t(route.type === 'discover' ? 'consumer.title' : route.type === 'library' ? 'consumer.library' : 'consumer.browse', route.type === 'discover' ? '发现好资源，开始下一次创作。' : route.type === 'library' ? '我的资产' : '全部资源') : t('page.title', 'Agent 创作资源')}</h1></div>
          {themeControl}
        </header>}

        {status === 'loading' && (consumer ? <AssetSkeleton detail={route.type==='resource'} /> : <div className="pas-state" role="status">{t('state.loading', '正在加载资源目录…')}</div>)}
        {status === 'error' && <div className="pas-state pas-state-error" role="alert">{consumer ? t('consumer.operationError','暂时无法完成操作，请稍后重试。') : t('state.error', `目录加载失败：${error ?? '请稍后重试'}`).replace('{error}', error ?? '请稍后重试')}{onRetry && <button type="button" onClick={onRetry}>{t('state.retry', '重试')}</button>}</div>}
        {status === 'ready' && !catalog && <div className="pas-state pas-state-error" role="alert">{t('state.unavailable', '资源目录不可用')}</div>}

        {!consumer && status === 'ready' && catalog && route.type === 'source' && <SourceDetail source={source} catalog={catalog} />}
        {consumer && status === 'ready' && catalog && route.type === 'discover' && <ConsumerHome catalog={catalog} resources={browseResources} featuredResourceIds={featuredResourceIds} resourceStatistics={resourceStatistics} locale={locale ?? host?.i18n.locale} onLinkClick={hostLink} onBrowse={showBrowse} onCategory={selectCategory} onDomain={selectDomain} categoryCounts={categoryCounts} />}
        {consumer && status === 'ready' && catalog && route.type === 'library' && <ConsumerLibrary resources={browseResources} ids={visibleLibraryIds} removableIds={libraryMatchesAccount ? libraryRemovableIds : []} manageableIds={libraryMatchesAccount ? libraryManageableIds : []} onManage={host?.library?.manage ? manageLibraryAsset : undefined} statistics={resourceStatistics} locale={locale ?? host?.i18n.locale} loading={libraryLoading} accountState={accountState} error={libraryError} removingId={removingId} hasLibrary={Boolean(host?.library)} onLogin={loginToHost} onRemove={removeFromLibrary} usingId={usingId} onUse={useLibraryAsset} controls={libraryControls} />}
        {status === 'ready' && catalog && route.type === 'resource' && <>
          {resource && browseResource ? <ResourceDetail consumer={consumer} key={`${resource.id}:${detailHostGenerationRef.current}`} resource={resource} discoveryAliases={browseResource.discovery_aliases ?? []} sourceRecords={sourceRecords} host={host} availableForHost={Boolean(host && isAvailableForHost(catalog, resource.id, host.hostId))} catalog={catalog} operationError={operationError} onOperation={runOperation} onLoadPreview={loadPreview} previewState={previewState} previewText={previewText} onHostLink={hostLink} renderResourceSupplement={renderResourceSupplement} reviewCount={resourceStatistics?.[resource.id]?.reviewCount} />
            : browseResource?.directory_origin === 'discovery' ? consumer ? <ConsumerDiscoveryDetail resource={browseResource} /> : <DiscoveryDetail resource={browseResource} sourceRecords={sourceRecords} onHostLink={hostLink} />
            : <div className="pas-state" role="status">{t('detail.notFound', '找不到这个资源。')}<a href="#/">{t('detail.back', '返回目录')}</a></div>}
        </>}

        {status === 'ready' && catalog && route.type === 'catalog' && <>
          {consumer ? <div className="pas-consumer-browse-heading" data-consumer-browse><p className="pas-eyebrow">{t('consumer.browseEyebrow', '资源目录')}</p><h2>{t('consumer.browseTitle', '找到适合你的下一步')}</h2></div> : <>
          <section className="pas-intro">
            <p>{t('catalog.intro', '从公开来源发现的模板、设计系统、Skills、提示词和插件，按真实来源与验证状态浏览。')}</p>
            <div className="pas-catalog-meta"><span>{t('browse.count', '{count} 个目录条目').replace('{count}', String(browseResources.length))}</span><span>{t('browse.breakdown', '{registered} 个已登记资源 · {discovery} 条发现线索').replace('{registered}', String(registeredCount)).replace('{discovery}', String(discoveryCount))}</span><span>{t('catalog.version', `目录版本 ${catalog.resources.meta.catalog_version}`).replace('{version}', catalog.resources.meta.catalog_version)}</span><span>{t('catalog.updated', `更新于 ${catalog.resources.meta.updated}`).replace('{date}', catalog.resources.meta.updated)}</span></div>
          </section>
          </>}
          <section className="pas-controls" aria-label="目录筛选">
            <label className="pas-search"><span className="pas-search-icon" aria-hidden="true">⌕</span><span className="pas-visually-hidden">{t('search.label', '搜索资源')}</span>
              <input type="search" aria-label={t('search.label', '搜索资源')} placeholder={t('search.placeholder', '搜索名称、用途或简介…')} value={filters.query} onInput={(event) => setFilter('query', event.currentTarget.value)} />
            </label>
            <div className="pas-filter-grid">
              {consumer && filters.category === 'agents' ? <FilterSelect label={t('filter.source','来源')} name="source" value={filters.source} options={sourceRecords.filter(item => item.agent_source).map(item => [item.id, item.id === 'community' ? t('agent.community','社区') : item.name])} onChange={value=>setFilter('source',value)} /> : <FilterSelect label={t('filter.subtype', '子类型')} name="subtype" value={filters.subtype} options={subtypeOptions.map((item) => [item.id, item.label])} onChange={(value) => setFilter('subtype', value)} />}
              <FilterSelect label={t('filter.domain', '领域')} name="domain" value={filters.domain} options={domainOptions.map((item) => [item.id, item.label])} onChange={(value) => setFilter('domain', value)} />
              {!consumer && <>
                <FilterSelect label={t('filter.source', '来源')} name="source" value={filters.source} options={unique([...browseResources.map((item) => item.provenance.content_source), ...browseResources.map((item) => item.discovery?.channel_source), ...browseResources.flatMap((item) => item.discovery_aliases?.map((entry) => entry.channel_source) ?? [])]).map((id) => [id, sourceRecords.find((item) => item.id === id)?.name ?? id])} onChange={(value) => setFilter('source', value)} />
                <FilterSelect label={t('filter.verification', '验证')} name="verification" value={filters.verification} options={unique(browseResources.map((item) => item.verification.level)).map((id) => [id, t(`verification.${id}`, human(id))])} onChange={(value) => setFilter('verification', value)} />
                <FilterSelect label={t('filter.lifecycle', '生命周期')} name="lifecycle" value={filters.lifecycle} options={unique(browseResources.map((item) => item.lifecycle.state)).map((id) => [id, t(`lifecycle.${id}`, human(id))])} onChange={(value) => setFilter('lifecycle', value)} />
                <FilterSelect label={t('filter.origin', '收录状态')} name="origin" value={filters.origin} options={[["catalog", t('catalog.origin', '正式资源')], ["discovery", t('discovery.origin', '发现线索')]]} onChange={(value) => setFilter('origin', value)} />
              </>}
            </div>
          </section>
          {consumer && browseControls}
          <div className="pas-result-heading"><div><h2>{filters.category ? t(`category.${filters.category}`, categories.find((item) => item.id === filters.category)?.label ?? filters.category) : t('result.all', '全部资源')}</h2><span>{t('result.count', '{count} 项结果').replace('{count}', String(resultTotal))}</span>{!consumer && selectedCategory?.definition && <p className="pas-category-definition"><b>{t('category.definition', '分类定义')}</b> {selectedCategory.definition}</p>}</div>
            {Object.values(filters).some(Boolean) && <button className="pas-text-button" type="button" onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); if (consumer) syncConsumerBrowseHash(EMPTY_FILTERS); }}>{t('filter.clear', '清除筛选')}</button>}
          </div>
          {pagedBrowse?.loading ? <div data-browse-loading><AssetSkeleton /></div> : pagedBrowse?.error ? <div className="pas-state pas-state-error" role="alert">{pagedBrowse.error}</div> : resultTotal === 0 ? <div className="pas-state">{t('result.empty', '没有符合条件的资源。')}<button type="button" onClick={() => setFilters(EMPTY_FILTERS)}>{t('filter.clear', '清除筛选')}</button></div> : <>
              {consumer ? <ConsumerResourceFeed resources={pageResources} categories={categories} statistics={resourceStatistics} locale={locale ?? host?.i18n.locale} onLinkClick={hostLink} /> : <div className="pas-resource-grid">
              {pageResources.map((item) => <ResourceCard key={item.id} resource={item} categories={categories} onLinkClick={hostLink} />)}
            </div>}
            {pageCount > 1 && <nav className="pas-pagination" aria-label="资源分页">
              <button type="button" disabled={safePage <= 1} onClick={() => selectPage(safePage - 1)}>{t('page.previous', '上一页')}</button>
              <span>{t('page.current', `第 ${safePage} / ${pageCount} 页`).replace('{page}', String(safePage)).replace('{count}', String(pageCount))}</span>
              <button type="button" disabled={safePage >= pageCount} onClick={() => selectPage(safePage + 1)}>{t('page.next', '下一页')}</button>
            </nav>}
          </>}
        </>}
      </main>
    </div>
  </div></AgentDisplayContext.Provider></TextContext.Provider>;
}

function FilterSelect({ label, name, value, options, onChange }: { label: string; name: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  const t = useText();
  return <label className="pas-filter"><span>{label}</span><select name={name} value={value} onChange={(event) => onChange(event.target.value)}><option value="">{t('filter.all', '全部')}</option>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>;
}

function ConsumerNavigation({ catalog, route, category, libraryCount, githubUrl, onLinkClick, onLogin, onCategory, accountState }: {
  catalog?: Catalog; route: Route; category: string; libraryCount?: number; githubUrl?: string;
  onLinkClick: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void;
  onLogin: () => void; onCategory: (category: string) => void; accountState: 'loading' | 'signed-in' | 'signed-out' | 'error';
}) {
  const t = useText();
  const categories = catalog?.categories.categories ?? [];
  return <nav aria-label={t('consumer.navigation', '资源商店导航')} className="pas-consumer-nav">
    <div className="pas-consumer-nav-links">
      <a href="#/" aria-current={route.type === 'discover' ? 'page' : undefined}>{t('consumer.discover', '发现')}</a>
      <a href="#/browse" aria-current={route.type === 'catalog' && !category ? 'page' : undefined}>{t('consumer.all', '全部资源')}</a>
      {categories.map((item) => <button key={item.id} type="button" aria-pressed={route.type === 'catalog' && category === item.id} onClick={() => onCategory(item.id)}>{t(`category.${item.id}`, item.label)}</button>)}
      <a href="#/library" aria-current={route.type === 'library' ? 'page' : undefined}>{t('consumer.library', '我的资产')}<span>{libraryCount ?? '—'}</span></a>
      {githubUrl && safeExternalUrl(githubUrl) && <a href={githubUrl} target="_blank" rel="noreferrer" onClick={(event) => onLinkClick(event, githubUrl)}>{t('consumer.github', 'GitHub 开源')}</a>}
    </div>
    {accountState === 'signed-in' ? <span className="pas-account-state" role="status">{t('consumer.signedIn', '已登录')}</span> : accountState === 'signed-out' ? <button type="button" data-action="consumer-login" onClick={onLogin}>{t('consumer.login', '登录')}</button> : <span className="pas-account-state" role="status">{accountState === 'loading' ? t('consumer.libraryLoading', '正在读取你的资产…') : t('consumer.accountError', '暂时无法读取账号状态。')}</span>}
  </nav>;
}

function ConsumerHome({ catalog, resources, featuredResourceIds, resourceStatistics, locale, onLinkClick, onBrowse, onCategory, onDomain, categoryCounts }: {
  catalog: Catalog; resources: BrowseResource[]; featuredResourceIds: string[]; resourceStatistics?: CatalogAppProps['resourceStatistics']; locale?: string; categoryCounts?: CatalogAppProps['categoryCounts'];
  onLinkClick: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void;
  onBrowse: (query?: string) => void; onCategory: (category: string) => void; onDomain: (domain: string) => void;
}) {
  const t = useText();
  const [query, setQuery] = useState('');
  const categories = catalog.categories.categories;
  const featured = featuredResourceIds.map((id) => resources.find((resource) => resource.id === id && resource.directory_origin === 'catalog')).filter((resource): resource is BrowseResource => Boolean(resource));
  const mixedResources = resources.filter((resource) => resource.directory_origin === 'catalog').slice(0, 12);
  return <div className="pas-consumer-home" data-consumer-home>
    <section className="pas-discover-hero">
      <div className="pas-discover-copy"><p className="pas-eyebrow">{t('consumer.homeEyebrow', 'THUSDESIGN / DISCOVER')}</p><h1>{t('consumer.hero', '找到好方法，让灵感往前一步。')}</h1><p>{t('consumer.heroDescription', '把喜欢的模板、风格和工具，添加到你的 ThusDesign 账号。')}</p></div>
      <form className="pas-home-search" role="search" onSubmit={(event) => { event.preventDefault(); onBrowse(query.trim()); }}>
        <label htmlFor="consumer-search">{t('consumer.searchTitle', '你想找些什么？')}</label>
        <div className="pas-search"><span className="pas-search-icon" aria-hidden="true">⌕</span><input id="consumer-search" type="search" aria-label={t('search.label', '搜索资源')} placeholder={t('consumer.searchPlaceholder', '搜索模板、提示词、Skill 或工具')} value={query} onChange={(event) => setQuery(event.currentTarget.value)} /><button type="submit" aria-label={t('consumer.searchAction', '搜索资源')}>→</button></div>
        <button className="pas-text-button" type="button" onClick={() => onBrowse()}>{t('consumer.browseAll', '浏览全部资源')} ↗</button>
      </form>
    </section>
    <section className="pas-consumer-categories" aria-label={t('consumer.categories', '按资源类别探索')}>
      {categories.map((category) => <button key={category.id} type="button" data-category={category.id} onClick={() => onCategory(category.id)}><span className={`pas-type-mark pas-type-${category.id}`} aria-hidden="true">{category.label.slice(0, 1)}</span><b>{t(`category.${category.id}`, category.label)}</b><small>{categoryCounts?.[category.id] ?? resources.filter((resource) => resource.classification.category === category.id).length}</small></button>)}
    </section>
    {featured.length > 0 && <FeaturedCarousel resources={featured} statistics={resourceStatistics} locale={locale} onLinkClick={onLinkClick} />}
    <section className="pas-domain-explore" aria-label={t('consumer.domains', '按创作方向探索')}><div><p className="pas-eyebrow">{t('consumer.exploreEyebrow', 'EXPLORE BY FIELD')}</p><h2>{t('consumer.exploreTitle', '按你的创作方向探索')}</h2></div><div className="pas-domain-chips">{catalog.categories.dimensions.domains.map((domain) => <button type="button" key={domain.id} onClick={() => onDomain(domain.id)}>{t('domain.'+domain.id,domain.label)}</button>)}</div></section>
    <section className="pas-consumer-mix"><div className="pas-section-title"><div><p className="pas-eyebrow">{t('consumer.mixEyebrow', 'A PLACE TO BEGIN')}</p><h2>{t('consumer.mixTitle', '发现更多创作资源')}</h2></div><button type="button" className="pas-text-button" onClick={() => onBrowse()}>{t('consumer.browseAll', '浏览全部资源')} →</button></div><ConsumerResourceFeed resources={mixedResources} categories={categories} statistics={resourceStatistics} locale={locale} onLinkClick={onLinkClick} /></section>
  </div>;
}

function ResourceStatisticsRow({ statistics, resourceId, locale }: { statistics?: CatalogAppProps['resourceStatistics']; resourceId: string; locale?: string }) {
  const t = useText();
  const item = statistics?.[resourceId];
  if (!item || ![item.rating,item.installs,item.reviewCount].some(value=>(value ?? 0)>0)) return null;
  const number = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  return <p className="pas-resource-statistics" aria-label={t('consumer.resourceStatistics', '资源统计')}>
    {item.rating !== undefined && item.rating > 0 && <span aria-label={t('consumer.rating', '用户评分')}>★ {number(item.rating)}</span>}
    {item.installs !== undefined && item.installs > 0 && <span aria-label={t('consumer.installs', '安装数')}>↓ {number(item.installs)}</span>}
    {item.reviewCount !== undefined && item.reviewCount > 0 && <span aria-label={t('consumer.reviewCount', '评价数')}>{number(item.reviewCount)} {t('consumer.reviews', '条评价')}</span>}
  </p>;
}

function featuredGlow(resource: BrowseResource) {
  const identity = `${resource.id} ${resource.title}`.toLocaleLowerCase();
  if (identity.includes('remotion')) return 'pas-glow-motion';
  if (identity.includes('browser')) return 'pas-glow-browser';
  if (resource.classification.category === 'templates') return 'pas-glow-templates';
  if (resource.classification.category === 'prompts') return 'pas-glow-prompts';
  if (resource.classification.category === 'plugins') return 'pas-glow-plugins';
  return 'pas-glow-system';
}

function FeaturedCarousel({ resources, statistics, locale, onLinkClick }: { resources: BrowseResource[]; statistics?: CatalogAppProps['resourceStatistics']; locale?: string; onLinkClick: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void }) {
  const t = useText();
  const viewport = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(1);
  const [page, setPage] = useState(0);
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const update = () => setVisibleCount(Math.max(1, Math.min(resources.length, Math.floor((element.clientWidth + 18) / 358))));
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [resources.length]);
  const pages: BrowseResource[][] = [];
  for (let index = 0; index < resources.length; index += visibleCount) pages.push(resources.slice(index, index + visibleCount));
  const safePage = Math.min(page, pages.length - 1);
  return <section className="pas-featured-section" data-featured-carousel aria-label={t('consumer.featured', '精选能力')} aria-roledescription={t('consumer.carousel', '轮播')}>
    <div className="pas-section-title"><div><p className="pas-eyebrow">{t('consumer.featuredEyebrow', 'EDITOR’S PICKS')}</p><h2>{t('consumer.featured', '精选能力')}</h2><p>{t('consumer.featuredDescription', '看见灵感，也找到把它做出来的方法。')}</p></div>{pages.length > 1 && <div className="pas-feature-controls"><button type="button" aria-label={t('page.previous', '上一项精选能力')} disabled={safePage === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>←</button><button type="button" aria-label={t('page.next', '下一项精选能力')} disabled={safePage >= pages.length - 1} onClick={() => setPage((value) => Math.min(pages.length - 1, value + 1))}>→</button></div>}</div>
    <div className="pas-feature-viewport" ref={viewport}>{pages[safePage]?.map((resource) => {
      const preview = cardPreview(resource);
      return <article className={`pas-feature-card ${featuredGlow(resource)}`} data-feature-card data-feature-index={resources.indexOf(resource)} aria-roledescription={t('consumer.slide', '幻灯片')} aria-label={`${resources.indexOf(resource) + 1} / ${resources.length}: ${consumerTitle(resource,t)}`} key={resource.id}>
        <div><p className="pas-eyebrow">{t('category.'+resource.classification.category, '')}</p><h3><a href={stableRoute('resource', resource.id)}>{consumerTitle(resource,t)}</a></h3><p>{consumerSummary(resource,t)}</p><ResourceStatisticsRow statistics={statistics} resourceId={resource.id} locale={locale} /><a className="pas-feature-link" href={stableRoute('resource', resource.id)}>{t('consumer.featureOpen', '了解这个资源')} →</a></div>
        {preview ? <ConsumerCardPreview resource={resource} href={stableRoute('resource',resource.id)} className="pas-feature-image" /> : <FeaturedArtwork kind={featuredGlow(resource)==='pas-glow-motion'?'motion':resource.classification.category==='plugins'?'browser':resource.classification.category==='design-systems'?'system':'template'} />}
      </article>;
    })}</div>
    {pages.length > 1 && <p className="pas-feature-position" aria-live="polite">{safePage + 1} / {pages.length}</p>}
  </section>;
}

function ConsumerResourceFeed({ resources, categories, statistics, locale, onLinkClick }: { resources: BrowseResource[]; categories: Catalog['categories']['categories']; statistics?: CatalogAppProps['resourceStatistics']; locale?: string; onLinkClick: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void }) {
  const t = useText();
  return <div className="pas-consumer-feed">{resources.map((resource) => {
    if (resource.agent) return <AgentCard key={resource.id} resource={resource} href={stableRoute('resource',resource.id)} />;
    const preview = cardPreview(resource);
    const category = categories.find((item) => item.id === resource.classification.category);
    return <article className="pas-consumer-card" data-resource-card data-resource-id={resource.id} data-category={resource.classification.category} key={resource.id}>
      {preview && <ConsumerCardPreview resource={resource} href={stableRoute('resource',resource.id)} className="pas-consumer-card-image" />}
      <div className="pas-consumer-card-copy"><p className="pas-eyebrow">{t(`category.${resource.classification.category}`, category?.label ?? resource.classification.category)}{resource.classification.subtype ? ' · '+t('subtype.'+resource.classification.subtype,category?.subtypes.find(subtype=>subtype.id===resource.classification.subtype)?.label ?? '') : ''}</p><h3><a href={stableRoute('resource', resource.id)}>{consumerTitle(resource,t)}</a></h3><p>{consumerSummary(resource,t)}</p><ResourceStatisticsRow statistics={statistics} resourceId={resource.id} locale={locale} /><a className="pas-card-open" href={stableRoute('resource', resource.id)}>{t('consumer.openResource', '查看资源')} →</a></div>
    </article>;
  })}</div>;
}

function ConsumerLibrary({ resources, ids, removableIds, manageableIds, onManage, statistics, locale, loading, accountState, error, removingId, usingId, onUse, controls, hasLibrary, onLogin, onRemove }: {
  resources: BrowseResource[]; ids: string[]; removableIds: string[]; manageableIds: string[]; onManage?: (resourceId: string) => void; statistics?: CatalogAppProps['resourceStatistics']; locale?: string; loading: boolean; accountState: 'loading' | 'signed-in' | 'signed-out' | 'error'; error: string; removingId: string; hasLibrary: boolean;
  onLogin: () => void; onRemove: (resourceId: string) => void; usingId: string; onUse: (resource: BrowseResource) => void; controls?: React.ReactNode;
}) {
  const t = useText();
  const byId = new Map(resources.filter((resource) => resource.directory_origin === 'catalog').map((resource) => [resource.id, resource]));
  const missing = ids.filter((id) => !byId.has(id));
  if (accountState === 'signed-out') return <section className="pas-consumer-library" data-consumer-library><div className="pas-state"><h2>{t('consumer.librarySignInTitle', '登录后查看我的资产')}</h2><p>{t('consumer.librarySignInDescription', '使用 ThusDesign 账号保存和管理你的资源。')}</p><button type="button" data-action="consumer-login" onClick={onLogin}>{t('consumer.login', '登录')}</button></div></section>;
  if (accountState === 'error') return <section className="pas-consumer-library" data-consumer-library><div className="pas-state pas-state-error" role="alert">{error || t('consumer.accountError', '暂时无法读取账号状态。')}</div></section>;
  if ((accountState === 'loading' || loading) && ids.length === 0) return <section className="pas-consumer-library" data-consumer-library><AssetSkeleton /></section>;
  if (!hasLibrary) return <section className="pas-consumer-library" data-consumer-library><div className="pas-state">{t('consumer.libraryUnavailable', '当前宿主尚未接入个人资产。')}</div></section>;
  return <section className="pas-consumer-library" data-consumer-library>
    <div className="pas-library-heading"><p className="pas-eyebrow">{t('consumer.libraryEyebrow', 'YOUR COLLECTION')}</p><h2>{t('consumer.library', '我的资产')}</h2><p>{t('consumer.libraryDescription', '已收藏、安装或保存的创作资源。')}</p>{controls}</div>
    {error && <p className="pas-inline-error" role="alert">{error}</p>}
    {ids.length === 0 ? <div className="pas-state">{t('consumer.libraryEmpty', '还没有添加资源。')} <a href="#/browse">{t('consumer.browseAll', '浏览全部资源')}</a></div> : <>
      <div className="pas-consumer-feed">{ids.filter((id) => byId.has(id)).map((id) => {
        const item = byId.get(id)!;
        const preview = cardPreview(item);
        return <article className="pas-consumer-card pas-library-card" data-library-resource={id} key={id}>
          {preview && <ConsumerCardPreview resource={item} href={stableRoute('resource',id)} className="pas-consumer-card-image" />}
          <div className="pas-consumer-card-copy"><p className="pas-eyebrow">{t('category.'+item.classification.category,'')}</p><h3><a href={stableRoute('resource', id)}>{consumerTitle(item,t)}</a></h3><p>{consumerSummary(item,t)}</p><ResourceStatisticsRow statistics={statistics} resourceId={id} locale={locale} /><div className="pas-library-actions"><button type="button" data-use-resource={id} disabled={Boolean(usingId)} onClick={() => onUse(item)}>{t('consumer.continueUse', '继续使用')} →</button>{manageableIds.includes(id) && onManage && <button type="button" data-manage-resource={id} onClick={() => onManage(id)}>{t('consumer.manage', '管理')}</button>}{removableIds.includes(id) && <button type="button" data-remove-resource={id} disabled={removingId === id} onClick={() => onRemove(id)}>{t('consumer.remove', '移除')}</button>}</div></div>
        </article>;
      })}</div>
      {missing.map((id) => <article className="pas-library-missing" data-library-resource={id} key={id}><div><h3>{t('consumer.savedResource','已保存资源')}</h3><p>{t('consumer.removeMissingDescription', '这项资源目前无法展示，仍可在这里管理。')}</p></div>{manageableIds.includes(id) && onManage && <button type="button" data-manage-resource={id} onClick={() => onManage(id)}>{t('consumer.manage', '管理')}</button>}{removableIds.includes(id) && <button type="button" data-remove-resource={id} disabled={removingId === id} onClick={() => onRemove(id)}>{t('consumer.remove', '移除')}</button>}</article>)}
    </>}
  </section>;
}

function isImagePreview(preview: Resource['previews'][number]) {
  return ['image', 'carousel', 'screenshot'].includes(preview.kind.toLowerCase()) || /\.(png|jpe?g|webp|gif)(?:\?|$)/i.test(preview.url);
}

function ProfileFileList({ files, onHostLink }: { files: ProfileFile[]; onHostLink: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void }) {
  const t = useText();
  return <ul className="pas-profile-files">{files.map((file) => <li key={`${file.role}:${file.path}:${file.url}`}>
    <span>{t(`fileRole.${file.role}`, human(file.role))}</span><code>{file.path}</code>
    {safeExternalUrl(file.url) ? <a href={file.url} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, file.url)}>{t('source.openFile', '查看文件 ↗')}</a> : <span>{t('source.invalidLink', '无法打开此来源地址')}</span>}
  </li>)}</ul>;
}

function TemplateProfile({ profile, onHostLink }: { profile?: TemplateProfile; onHostLink: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void }) {
  const t = useText();
  if (!profile) return <MetaSection title={t('template.framework', '内容与代码框架')}><p>{t('template.pending', '文件角色待补充')}</p></MetaSection>;
  const frameworkFiles = profile.files.filter((file) => file.role !== 'example');
  const examples = profile.files.filter((file) => file.role === 'example');
  const statusKey = `template.${profile.style.upstream_status}`;
  const statusLabel = t(statusKey, profile.style.upstream_status === 'mixed' ? '上游框架与风格待拆分' : profile.style.upstream_status === 'independent' ? '上游框架与风格已独立' : '上游框架与风格关系未知');
  return <section className="pas-profile-section" data-template-profile>
    <MetaSection title={t('template.framework', '内容与代码框架')}>
      {frameworkFiles.length ? <ProfileFileList files={frameworkFiles} onHostLink={onHostLink} /> : <p>{t('template.pending', '文件角色待补充')}</p>}
      <p><b>{t('template.policy', '风格策略')}</b> {t(`template.policy.${profile.style.policy}`, human(profile.style.policy))}</p>
      <p><b>{statusLabel}</b></p>
      {profile.style.note && <p><b>{t('template.note', '来源说明')}</b> {profile.style.note}</p>}
    </MetaSection>
    {examples.length > 0 && <MetaSection title={t('template.examples', '参考示例（样式不属于模板）')}><ProfileFileList files={examples} onHostLink={onHostLink} /></MetaSection>}
  </section>;
}

function DesignSystemProfile({ profile, onHostLink }: { profile?: DesignSystemProfile; onHostLink: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void }) {
  const t = useText();
  const coreRoles = ['manifest', 'rules', 'tokens-css'];
  const files = profile?.files ?? [];
  const missing = coreRoles.filter((role) => !files.some((file) => file.role === role));
  return <MetaSection title={t('designSystem.files', '设计系统文件')}>
    {files.length ? <ProfileFileList files={files} onHostLink={onHostLink} /> : <p>{t('template.pending', '文件角色待补充')}</p>}
    {missing.length > 0 && <p className="pas-profile-missing">{t('designSystem.missing', '缺少核心文件角色：{roles}').replace('{roles}', missing.map((role) => t(`designSystem.role.${role}`, role)).join('、'))}</p>}
  </MetaSection>;
}

function ImageCarousel({ resource, previews, onHostLink }: { resource: Resource; previews: Resource['previews']; onHostLink: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void }) {
  const [index, setIndex] = useState(0);
  const [mediaError, setMediaError] = useState(false);
  const current = previews[index]!;
  const url = externalRawUrl(current.url);
  const t = useText();
  return <section className="pas-gallery" aria-label={t('preview.gallery', `${resource.title} 图片轮播`).replace('{title}', resource.title)}>
    <div className="pas-gallery-stage">
      <button type="button" aria-label={t('preview.previous', '上一张')} onClick={() => { setIndex((value) => (value + previews.length - 1) % previews.length); setMediaError(false); }}>‹</button>
      {mediaError || !safeExternalUrl(url) ? <p className="pas-inline-error" role="alert">{t('preview.mediaFailed', '媒体加载失败，请打开原始来源。')}</p> : <a href={url} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, url)}><img src={url} alt={t('preview.image', `${resource.title} 图片 ${index + 1}`).replace('{title}', resource.title).replace('{number}', String(index + 1))} onError={() => setMediaError(true)} /></a>}
      <button type="button" aria-label={t('preview.next', '下一张')} onClick={() => { setIndex((value) => (value + 1) % previews.length); setMediaError(false); }}>›</button>
    </div>
    <p role="status">{t('preview.imageCount', '{number} / {count}').replace('{number}', String(index + 1)).replace('{count}', String(previews.length))} · {current.status === 'verified' ? t('source.verified', '已核实') : t('source.reference', '来源引用')}</p>
    <a href={url} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, url)}>{t('preview.openSource', '查看原始来源 ↗')}</a>
  </section>;
}

function ResourceCard({ resource, categories, onLinkClick }: { resource: BrowseResource; categories: Catalog['categories']['categories']; onLinkClick: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void }) {
  const t = useText();
  const preview = resource.previews.find((item) => isImagePreview(item) && safeExternalUrl(item.url));
  return <article className="pas-card" data-resource-card data-resource-id={resource.id} data-category={resource.classification.category}>
    <div className="pas-card-top">{preview ? <a className="pas-card-image" href={externalRawUrl(preview.url)} target="_blank" rel="noreferrer" onClick={(event) => onLinkClick(event, preview.url)} aria-label={`打开 ${resource.title} 预览`}><img src={externalRawUrl(preview.url)} alt="" loading="lazy" /></a> : <span className={`pas-type-mark pas-type-${resource.classification.category}`} aria-hidden="true">{resource.classification.category.slice(0, 1).toUpperCase()}</span>}
      <div className="pas-card-tags"><span className="pas-pill">{t(`category.${resource.classification.category}`, categories.find((item) => item.id === resource.classification.category)?.label ?? human(resource.classification.category))}</span><span className="pas-pill pas-muted-pill">{t(`lifecycle.${resource.lifecycle.state}`, human(resource.lifecycle.state))}</span></div>
    </div>
    <h3><a href={stableRoute('resource', resource.id)}>{resource.title}</a></h3>
    <p className="pas-card-summary">{resource.summary}</p>
    {resource.directory_origin === 'discovery' && <p className="pas-card-kind">{t(`discovery.kind.${resource.discovery!.content_kind}`, resource.discovery!.content_kind)}</p>}
    {resource.discovery_aliases && <p className="pas-card-kind">{t('discovery.aliasCount', '{count} 条历史目录记录关联到此资源').replace('{count}', String(resource.discovery_aliases.length))}</p>}
    <div className="pas-card-meta"><span>{resource.discovery ? t('discovery.origin', '发现线索') : resource.provenance.content_source}</span><span>{t(`verification.${resource.verification.level}`, human(resource.verification.level))}</span></div>
  </article>;
}

function DiscoveryDetail({ resource, sourceRecords, onHostLink }: { resource: BrowseResource; sourceRecords: Catalog['sources']['sources']; onHostLink: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void }) {
  const t = useText();
  const entry = resource.discovery!;
  const source = entry.channel_source ? sourceRecords.find((item) => item.id === entry.channel_source) : undefined;
  const sourceUrl = entry.source_url && safeExternalUrl(entry.source_url) ? entry.source_url : undefined;
  const legacyRows: [string, string | number | null][] = [
    ['legacy.category', entry.legacy.category], ['legacy.subcat', entry.legacy.subcat], ['legacy.platform', entry.legacy.platform], ['legacy.source_label', entry.legacy.source_label],
    ['legacy.stars', entry.legacy.stars], ['legacy.installs', entry.legacy.installs], ['legacy.last_verified', entry.legacy.last_verified], ['legacy.vmethod', entry.legacy.vmethod],
  ];
  return <article data-discovery-detail className="pas-detail">
    <a className="pas-back-link" href="#/">{t('detail.back', '← 返回资源目录')}</a>
    <header className="pas-detail-heading"><div><p className="pas-eyebrow">{t(`category.${resource.classification.category}`, human(resource.classification.category))} / {t(`discovery.kind.${entry.content_kind}`, entry.content_kind)}</p><h2>{entry.title}</h2><p className="pas-detail-summary">{entry.summary}</p></div>
      <div className="pas-detail-badges"><span className="pas-lifecycle">{t('lifecycle.candidate', '候选')}</span><span className="pas-verification-badge" data-verification-badge>{t('verification.unverified', '未验证')}</span></div>
    </header>
    <div className="pas-notice" role="note"><strong>{t('discovery.origin', '发现线索')}</strong><p>{resource.lifecycle.reason}</p></div>
    <section className="pas-detail-grid"><div className="pas-detail-main">
      <MetaSection title={t('section.classification', '分类与用途')}><p>{entry.classification.rationale}</p><p><b>{t('discovery.contentKind', '历史记录内容类型')}</b> {t(`discovery.kind.${entry.content_kind}`, entry.content_kind)}</p><p><b>{t('field.domains', '领域')}</b> {entry.classification.domains.join(' · ') || '—'}</p><p><b>{t('field.formats', '格式')}</b> {entry.classification.formats.join(' · ') || '—'}</p><p><b>{t('field.conventions', '约定')}</b> {entry.classification.conventions.join(' · ') || '—'}</p><p><b>{t('discovery.expected', '历史类别提示的组成类型（未核验）')}</b> {entry.expected_components.join(' · ') || '—'}</p></MetaSection>
      <MetaSection title={t('discovery.gaps', '待核查与缺失信息')}><ul>{(entry.missing.length ? entry.missing : ['尚待审核来源、许可和内容状态。']).map((item) => <li key={item}>{item}</li>)}</ul></MetaSection>
      <MetaSection title={t('discovery.legacy', '历史目录记录')}><dl>{legacyRows.filter(([, value]) => value !== null).map(([key, value]) => <React.Fragment key={key}><dt>{t(key, key)}</dt><dd>{value}</dd></React.Fragment>)}</dl><p>{t('discovery.historyDisclaimer', '历史来源标签仅保留原记录信息，不代表已核验官方身份或作者身份。')}</p><p><b>{t('legacy.key', '历史条目键')}</b> {entry.legacy_keys.join(' · ')}</p></MetaSection>
    </div><aside className="pas-detail-aside">
      <MetaSection title={t('section.sourceRights', '原始来源与权利')}>
        <p><b>{t('discovery.sourceChannel', '收录来源')}</b> {source ? <a href={stableRoute('source', source.id)}>{source.name}</a> : entry.channel_source ?? '未知'}</p>
        {sourceUrl ? <p><a data-discovery-source href={sourceUrl} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, sourceUrl)}>{t('discovery.sourceLink', '发现线索链接 ↗')}</a></p> : <p>{t('discovery.noSourceUrl', '尚未定位到具体内容来源链接')}</p>}
        <p className="pas-caution">{t('discovery.rightsDisclaimer', '作者、许可、上游路径和可安装性均未通过发现索引确认。')}</p>
      </MetaSection>
    </aside></section>
  </article>;
}

function ResourceDetail({ consumer, resource, discoveryAliases, sourceRecords, host, availableForHost, catalog, operationError, onOperation, onLoadPreview, previewState, previewText, onHostLink, renderResourceSupplement, reviewCount }: {
  consumer: boolean;
  resource: Resource; discoveryAliases: BrowseResource['discovery_aliases']; sourceRecords: Catalog['sources']['sources']; host?: HostAdapter; availableForHost: boolean; catalog: Catalog; operationError: string;
  onOperation: (action: 'add' | 'install' | 'apply' | 'configure', resource: Resource) => Promise<boolean>;
  onLoadPreview: (resource: Resource, index: number, preview: Resource['previews'][number]) => Promise<void>;
  previewState: Record<string, 'loading' | 'error' | 'ready'>; previewText: Record<string, string>;
  onHostLink: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void;
  renderResourceSupplement?: CatalogAppProps['renderResourceSupplement']; reviewCount?: number;
}) {
  const t = useText();
  const [assetState, setAssetState] = useState<Awaited<ReturnType<HostAdapter['assetStatus']>> | null>(null);
  const [accountState, setAccountState] = useState<'signed-in' | 'signed-out' | 'loading' | 'error'>('loading');
  const [hostStatusError, setHostStatusError] = useState('');
  const [accountError, setAccountError] = useState('');
  const mountedRef = useRef(true);
  useEffect(() => {
    let current = true;
    mountedRef.current = true;
    if (host) Promise.all([host.assetStatus(resource.id), host.account.status()]).then(([state, account]) => {
      if (current) { setAssetState(state); setAccountState(account); setHostStatusError(''); }
    }).catch((cause: unknown) => {
      if (current) { setAssetState(null); setAccountState('error'); setHostStatusError(t('detail.hostStatusFailed', '宿主状态读取失败：{error}').replace('{error}', cause instanceof Error ? cause.message : String(cause))); }
    });
    return () => { current = false; mountedRef.current = false; };
  }, [host, resource.id]);
  const category = resource.classification.category;
  const categoryLabel = t(`category.${category}`, catalog.categories.categories.find((item) => item.id === category)?.label ?? human(category));
  const subtypeLabel = resource.classification.subtype ? t(`subtype.${resource.classification.subtype}`, catalog.categories.categories.find((item) => item.id === category)?.subtypes.find((item) => item.id === resource.classification.subtype)?.label ?? human(resource.classification.subtype)) : '';
  const domainLabel = (id: string) => t(`domain.${id}`, catalog.categories.dimensions.domains.find((item) => item.id === id)?.label ?? human(id));
  const formatLabel = (id: string) => t(`format.${id}`, catalog.categories.dimensions.formats.find((item) => item.id === id)?.label ?? human(id));
  const componentTypeLabel = (id: string) => t(`component.${id}`, catalog.categories.dimensions.plugin_component_types.find((item) => item.id === id)?.label ?? human(id));
  const withdrawn = resource.lifecycle.state === 'withdrawn';
  async function login() {
    if (!host) return;
    setAccountError('');
    try {
      await host.account.login();
      if (!mountedRef.current) return;
      const account = await host.account.status();
      if (mountedRef.current) setAccountState(account);
    } catch (cause) { if (mountedRef.current) setAccountError(cause instanceof Error ? cause.message : String(cause)); }
  }
  const nativeInstall = Boolean(assetState?.nativeActions?.includes('install') && !assetState.builtIn);
  const nativeApply = Boolean(assetState?.nativeActions?.includes('apply'));
  const nativeConfigure = Boolean(assetState?.nativeActions?.includes('configure'));
  const canInstall = !withdrawn && !assetState?.builtIn && (nativeInstall || (availableForHost && !assetState?.installed));
  const canApply = !withdrawn && (nativeApply || (availableForHost && !assetState?.applied));
  const canConfigure = !withdrawn && (nativeConfigure || Boolean(assetState?.requiresConfiguration));
  async function invokeOperation(action: 'add' | 'install' | 'apply' | 'configure') {
    const completed = await onOperation(action, resource);
    if (!completed) return;
    if (!host || !mountedRef.current) return;
    try {
      const [nextAsset, nextAccount] = await Promise.all([host.assetStatus(resource.id), host.account.status()]);
      if (!mountedRef.current) return;
      setAssetState(nextAsset);
      setAccountState(nextAccount);
      return nextAsset;
    } catch (cause) { if (!mountedRef.current) return; setHostStatusError(t('detail.hostStatusFailed', '宿主状态读取失败：{error}').replace('{error}', cause instanceof Error ? cause.message : String(cause))); }
  }
  if (resource.agent) {
    const available = !withdrawn && availableForHost && Boolean(resource.agent.instructions);
    return <AgentDetail resource={resource} available={available} onHostLink={onHostLink}
      action={available && <>
        {renderResourceSupplement?.(resource, 'overview')}
        {accountState === 'signed-in' && host?.library && (
          assetState?.added ? <a href="#/library">{t('consumer.viewLibrary','查看我的资产')}</a> :
          <button type="button" data-action="add" onClick={()=>void invokeOperation('add')}>
            {t('consumer.add','添加到我的资产')}
          </button>
        )}
        {operationError && <p role="alert">{operationError}</p>}
      </>}
    />;
  }
  const source = sourceRecords.find((item) => item.id === resource.provenance.content_source);
  const templateProfile = resource.template;
  const designSystemProfile = resource.design_system;
  const profiledUrls = new Set([...(templateProfile?.files ?? []), ...(designSystemProfile?.files ?? [])].map((file) => file.url));
  const detailPreviews = [...resource.previews];
  const sourceFileEvidence = resource.verification.evidence.map((item) => item.locator);
  const sourceFiles = [resource.provenance.upstream.url, ...sourceFileEvidence]
    .filter((url): url is string => Boolean(url) && !profiledUrls.has(url) && safeExternalUrl(url) && /\.(md|markdown|json|css)(?:\?|$)/i.test(url));
  if (['skills', 'prompts', 'design-systems'].includes(category)) {
    for (const url of sourceFiles) {
      if (detailPreviews.some((item) => item.url === url)) continue;
      const extension = new URL(url).pathname.split('.').pop()?.toLowerCase();
      const kind = extension === 'css' ? 'css' : extension === 'json' ? 'json' : 'markdown';
      detailPreviews.push({ kind, url, status: 'reference', evidence: [] });
    }
  }
  if(consumer)for(const file of [...(templateProfile?.files??[]),...(designSystemProfile?.files??[])]) {
    if((file.role==='tokens-css'||/\.(md|markdown|txt)(?:\?|$)/i.test(file.url))&&!detailPreviews.some(p=>p.url===file.url))detailPreviews.push({kind:file.role==='tokens-css'?'css':'markdown',url:file.url,status:'reference',evidence:[]});
  }
  const imagePreviews = detailPreviews.filter(isImagePreview);
  const listedPreviews = imagePreviews.length > 1 ? detailPreviews.filter((preview) => !isImagePreview(preview)) : detailPreviews;
  if (consumer) return <ConsumerResourceDetail resource={{...resource,previews:detailPreviews}} catalog={catalog} host={host} assetState={assetState} accountState={accountState} withdrawn={withdrawn} canInstall={canInstall} canApply={canApply} canConfigure={canConfigure} error={Boolean(hostStatusError || accountError || operationError)} onLogin={login} invoke={invokeOperation} previewState={previewState} previewText={previewText} loadPreview={onLoadPreview} supplement={renderResourceSupplement} reviewCount={reviewCount} />;
  return <article data-resource-detail className="pas-detail">
    <a className="pas-back-link" href="#/">{t('detail.back', '← 返回资源目录')}</a>
    <header className="pas-detail-heading"><div><p className="pas-eyebrow">{categoryLabel}{subtypeLabel ? ` / ${subtypeLabel}` : ''}</p>
      <h2>{resource.title}</h2><p className="pas-detail-summary">{resource.purpose || resource.summary}</p></div>
      <div className="pas-detail-badges"><span className={`pas-lifecycle pas-lifecycle-${resource.lifecycle.state}`}>{t(`lifecycle.${resource.lifecycle.state}`, human(resource.lifecycle.state))}</span>
        <span className="pas-verification-badge" data-verification-badge>{t(`verification.${resource.verification.level}`, human(resource.verification.level))}</span>
      </div>
    </header>
    {resource.lifecycle.state === 'withdrawn' && <div className="pas-notice" role="status"><strong>{t('detail.withdrawn', '此资源已撤回')}</strong><p>{resource.lifecycle.reason}</p></div>}
    {host && !withdrawn && <div className="pas-host-actions" aria-label={t('detail.hostActions', '宿主操作')}>
      <span className="pas-host-state">{accountState === 'signed-in' ? (assetState?.builtIn ? t('detail.builtIn', '宿主内置') : assetState?.added ? t('detail.added', '已添加') : t('detail.notAdded', '未添加')) : accountState === 'signed-out' ? t('detail.notSignedIn', '未登录') : accountState === 'loading' ? t('consumer.libraryLoading', '正在读取你的资产…') : hostStatusError}
        {assetState?.installed && <span className="pas-state-chip">{t('detail.installed', '已安装')}</span>}
        {assetState?.applied && <span className="pas-state-chip">{t('detail.applied', '已应用')}</span>}
        {assetState?.requiresConfiguration && <span className="pas-state-chip">{t('detail.needsConfiguration', '需要配置')}</span>}
      </span>
      {accountState === 'signed-out' ? <button type="button" data-action="login" onClick={() => void login()}>{t('detail.signIn', '登录宿主')}</button> : <>
        <button type="button" data-action="add" disabled={accountState !== 'signed-in' || assetState?.added || assetState?.builtIn} onClick={() => void invokeOperation('add')}>{t('action.add', linkButtonLabel('add'))}</button>
        {canInstall && <button type="button" data-action="install" disabled={accountState !== 'signed-in'} onClick={() => void invokeOperation('install')}>{nativeInstall && assetState?.installed ? t('action.reinstall', '重新安装') : t('action.install', linkButtonLabel('install'))}</button>}
        {canApply && <button type="button" data-action="apply" disabled={accountState !== 'signed-in'} onClick={() => void invokeOperation('apply')}>{t('action.apply', linkButtonLabel('apply'))}</button>}
        {canConfigure && <button type="button" data-action="configure" disabled={accountState !== 'signed-in'} onClick={() => void invokeOperation('configure')}>{t('action.configure', linkButtonLabel('configure'))}</button>}
      </>}
      {accountState === 'signed-in' && !availableForHost && !assetState?.installed && !(nativeInstall || nativeApply || nativeConfigure) && <span className="pas-host-availability">{t('detail.hostUnavailable', '尚未满足此宿主的使用验证条件')}</span>}
    </div>}
    {(hostStatusError || accountError) && <p className="pas-inline-error" role="alert">{accountError || hostStatusError}</p>}
    {operationError && <p className="pas-inline-error" role="alert">{operationError}</p>}
    {category === 'templates' && <TemplateProfile profile={templateProfile} onHostLink={onHostLink} />}
    {category === 'design-systems' && <DesignSystemProfile profile={designSystemProfile} onHostLink={onHostLink} />}
    <section className="pas-preview-section"><div className="pas-section-title"><div><p className="pas-eyebrow">{t('preview.eyebrow', '预览与来源文件')}</p><h3>{category === 'templates' ? t('template.examples', '参考示例（样式不属于模板）') : t('preview.title', '资源内容')}</h3></div>{detailPreviews.length > 0 && <span>{detailPreviews.length} 个来源条目</span>}</div>
      {imagePreviews.length > 1 && <ImageCarousel resource={resource} previews={imagePreviews} onHostLink={onHostLink} />}
      {detailPreviews.length === 0 ? <div className="pas-preview-empty">{t('preview.empty', '暂无可内嵌预览；请使用下方原始来源入口。')}</div> : listedPreviews.length > 0 && <div className="pas-preview-list">{listedPreviews.map((preview) => {
        const index = detailPreviews.indexOf(preview);
        return <Preview key={`${preview.url}-${index}`} resource={resource} preview={preview} index={index} state={previewState[`${resource.id}:${index}`]} text={previewText[`${resource.id}:${index}`]} onLoad={() => void onLoadPreview(resource, index, preview)} onHostPreview={host ? () => host.preview.open(resource, preview.url) : undefined} onHostLink={onHostLink} />;
      })}</div>}
    </section>
    {discoveryAliases && discoveryAliases.length > 0 && <section className="pas-discovery-aliases"><MetaSection title={t('discovery.aliases', '关联发现记录')}>{discoveryAliases.map((entry) => {
      const sourceUrl = entry.source_url && safeExternalUrl(entry.source_url) ? entry.source_url : undefined;
      return <article data-discovery-alias key={entry.id}><h4>{entry.title}</h4><p>{entry.summary}</p><p>{entry.classification.category}{entry.classification.subtype ? ` · ${entry.classification.subtype}` : ''} · {t(`discovery.kind.${entry.content_kind}`, entry.content_kind)}</p>
        {sourceUrl ? <p><a href={sourceUrl} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, sourceUrl)}>{t('discovery.sourceLink', '发现线索链接 ↗')}</a></p> : <p>{t('discovery.noSourceUrl', '尚未定位到具体内容来源链接')}</p>}
        <p><b>{t('discovery.sourceChannel', '收录来源')}</b> {entry.channel_source ?? '未知'} · <b>{t('legacy.key', '历史条目键')}</b> {entry.legacy_keys.join(' · ')}</p>
        <p><b>{t('legacy.source_label', '历史来源标签')}</b> {entry.legacy.source_label ?? '未知'} · {t('discovery.historyDisclaimer', '历史来源标签仅保留原记录信息，不代表已核验官方身份或作者身份。')}</p>
        {entry.missing.length > 0 && <ul>{entry.missing.map((item) => <li key={item}>{item}</li>)}</ul>}
      </article>;
    })}</MetaSection></section>}
    <section className="pas-detail-grid">
      <div className="pas-detail-main"><MetaSection title={t('section.classification', '分类与用途')}><p>{resource.summary}</p><p>{resource.purpose}</p><p><b>{t('field.domains', '领域')}</b> {resource.classification.domains.map(domainLabel).join(' · ')}</p><p><b>{t('field.formats', '格式')}</b> {resource.classification.formats.map(formatLabel).join(' · ')}</p></MetaSection>
        <MetaSection title={t('section.sourceRights', '原始来源与获取')}>
          <p><b>{t('source.content', '内容来源')}</b> <a href={stableRoute('source', resource.provenance.content_source)}>{source?.name ?? resource.provenance.content_source}</a>{source && ` · ${source.access === 'public' ? t('source.public', '公开来源') : source.access === 'restricted' ? t('source.restricted', '受限来源') : t('source.unknown', '访问状态未知')}`}</p>
          <div className="pas-acquisition"><b>{t('source.acquisition', '获取入口')}</b>
            {resource.distribution.length > 0 ? <ul className="pas-link-list">{resource.distribution.map((item) => <li key={`${item.kind}-${item.url}`}>{safeExternalUrl(item.url) ? <a href={item.url} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, item.url)}>{t('source.distribution', '打开分发来源 ↗')}</a> : <span>{t('source.invalidLink', '无法打开此来源地址')}</span>}<span>{item.kind}</span></li>)}</ul>
              : resource.provenance.upstream.url && safeExternalUrl(resource.provenance.upstream.url) ? <p><a href={resource.provenance.upstream.url} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, resource.provenance.upstream.url)}>{t('source.original', '打开上游文件 ↗')}</a></p> : <p>{t('source.noAcquisitionLink', '暂无公开获取链接')}</p>}
          </div>
          {source && source.access !== 'public' && <p className="pas-caution">{t('source.accessWarning', '来源访问受限或尚未确认公开。页面只展示已登记的公开元数据，不承诺来源内容可获取。')}</p>}
          {(resource.license.status !== 'verified' || resource.license.redistribution !== 'allowed') && <p className="pas-caution">{t('source.noLicense', '获取、安装或再分发前，请在来源确认许可范围与权利状态。')} · {t(`redistribution.${resource.license.redistribution}`, resource.license.redistribution)}</p>}
          <DisclosureSection id="source-metadata" title={t('source.metadataDetails', '作者、许可与来源版本')}>
            {resource.provenance.upstream.url && safeExternalUrl(resource.provenance.upstream.url) && <p><b>{t('source.location', '原始位置')}</b> <a href={resource.provenance.upstream.url} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, resource.provenance.upstream.url)}>{t('source.original', '打开上游文件 ↗')}</a></p>}
            {resource.provenance.upstream.path && <p><b>{t('source.path', '文件路径')}</b> {resource.provenance.upstream.path}</p>}
            {resource.provenance.upstream.selector && <p><b>{t('source.selector', '选择器')}</b> {resource.provenance.upstream.selector}</p>}
            {resource.provenance.upstream.ref.value && <p><b>{t('source.version', '来源版本')}</b> {resource.provenance.upstream.ref.kind}: {resource.provenance.upstream.ref.value}</p>}
            <p><b>{t('source.relation', '来源关系')}</b> {t(`relation.${resource.provenance.relation}`, human(resource.provenance.relation))}{resource.provenance.changes && ` · ${resource.provenance.changes}`}</p>
            <p><b>{t('source.author', '作者')}</b> {resource.authors.identities.length ? resource.authors.identities.map((person, index) => <React.Fragment key={`${person.name}-${index}`}>{index > 0 && ' · '}{person.url && safeExternalUrl(person.url) ? <a href={person.url} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, person.url!)}>{person.name}</a> : person.name}</React.Fragment>) : t('source.unknown', '未知')}</p>
            <p><b>{t('source.license', '许可')}</b> {resource.license.expression ?? t('source.unknown', '未知')} · {t('source.redistribution', '再分发')}：{t(`redistribution.${resource.license.redistribution}`, resource.license.redistribution)}</p>
            {resource.license.scope && <p>{resource.license.scope}</p>}
            {resource.license.evidence.length > 0 && <ul>{resource.license.evidence.map((item, index) => <li key={`${item.locator}-${index}`}>{item.claim}{/^https?:\/\//i.test(item.locator) && <> · <a href={item.locator} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, item.locator)}>{t('source.openFile', '查看文件 ↗')}</a></>}</li>)}</ul>}
          </DisclosureSection>
        </MetaSection>
      </div>
      <aside className="pas-detail-aside"><DisclosureSection id="verification-details" title={t('source.verificationDetails', '验证详情')}>
          <MetaSection title={t('section.verification', '验证状态')}><p>{resource.verification.checked_at ? `${t('field.checkedAt', '检查日期')}：${resource.verification.checked_at}` : t('source.noCheckDate', '尚无检查日期')}</p>
            <p><b>{t('source.testedHost', '检验宿主')}</b> {resource.verification.tested_hosts.join(' · ') || t('source.noTestedHost', '无')}</p>
            {resource.verification.limits.length > 0 && <ul>{resource.verification.limits.map((item) => <li key={item}>{item}</li>)}</ul>}
          </MetaSection>
          {resource.verification.evidence.length > 0 && <MetaSection title={t('section.evidence', '核查文件与证据')}><ul className="pas-link-list">{resource.verification.evidence.map((item, index) => <li key={`${item.locator}-${index}`}><span>{item.claim}</span>{/^https?:\/\//i.test(item.locator) && <a href={item.locator} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, item.locator)}>{t('source.openFile', '查看文件 ↗')}</a>}</li>)}</ul></MetaSection>}
        </DisclosureSection>
        {(resource.compatibility.runtimes.length > 0 || resource.compatibility.dependencies.length > 0 || resource.compatibility.constraints.length > 0) && <DisclosureSection id="compatibility-details" title={t('source.compatibilityDetails', '运行环境、依赖与限制')}>
          {resource.compatibility.runtimes.length > 0 && <MetaSection title={t('section.runtimes', '运行环境')}><ul>{resource.compatibility.runtimes.map((runtime) => <li key={`${runtime.name}-${runtime.version ?? ''}`}>{runtime.name}{runtime.version ? ` ${runtime.version}` : ''} · {t(`runtime.${runtime.status}`, human(runtime.status))}</li>)}</ul></MetaSection>}
          {resource.compatibility.dependencies.length > 0 && <MetaSection title={t('section.dependencies', '依赖')}><ul>{resource.compatibility.dependencies.map((dep) => <li key={`${dep.kind}:${dep.name}`}>{dep.name}{dep.version ? ` ${dep.version}` : ''}{dep.source_id && <> · <a href={stableRoute('source', dep.source_id)}>{t('source.archive', '来源')}</a></>}</li>)}</ul></MetaSection>}
          {resource.compatibility.constraints.length > 0 && <MetaSection title={t('section.constraints', '适配限制')}><ul>{resource.compatibility.constraints.map((item) => <li key={item}>{item}</li>)}</ul></MetaSection>}
        </DisclosureSection>}
        {resource.components.length > 0 && <MetaSection title={t('section.components', '插件组成')}><ul className="pas-component-list">{resource.components.map((component) => <li key={component.id}><b>{component.id}</b><span>{t(`delivery.${component.delivery}`, human(component.delivery))}</span><small>{componentTypeLabel(component.type)}{component.subtype ? ` · ${human(component.subtype)}` : ''}</small>{component.resource_id && <a href={stableRoute('resource', component.resource_id)}>{t('source.viewResource', '查看关联资源 ↗')}</a>}{component.upstream.url && safeExternalUrl(component.upstream.url) && <a href={component.upstream.url} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, component.upstream.url)}>{component.delivery === 'host-provided' ? t('source.hostProvided', '宿主提供 · 查看声明 ↗') : t('source.componentSource', '组件来源 ↗')}</a>}</li>)}</ul></MetaSection>}
        {resource.compatibility.constraints.length > 0 && <MetaSection title={t('section.constraints', '适配限制')}><ul>{resource.compatibility.constraints.map((item) => <li key={item}>{item}</li>)}</ul></MetaSection>}
      </aside>
    </section>
    {renderResourceSupplement?.(resource)}
  </article>;
}

function Preview({ resource, preview, index, state, text, onLoad, onHostPreview, onHostLink }: { resource: Resource; preview: Resource['previews'][number]; index: number; state?: 'loading' | 'error' | 'ready'; text?: string; onLoad: () => void; onHostPreview?: () => void; onHostLink: (event: React.MouseEvent<HTMLAnchorElement>, url: string) => void }) {
  const t = useText();
  const [mediaError, setMediaError] = useState(false);
  const url = externalRawUrl(preview.url);
  const kind = preview.kind.toLowerCase();
  const isImage = ['image', 'carousel', 'screenshot'].includes(kind) || /\.(png|jpe?g|webp|gif)(?:\?|$)/i.test(url);
  const isVideo = kind === 'video' || /\.mp4(?:\?|$)/i.test(url);
  const isHtml = kind === 'html' || /\.html?(?:\?|$)/i.test(url);
  const isText = ['text', 'markdown', 'skill', 'prompt', 'design-md', 'json', 'css'].includes(kind) || /\.(md|txt|json|css)(?:\?|$)/i.test(url);
  const externalNotice = <p className="pas-external-note">{t('preview.external', '预览来自外部来源，浏览器会向该来源请求内容。预览状态：{status}。').replace('{status}', preview.status === 'verified' ? t('source.verified', '已核实') : t('source.reference', '来源引用'))}</p>;
  return <article className="pas-preview-card"><div className="pas-preview-title"><span>{human(kind)}</span><span>{preview.status === 'verified' ? '已核实' : '引用'}</span></div>
    {isImage && safeExternalUrl(url) && !mediaError && <a href={url} target="_blank" rel="noreferrer" aria-label={t('preview.openImage', `打开 ${resource.title} 的图片预览`).replace('{title}', resource.title)} onClick={(event) => onHostLink(event, url)}><img src={url} alt={t('preview.imageAlt', `${resource.title} 外部预览`).replace('{title}', resource.title)} loading="lazy" onError={() => setMediaError(true)} /></a>}
    {isVideo && safeExternalUrl(url) && !mediaError && <video controls preload="none" src={url} onError={() => setMediaError(true)}><track kind="captions" /></video>}
    {mediaError && <p className="pas-inline-error" role="alert">{t('preview.mediaFailed', '媒体加载失败，请打开原始来源。')}</p>}
    {(isHtml || isText) && <>
      {state === 'ready' && isHtml && <iframe title={`${resource.title} 隔离预览 ${index + 1}`} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={text ?? ''} />}
      {state === 'ready' && isText && <pre className="pas-source-text">{text}</pre>}
      {state !== 'ready' && <button type="button" data-preview-load={kind} disabled={state === 'loading'} onClick={onLoad}>{state === 'loading' ? t('preview.loading', '正在读取…') : isHtml ? t('preview.readHtml', '加载隔离预览') : t('preview.readText', '读取来源文本')}</button>}
      {state === 'error' && <p className="pas-inline-error" role="alert">{t('preview.failed', '读取失败。你可以直接打开原始来源。')}</p>}
    </>}
    {!isImage && !isVideo && !isHtml && !isText && <p>{t('preview.unsupported', '当前不支持此预览格式。')}</p>}
    {externalNotice}
    {onHostPreview && <button type="button" onClick={onHostPreview}>{t('preview.openHost', '在宿主中打开预览')}</button>}
    {safeExternalUrl(url) && <a className="pas-source-link" href={url} target="_blank" rel="noreferrer" onClick={(event) => onHostLink(event, url)}>{t('preview.openSource', '查看原始来源 ↗')}</a>}
  </article>;
}

function MetaSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="pas-meta-section"><h3>{title}</h3><div>{children}</div></section>;
}

function DisclosureSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return <details className="pas-meta-disclosure" data-disclosure={id}><summary>{title}</summary><div className="pas-disclosure-content">{children}</div></details>;
}

function SourceDetail({ source, catalog }: { source?: Catalog['sources']['sources'][number]; catalog: Catalog }) {
  const t = useText();
  if (!source) return <div className="pas-state" role="status">{t('source.notFound', '找不到这个来源。')}<a href="#/">{t('detail.back', '返回目录')}</a></div>;
  const sourceResources = catalog.resources.resources.filter((resource) => resource.provenance.content_source === source.id);
  const discoveries = (catalog.discovery?.entries ?? []).filter((entry) => entry.channel_source === source.id);
  const platforms = source.id === catalog.discovery?.source_id ? catalog.discovery.platforms : [];
  return <article data-source-detail className="pas-detail pas-source-detail"><a className="pas-back-link" href="#/">{t('detail.back', '← 返回资源目录')}</a><p className="pas-eyebrow">{t('source.archive', '来源档案')}</p><h2>{source.name}</h2>
    <p>{t('source.access', '访问状态')}：{source.access === 'public' ? t('source.public', '公开') : source.access === 'restricted' ? t('source.restricted', '受限') : t('source.unknown', '未知')}</p><p>{t('source.roles', '来源角色')}：{source.roles.join(' · ') || t('source.unknown', '未说明')}</p>
    {source.access !== 'public' && <div className="pas-notice" role="note">{t('source.accessWarning', '来源访问受限或尚未确认公开。页面只展示已登记的公开元数据，不承诺来源内容可获取。')}</div>}
    {source.url && /^https?:\/\//i.test(source.url) && <p><a href={source.url} target="_blank" rel="noreferrer">{t('source.openWebsite', '打开来源网站 ↗')}</a></p>}
    <section className="pas-meta-section"><h3>{t('source.tracking', '来源追踪')}</h3><dl>{Object.entries(source.tracking).map(([key, value]) => <React.Fragment key={key}><dt>{key}</dt><dd>{Array.isArray(value) ? value.join(', ') : value ?? '—'}</dd></React.Fragment>)}</dl></section>
    <section className="pas-meta-section"><h3>{t('source.resources', '目录中的资源')}</h3>{sourceResources.length + discoveries.length === 0 ? <p>{t('source.noResources', '当前目录没有关联资源。')}</p> : <ul className="pas-source-resource-list">{sourceResources.map((resource) => <li key={resource.id}><a href={stableRoute('resource', resource.id)}>{resource.title}</a><span>{t(`lifecycle.${resource.lifecycle.state}`, human(resource.lifecycle.state))} · {t(`verification.${resource.verification.level}`, human(resource.verification.level))}</span></li>)}{discoveries.map((entry) => <li key={entry.id} data-discovery-record><a href={stableRoute('resource', entry.mapped_resource_id ?? entry.id)}>{entry.title}</a><span>{entry.mapped_resource_id ? t('discovery.mappedTarget', '已关联资源：{id}').replace('{id}', entry.mapped_resource_id) : t('discovery.origin', '发现线索')} · {t(`discovery.kind.${entry.content_kind}`, entry.content_kind)}</span></li>)}</ul>}</section>
    {platforms.length > 0 && <section className="pas-meta-section"><h3>{t('discovery.platforms', '历史来源平台')} <small>{t('discovery.platformCount', '{count} 个平台来源（不计入资源数）').replace('{count}', String(platforms.length))}</small></h3><p>{t('discovery.platformDisclaimer', '平台名称与来源标签保留自历史目录记录，未单独核验官方身份。')}</p><ul className="pas-source-resource-list">{platforms.map((platform) => <li key={platform.id} data-platform-record><span><b>{platform.name}</b><small>{platform.summary}</small>{platform.source_label && <small>历史标签：{platform.source_label}</small>}</span>{platform.url && safeExternalUrl(platform.url) ? <a href={platform.url} target="_blank" rel="noreferrer">{t('source.openWebsite', '打开来源网站 ↗')}</a> : <span>{platform.legacy_key}</span>}</li>)}</ul></section>}
  </article>;
}
