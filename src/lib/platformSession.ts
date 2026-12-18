const TOKEN_KEY = 'mdnote:platform-token';
const DEVICE_KEY = 'mdnote:device-id';

export function getPlatformToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setPlatformToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearPlatformToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // 隐私模式下无法访问 localStorage 时，内存态仍会由 store 清理。
  }
}

/** 密码登录会话使用的设备标识，与后端登录会话维度对应。 */
export function getDeviceId(): string {
  let deviceId: string | null = null;
  try {
    deviceId = localStorage.getItem(DEVICE_KEY);
    if (!deviceId) {
      deviceId = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, deviceId);
    }
    return deviceId;
  } catch {
    return crypto.randomUUID();
  }
}
