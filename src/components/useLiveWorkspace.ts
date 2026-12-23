'use client';
import { useCallback, useEffect, useState } from 'react';
export type LiveDocument = {
  id: string;
  root_id: string;
  revision: number;
  title: string;
  project: string;
  category: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string;
  reviewer_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  status: string;
  review_note: string;
};
export type Staff = { user_id: string; display_name: string; role: string; active?: boolean };
export type Project = {
  id: string;
  name: string;
  location: string;
  phase: string;
  progress: number;
  client_id: string | null;
  image_url: string;
  featured: boolean;
};
export type Client = { id: string; name: string; email: string; phone: string };
export type Deadline = { document_id: string; due_on: string };
export type Notification = {
  id: number;
  document_id: string;
  message: string;
  created_at: string;
  read_at: string | null;
};
export type Event = {
  id: number;
  document_id: string;
  actor_id: string;
  action: string;
  created_at: string;
};
export async function workspaceRequest(path: string, body?: unknown, retry = true): Promise<any> {
  const r = await fetch(path, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401 && retry) {
    const refreshed = await fetch('/api/admin/refresh', { method: 'POST' });
    if (refreshed.ok) return workspaceRequest(path, body, false);
  }
  const data: any = await r.json();
  if (!r.ok) throw new Error(data.error || 'Unable to complete request');
  return data;
}
export function useLiveWorkspace(enabled: boolean) {
  const [extras, setExtras] = useState({
    stars: [] as string[],
    bin: [] as string[],
    collaboration: false,
  });
  const [deadlines, setDeadlines] = useState<Deadline[]>([]),
    [notifications, setNotifications] = useState<Notification[]>([]),
    [notificationsConfigured, setNotificationsConfigured] = useState(false),
    [documents, setDocuments] = useState<LiveDocument[]>([]),
    [members, setMembers] = useState<Staff[]>([]),
    [events, setEvents] = useState<Event[]>([]),
    [projects, setProjects] = useState<Project[]>([]),
    [clients, setClients] = useState<Client[]>([]),
    [settings, setSettings] = useState({
      workspace_name: 'KONSADEM ASSOCIATES LTD',
      storage_capacity_bytes: 0,
    }),
    [session, setSession] = useState<{ user_id: string; member: Staff } | null>(null),
    [loading, setLoading] = useState(enabled),
    [error, setError] = useState(''),
    [configuration, setConfiguration] = useState(''),
    [totalBytes, setTotalBytes] = useState(0);
  const reload = useCallback(async () => {
    if (!enabled) return;
    setError('');
    try {
      const [s, d] = await Promise.all([
        workspaceRequest('/api/workspace/session'),
        workspaceRequest('/api/workspace'),
      ]);
      if (!s.authenticated) throw Error('Session expired. Refresh to sign in again.');
      setSession(s);
      setExtras({ stars: d.stars || [], bin: d.bin || [], collaboration: !!d.collaboration });
      setDocuments(d.documents);
      setDeadlines(d.deadlines || []);
      setNotifications(d.notifications || []);
      setNotificationsConfigured(d.notifications_configured === true);
      setMembers(d.members);
      setEvents(d.activity);
      setProjects(d.projects || []);
      setClients(d.clients || []);
      setSettings(
        d.settings || { workspace_name: 'KONSADEM ASSOCIATES LTD', storage_capacity_bytes: 0 },
      );
      setConfiguration(d.configuration || '');
      setTotalBytes(
        d.total_bytes ?? d.documents.reduce((n: number, r: LiveDocument) => n + Number(r.size_bytes), 0),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [enabled]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const mutate = async (body: unknown) => {
    const result = await workspaceRequest('/api/workspace', body);
    await reload();
    return result;
  };
  const upload = async (
    file: File,
    form: { title: string; project: string; reviewer_id: string; category?: string },
    base: LiveDocument | null,
    onProgress: (n: number) => void,
  ) => {
    const prepared = await workspaceRequest('/api/workspace', {
      action: 'prepare',
      name: file.name,
      size: file.size,
    });
    await new Promise<void>((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('PUT', prepared.url);
      x.setRequestHeader(
        'Content-Type',
        file.type ||
          (
            {
              pdf: 'application/pdf',
              png: 'image/png',
              jpg: 'image/jpeg',
              jpeg: 'image/jpeg',
            } as Record<string, string>
          )[file.name.split('.').pop()?.toLowerCase() || ''] ||
          'application/octet-stream',
      );
      x.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 95));
      };
      x.onload = () =>
        x.status >= 200 && x.status < 300
          ? resolve()
          : reject(Error('File transfer failed. Retry the upload.'));
      x.onerror = () => reject(Error('Upload interrupted. Retry when connected.'));
      x.send(file);
    });
    try {
      const [saved] = await mutate({
        action: 'create',
        ...form,
        name: file.name,
        size: file.size,
        path: prepared.path,
        category: base?.category || form.category || 'General',
        root_id: base?.root_id || crypto.randomUUID(),
        revision: base
          ? Math.max(...documents.filter((d) => d.root_id === base.root_id).map((d) => d.revision)) + 1
          : 1,
      });
      onProgress(100);
      return saved as LiveDocument;
    } catch (e) {
      throw Error(
        (e as Error).message + ' The transferred private file may need administrator cleanup.',
      );
    }
  };
  return {
    ...extras,
    documents,
    members,
    events,
    projects,
    clients,
    settings,
    session,
    loading,
    error,
    configuration,
    totalBytes,
    deadlines,
    notifications,
    notificationsConfigured,
    reload,
    mutate,
    upload,
  };
}
