"use client";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    throw new ApiError(payload?.error ?? `Request failed (${response.status})`, response.status, payload?.code);
  }
  return payload.data as T;
}

export const api = {
  get: <T>(url: string) => request<T>("GET", url),
  post: <T>(url: string, body?: unknown) => request<T>("POST", url, body ?? {}),
  patch: <T>(url: string, body?: unknown) => request<T>("PATCH", url, body ?? {}),
  put: <T>(url: string, body?: unknown) => request<T>("PUT", url, body ?? {}),
  delete: <T>(url: string, body?: unknown) => request<T>("DELETE", url, body),
};

/** Uploads one file through the media endpoint (multipart, not JSON). */
export async function uploadMedia(scenarioId: string, file: File) {
  const form = new FormData();
  form.set("scenarioId", scenarioId);
  form.set("file", file);
  const response = await fetch("/api/simulations/media", { method: "POST", body: form });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    throw new ApiError(payload?.error ?? "Upload failed", response.status, payload?.code);
  }
  return payload.data as { id: string; url: string; type: string; alt: string | null; altAr: string | null };
}
