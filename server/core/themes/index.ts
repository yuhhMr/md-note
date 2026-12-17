import { compile } from 'sass';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { ThemeInfo } from '../../../shared/types';

// 服务端会被 esbuild 打包到 dist/server，主题 SCSS 仍从项目源码目录读取，
// 因此这里基于工作目录解析，而不是 import.meta.url。
const THEME_DIR = process.env.MDNOTE_THEME_DIR ?? join(process.cwd(), 'server', 'core', 'themes');

/**
 * 内置主题注册表。
 *
 * 新增主题只需两步：
 * 1. 在 themes/ 下新建 xxx.scss（可 `@use 'accent' with (...)` 或 `@use 'paper' with (...)` 换色）；
 * 2. 在下面数组里补一条元信息（id 必须与文件名一致）。
 *
 * group 决定主题在面板中的分组，scheme=dark 时界面可跟随切换为深色。
 */
export const THEMES: ThemeInfo[] = [
  {
    id: 'default',
    name: '简约风',
    description: '黑白灰留白，简约风格',
    accent: '#1a1a1a',
    surface: '#ffffff',
    group: 'basic',
    scheme: 'paper'
  },
  {
    id: 'sky-blue',
    name: '晴空蓝',
    description: '蓝色标题与网格底纹，清爽技术感',
    accent: '#096dd9',
    surface: '#e6f4ff',
    group: 'basic',
    scheme: 'paper'
  },
  {
    id: 'orange',
    name: '活力橙',
    description: '暖橙强调，轻快有活力',
    accent: '#e74c3c',
    surface: '#fdedec',
    group: 'basic',
    scheme: 'paper'
  },
  {
    id: 'purple',
    name: '优雅紫',
    description: '紫色点缀，安静雅致',
    accent: '#8e44ad',
    surface: '#f4ecf7',
    group: 'basic',
    scheme: 'paper'
  },
  {
    id: 'turquoise',
    name: '薄荷青',
    description: '青绿主色，轻松易读',
    accent: '#1abc9c',
    surface: '#e6fffb',
    group: 'basic',
    scheme: 'paper'
  },
  {
    id: 'academic',
    name: '学术风',
    description: '米色纸感与宋体正文，论文与手稿',
    accent: '#8c5a2b',
    surface: '#faf6ec',
    group: 'academic',
    scheme: 'paper'
  },
  {
    id: 'ink',
    name: '水墨风',
    description: '宣纸白与墨色，克制的东方留白',
    accent: '#2f3540',
    surface: '#f6f5f1',
    group: 'academic',
    scheme: 'paper'
  },
  {
    id: 'reading',
    name: '护眼绿',
    description: '浅绿豆沙底，长文阅读不累眼',
    accent: '#4a7c59',
    surface: '#e8f2e4',
    group: 'academic',
    scheme: 'paper'
  },
  {
    id: 'parchment',
    name: '羊皮卷',
    description: '复古羊皮纸，历史与人文随笔',
    accent: '#a9713a',
    surface: '#f3e6cd',
    group: 'academic',
    scheme: 'paper'
  }
];

const cssCache = new Map<string, { css: string; mtimeMs: number }>();

// 开发模式下主题 SCSS 随时可能被修改，进程内缓存会导致界面一直渲染旧样式。
const cacheEnabled = process.env.NODE_ENV !== 'development';

export function getThemeInfo(id?: string): ThemeInfo {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}

/** 按需编译主题 CSS；生产环境按文件修改时间缓存，开发环境每次重新编译。 */
export function getThemeCss(id?: string): string {
  const info = getThemeInfo(id);
  const file = join(THEME_DIR, `${info.id}.scss`);

  try {
    const { mtimeMs } = statSync(file);
    const cached = cssCache.get(info.id);
    if (cacheEnabled && cached && cached.mtimeMs === mtimeMs) return cached.css;

    const { css } = compile(file, { loadPaths: [THEME_DIR] });
    cssCache.set(info.id, { css, mtimeMs });
    return css;
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`主题「${info.name}」编译失败：${reason}`);
  }
}
