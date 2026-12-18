/** 文字头像的固定色板：白底彩字，色彩稳定且对比度足够。 */
const AVATAR_COLORS = [
  '#c0392b',
  '#b9770e',
  '#1e8449',
  '#1a5276',
  '#6c3483',
  '#a04000',
  '#117a65',
  '#7d6608',
  '#2c3e50',
  '#884ea0'
];

interface UserAvatarProps {
  name: string;
  /** 头像地址：完整 URL、data URI 或开放平台存储相对路径 */
  src?: string;
  size?: number;
  className?: string;
}

function hashName(name: string): number {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 1_000_000;
  }
  return hash;
}

function resolveAvatar(src: string): string {
  if (!src) return '';
  if (/^(https?:|data:|blob:)/.test(src)) return src;
  if (src.startsWith('/xw-api/') || src.startsWith('/api/')) return src;
  return `/xw-api/common/file/preview?filePath=${encodeURIComponent(src)}`;
}

/**
 * 统一头像：有图用图，无图用「首字母 + 固定随机色 + 白底圆框」，
 * 尺寸固定，保证切换账号时布局不跳动。
 */
export function UserAvatar({ name, src, size = 28, className }: UserAvatarProps) {
  const url = resolveAvatar(src ?? '');
  const style = { width: size, height: size };

  if (url) {
    return <img className={`user-avatar${className ? ` ${className}` : ''}`} style={style} src={url} alt="" />;
  }

  const label = (name || '墨').trim().charAt(0).toUpperCase();
  const color = AVATAR_COLORS[hashName(name || '墨') % AVATAR_COLORS.length];

  return (
    <span
      className={`user-avatar is-letter${className ? ` ${className}` : ''}`}
      style={{
        ...style,
        background: color,
        color: '#fff',
        fontSize: Math.round(size * 0.44)
      }}
      aria-hidden="true"
    >
      {label}
    </span>
  );
}
