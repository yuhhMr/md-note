export const WECHAT_API_BASE_URL = 'https://api.weixin.qq.com';

export const WeChatApi = {
  Auth: {
    TOKEN: '/cgi-bin/token'
  },
  OAuth: {
    ACCESS_TOKEN: '/sns/oauth2/access_token',
    USER_INFO: '/sns/userinfo'
  },
  Material: {
    UPLOAD_IMG: '/cgi-bin/media/uploadimg',
    ADD_MATERIAL: '/cgi-bin/material/add_material'
  },
  Draft: {
    ADD: '/cgi-bin/draft/add',
    DELETE: '/cgi-bin/draft/delete',
    BATCH_GET: '/cgi-bin/draft/batchget'
  },
  Publish: {
    SUBMIT: '/cgi-bin/freepublish/submit'
  }
} as const;

/** 组装微信接口 URL，access_token 必须排在 query 第一位。 */
export function buildWechatUrl(
  endpoint: string,
  accessToken?: string,
  params?: Record<string, string | number>
): string {
  const url = new URL(endpoint, WECHAT_API_BASE_URL);
  const searchParams = new URLSearchParams();

  if (accessToken !== undefined) {
    searchParams.set('access_token', accessToken);
  }
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      searchParams.set(key, String(value));
    }
  }

  url.search = searchParams.toString();
  return url.toString();
}

export interface WechatErrorBody {
  errcode: number;
  errmsg: string;
}

export function isWechatError(value: unknown): value is WechatErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as WechatErrorBody).errcode === 'number' &&
    typeof (value as WechatErrorBody).errmsg === 'string'
  );
}

/** 服务端统一错误：保留微信 errcode，方便前端展示。 */
export class WechatError extends Error {
  constructor(
    message: string,
    public readonly errcode?: number
  ) {
    super(message);
    this.name = 'WechatError';
  }
}
