import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { ViewMode } from '../../shared/types';

interface ScrollRailProps {
  /** 当前视图：双栏对照 / 专注写入 / 预览视图 */
  mode?: ViewMode;
  /** 预览尺寸：切换手机 / 电脑预览时重新计算轨道位置 */
  device?: 'phone' | 'desktop';
  /** 阻尼系数（0.05 ~ 0.3）：越小越柔和、惯性越大 */
  damping?: number;
}

/** 轨道点击区宽度 */
const RAIL_WIDTH = 14;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * 统一滚动条：
 * - 双栏对照：只有一条，位置固定在两栏正中，同时驱动两栏；
 * - 专注写入 / 预览视图：出现在卡片右侧。
 * 编辑器滚动容器由 CodeMirror 生成，因此直接绑定 .cm-scroller / .device-screen。
 */
export function ScrollRail({ mode = 'split', device, damping = 0.2 }: ScrollRailProps) {
  const [rail, setRail] = useState<{ left: number; top: number; height: number } | null>(null);
  const [thumb, setThumb] = useState({ top: 0, height: 0 });
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef<{ y: number; ratio: number } | null>(null);
  const draggingRef = useRef(false);
  /** 记录「自己写入」的滚动位置，用来区分用户滚动与同步写入 */
  const guardRef = useRef(new WeakMap<HTMLElement, number>());
  const animRef = useRef<{ raf: number | null; el: HTMLElement | null; target: number }>({
    raf: null,
    el: null,
    target: 0
  });

  // 轨道与滑块：位置、长度、跟随滚动
  useEffect(() => {
    const studio = document.querySelector<HTMLElement>('.studio');
    if (!studio) return;

    const guard = guardRef.current;
    const anim = animRef.current;
    const expected = mode === 'split' ? 2 : 1;

    let targets: HTMLElement[] = [];
    let frame = 0;
    let disposed = false;

    const resolveTargets = (): HTMLElement[] => {
      const editor = studio.querySelector<HTMLElement>('.cm-scroller');
      const preview = studio.querySelector<HTMLElement>('.device-screen');
      if (mode === 'split') return [editor, preview].filter((el): el is HTMLElement => !!el);
      if (mode === 'focus') return editor ? [editor] : [];
      return preview ? [preview] : [];
    };

    const measure = () => {
      frame = 0;
      const primary = targets.find((el) => el.scrollHeight > el.clientHeight + 1) ?? targets[0];
      if (!primary) {
        setRail(null);
        return;
      }

      const max = primary.scrollHeight - primary.clientHeight;
      if (max <= 1) {
        setRail(null);
        return;
      }

      const studioRect = studio.getBoundingClientRect();
      let geo: { left: number; top: number; height: number };
      if (mode === 'split') {
        // 两栏正中，上下与卡片齐平
        geo = {
          left: studioRect.width / 2 - RAIL_WIDTH / 2,
          top: 16,
          height: studioRect.height - 32
        };
      } else {
        // 单栏：贴着卡片右侧
        const rect = primary.getBoundingClientRect();
        geo = {
          left: rect.right - studioRect.left - RAIL_WIDTH / 2 - 2,
          top: rect.top - studioRect.top,
          height: rect.height
        };
      }

      const visible = primary.clientHeight / primary.scrollHeight;
      const height = geo.height * visible;
      const travel = geo.height - height;

      setRail(geo);
      setThumb({ height, top: travel > 0 ? (primary.scrollTop / max) * travel : 0 });
    };

    const schedule = () => {
      if (frame || disposed) return;
      frame = window.requestAnimationFrame(measure);
    };

    // 跟随侧阻尼滚动：current += (target - current) * damping
    const stopFollow = () => {
      if (anim.raf !== null) window.cancelAnimationFrame(anim.raf);
      anim.raf = null;
      anim.el = null;
    };

    const follow = (el: HTMLElement, target: number) => {
      if (anim.el !== el) stopFollow();
      anim.el = el;
      anim.target = target;
      if (anim.raf !== null) return;

      const step = () => {
        const current = anim.el;
        if (disposed || !current?.isConnected) {
          stopFollow();
          return;
        }
        const diff = anim.target - current.scrollTop;
        if (Math.abs(diff) < 0.5) {
          current.scrollTop = anim.target;
          guard.set(current, current.scrollTop);
          stopFollow();
          return;
        }
        current.scrollTop += diff * damping;
        guard.set(current, current.scrollTop);
        anim.raf = window.requestAnimationFrame(step);
      };
      anim.raf = window.requestAnimationFrame(step);
    };

    const onScroll = (el: HTMLElement) => {
      schedule();

      // 同步动画自己写进去的滚动，不算用户操作
      const written = guard.get(el);
      if (written !== undefined && Math.abs(el.scrollTop - written) < 1.5) {
        guard.delete(el);
        return;
      }
      guard.delete(el);

      if (mode !== 'split') return;
      const other = targets.find((item) => item !== el);
      if (!other) return;

      const max = el.scrollHeight - el.clientHeight;
      const otherMax = other.scrollHeight - other.clientHeight;
      if (max <= 0 || otherMax <= 0) return;

      follow(other, (el.scrollTop / max) * otherMax);
    };

    const listeners: Array<[HTMLElement, () => void]> = [];
    const observer = new ResizeObserver(schedule);
    observer.observe(studio);

    const clearTargets = () => {
      listeners.forEach(([el, handler]) => el.removeEventListener('scroll', handler));
      listeners.length = 0;
      targets = [];
    };

    const attach = () => {
      if (disposed) return;
      const found = resolveTargets();
      if (found.length < expected) {
        clearTargets();
        observer.disconnect();
        observer.observe(studio);
        setRail(null);
        return;
      }

      const unchanged = found.length === targets.length && found.every((el, index) => el === targets[index]);
      if (unchanged) {
        schedule();
        return;
      }

      clearTargets();
      targets = found;
      targets.forEach((el) => {
        const handler = () => onScroll(el);
        el.addEventListener('scroll', handler, { passive: true });
        listeners.push([el, handler]);
      });

      observer.disconnect();
      observer.observe(studio);
      targets.forEach((el) => observer.observe(el));
      // 输入、图表渲染、换主题都会改变内容高度，需要重新度量滑块
      const editorContent = studio.querySelector('.cm-content');
      if (editorContent) observer.observe(editorContent);
      schedule();
    };

    // CodeMirror 在预览切回编辑器时重新创建，目标节点出现后必须重新绑定。
    const mutations = new MutationObserver(attach);
    mutations.observe(studio, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    attach();

    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
      clearTargets();
      observer.disconnect();
      mutations.disconnect();
      window.removeEventListener('resize', schedule);
      stopFollow();
    };
  }, [mode, device, damping]);

  // 抬起鼠标时一定结束拖动（即使指针在窗口外松开）
  useEffect(() => {
    const stop = () => {
      dragRef.current = null;
      draggingRef.current = false;
      setDragging(false);
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);

  // 拖动滑块：直接按比例驱动两栏（双栏）或单栏
  useEffect(() => {
    if (!dragging || !rail) return;

    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      const span = rail.height - thumb.height;
      if (!drag || span <= 0) return;
      applyRatio(drag.ratio + (event.clientY - drag.y) / span);
    };

    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging, rail, thumb.height]);

  const applyRatio = (next: number) => {
    const value = clamp01(next);
    const guard = guardRef.current;
    const anim = animRef.current;

    if (anim.raf !== null) window.cancelAnimationFrame(anim.raf);
    anim.raf = null;
    anim.el = null;

    ['.cm-scroller', '.device-screen'].forEach((selector) => {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) return;
      el.scrollTop = value * (el.scrollHeight - el.clientHeight);
      guard.set(el, el.scrollTop);
    });
  };

  if (!rail) return null;

  const travel = rail.height - thumb.height;
  const ratio = travel > 0 ? thumb.top / travel : 0;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const onThumb = (event.target as HTMLElement).classList.contains('scroll-rail-thumb');

    let startRatio = ratio;
    if (!onThumb && travel > 0) {
      startRatio = clamp01((event.clientY - rect.top - thumb.height / 2) / travel);
      applyRatio(startRatio);
    }

    dragRef.current = { y: event.clientY, ratio: startRatio };
    draggingRef.current = true;
    setDragging(true);
  };

  return (
    <div
      className={`scroll-rail${dragging ? ' is-dragging' : ''}`}
      style={{ left: rail.left, top: rail.top, height: rail.height }}
      onPointerDown={onPointerDown}
      aria-hidden="true"
    >
      <div className="scroll-rail-thumb" style={{ top: thumb.top, height: thumb.height }} />
    </div>
  );
}
