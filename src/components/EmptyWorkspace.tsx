import { useCallback, useEffect, useRef, useState } from 'react';
import { QUOTE_TAG_WEIGHTS, type QuoteTag } from '../lib/quoteCategories';
import {
  formatQuoteLikeCount,
  GUEST_QUOTES,
  MAX_TOTAL_QUOTE_LIKES,
  MAX_USER_QUOTE_LIKES,
  readGuestQuoteLikes,
  saveGuestQuoteLikes,
  type GuestQuote,
  type GuestQuoteLikes
} from '../lib/quotes';
import { noteQuotesApi } from '../lib/noteQuotesApi';
import { getPlatformToken } from '../lib/platformSession';
import { useAuthStore } from '../stores/authStore';
import type { ToastItem } from './Toaster';
import { IconDoc, IconFilePlus, IconHeart, IconRefresh, IconUpload } from './icons';

interface EmptyWorkspaceProps {
  onCreate: () => void;
  onImportFile: (file: File) => void;
  notify?: (text: string, type?: ToastItem['type']) => void;
}

interface DisplayQuote {
  id: string | number;
  text: string;
  author: string;
  source: string;
  tag: QuoteTag;
  likes: number;
  userLikes: number;
}

interface PendingLikeOp {
  id: number;
  delta: 1 | -1;
}

const RECENT_QUOTE_LIMIT = 5;
const RAPID_LIKE_WINDOW_MS = 1200;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function quoteWeight(tag: QuoteTag, likes: number): number {
  const tagWeight = QUOTE_TAG_WEIGHTS[tag] ?? 1;
  const likeBoost = 1 + Math.log1p(Math.max(0, likes)) * 0.5;
  return tagWeight * likeBoost;
}

function guestQuoteView(quote: GuestQuote, guestLikes: GuestQuoteLikes): DisplayQuote {
  const count = clamp(guestLikes[quote.id] ?? 0, 0, MAX_USER_QUOTE_LIKES);
  return { ...quote, likes: count, userLikes: count };
}

function pickGuestQuoteIndex(
  quotes: readonly GuestQuote[],
  guestLikes: GuestQuoteLikes,
  currentIndex: number,
  recentIds: string[]
): number {
  if (quotes.length <= 1) return 0;

  let candidates = quotes
    .map((quote, index) => ({ quote, index }))
    .filter(({ quote, index }) => index !== currentIndex && !recentIds.includes(quote.id));
  if (candidates.length === 0) {
    candidates = quotes
      .map((quote, index) => ({ quote, index }))
      .filter(({ index }) => index !== currentIndex);
  }
  if (candidates.length === 0) return currentIndex;

  const weights = candidates.map(({ quote }) => quoteWeight(quote.tag, guestLikes[quote.id] ?? 0));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = Math.random() * totalWeight;
  for (let index = 0; index < candidates.length; index += 1) {
    roll -= weights[index];
    if (roll <= 0) return candidates[index].index;
  }
  return candidates[candidates.length - 1].index;
}

