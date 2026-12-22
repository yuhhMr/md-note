import { useEffect, useState } from 'react';
import type { EntryKind, EntryRef, LocalDoc, LocalFolder } from '../lib/localDocs';
import { FileExplorer } from './FileExplorer';
import { IconChevronRight } from './icons';

export interface OutlineItem {
  level: number;
  text: string;
  index: number;
}

interface SidebarProps {
  docs: LocalDoc[];
  folders: LocalFolder[];
  activeId: string | null;
  outline: OutlineItem[];
  onSelect: (id: string) => void;
  onClearSelection: () => void;
  onCreate: (kind: EntryKind, parentId: string | null, name: string) => string | null;
  onRename: (kind: EntryKind, id: string, name: string) => string | null;
  onDelete: (entries: EntryRef[]) => boolean;
  onMove: (entries: EntryRef[], parentId: string | null) => void;
  onDuplicate: (id: string) => void;
  onExport: (id: string) => void;
  onImportFiles: (files: File[], parentId: string | null) => void;
  onSave: (id: string) => void;
  onCloseDocument: () => void;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
  onJump: (index: number) => void;
}

interface CollapsedSections {
  files: boolean;
  outline: boolean;
}

const COLLAPSED_STORAGE_KEY = 'mdnote:sidebar.sections';

/** 左侧边栏：树形文件管理 + 当前文档大纲，两个面板可各自收起。 */
export function Sidebar({
  docs,
  folders,
  activeId,
  outline,
  onSelect,
  onClearSelection,
  onCreate,
  onRename,
  onDelete,
  onMove,
  onDuplicate,
  onExport,
  onImportFiles,
  onSave,
  onCloseDocument,
  notify,
  onJump
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState<CollapsedSections>(readCollapsedSections);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(collapsed));
    } catch {
      // 存储不可用时不影响面板收起交互。
    }
  }, [collapsed]);

  const toggleSection = (key: keyof CollapsedSections) => {
    setCollapsed((current) => ({ ...current, [key]: !current[key] }));
  };

  return (
    <aside className="sidebar">
      <FileExplorer
        docs={docs}
        folders={folders}
        activeId={activeId}
        collapsed={collapsed.files}
        onToggleCollapse={() => toggleSection('files')}
        onSelect={onSelect}
        onClearSelection={onClearSelection}
        onCreate={onCreate}
        onRename={onRename}
        onDelete={onDelete}
        onMove={onMove}
        onDuplicate={onDuplicate}
        onExport={onExport}
        onImportFiles={onImportFiles}
        onSave={onSave}
        onCloseDocument={onCloseDocument}
        notify={notify}
      />

      <section className={`outline-panel${collapsed.outline ? ' is-collapsed' : ''}`} aria-label="大纲">
        <div className="sidebar-head sidebar-head-outline">
          <button
            type="button"
            className="sidebar-head-toggle"
            aria-expanded={!collapsed.outline}
            onClick={() => toggleSection('outline')}
          >
            <IconChevronRight />
            <span>大纲</span>
          </button>
        </div>

        {collapsed.outline ? null : outline.length === 0 ? (
          <p className="sidebar-empty">当前文档还没有标题</p>
        ) : (
          <ul className="outline-list">
            {outline.map((item) => (
              <li key={`${item.level}-${item.index}-${item.text}`}>
                <button
                  type="button"
                  className="outline-item"
                  style={{ paddingLeft: 10 + (item.level - 1) * 12 }}
                  title={item.text}
                  onClick={() => onJump(item.index)}
                >
                  {item.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}

function readCollapsedSections(): CollapsedSections {
  try {
    const value = JSON.parse(localStorage.getItem(COLLAPSED_STORAGE_KEY) ?? '{}') as unknown;
    if (!value || typeof value !== 'object') return { files: false, outline: false };
    const record = value as Record<string, unknown>;
    return { files: record.files === true, outline: record.outline === true };
  } catch {
    return { files: false, outline: false };
  }
}
