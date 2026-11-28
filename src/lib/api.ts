import type { CadModel, ExportFile, Job, Mode, Project, Quality, Report, Settings } from './types';

const TOKEN_KEY = 'image-to-cad:owner-token';

export function getToken(): string | null { return localStorage.getItem(TOKEN_KEY); }
export function saveToken(token: string) { localStorage.setItem(TOKEN_KEY, token); }

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = { ...(options.headers as Record<string, string> || {}) };
  if (options.body) headers['Content-Type'] = 'application/json';
  if (token) headers['X-Project-Token'] = token;
  let res: Response;
  try { res = await fetch(path, { ...options, headers }); }
  catch { throw new Error('Network error: the server could not be reached'); }
  let data: any = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data as T;
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('The file could not be read'));
    reader.readAsDataURL(file);
  });
}

export const api = {
  async upload(file: File): Promise<Project & { token: string }> {
    const fileBase64 = await readAsBase64(file);
    const result = await request<Project & { token: string }>('/api/upload', {
      method: 'POST', body: JSON.stringify({ fileName: file.name, mime: file.type, fileBase64 }),
    });
    saveToken(result.token);
    return result;
  },
  projects: () => request<Project[]>('/api/projects'),
  project: (id: string) => request<Project>(`/api/projects?id=${encodeURIComponent(id)}`),
  updateProject: (patch: Partial<Project> & { id: string }) => request<Project>('/api/projects', { method: 'PUT', body: JSON.stringify(patch) }),
  deleteProject: (id: string) => request<{ ok: boolean }>('/api/projects', { method: 'DELETE', body: JSON.stringify({ id }) }),
  source: async (id: string) => {
    const res = await fetch(`/api/source?id=${encodeURIComponent(id)}`, { headers: { 'X-Project-Token': getToken() || '' } });
    if (!res.ok) throw new Error('Original image could not be loaded');
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
  preview: (id: string, mode: Mode, settings: Settings) => request<{ preview: string; quality: Quality }>('/api/preview', { method: 'POST', body: JSON.stringify({ id, mode, settings }) }),
  createJob: (id: string, mode: Mode, settings: Settings) => request<Job>('/api/jobs', { method: 'POST', body: JSON.stringify({ id, mode, settings }) }),
  job: (id: string) => request<Job>(`/api/jobs?id=${encodeURIComponent(id)}`),
  step: (id: string) => request<Job>('/api/job-step', { method: 'POST', body: JSON.stringify({ id }) }),
  cancelJob: (id: string) => request<Job>('/api/jobs', { method: 'PUT', body: JSON.stringify({ id, action: 'cancel' }) }),
  retryJob: (id: string) => request<Job>('/api/jobs', { method: 'PUT', body: JSON.stringify({ id, action: 'retry' }) }),
  models: (id: string) => request<{ current: CadModel | null; versions: Array<{ id: string; version: number; created_at: string; model: CadModel }> }>(`/api/model?id=${encodeURIComponent(id)}`),
  saveModel: (id: string, model: CadModel) => request<{ version: number }>('/api/model', { method: 'POST', body: JSON.stringify({ id, model }) }),
  createExport: (id: string, model: CadModel, filename: string, includeSource: boolean) => request<{ files: ExportFile[]; report: Report }>('/api/export', { method: 'POST', body: JSON.stringify({ id, model, filename, includeSource }) }),
  exports: (id: string) => request<ExportFile[]>(`/api/export?id=${encodeURIComponent(id)}`),
  clearExports: (id: string) => request<{ ok: boolean }>('/api/export', { method: 'DELETE', body: JSON.stringify({ id }) }),
  dwgStatus: () => request<{ enabled: boolean; reason: string; guidance: string }>('/api/dwg'),
  health: () => request<Record<string, unknown>>('/api/health'),
};

export function downloadUrl(id: string) {
  const token = getToken() || '';
  return `/api/download?id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`;
}
