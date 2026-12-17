import { useEffect, useMemo, useRef, useState } from 'react';
import { extractMermaidBlocks, hashMermaid } from '../../shared/mermaid';
import { renderMermaidPng } from '../lib/mermaidPngRenderer';
import { useDebouncedValue } from './useDebouncedValue';

export interface MermaidState {
  /** 当前文档里 mermaid 源码 hash → PNG data URI */
  images: Record<string, string>;
  errors: Record<string, string>;
  pending: number;
}

/**
 * 浏览器端把 mermaid 代码块渲染成 PNG。
 * 服务端没有 DOM，因此渲染结果随转换/发布请求一起回传。
 */
export function useMermaid(markdown: string): MermaidState {
  const debounced = useDebouncedValue(markdown, 350);
  const blocks = useMemo(() => extractMermaidBlocks(debounced), [debounced]);

  const cacheRef = useRef(new Map<string, string>());
  const failedRef = useRef(new Map<string, string>());
  const [rendered, setRendered] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const missing = blocks.filter((source) => {
      const key = hashMermaid(source);
      return !cacheRef.current.has(key) && !failedRef.current.has(key);
    });

    if (missing.length === 0) {
      setPending(0);
      return;
    }

    setPending(missing.length);

    (async () => {
      for (const source of missing) {
        if (cancelled) return;
        const key = hashMermaid(source);

        try {
          const png = await renderMermaidPng(source);
          cacheRef.current.set(key, png);
          if (!cancelled) {
            setRendered((prev) => ({ ...prev, [key]: png }));
            setErrors((prev) => {
              if (!(key in prev)) return prev;
              const next = { ...prev };
              delete next[key];
              return next;
            });
          }
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : String(cause);
          failedRef.current.set(key, message);
          if (!cancelled) {
            setErrors((prev) => ({ ...prev, [key]: message }));
          }
        } finally {
          if (!cancelled) {
            setPending((prev) => Math.max(0, prev - 1));
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [blocks]);

  const images = useMemo(() => {
    const output: Record<string, string> = {};
    for (const source of blocks) {
      const key = hashMermaid(source);
      const png = rendered[key] ?? cacheRef.current.get(key);
      if (png) output[key] = png;
    }
    return output;
  }, [blocks, rendered]);

  return { images, errors, pending };
}
