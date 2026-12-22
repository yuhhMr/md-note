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

        <h1>文章本天成，妙手偶得之</h1>
        <p className="empty-workspace-poem-source">陆游《文章》</p>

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
          <span>支持 .md、.txt 或拖入文件</span>
        </div>
      </div>
    </section>
  );
}
