import type {
  AddWordResponse,
  AuthResponse,
  ClientErrorCode,
  DeleteWordResponse,
  ErrorCode,
  HealthResponse,
  ListWordsResponse,
  LoginRequest,
  RegisterRequest,
  WordRecord,
} from "@wordfloat/contracts";
import type { ListWordsQuery } from "../shared/desktopApi";

/** 服务端/网络错误的统一表示，由 IPC 层转换为 ApiResult。 */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | ClientErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  timeoutMs?: number;
  baseUrl?: string;
  auth?: boolean;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const AI_TIMEOUT_MS = 60_000;

/**
 * 主进程中的服务端客户端。渲染进程不直接发请求：
 * baseUrl 从设置读取，JWT 从内存 session 读取。
 */
export class ServerApi {
  constructor(
    private readonly getBaseUrl: () => string,
    private readonly getToken: () => string | null,
  ) {}

  register(input: RegisterRequest): Promise<AuthResponse> {
    return this.request<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: input,
      auth: false,
    });
  }

  login(input: LoginRequest): Promise<AuthResponse> {
    return this.request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: input,
      auth: false,
    });
  }

  health(serverUrl?: string): Promise<HealthResponse> {
    return this.request<HealthResponse>("/api/health", {
      auth: false,
      baseUrl: serverUrl,
    });
  }

  addWord(word: string): Promise<AddWordResponse> {
    return this.request<AddWordResponse>("/api/words", {
      method: "POST",
      body: { word },
      timeoutMs: AI_TIMEOUT_MS,
    });
  }

  listWords(query: ListWordsQuery): Promise<ListWordsResponse> {
    const params = new URLSearchParams();
    if (query.q) params.set("q", query.q);
    params.set("page", String(query.page ?? 1));
    params.set("size", String(query.size ?? 20));
    return this.request<ListWordsResponse>(`/api/words?${params.toString()}`);
  }

  getWord(id: number): Promise<WordRecord> {
    return this.request<WordRecord>(`/api/words/${id}`);
  }

  removeWord(id: number): Promise<DeleteWordResponse> {
    return this.request<DeleteWordResponse>(`/api/words/${id}`, { method: "DELETE" });
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const baseUrl = (options.baseUrl ?? this.getBaseUrl()).replace(/\/+$/, "");
    if (!baseUrl) {
      throw new ApiRequestError(0, "NOT_CONFIGURED", "请先在设置中配置服务端地址");
    }

    const headers: Record<string, string> = {};
    if (options.body !== undefined) headers["content-type"] = "application/json";
    const token = options.auth === false ? null : this.getToken();
    if (token) headers.authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method: options.method ?? "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });

      const text = await response.text();
      let payload: unknown = null;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = null;
        }
      }

      if (!response.ok) {
        const apiError = extractApiError(payload);
        throw new ApiRequestError(
          response.status,
          apiError?.code ?? (response.status === 401 ? "UNAUTHORIZED" : "UNKNOWN_ERROR"),
          apiError?.message ?? `请求失败（HTTP ${response.status}）`,
        );
      }
      return payload as T;
    } catch (error) {
      if (error instanceof ApiRequestError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new ApiRequestError(0, "NETWORK_ERROR", "请求超时，请检查服务端地址与网络");
      }
      const reason = error instanceof Error ? error.message : String(error);
      throw new ApiRequestError(0, "NETWORK_ERROR", `无法连接服务端：${reason}`);
    } finally {
      clearTimeout(timeout);
    }
  }
}

function extractApiError(payload: unknown): { code?: ErrorCode; message?: string } | null {
  if (typeof payload !== "object" || payload === null || !("error" in payload)) return null;
  const error = (payload as { error: unknown }).error;
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  const message = (error as { message?: unknown }).message;
  return {
    code: typeof code === "string" ? (code as ErrorCode) : undefined,
    message: typeof message === "string" ? message : undefined,
  };
}