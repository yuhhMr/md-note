import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse
} from 'axios';

interface ResultEnvelope<T> {
  code: number;
  msg?: string;
  data: T;
}

export interface HttpHooks {
  /** 对接 Bearer Token 后端时注入访问令牌；当前 Cookie 会话无需提供。 */
  getToken?: () => string | null;
  /** 后端通过 x-refreshed-token 滑动续期时回写令牌。 */
  onTokenRefreshed?: (token: string) => void;
  /** HTTP 或业务层返回未认证时通知调用方。 */
  onUnauthorized?: (code: number) => void;
}

export class HttpRequestError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code?: number
  ) {
    super(message);
    this.name = 'HttpRequestError';
  }
}

/**
 * 统一 HTTP 入口：Cookie 凭证、可选 Bearer 令牌、Result<T> 拆包、
 * 滑动续期、写请求去重与一致的错误语义。提示文案由组件自行展示。
 */
export class HttpClient {
  private readonly instance: AxiosInstance;
  private readonly pending = new Map<string, Promise<unknown>>();

  constructor(
    private readonly hooks: HttpHooks = {},
    baseURL = '/api',
    timeout = 10_000
  ) {
    this.instance = axios.create({
      baseURL,
      timeout,
      withCredentials: true,
      headers: { 'Content-Type': 'application/json;charset=utf-8' }
    });

    this.instance.interceptors.request.use((config) => {
      const token = this.hooks.getToken?.();
      if (token) config.headers.set('Authorization', `Bearer ${token}`);
      return config;
    });
    this.instance.interceptors.response.use(
      (response) => this.onResponse(response),
      (error: AxiosError) => this.onError(error)
    );
  }

  private onResponse(response: AxiosResponse): AxiosResponse {
    const refreshedToken = response.headers['x-refreshed-token'];
    if (refreshedToken) this.hooks.onTokenRefreshed?.(String(refreshedToken));

    // Axios 的拦截器类型固定为 AxiosResponse；这里在边界完成拆包，业务方法再恢复泛型。
    if (response.config.responseType === 'blob') return response.data as AxiosResponse;

    const payload: unknown = response.data;
    if (!isResultEnvelope(payload)) return payload as AxiosResponse;

    if (payload.code !== 200) {
      if (isUnauthorized(payload.code)) this.hooks.onUnauthorized?.(payload.code);
      throw new HttpRequestError(payload.msg || `请求失败（业务码 ${payload.code}）`, response.status, payload.code);
    }
    return payload.data as AxiosResponse;
  }

  private onError(error: AxiosError): Promise<never> {
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') return Promise.reject(error);

    const payload = isRecord(error.response?.data) ? error.response.data : undefined;
    const businessCode = typeof payload?.code === 'number' ? payload.code : undefined;
    const status = error.response?.status;

    if (status === 401 || (businessCode !== undefined && isUnauthorized(businessCode))) {
      this.hooks.onUnauthorized?.(businessCode ?? 401);
    }

    let message: string;
    if (typeof payload?.error === 'string') {
      message = payload.error;
    } else if (typeof payload?.msg === 'string') {
      message = payload.msg;
    } else if (status) {
      message = `请求失败（HTTP ${status}）`;
    } else if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      message = '请求超时，请稍后重试';
    } else {
      message = '无法连接服务器，请检查网络后重试';
    }

    return Promise.reject(new HttpRequestError(message, status, businessCode));
  }

  get<T>(path: string, config: AxiosRequestConfig = {}): Promise<T> {
    return this.instance.get(path, config) as unknown as Promise<T>;
  }

  post<T>(path: string, data?: unknown, config: AxiosRequestConfig = {}): Promise<T> {
    return this.write<T>({ ...config, method: 'POST', url: path, data });
  }

  put<T>(path: string, data?: unknown, config: AxiosRequestConfig = {}): Promise<T> {
    return this.write<T>({ ...config, method: 'PUT', url: path, data });
  }

  delete<T>(path: string, config: AxiosRequestConfig = {}): Promise<T> {
    return this.write<T>({ ...config, method: 'DELETE', url: path });
  }

  /** 重复写请求共享 Promise；带 AbortSignal 的渲染请求不参与去重。 */
  private write<T>(config: AxiosRequestConfig): Promise<T> {
    if (config.signal) return this.instance.request(config) as unknown as Promise<T>;

    const key = `${config.method}:${config.url}:${JSON.stringify(config.data ?? null)}:${JSON.stringify(config.params ?? null)}`;
    const existing = this.pending.get(key);
    if (existing) return existing as Promise<T>;

    const promise = (this.instance.request(config) as unknown as Promise<T>).finally(() => {
      this.pending.delete(key);
    });
    this.pending.set(key, promise);
    return promise;
  }
}

export const http = new HttpClient();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

function isResultEnvelope(value: unknown): value is ResultEnvelope<unknown> {
  return isRecord(value) && typeof value.code === 'number' && ('data' in value || 'msg' in value);
}

function isUnauthorized(code: number): boolean {
  return code === 401 || code === 401001 || code === 401002 || code === 401003 || code === 401004;
}
