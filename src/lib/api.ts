let sessionToken: string | null = null;

export function setApiToken(token: string | null): void {
  sessionToken = token;
}

export function getApiToken(): string | null {
  return sessionToken;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  requestId?: string;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (sessionToken) {
    headers['Authorization'] = `Bearer ${sessionToken}`;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const res = await fetch(`/api${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const json = (await res.json()) as {
    ok: boolean;
    data: T | null;
    error: { code: string; message: string; details?: unknown } | null;
    requestId?: string;
  };

  if (!res.ok || !json.ok || json.data === null) {
    throw new ApiError(
      res.status,
      json.error?.code || 'REQUEST_FAILED',
      json.error?.message || 'Request failed.',
      json.error?.details,
      json.requestId
    );
  }

  return json.data;
}

export function makeIdempotencyKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
