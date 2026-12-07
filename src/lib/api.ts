let authTokenMemory: string | null = null;

export function setAuthToken(token: string | null): void {
  authTokenMemory = token;
}

export function getAuthToken(): string | null {
  return authTokenMemory;
}

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'throwawaymail.com',
  'sharklasers.com',
  'trashmail.com',
  'getnada.com',
  'dispostable.com',
]);

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export function validateEmailClient(rawEmail: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized, error: 'Email address is required.' };
  }
  if (normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Enter a valid email address (for example, registrar@institution.edu).',
    };
  }
  const domain = normalized.split('@')[1] || '';
  const tld = domain.split('.').pop() || '';
  if (tld.length < 2) {
    return {
      valid: false,
      normalized,
      error: 'Email domain must include a valid top-level domain.',
    };
  }
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      valid: false,
      normalized,
      error: 'Disposable email domains are blocked. Use an official or personal inbox.',
    };
  }
  return { valid: true, normalized };
}

export class ApiError extends Error {
  status: number;
  data?: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (authTokenMemory) {
    headers.Authorization = `Bearer ${authTokenMemory}`;
  }

  const response = await fetch(`/api${path}`, {
    method: options.method || 'GET',
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => ({})) : null;

  if (!response.ok) {
    const fallbackMessage =
      response.status === 404 && !isJson
        ? 'Backend API route not reachable. Ensure the latest server and vercel.json files are deployed.'
        : `Request failed with status ${response.status}`;
    throw new ApiError(
      typeof data?.error === 'string' ? data.error : fallbackMessage,
      response.status,
      data
    );
  }
  return (data ?? {}) as T;
}

export function formatDateShort(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTimeShort(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
