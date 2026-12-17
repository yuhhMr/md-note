import juice from 'juice';
import type { Platform } from '../../shared/types';

export interface InlineOptions {
  inlinePseudoElements?: boolean;
  preserveImportant?: boolean;
  removeStyleTags?: boolean;
  excludedProperties?: string[];
}

/** 把主题 CSS 内联进标签，公众号只保留 inline style。 */
export function inlineForPlatform(html: string, css: string, platform: Platform): string {
  const base: InlineOptions = {
    inlinePseudoElements: true,
    preserveImportant: true,
    removeStyleTags: true
  };

  const options: InlineOptions =
    platform === 'wechat'
      ? { ...base, excludedProperties: ['position', 'z-index', 'float'] }
      : base;

  return juice.inlineContent(html, css, options as juice.Options);
}
