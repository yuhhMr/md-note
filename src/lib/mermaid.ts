import mermaid from 'mermaid';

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
        // mermaid 13 起标签统一走 SVG 文本，不再需要关闭 htmlLabels。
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

function prepareSvg(svg: string): PreparedSvg {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;

  if (!root.getAttribute('xmlns')) {
    root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }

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
