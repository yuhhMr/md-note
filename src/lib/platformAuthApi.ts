import JSEncrypt from 'jsencrypt';
import { HttpClient } from './httpClient';
import {
  clearPlatformToken,
  getDeviceId,
  getPlatformToken,
  setPlatformToken
} from './platformSession';

export interface PlatformUser {
  userId: number | null;
  username: string;
  nickname: string;
  avatar: string;
}

export interface CaptchaImage {
  img: string;
  uuid: string;
}

export interface PasswordLoginInput {
  username: string;
  password: string;
  captchaCode: string;
  captchaKey: string;
}

interface LoginResponse {
  token: string;
}

interface PlatformUserResponse {
  userId?: number;
  username?: string;
  nickname?: string;
  avatar?: string;
}

const platformHttp = new HttpClient(
  {
    getToken: getPlatformToken,
    onTokenRefreshed: setPlatformToken,
    onUnauthorized: clearPlatformToken
  },
  '/xw-api'
);

/** 开放平台（xw-platform）只承担账号注册与密码登录；微信扫码由墨笺微信服务独立处理。 */
export const platformAuthApi = {
  getCaptcha: () =>
    platformHttp.get<CaptchaImage>('/auth/captcha', {
      params: { _t: Date.now() }
    }),

  login: async (input: PasswordLoginInput): Promise<string> => {
    const publicKey = await platformHttp.get<string>('/auth/public-key');
    const encryptor = new JSEncrypt();
    encryptor.setPublicKey(
      `-----BEGIN PUBLIC KEY-----\n${publicKey}\n-----END PUBLIC KEY-----`
    );
    const encryptedPassword = encryptor.encrypt(input.password);
    if (!encryptedPassword) throw new Error('密码加密失败，请刷新页面后重试。');

    const result = await platformHttp.post<LoginResponse>('/auth/login', {
      username: input.username,
      encryptedPassword,
      deviceId: getDeviceId(),
      captchaKey: input.captchaKey,
      captchaCode: input.captchaCode,
      rememberMe: true
    });
    if (!result.token) throw new Error('开放平台未返回登录凭证，请稍后重试。');
    return result.token;
  },

  getCurrentUser: async (): Promise<PlatformUser> => {
    const result = await platformHttp.get<PlatformUserResponse>('/auth/info');
    return {
      userId: result.userId ?? null,
      username: result.username ?? '',
      nickname: result.nickname || result.username || '墨笺用户',
      avatar: result.avatar ?? ''
    };
  },

  logout: () => platformHttp.post<unknown>('/auth/logout')
};