export function EmptyWorkspace({ onCreate, onImportFile, notify }: EmptyWorkspaceProps) {
  const user = useAuthStore((state) => state.user);
  const isPlatformMode = user?.source === 'platform' && Boolean(getPlatformToken());
  const modeKey = isPlatformMode ? `platform:${user?.userId ?? ''}` : 'guest';

  const [dragging, setDragging] = useState(false);
  const [guestLikes, setGuestLikes] = useState<GuestQuoteLikes>(() => readGuestQuoteLikes());
  const [guestIndex, setGuestIndex] = useState(() =>
    pickGuestQuoteIndex(GUEST_QUOTES, readGuestQuoteLikes(), -1, [])
  );
  const [platformQuote, setPlatformQuote] = useState<DisplayQuote | null>(null);
  const [platformLoading, setPlatformLoading] = useState(false);
  const [platformError, setPlatformError] = useState<string | null>(null);
  const [likeAnimTick, setLikeAnimTick] = useState(0);
  const [likeBurstTick, setLikeBurstTick] = useState(0);

  const recentQuoteIdsRef = useRef<Array<string | number>>([]);
  const lastLikeClickRef = useRef(0);
  const previousModeKeyRef = useRef<string | null>(null);

  const platformFetchSeqRef = useRef(0);
  const platformSessionRef = useRef(0);
  const confirmedQuoteRef = useRef<DisplayQuote | null>(null);
  const pendingOpsRef = useRef<PendingLikeOp[]>([]);
  const opSeqRef = useRef(0);
  const processingRef = useRef(false);

  const guestQuote = GUEST_QUOTES[guestIndex] ?? GUEST_QUOTES[0];
  const quote: DisplayQuote | null = isPlatformMode
    ? platformQuote
    : guestQuoteView(guestQuote, guestLikes);

  const applyPendingDisplay = () => {
    const base = confirmedQuoteRef.current;
    if (!base) return;
    let userLikes = base.userLikes;
    let likes = base.likes;
    for (const op of pendingOpsRef.current) {
      userLikes = clamp(userLikes + op.delta, 0, MAX_USER_QUOTE_LIKES);
      likes = clamp(likes + op.delta, 0, MAX_TOTAL_QUOTE_LIKES);
    }
    setPlatformQuote({ ...base, likes, userLikes });
  };

  const processPending = async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    try {
      while (true) {
        const confirmed = confirmedQuoteRef.current;
        const op = pendingOpsRef.current[0];
        if (!confirmed || !op) break;

        const session = platformSessionRef.current;
        try {
          const result = await noteQuotesApi.adjustLike(Number(confirmed.id), op.delta);
          if (platformSessionRef.current !== session) continue;
          confirmedQuoteRef.current = {
            ...result,
            likes: Math.max(0, result.likes ?? 0),
            userLikes: Math.max(0, result.userLikes ?? 0)
          };
          pendingOpsRef.current = pendingOpsRef.current.filter((item) => item.id !== op.id);
          applyPendingDisplay();
        } catch (cause) {
          if (platformSessionRef.current !== session) continue;
          pendingOpsRef.current = [];
          applyPendingDisplay();
          notify?.(cause instanceof Error ? cause.message : '点赞失败，请稍后重试', 'error');
          break;
        }
      }
    } finally {
      processingRef.current = false;
      if (pendingOpsRef.current.length > 0 && confirmedQuoteRef.current) {
        void processPending();
      }
    }
  };

  const loadPlatformQuote = useCallback(
    async (excludeIds: Array<string | number>, previousId?: string | number) => {
      const fetchSeq = ++platformFetchSeqRef.current;
      setPlatformLoading(true);
      setPlatformError(null);
      try {
        const item = await noteQuotesApi.recommend(excludeIds);
        if (fetchSeq !== platformFetchSeqRef.current) return;

        const display: DisplayQuote = {
          ...item,
          likes: Math.max(0, item.likes ?? 0),
          userLikes: clamp(item.userLikes ?? 0, 0, MAX_USER_QUOTE_LIKES)
        };
        platformSessionRef.current += 1;
        confirmedQuoteRef.current = display;
        pendingOpsRef.current = [];
        setPlatformQuote(display);

        if (previousId !== undefined) {
          const recent = recentQuoteIdsRef.current.filter((id) => id !== previousId);
          recent.push(previousId);
          recentQuoteIdsRef.current = recent.slice(-RECENT_QUOTE_LIMIT);
        }
        lastLikeClickRef.current = 0;
        setLikeAnimTick(0);
        setLikeBurstTick(0);
      } catch (cause) {
        if (fetchSeq !== platformFetchSeqRef.current) return;
        const message = cause instanceof Error ? cause.message : '名句加载失败，请稍后重试';
        setPlatformError(message);
        if (confirmedQuoteRef.current) notify?.(message, 'error');
      } finally {
        if (fetchSeq === platformFetchSeqRef.current) setPlatformLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    if (previousModeKeyRef.current === modeKey) return;
    const previous = previousModeKeyRef.current;
    previousModeKeyRef.current = modeKey;

    recentQuoteIdsRef.current = [];
    lastLikeClickRef.current = 0;
    setLikeAnimTick(0);
    setLikeBurstTick(0);

    platformFetchSeqRef.current += 1;
    platformSessionRef.current += 1;
    confirmedQuoteRef.current = null;
    pendingOpsRef.current = [];

    if (isPlatformMode) {
      setPlatformQuote(null);
      setPlatformError(null);
      void loadPlatformQuote([]);
      return;
    }

    setPlatformLoading(false);
    setPlatformError(null);
    setPlatformQuote(null);
    if (previous !== null) {
      const stored = readGuestQuoteLikes();
      setGuestLikes(stored);
      setGuestIndex(pickGuestQuoteIndex(GUEST_QUOTES, stored, -1, []));
    }
  }, [isPlatformMode, loadPlatformQuote, modeKey]);

  const handleLike = () => {
    if (!quote) return;
    if (isPlatformMode && platformLoading) return;

    const now = Date.now();
    const rapid = now - lastLikeClickRef.current <= RAPID_LIKE_WINDOW_MS;
    lastLikeClickRef.current = now;

    if (!isPlatformMode) {
      const quoteId = guestQuote.id;
      const previous = guestLikes[quoteId] ?? 0;
      const shouldCancel = previous > 0 && !rapid;

      if (shouldCancel) {
        const nextLikes = { ...guestLikes };
        const nextCount = previous - 1;
        if (nextCount > 0) nextLikes[quoteId] = nextCount;
        else delete nextLikes[quoteId];
        saveGuestQuoteLikes(nextLikes);
        setGuestLikes(nextLikes);
        setLikeAnimTick(0);
        setLikeBurstTick(0);
        return;
      }

      if (previous >= MAX_USER_QUOTE_LIKES) return;
      const nextLikes = { ...guestLikes, [quoteId]: previous + 1 };
      saveGuestQuoteLikes(nextLikes);
      setGuestLikes(nextLikes);
      setLikeAnimTick((tick) => tick + 1);
      setLikeBurstTick((tick) => tick + 1);
      return;
    }

    const base = confirmedQuoteRef.current;
    if (!base) return;

    let currentUserLikes = base.userLikes;
    let currentTotalLikes = base.likes;
    for (const op of pendingOpsRef.current) {
      currentUserLikes = clamp(currentUserLikes + op.delta, 0, MAX_USER_QUOTE_LIKES);
      currentTotalLikes = clamp(currentTotalLikes + op.delta, 0, MAX_TOTAL_QUOTE_LIKES);
    }

    const shouldCancel = currentUserLikes > 0 && !rapid;
    let delta: 1 | -1;
    if (shouldCancel) {
      delta = -1;
      setLikeAnimTick(0);
      setLikeBurstTick(0);
    } else {
      if (currentUserLikes >= MAX_USER_QUOTE_LIKES) return;
      if (currentTotalLikes >= MAX_TOTAL_QUOTE_LIKES) return;
      delta = 1;
      setLikeAnimTick((tick) => tick + 1);
      setLikeBurstTick((tick) => tick + 1);
    }

    pendingOpsRef.current = [...pendingOpsRef.current, { id: ++opSeqRef.current, delta }];
    applyPendingDisplay();
    void processPending();
  };

  const refreshQuote = () => {
    if (isPlatformMode) {
      if (platformLoading) return;
      const excludeIds: Array<string | number> = [];
      const currentId = platformQuote?.id;
      if (currentId !== undefined) excludeIds.push(currentId);
      for (const id of recentQuoteIdsRef.current) {
        if (!excludeIds.includes(id)) excludeIds.push(id);
      }
      void loadPlatformQuote(excludeIds, currentId);
      return;
    }

    const currentId = guestQuote.id;
    const recent = [
      ...recentQuoteIdsRef.current.filter((id) => id !== currentId).map(String),
      currentId
    ].slice(-RECENT_QUOTE_LIMIT);
    recentQuoteIdsRef.current = recent;
    setGuestIndex(pickGuestQuoteIndex(GUEST_QUOTES, guestLikes, guestIndex, recent));
    setLikeAnimTick(0);
    setLikeBurstTick(0);
    lastLikeClickRef.current = 0;
  };

  const myLikeCount = quote?.userLikes ?? 0;
  const isLiked = myLikeCount > 0;
  const likeCount = quote?.likes ?? 0;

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

        {quote ? (
          <div className="empty-workspace-quote" key={String(quote.id)}>
            <h1>{quote.text}</h1>
            <div className="empty-quote-meta">
              <span className="empty-workspace-poem-source">—— {quote.author}{quote.source}</span>
              <span className="empty-quote-actions">
                <button
                  type="button"
                  className={`empty-quote-like${isLiked ? ' is-liked' : ''}`}
                  aria-label={isLiked ? `取消点赞（${formatQuoteLikeCount(likeCount)}）` : `点赞（${formatQuoteLikeCount(likeCount)}）`}
                  aria-pressed={isLiked}
                  onClick={handleLike}
                >
                  <span
                    key={`heart-${quote.id}-${likeAnimTick}`}
                    className={`empty-quote-heart${isLiked ? ' is-liked' : ''}${likeAnimTick > 0 ? ' is-popping' : ''}`}
                  >
                    <IconHeart width={12} height={12} />
                  </span>
                  <span
                    key={`count-${quote.id}-${likeAnimTick}`}
                    className={`empty-quote-like-count${likeAnimTick > 0 && isLiked ? ' is-popping' : ''}`}
                  >
                    {formatQuoteLikeCount(likeCount)}
                  </span>
                  {likeBurstTick > 0 ? (
                    <span
                      key={`burst-${quote.id}-${likeBurstTick}`}
                      className="empty-quote-like-burst"
                      aria-hidden="true"
                    >
                      +1
                    </span>
                  ) : null}
                </button>
                <span className="empty-quote-actions-divider" aria-hidden="true" />
                <button
                  type="button"
                  className="empty-quote-refresh has-tooltip"
                  data-tooltip="换一句"
                  aria-label="刷新名句"
                  onClick={refreshQuote}
                >
                  <IconRefresh width={12} height={12} />
                </button>
              </span>
            </div>
          </div>
        ) : (
          <div className="empty-workspace-quote">
            <h1>{platformError ? '暂未取到诗句' : '正在挑选诗句…'}</h1>
            <div className="empty-quote-meta">
              <span className="empty-workspace-poem-source">
                {platformError ?? '正在加载推荐诗词'}
              </span>
              <span className="empty-quote-actions">
                <button
                  type="button"
                  className="empty-quote-refresh has-tooltip"
                  data-tooltip="换一句"
                  aria-label="刷新名句"
                  onClick={refreshQuote}
                >
                  <IconRefresh width={12} height={12} />
                </button>
              </span>
            </div>
          </div>
        )}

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
