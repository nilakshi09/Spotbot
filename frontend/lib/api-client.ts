import { getAccessToken, setAccessToken } from './auth';

const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

// /api/auth/* is proxied through this site (see next.config.ts) so the
// refresh-token cookie is first-party; everything else calls the API directly.
function urlFor(path: string): string {
  return typeof window !== 'undefined' && path.startsWith('/api/auth/') ? path : `${baseUrl}${path}`;
}

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export class ApiClientError extends Error {
  constructor(public status: number, public error: ApiError) {
    super(error.message);
    this.name = 'ApiClientError';
  }
}

class ApiClient {
  // Sends a request (refreshing the access token once on 401) and returns the
  // response if it succeeded; throws ApiClientError otherwise.
  private async send(method: string, path: string, body?: unknown): Promise<Response> {
    // FormData (file uploads) sets its own multipart Content-Type. Requests without
    // a body must not claim to be JSON: the server rejects an empty JSON body.
    const isForm = body instanceof FormData;
    const headers: Record<string, string> = body && !isForm ? { 'Content-Type': 'application/json' } : {};

    const token = getAccessToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const doFetch = () =>
      fetch(urlFor(path), {
        method,
        headers,
        credentials: 'include',
        body: isForm ? body : body ? JSON.stringify(body) : undefined,
      });

    let res: Response;
    try {
      res = await doFetch();
    } catch (networkError) {
      console.error(`Network Error calling ${path}:`, networkError);
      throw new ApiClientError(503, { code: 'NETWORK_ERROR', message: 'Failed to connect to the server. Please check if the backend is running.' });
    }

    if (res.status === 401 && token) {
      const refreshed = await this.tryRefresh();
      if (!refreshed) {
        const errorData = await res.json().catch(() => ({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }));
        throw new ApiClientError(res.status, errorData.error);
      }
      headers['Authorization'] = `Bearer ${getAccessToken()}`;
      res = await doFetch();
    }

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({ error: { code: 'UNKNOWN', message: 'Request failed' } }));
      throw new ApiClientError(res.status, errorData.error);
    }

    return res;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.send(method, path, body);
    if (res.status === 204) return undefined as T;
    return res.json();
  }

  /** GET a file (e.g. a PDF) as a Blob, with the same auth handling as other calls. */
  async getBlob(path: string): Promise<Blob> {
    const res = await this.send('GET', path);
    return res.blob();
  }

  private async tryRefresh(): Promise<boolean> {
    try {
      const res = await fetch(urlFor('/api/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) return false;
      const data = await res.json();
      setAccessToken(data.accessToken);
      return true;
    } catch {
      return false;
    }
  }

  async get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, body);
  }

  /** POST a file upload (multipart form). */
  async postForm<T>(path: string, form: FormData): Promise<T> {
    return this.request<T>('POST', path, form);
  }

  async patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('PATCH', path, body);
  }

  async delete<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }
}

export const apiClient = new ApiClient();
