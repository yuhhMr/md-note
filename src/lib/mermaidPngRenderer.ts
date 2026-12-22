/** 公众号正文图片上限 1MB，base64 字符串约为原始字节的 1.37 倍。 */
const MAX_DATA_URL_CHARS = 1_300_000;
const MAX_CANVAS_PIXELS = 16_000_000;
const PADDING = 12;

type MermaidApi = typeof import('mermaid')['default'];

let mermaidPromise: Promise<MermaidApi> | null = null;

async function loadMermaid(): Promise<MermaidApi> {
  if (!mermaidPromise) {
    // mermaid 体积较大，按需加载，避免拖慢首屏。
    mermaidPromise = import('mermaid').then((module) => {
      const instance = module.default;
      instance.initialize({
        startOnLoad: false,
        theme: 'neutral',
        securityLevel: 'strict',
        // 关闭 HTML 标签，否则 SVG 转 PNG 时 foreignObject 里的文字会丢失。
        htmlLabels: false,
        fontFamily: '"PingFang SC","Microsoft YaHei","Helvetica Neue",Arial,sans-serif',
        flowchart: { useMaxWidth: true, curve: 'basis' },
        sequence: { useMaxWidth: true },
        gantt: { useMaxWidth: true },
        er: { useMaxWidth: true },
        class: { useMaxWidth: true }
      });
      return instance;
    });
  }
  return mermaidPromise;
}

let sequence = 0;

/** mermaid 源码 → PNG data URI（白底、留边距、超限自动降采样）。 */
export async function renderMermaidPng(source: string): Promise<string> {
  const mermaid = await loadMermaid();

  const id = `mdnote-mermaid-${Date.now()}-${sequence++}`;
  const { svg } = await mermaid.render(id, source);

  const prepared = prepareSvg(svg);
  let lastUrl = '';

  for (const scale of [2, 1.5, 1]) {
    const url = await rasterize(prepared, scale);
    lastUrl = url;

    if (url.length <= MAX_DATA_URL_CHARS) {
      return url;
    }
  }

  return lastUrl;
}

interface PreparedSvg {
  text: string;
  width: number;
  height: number;
}

function sanitizeSvgTree(root: Element): void {
  root.querySelectorAll('script, foreignObject').forEach((element) => element.remove());
  const elements = [root, ...Array.from(root.querySelectorAll('*'))];
  elements.forEach((element) => {
    Array.from(element.attributes).forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim().toLowerCase().replace(/[\u0000-\u0020]+/g, '');
      if (name.startsWith('on') || ((name === 'href' || name === 'xlink:href') && value.startsWith('javascript:'))) {
        element.removeAttribute(attribute.name);
      }
    });
  });
}

function prepareSvg(svg: string): PreparedSvg {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;

  if (!root.getAttribute('xmlns')) {
    root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }

  sanitizeSvgTree(root);

  const viewBox = (root.getAttribute('viewBox') ?? '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);

  let width = Number.parseFloat(root.getAttribute('width') ?? '');
  let height = Number.parseFloat(root.getAttribute('height') ?? '');

  if ((!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) && viewBox.length === 4) {
    width = viewBox[2];
    height = viewBox[3];
  }

  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new Error('mermaid 输出缺少有效尺寸');
  }

  // mermaid 13 的配色来自文档级样式，单独序列化 SVG 时会退回默认黑色块。
  // 渲染前把实际计算样式写回元素，保证转成图片后与浏览器中一致。
  inlineComputedStyles(root, Math.ceil(width), Math.ceil(height));

  // mermaid 默认写 width="100%" / style="max-width:...px"，转图片时统一改成像素值。
  root.setAttribute('width', String(Math.ceil(width)));
  root.setAttribute('height', String(Math.ceil(height)));
  root.removeAttribute('style');

  return {
    text: new XMLSerializer().serializeToString(root),
    width: Math.ceil(width),
    height: Math.ceil(height)
  };
}

/** 需要内联的绘制属性，覆盖图形填充、描边与文字排版。 */
const INLINE_STYLE_PROPS = [
  'color',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'paint-order',
  'shape-rendering'
];

/**
 * 把计算样式写成内联样式：SVG 序列化后不再依赖页面上的主题 CSS。
 * 采用离屏挂载的方式，确保 getComputedStyle 能解析到真实的颜色与字号。
 */
function inlineComputedStyles(root: Element, width: number, height: number): void {
  if (!document.body) return;

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText =
    `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;` +
    'opacity:0;pointer-events:none;contain:strict;';
  host.appendChild(root);

  try {
    document.body.appendChild(host);
    const elements = [root, ...Array.from(root.querySelectorAll('*'))];

    elements.forEach((element) => {
      const computed = window.getComputedStyle(element);
      let declarations = '';

      INLINE_STYLE_PROPS.forEach((property) => {
        const value = computed.getPropertyValue(property);
        if (value) declarations += `${property}:${value};`;
      });

      if (declarations) {
        element.setAttribute('style', `${element.getAttribute('style') ?? ''}${declarations}`);
      }
    });
  } finally {
    host.remove();
  }
}

async function rasterize(svg: PreparedSvg, requestedScale: number): Promise<string> {
  const pixels = (svg.width + PADDING * 2) * (svg.height + PADDING * 2);
  const limitScale = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(pixels, 1));
  const scale = Math.min(requestedScale, limitScale);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil((svg.width + PADDING * 2) * scale));
  canvas.height = Math.max(1, Math.ceil((svg.height + PADDING * 2) * scale));

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 canvas 2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const blob = new Blob([svg.text], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const image = await loadImage(url);
    ctx.drawImage(image, PADDING * scale, PADDING * scale, svg.width * scale, svg.height * scale);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('mermaid 图表转换为图片失败'));
    image.src = url;
  });
}
