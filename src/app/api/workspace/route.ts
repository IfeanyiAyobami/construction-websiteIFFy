import { NextResponse } from 'next/server';
import { requireWorkspace, uuid } from '@/lib/dms';
import { sb, config } from '@/lib/cms';
import { jsonGuard } from '../admin/_security';
const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
export async function GET(req: Request) {
  try {
    const a = await requireWorkspace();
    if (!a) return error('Workspace access required', 401);
    const thread = new URL(req.url).searchParams.get('thread');
    if (thread) {
      if (!uuid(thread)) return error('Invalid revision.');
      const rows = await sb(
        '/rest/v1/dms_comments?select=*&document_id=eq.' + thread + '&order=id.desc&limit=1000',
        a.token,
      );
      if (!rows.ok) return error('Comments unavailable. Check migration 007.', 503);
      return NextResponse.json((await rows.json()).reverse(), {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    const responses = await Promise.all([
      sb('/rest/v1/dms_documents?select=*&order=created_at.desc&limit=1000', a.token),
      sb('/rest/v1/dms_members?select=user_id,display_name,role,active', a.token),
      sb('/rest/v1/dms_activity?select=*&order=created_at.desc&limit=100', a.token),
    ]);
    if (responses.some((r) => !r.ok))
      return error('Could not load workspace. Check the database migration.', 503);
    const [documents, members, activity] = await Promise.all(responses.map((r) => r.json()));
    const collaboration = await Promise.all(
      ['dms_stars', 'dms_bin'].map((table) => sb('/rest/v1/' + table + '?select=root_id', a.token)),
    );
    const [stars, bin] = await Promise.all(
      collaboration.map(async (r) =>
        r.ok ? (await r.json()).map((row: { root_id: string }) => row.root_id) : [],
      ),
    );
    const extra = await Promise.all(
      [
        'dms_projects?select=*&order=created_at.desc',
        'dms_clients?select=*&order=name',
        'dms_settings?select=*',
      ].map((path) => sb('/rest/v1/' + path, a.token)),
    );
    const missing = extra.some((r) => !r.ok);
    const [projects, clients, settings] = await Promise.all(
      extra.map((r) => (r.ok ? r.json() : Promise.resolve([]))),
    );
    const optional = await Promise.all(
      [
        'dms_review_deadlines?select=*',
        'dms_notifications?select=*&order=created_at.desc&limit=100',
      ].map((path) => sb('/rest/v1/' + path, a.token)),
    );
    const [deadlines, notifications] = await Promise.all(
      optional.map((r) => (r.ok ? r.json() : Promise.resolve([]))),
    );
    return NextResponse.json(
      {
        stars,
        bin,
        collaboration: collaboration.every((r) => r.ok),
        documents,
        members,
        activity,
        projects,
        clients,
        deadlines,
        notifications,
        notifications_configured: optional.every((r) => r.ok),
        settings: settings[0] || null,
        total_bytes: documents.reduce((n: number, d: any) => n + Number(d.size_bytes), 0),
        configuration: missing
          ? 'Project/client settings require migration 004_workspace_management.sql. Document workflows remain available.'
          : '',
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return error('Workspace is not configured.', 503);
  }
}
export async function POST(req: Request) {
  const g = jsonGuard(req);
  if (g) return g;
  try {
    const a = await requireWorkspace();
    if (!a) return error('Workspace access required', 401);
    const b: any = await req.json();
    if (['star', 'unstar', 'bin', 'restore', 'comment'].includes(b.action)) {
      if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 1000 || !b.ids.every(uuid))
        return error('Choose documents.');
      if (
        b.action === 'comment' &&
        (typeof b.note !== 'string' || !b.note.trim() || b.note.length > 4000)
      )
        return error('Enter a comment up to 4,000 characters.');
      const r = await sb('/rest/v1/rpc/dms_organize', a.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          op: b.action,
          doc_ids: b.ids,
          note: b.note ?? null,
          sheet: b.page ?? null,
          pos_x: b.x ?? null,
          pos_y: b.y ?? null,
        }),
      });
      if (!r.ok)
        return error(
          (await r.json()).message || 'Could not save changes. Check migration 007.',
          r.status,
        );
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'prepare') {
      if (
        typeof b.name !== 'string' ||
        !b.name.match(/\.(pdf|png|jpg|jpeg|doc|docx|xls|xlsx|dwg)$/i) ||
        !Number.isInteger(b.size) ||
        b.size < 1 ||
        b.size > 52428800
      )
        return error('Choose a supported document up to 50 MB.');
      const path =
        a.user.id +
        '/' +
        crypto.randomUUID() +
        '/' +
        b.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-140);
      const r = await sb('/storage/v1/object/upload/sign/konsadem-documents/' + path, a.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const data: any = await r.json();
      if (!r.ok) return error('Could not prepare private upload.', r.status);
      return NextResponse.json({ path, url: config().url + '/storage/v1' + data.url });
    }
    if (b.action === 'create') {
      if (
        typeof b.title !== 'string' ||
        !b.title.trim() ||
        b.title.length > 200 ||
        typeof b.project !== 'string' ||
        !b.project.trim() ||
        b.project.length > 200 ||
        typeof b.path !== 'string' ||
        !b.path.startsWith(a.user.id + '/') ||
        !uuid(b.root_id) ||
        !Number.isInteger(b.revision) ||
        b.revision < 1
      )
        return error('Invalid document metadata.');
      const record = {
        title: b.title.trim(),
        project: b.project.trim(),
        category: String(b.category || 'General').slice(0, 100),
        file_path: b.path,
        file_name: String(b.name).slice(0, 200),
        mime_type:
          (
            {
              pdf: 'application/pdf',
              png: 'image/png',
              jpg: 'image/jpeg',
              jpeg: 'image/jpeg',
            } as Record<string, string>
          )[String(b.name).split('.').pop()?.toLowerCase() || ''] || 'application/octet-stream',
        size_bytes: b.size,
        root_id: b.root_id,
        revision: b.revision,
        reviewer_id: uuid(b.reviewer_id) ? b.reviewer_id : null,
        uploaded_by: a.user.id,
      };
      const r = await sb('/rest/v1/dms_documents', a.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify(record),
      });
      const data: any = await r.json();
      return r.ok
        ? NextResponse.json(data)
        : error(data.message || 'Could not register document.', r.status);
    }
    if (b.action === 'set_deadline') {
      if (
        !uuid(b.id) ||
        (b.deadline !== null &&
          (typeof b.deadline !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.deadline)))
      )
        return error('Invalid deadline.');
      const r = await sb('/rest/v1/rpc/dms_set_review_deadline', a.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doc_id: b.id, deadline: b.deadline }),
      });
      if (!r.ok) {
        const d = await r.json();
        return error(d.message || 'Could not save deadline.', r.status);
      }
      return NextResponse.json({ ok: true });
    }
    if (b.action === 'mark_notification') {
      if (!Number.isSafeInteger(b.id) || b.id < 1) return error('Invalid notification.');
      const r = await sb('/rest/v1/rpc/dms_mark_notification_read', a.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notification_id: b.id }),
      });
      if (!r.ok) return error('Could not mark notification read.', r.status);
      return NextResponse.json({ ok: true });
    }
    if (['save_project', 'save_client', 'save_settings'].includes(b.action)) {
      if (a.member.role !== 'admin') return error('Workspace administrator required.', 403);
      const text = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
      let table = '',
        record: Record<string, unknown> = {};
      if (b.action === 'save_settings') {
        if (
          !text(b.workspace_name, 200) ||
          !b.workspace_name.trim() ||
          !Number.isSafeInteger(b.storage_capacity_bytes) ||
          b.storage_capacity_bytes < 0 ||
          b.storage_capacity_bytes > 1073741824000000
        )
          return error('Invalid workspace settings.');
        table = 'dms_settings';
        record = {
          workspace_name: b.workspace_name.trim(),
          storage_capacity_bytes: b.storage_capacity_bytes,
        };
      } else {
        if (!text(b.name, 200) || !b.name.trim() || (b.id && !uuid(b.id)))
          return error('Enter a valid name.');
        if (b.action === 'save_project') {
          if (
            !text(b.location, 200) ||
            !text(b.phase, 200) ||
            !Number.isInteger(b.progress) ||
            b.progress < 0 ||
            b.progress > 100 ||
            (b.client_id !== null && !uuid(b.client_id))
          )
            return error('Invalid project details.');
          if (
            b.image_url !== undefined &&
            (typeof b.image_url !== 'string' ||
              (b.image_url !== '' && !/^https:\/\//i.test(b.image_url)) ||
              b.image_url.length > 2048)
          )
            return error('Project image must use an HTTPS URL.');
          table = 'dms_projects';
          record = {
            name: b.name.trim(),
            location: b.location,
            phase: b.phase,
            progress: b.progress,
            client_id: b.client_id,
            featured: b.featured === true,
            ...(b.image_url !== undefined ? { image_url: b.image_url } : {}),
          };
        } else {
          if (
            !text(b.email, 254) ||
            !text(b.phone, 80) ||
            (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))
          )
            return error('Enter valid client contact details.');
          table = 'dms_clients';
          record = { name: b.name.trim(), email: b.email, phone: b.phone };
        }
      }
      const update = b.action === 'save_settings' || !!b.id;
      const query = b.action === 'save_settings' ? '?id=eq.true' : b.id ? '?id=eq.' + b.id : '';
      const r = await sb('/rest/v1/' + table + query, a.token, {
        method: update ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify(record),
      });
      const saved: any = await r.json();
      if (!r.ok) return error(saved.message || 'Save failed. Check migration 004.', r.status);
      if (!saved.length) return error('Record unavailable.', 404);
      return NextResponse.json(saved);
    }
    if (!uuid(b.id)) return error('Invalid document.');
    if (b.action === 'download' || b.action === 'preview') {
      const r = await sb('/rest/v1/dms_documents?select=file_path&id=eq.' + b.id, a.token);
      if (!r.ok) return error('Document unavailable.', 404);
      const [doc] = await r.json();
      if (!doc) return error('Document unavailable.', 404);
      const signed = await sb('/storage/v1/object/sign/konsadem-documents/' + doc.file_path, a.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: b.action === 'preview' ? 900 : 60 }),
      });
      const data: any = await signed.json();
      if (!signed.ok) return error('Unable to open file.', signed.status);
      let audit = await sb('/rest/v1/rpc/dms_log_access', a.token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doc_id: b.id,
          event: b.action === 'preview' ? 'preview' : b.share ? 'shared_link' : 'download',
        }),
      });
      if (!audit.ok && b.action === 'preview')
        audit = await sb('/rest/v1/rpc/dms_log_access', a.token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc_id: b.id, event: 'download' }),
        });
      if (!audit.ok) return error('Could not record file access.', 500);
      return NextResponse.json(
        { url: config().url + '/storage/v1' + data.signedURL },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (b.action === 'assign') {
      if (!uuid(b.reviewer_id)) return error('Choose a reviewer.');
      const r = await sb('/rest/v1/dms_documents?id=eq.' + b.id, a.token, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ reviewer_id: b.reviewer_id }),
      });
      const data: any = await r.json();
      if (!r.ok) return error(data.message || 'Assignment failed.', r.status);
      if (!data.length) return error('Document unavailable.', 404);
      return NextResponse.json(data);
    }
    if (b.action === 'review') {
      if (
        !['in_review', 'approved', 'revision_requested'].includes(b.status) ||
        typeof b.note !== 'string' ||
        b.note.length > 4000
      )
        return error('Invalid review.');
      const r = await sb('/rest/v1/dms_documents?id=eq.' + b.id, a.token, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ status: b.status, review_note: b.note }),
      });
      const data: any = await r.json();
      if (!r.ok) return error(data.message || 'Review failed.', r.status);
      if (!data.length) return error('Document unavailable.', 404);
      return NextResponse.json(data);
    }
    return error('Unknown action.');
  } catch {
    return error('Request failed. Refresh and try again.', 500);
  }
}
