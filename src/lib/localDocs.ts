export interface LocalDoc {
  id: string;
  name: string;
  content: string;
  updatedAt: number;
}

export interface DocsState {
  docs: LocalDoc[];
  activeId: string;
}

const STORAGE_KEY = 'mdnote:docs.v1';

/** 多文档本地存储：首次使用时用当前草稿内容播种第一个文件。 */
export function loadDocs(seedContent: string): DocsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DocsState>;
      const docs = Array.isArray(parsed.docs) ? parsed.docs.filter(isDoc) : [];
      if (docs.length > 0) {
        const activeId = docs.some((doc) => doc.id === parsed.activeId) ? String(parsed.activeId) : docs[0].id;
        return { docs, activeId };
      }
    }
  } catch {
    // 解析失败时回退到新文档，避免阻塞工作台。
  }

  const doc = createDoc('未命名.md', seedContent);
  return { docs: [doc], activeId: doc.id };
}

export function saveDocs(state: DocsState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 隐私模式下写入失败，本次会话仍可继续编辑。
  }
}

export function createDoc(name = '未命名.md', content = ''): LocalDoc {
  return {
    id: crypto.randomUUID(),
    name,
    content,
    updatedAt: Date.now()
  };
}

function isDoc(value: unknown): value is LocalDoc {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Partial<LocalDoc>;
  return typeof doc.id === 'string' && typeof doc.name === 'string' && typeof doc.content === 'string';
}
