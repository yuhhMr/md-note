import { useState } from 'react';
import { IconDoc, IconFilePlus, IconUpload } from './icons';

interface EmptyWorkspaceProps {
  onCreate: () => void;
  onImportFile: (file: File) => void;
}

export function EmptyWorkspace({ onCreate, onImportFile }: EmptyWorkspaceProps) {
  const [dragging, setDragging] = useState(false);

  return (
    <section
      className={`empty-workspace${dragging ? ' is-dragging' : ''}`}
      aria-label="空工作台"
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) onImportFile(file);
      }}
    >
      <div className="empty-workspace-content">
        <div className="empty-workspace-mark" aria-hidden="true">
          <span className="empty-sheet empty-sheet-back" />
          <span className="empty-sheet empty-sheet-middle" />
          <span className="empty-sheet empty-sheet-front">
            <IconDoc width={34} height={34} />
            <span className="empty-sheet-line is-long" />
            <span className="empty-sheet-line" />
            <span className="empty-sheet-line is-short" />
          </span>
          <span className="empty-ink-dot" />
        </div>

        <span className="empty-workspace-eyebrow">墨笺 · Markdown 工作台</span>
        <h1>从一篇文档开始</h1>
        <p>新建空白文档，或导入已有 Markdown 继续书写</p>

        <div className="empty-workspace-actions">
          <button type="button" className="btn btn-primary" onClick={onCreate}>
            <IconFilePlus width={16} height={16} />
            新建文件
          </button>
          <label className="btn btn-quiet">
            <IconUpload width={16} height={16} />
            导入文档
            <input
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onImportFile(file);
                event.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="empty-workspace-hints">
          <span>支持 .md、.markdown、.txt</span>
          <span className="empty-hint-divider" />
          <span>{dragging ? '松开即可导入' : '也可以将文件拖到这里'}</span>
        </div>
      </div>
    </section>
  );
}
