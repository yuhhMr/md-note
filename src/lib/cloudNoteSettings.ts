export interface CloudNoteConfig {
  enabled: boolean;
  url: string;
  username: string;
  password: string;
}

const STORAGE_KEY = 'mdnote:cloud-note';

const EMPTY: CloudNoteConfig = {
  enabled: false,
  url: '',
  username: '',
  password: ''
};

/** 云端笔记（WebDAV）配置：首期只保存在当前浏览器，不上传服务端。 */
export function loadCloudNoteConfig(): CloudNoteConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<CloudNoteConfig>;
    return {
      enabled: parsed.enabled === true,
      url: parsed.url ?? '',
      username: parsed.username ?? '',
      password: parsed.password ?? ''
    };
  } catch {
    return EMPTY;
  }
}

export function saveCloudNoteConfig(config: CloudNoteConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}
