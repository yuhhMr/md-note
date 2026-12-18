import { HttpClient } from './httpClient';
import { clearPlatformToken, getPlatformToken, setPlatformToken } from './platformSession';

export interface PlatformProfile {
  userId: number;
  username: string;
  nickname: string;
  avatar: string;
  email: string;
  phone: string;
  sex: string;
}

interface ProfileResponse {
  userId?: number;
  username?: string;
  nickname?: string;
  avatar?: string;
  email?: string;
  phone?: string;
  sex?: string | number;
}

const userHttp = new HttpClient(
  {
    getToken: getPlatformToken,
    onTokenRefreshed: setPlatformToken,
    onUnauthorized: clearPlatformToken
  },
  '/xw-api'
);

/** 开放平台个人资料接口，与玄武 UserController / FileController 对齐。 */
export const platformUserApi = {
  getProfile: async (userId: number): Promise<PlatformProfile> => {
    const result = await userHttp.get<ProfileResponse>(`/system/user/${userId}`);
    return {
      userId: result.userId ?? userId,
      username: result.username ?? '',
      nickname: result.nickname ?? '',
      avatar: result.avatar ?? '',
      email: result.email ?? '',
      phone: result.phone ?? '',
      sex: String(result.sex ?? '2')
    };
  },

  updateProfile: (profile: PlatformProfile) =>
    userHttp.put<unknown>(`/system/user/${profile.userId}`, profile),

  changePassword: (userId: number, oldPassword: string, newPassword: string) =>
    userHttp.put<unknown>(`/system/user/${userId}/password`, { oldPassword, newPassword }),

  /** 重置密码：PUT /system/user/{id}/password/reset，只需新密码。 */
  resetPassword: (userId: number, newPassword: string) =>
    userHttp.put<unknown>(`/system/user/${userId}/password/reset`, { newPassword }),

  /** 上传头像（FormData 交给浏览器设置 boundary），返回存储相对路径。 */
  uploadAvatar: async (file: File): Promise<string> => {
    const form = new FormData();
    form.append('file', file);
    form.append('bizType', 'avatar');

    const token = getPlatformToken();
    const response = await fetch('/xw-api/common/file/upload', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form
    });
    const payload = (await response.json()) as { code?: number; msg?: string; data?: string };
    if (payload.code !== 200 || !payload.data) {
      throw new Error(payload.msg || '头像上传失败，请稍后重试。');
    }
    return payload.data;
  }
};
