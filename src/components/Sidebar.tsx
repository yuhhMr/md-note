import { useState } from 'react';
import type { LocalDoc } from '../lib/localDocs';
import { IconCheck, IconClose, IconDoc, IconPen, IconPlus, IconTrash } from './icons';

export interface OutlineItem {
  level: number;
  text: string;
  index: number;
}

interface SidebarProps {
  docs: LocalDoc[];
  activeId: string;
  outline: OutlineItem[];
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onJump: (index: number) => void;
  onClose: () => void;
}

/** 左侧边栏：本地文件列表 + 当前文档大纲。 */
export function Sidebar({
  docs,
  activeId,
  outline,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onJump,
  onClose
}: SidebarProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const startRename = (doc: LocalDoc) => {
    setRenamingId(doc.id);
    setDraftName(doc.name);
    setConfirmId(null);
  };

  const commitRename = () => {
    if (!renamingId) return;
    const name = draftName.trim();
    if (name) onRename(renamingId, name);
    setRenamingId(null);
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <span>文件管理器</span>
        <div className="sidebar-head-actions">
          <button type="button" className="sidebar-icon-btn" title="新建文件" onClick={onCreate}>
            <IconPlus width={14} height={14} />
          </button>
          <button type="button" className="sidebar-icon-btn" title="收起侧边栏" onClick={onClose}>
            <IconClose width={14} height={14} />
          </button>
        </div>
      </div>

      <ul className="file-list">
        {docs.map((doc) => (
          <li key={doc.id} className={doc.id === activeId ? 'is-active' : ''}>
            {renamingId === doc.id ? (
              <input
                className="file-rename"
                value={draftName}
                autoFocus
                onChange={(event) => setDraftName(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commitRename();
                  if (event.key === 'Escape') setRenamingId(null);
                }}
              />
            ) : (
              <button
                type="button"
                className="file-item"
                title={doc.name}
                onClick={() => onSelect(doc.id)}
                onDoubleClick={() => startRename(doc)}
              >
                <IconDoc width={14} height={14} />
                <span>{doc.name}</span>
              </button>
            )}

            {renamingId !== doc.id ? (
              <div className="file-actions">
                <button type="button" title="重命名" onClick={() => startRename(doc)}>
                  <IconPen width={12} height={12} />
                </button>
                <button
                  type="button"
                  className={confirmId === doc.id ? 'is-danger' : ''}
                  title={confirmId === doc.id ? '再次点击确认删除' : '删除'}
                  onClick={() => {
                    if (confirmId === doc.id) {
                      onDelete(doc.id);
                      setConfirmId(null);
                    } else {
                      setConfirmId(doc.id);
                      window.setTimeout(() => setConfirmId((current) => (current === doc.id ? null : current)), 2600);
                    }
                  }}
                >
                  {confirmId === doc.id ? <IconCheck width={12} height={12} /> : <IconTrash width={12} height={12} />}
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>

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
