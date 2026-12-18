import type { EntryKind, LocalDoc, LocalFolder } from '../lib/localDocs';
import { FileExplorer } from './FileExplorer';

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
  onDelete: (kind: EntryKind, id: string) => boolean;
  onMove: (kind: EntryKind, id: string, parentId: string | null) => void;
  onJump: (index: number) => void;
  onClose: () => void;
}

/** 左侧边栏：树形文件管理 + 当前文档大纲。 */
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
  onJump,
  onClose
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <FileExplorer
        docs={docs}
        folders={folders}
        activeId={activeId}
        onSelect={onSelect}
        onClearSelection={onClearSelection}
        onCreate={onCreate}
        onRename={onRename}
        onDelete={onDelete}
        onMove={onMove}
        onClose={onClose}
      />

      <div className="sidebar-head sidebar-head-outline">
        <span>大纲</span>
      </div>

      {outline.length === 0 ? (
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
    </aside>
  );
}
