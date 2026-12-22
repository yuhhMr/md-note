/**
 * MathJax（mathjax-full v3）节点渲染器。
 *
 * 初始化约需数秒，因此这里延迟加载：
 * 服务端先监听端口，渲染请求到来时再等待就绪，避免启动被拖慢。
 */

interface MathJaxRenderer {
  outerHTML(node: unknown): string;
  convert(math: string, options: Record<string, unknown>): unknown;
}

/** 数学教程常用宏包；刻意不加载 mhchem 等重型扩展以缩短初始化时间。 */
const TEX_PACKAGES = [
  'base',
  'ams',
  'newcommand',
  'autoload',
  'require',
  'noundefined',
  'boldsymbol',
  'braket',
  'cancel',
  'color',
  'enclose',
  'extpfeil',
  'html',
  'unicode',
  'verb'
];

let renderer: MathJaxRenderer | null = null;
let loading: Promise<MathJaxRenderer> | null = null;

async function createRenderer(): Promise<MathJaxRenderer> {
  const [{ mathjax }, { TeX }, { SVG }, { liteAdaptor }, { RegisterHTMLHandler }] = await Promise.all([
    import('mathjax-full/js/mathjax.js'),
    import('mathjax-full/js/input/tex.js'),
    import('mathjax-full/js/output/svg.js'),
    import('mathjax-full/js/adaptors/liteAdaptor.js'),
    import('mathjax-full/js/handlers/html.js')
  ]);

  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);

  const document = mathjax.document('', {
    InputJax: new TeX({ packages: TEX_PACKAGES }),
    OutputJax: new SVG({ fontCache: 'none' })
  });

  return {
    outerHTML: (node) => adaptor.outerHTML(node),
    convert: (math, options) => document.convert(math, options)
  };
}

export function ensureMathJax(): Promise<void> {
  if (renderer) return Promise.resolve();

  if (!loading) {
    loading = createRenderer().then(
      (instance) => {
        renderer = instance;
        return instance;
      },
      (cause) => {
        // 初始化失败时清空缓存，下一次转换可以重试。
        loading = null;
        console.error('[mathjax] 初始化失败：', cause instanceof Error ? cause.message : String(cause));
        throw cause;
      }
    );
  }

  return loading.then(() => undefined);
}

// 预热：不阻塞端口监听，也不让偶发失败影响服务启动。
void ensureMathJax().catch(() => undefined);

/**
 * 把 LaTeX 渲染成内联 SVG，并整理成公众号编辑器友好的结构：
 * 尺寸写进 style、去掉不会被保留的 class。
 */
export function renderMathJax(latex: string, inline: boolean): string {
  if (!renderer) {
    throw new Error('MathJax 尚未就绪');
  }

  try {
    const node = renderer.convert(latex, {
      display: !inline,
      em: 16,
      ex: 8,
      containerWidth: 800
    });
    let html = renderer.outerHTML(node);

    const equationType = inline ? 'inline-equation' : 'block-equation';
    html = html.replace(/<mjx-container([^>]*)>/, (_match: string, attrs: string) => {
      const cleaned = attrs.replace(/\sclass="[^"]*"/g, '');
      return `<mjx-container class="${equationType}" data-formula="${escapeHtml(latex)}" data-formula-type="${equationType}"${cleaned}>`;
    });

    html = html.replace(/<svg([^>]*)>/g, (_match: string, attrs: string) => {
      const width = attrs.match(/\swidth="([^"]*)"/);
      const height = attrs.match(/\sheight="([^"]*)"/);
      if (!width && !height) return `<svg${attrs}>`;

      let style = (attrs.match(/\sstyle="([^"]*)"/)?.[1] ?? '').trim();
      const rest = attrs
        .replace(/\swidth="[^"]*"/g, '')
        .replace(/\sheight="[^"]*"/g, '')
        .replace(/\sstyle="[^"]*"/g, '');

      if (width) style += `;width:${width[1]}`;
      if (height) style += `;height:${height[1]}`;
      style = style.replace(/;+/g, ';').replace(/^;/, '').replace(/;$/, '');

      return `<svg${rest} style="${style}">`;
    });

    return sanitizeMathMarkup(html);
  } catch {
    const tag = inline ? 'span' : 'div';
    return `<${tag} class="math">${escapeHtml(latex)}</${tag}>`;
  }
}

function decodeBasicEntities(value: string): string {
  const fromCode = (code: number) => {
    try {
      return String.fromCodePoint(code);
    } catch {
      return '';
    }
  };

  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_match, hex: string) => fromCode(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_match, dec: string) => fromCode(Number.parseInt(dec, 10)))
    .replace(/&colon;?/gi, ':')
    .replace(/&tab;?/gi, '\t')
    .replace(/&newline;?/gi, '\n');
}

/** 约束 MathJax 生成的链接协议，防止 LaTeX \\href 注入 javascript: 等危险地址。 */
function isSafeMathUrl(raw: string): boolean {
  const compact = decodeBasicEntities(raw).replace(/[\u0000-\u001f\u007f\s]+/g, '');
  if (!compact) return false;
  const schemeMatch = /^([^/?#]*):/.exec(compact);
  if (!schemeMatch) return true;
  const scheme = schemeMatch[1].toLowerCase();
  return scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'tel';
}

function sanitizeMathMarkup(markup: string): string {
  return markup.replace(
    /(\s(?:xlink:)?href=")([^"]*)(")/gi,
    (match, _prefix: string, url: string) => (isSafeMathUrl(url) ? match : '')
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
