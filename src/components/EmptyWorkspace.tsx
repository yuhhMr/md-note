import { useState } from 'react';
import quotesData from '../data/quotes.json';
import type { QuoteTag } from '../lib/quoteCategories';
import { IconDoc, IconFilePlus, IconHeart, IconRefresh, IconUpload } from './icons';

interface EmptyWorkspaceProps {
  onCreate: () => void;
  onImportFile: (file: File) => void;
}

interface Quote {
  id: string;
  text: string;
  author: string;
  source: string;
  tag: QuoteTag;
  likes: number;
}

const QUOTES = quotesData as Quote[];
const LIKED_QUOTES_STORAGE_KEY = 'mdnote:quote-liked-ids';

function pickNextQuote(current: number): number {
  if (QUOTES.length <= 1) return current;
  let next = Math.floor(Math.random() * QUOTES.length);
  if (next === current) next = (next + 1) % QUOTES.length;
  return next;
}

function formatLikeCount(count: number): string {
  if (count >= 1000) return '999+';
  return String(count);
}

function readLikedQuoteIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(LIKED_QUOTES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

function saveLikedQuoteIds(ids: Set<string>) {
  try {
    window.localStorage.setItem(LIKED_QUOTES_STORAGE_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // 本地存储不可用时仅保留当前会话内的点赞状态。
  }
}

export function EmptyWorkspace({ onCreate, onImportFile }: EmptyWorkspaceProps) {
  const [dragging, setDragging] = useState(false);
  const [quoteIndex, setQuoteIndex] = useState(() => Math.floor(Math.random() * QUOTES.length));
  const [likedQuoteIds, setLikedQuoteIds] = useState<Set<string>>(readLikedQuoteIds);
  const quote = QUOTES[quoteIndex] ?? QUOTES[0];
  const isLiked = likedQuoteIds.has(quote.id);
  const likeCount = quote.likes + (isLiked ? 1 : 0);

  const toggleLike = () => {
    setLikedQuoteIds((current) => {
      const next = new Set(current);
      if (next.has(quote.id)) next.delete(quote.id);
      else next.add(quote.id);
      saveLikedQuoteIds(next);
      return next;
    });
  };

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

        <div className="empty-workspace-quote" key={quoteIndex}>
          <h1>{quote.text}</h1>
          <div className="empty-quote-meta">
            <span className="empty-workspace-poem-source">—— {quote.author}{quote.source}</span>
            <span className="empty-quote-actions">
              <button
                type="button"
                className={`empty-quote-like${isLiked ? ' is-liked' : ''}`}
                aria-label={isLiked ? `取消点赞（${likeCount}）` : `点赞（${likeCount}）`}
                aria-pressed={isLiked}
                onClick={toggleLike}
              >
                <IconHeart width={12} height={12} />
                {likeCount > 0 ? (
                  <span className="empty-quote-like-count">{formatLikeCount(likeCount)}</span>
                ) : null}
              </button>
              <span className="empty-quote-actions-divider" aria-hidden="true" />
              <button
                type="button"
                className="empty-quote-refresh has-tooltip"
                data-tooltip="换一句"
                aria-label="刷新名句"
                onClick={() => setQuoteIndex(pickNextQuote)}
              >
                <IconRefresh width={12} height={12} />
              </button>
            </span>
          </div>
        </div>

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
