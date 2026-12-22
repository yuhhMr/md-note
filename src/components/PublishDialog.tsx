import { useEffect, useState } from 'react';
import type { DraftItem, PublishResponse, WechatCapability } from '../../shared/types';
import { workbenchApi } from '../lib/workbenchApi';
import { Dialog } from './Dialog';

interface PublishDialogProps {
  markdown: string;
  themeId: string;
  mermaid: Record<string, string>;
  defaultTitle: string;
  draft: WechatCapability;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
  onClose: () => void;
}

type Tab = 'create' | 'drafts';

export function PublishDialog({
  markdown,
  themeId,
  mermaid,
  defaultTitle,
  draft,
  notify,
  onClose
}: PublishDialogProps) {
  const configured = draft.configured;
  const [tab, setTab] = useState<Tab>('create');
  const [title, setTitle] = useState(defaultTitle.slice(0, 64));
  const [author, setAuthor] = useState('');
  const [digest, setDigest] = useState('');
  const [directPublish, setDirectPublish] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<PublishResponse | null>(null);
  const [error, setError] = useState('');

  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [draftsLoading, setDraftsLoading] = useState(false);
  const [draftsError, setDraftsError] = useState('');

  const loadDrafts = async () => {
    setDraftsLoading(true);
    setDraftsError('');
    try {
      setDrafts(await workbenchApi.drafts());
    } catch (cause) {
      setDraftsError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setDraftsLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'drafts' && configured) {
      void loadDrafts();
    }
    // 仅在切到草稿箱时拉取，后续用刷新按钮更新。
  }, [tab, configured]);

  const submit = async () => {
    if (!title.trim()) {
      setError('标题不能为空');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const response = await workbenchApi.submitDraft({
        markdown,
        theme: themeId,
        mermaid,
        title: title.trim(),
        author: author.trim() || undefined,
        digest: digest.trim() || undefined,
        publish: directPublish
      });
      setResult(response);
      notify('已提交到公众号草稿箱', 'success');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(message);
      notify(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const publishExisting = async (item: DraftItem) => {
    if (!window.confirm(`确认群发《${item.title}》？发布后无法撤回。`)) return;
    try {
      await workbenchApi.publishDraft(item.mediaId);
      notify('已提交群发', 'success');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : String(cause), 'error');
    }
  };

  const removeExisting = async (item: DraftItem) => {
    if (!window.confirm(`删除草稿《${item.title}》？`)) return;
    try {
      await workbenchApi.deleteDraft(item.mediaId);
      setDrafts((prev) => prev.filter((draft) => draft.mediaId !== item.mediaId));
      notify('草稿已删除', 'success');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : String(cause), 'error');
    }
  };

  return (
    <Dialog
      title="发布到公众号"
      description="公众号使用独立凭证授权；登录墨笺账号不代表已获得公众号权限。"
      width={620}
      onClose={onClose}
      footer={
        tab === 'create' && configured && !result ? (
          <>
            <span className="dialog-footnote">草稿保存在公众号后台，不会立即推送</span>
            <div className="dialog-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                取消
              </button>
              <button type="button" className="btn btn-primary" onClick={submit} disabled={submitting}>
                {submitting ? '提交中…' : directPublish ? '提交并群发' : '提交到草稿箱'}
              </button>
            </div>
          </>
        ) : null
      }
    >
      <div className="tab-bar">
        <button
          type="button"
          className={tab === 'create' ? 'tab active' : 'tab'}
          onClick={() => setTab('create')}
        >
          新建草稿
        </button>
        <button
          type="button"
          className={tab === 'drafts' ? 'tab active' : 'tab'}
          onClick={() => setTab('drafts')}
        >
          草稿箱
        </button>
      </div>

      {!configured ? (
        <div className="empty-config">
          <p>服务端还没有配置公众号 AppID / AppSecret，暂时无法提交草稿。</p>
          <ul>
            <li>开发环境在 .env.dev 配置 WECHAT_MP_APP_ID 与 WECHAT_MP_APP_SECRET</li>
            <li>生产环境使用 .env.prod 或部署平台的环境变量</li>
            <li>把当前服务器的公网 IP 加入公众平台「开发 → 基本配置 → IP 白名单」</li>
            <li>保存配置并重启服务后再试；无需重复登录墨笺账号</li>
          </ul>
        </div>
      ) : tab === 'create' ? (
        result ? (
          <div className="publish-result">
            <h3>草稿已创建</h3>
            <p>
              media_id：<code>{result.mediaId}</code>
            </p>
            <p>已上传正文图片 {result.uploadedImages} 张。</p>
            <div className="dialog-actions">
              <a className="btn btn-primary" href={result.draftUrl} target="_blank" rel="noopener noreferrer">
                打开草稿编辑页
              </a>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                关闭
              </button>
            </div>
          </div>
        ) : (
          <div className="form-section">
            {error ? <div className="alert alert-error">{error}</div> : null}

            <label className="field">
              <span>标题</span>
              <input value={title} maxLength={64} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="field">
              <span>作者（可选）</span>
              <input value={author} onChange={(event) => setAuthor(event.target.value)} />
            </label>
            <label className="field">
              <span>摘要（可选）</span>
              <textarea
                rows={3}
                value={digest}
                maxLength={120}
                onChange={(event) => setDigest(event.target.value)}
                placeholder="不填则由正文自动截取"
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={directPublish}
                onChange={(event) => setDirectPublish(event.target.checked)}
              />
              <span>创建草稿后立即群发（谨慎开启）</span>
            </label>
          </div>
        )
      ) : (
        <div className="draft-list">
          <div className="draft-list-head">
            <span>最近草稿</span>
            <button type="button" className="btn btn-ghost btn-compact" onClick={loadDrafts} disabled={draftsLoading}>
              {draftsLoading ? '刷新中…' : '刷新'}
            </button>
          </div>

          {draftsError ? <div className="alert alert-error">{draftsError}</div> : null}

          {drafts.length === 0 && !draftsLoading ? (
            <p className="hint">草稿箱为空。</p>
          ) : (
            <ul>
              {drafts.map((item) => (
                <li key={item.mediaId}>
                  <div className="draft-meta">
                    <strong>{item.title}</strong>
                    <span>{item.digest || '无摘要'}</span>
                  </div>
                  <div className="draft-actions">
                    <a className="link-button" href={item.url} target="_blank" rel="noreferrer">
                      编辑
                    </a>
                    <button type="button" className="link-button" onClick={() => publishExisting(item)}>
                      群发
                    </button>
                    <button type="button" className="link-button danger" onClick={() => removeExisting(item)}>
                      删除
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  );
}
