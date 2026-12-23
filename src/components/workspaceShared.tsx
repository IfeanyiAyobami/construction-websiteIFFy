'use client';
import React, { useEffect, useRef } from 'react';
import {
  type LucideIcon,
  X,
  FolderOpen,
  ChevronRight,
  Image as Photo,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import {
  type LiveDocument,
  type Staff,
  type Project,
  useLiveWorkspace,
  workspaceRequest,
} from './useLiveWorkspace';
export type WorkspaceData = ReturnType<typeof useLiveWorkspace>;
export type Doc = LiveDocument & {
  ext: string;
  due: string;
  star: boolean;
  deleted: boolean;
  when: string;
};
export const codes = ['in_review', 'revision_requested', 'approved', 'draft'];
export const labels = ['In review', 'Changes requested', 'Approved', 'Draft'];
export const categories = [
  'Structural drawings',
  'Contract documents',
  'Architectural drawings',
  'Mechanical & electrical',
  'Site reports',
  'Bills of quantities',
  'Correspondence',
  'As-built drawings',
];
export const pad = (n: number) => String(n).padStart(2, '0');
export const bytes = (v: number) =>
  v >= 1073741824
    ? (v / 1073741824).toFixed(1) + ' GB'
    : v >= 1048576
      ? (v / 1048576).toFixed(1) + ' MB'
      : Math.ceil(v / 1024) + ' KB';
export const date = (offset = 0, d = new Date()) => {
  d.setDate(d.getDate() + offset);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
};
export const fmt = (s: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date(s + 'T12:00').toLocaleDateString('en-GB', opts);
export const due = (s: string) =>
  !s
    ? 'No deadline'
    : s === date()
      ? 'Due today'
      : s === date(1)
        ? 'Tomorrow'
        : s < date()
          ? 'Overdue'
          : 'Due ' + fmt(s);
export function canEdit(d: Doc, me: Staff) {
  return me.role === 'admin' || d.uploaded_by === me.user_id;
}
export function reviewers(data: WorkspaceData) {
  return data.members.filter(
    (p) => p.active !== false && p.role !== 'member' && p.user_id !== data.session?.user_id,
  );
}
export function toDoc(d: LiveDocument, data: WorkspaceData): Doc {
  return {
    ...d,
    ext: d.file_name.split('.').pop()!.toUpperCase(),
    due: data.deadlines.find((v) => v.document_id === d.id)?.due_on || '',
    star: data.stars.includes(d.root_id),
    deleted: data.bin.includes(d.root_id),
    when: date(0, new Date(d.updated_at)),
  };
}
export function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function downloadFiles(list: Doc[]) {
  if (list.length > 1 && list.reduce((n, d) => n + Number(d.size_bytes), 0) > 150 * 1048576)
    throw Error('Download in smaller batches of up to 150 MB.');
  const out: Record<string, Uint8Array> = {};
  for (const d of list) {
    const { url } = await workspaceRequest('/api/workspace', { action: 'download', id: d.id });
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw Error('File download failed.');
    const blob = await response.blob();
    if (list.length === 1) return save(blob, d.file_name);
    out[Object.keys(out).length + 1 + '-' + d.file_name.replace(/[^a-z0-9._ -]/gi, '_')] =
      new Uint8Array(await blob.arrayBuffer());
  }
  const { zipSync } = await import('fflate');
  save(new Blob([new Uint8Array(zipSync(out, { level: 0 }))]), 'Konsadem documents.zip');
}
export type Run = (fn: () => Promise<void>) => void;
export function picture(p: Project) {
  if (p.image_url && /^https:\/\//i.test(p.image_url)) return p.image_url;
  const match = /water|sewage|treatment/i.test(p.name)
    ? 'treatment-plant'
    : /drain|sewer/i.test(p.name)
      ? 'utility-trench'
      : /road|highway/i.test(p.name)
        ? 'highway-port'
        : /terrace/i.test(p.name)
          ? 'blockwork'
          : /coast|marine|port/i.test(p.name)
            ? 'coastal-rebar'
            : 'engineers-drawings';
  return '/workspace-assets/' + match + '.jpg';
}
export const icon = (I: LucideIcon, size = 18) => <I size={size} strokeWidth={1.8} />;
export function Avatar({ name }: { name: string }) {
  return (
    <span className={'avatar a' + (name.charCodeAt(0) % 5)}>
      {name
        .split(' ')
        .slice(0, 2)
        .map((p) => p[0])
        .join('')}
    </span>
  );
}
export function Type({ d }: { d: Doc }) {
  return (
    <span className={'type ' + d.ext}>
      {icon(
        ({ XLSX: FileSpreadsheet, JPG: Photo, PNG: Photo } as Record<string, LucideIcon>)[d.ext] ||
          FileText,
        21,
      )}
      <small>{d.ext.slice(0, 4)}</small>
    </span>
  );
}
export function Pill({ d }: { d: { status: string } }) {
  return (
    <span className={'pill p' + codes.indexOf(d.status)}>
      <i />
      {labels[codes.indexOf(d.status)]}
    </span>
  );
}
export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="empty">
      <FolderOpen size={30} />
      {children}
    </div>
  );
}
export function Heading({
  title,
  link,
  onClick,
}: {
  title: string;
  link?: string;
  onClick?: () => void;
}) {
  return (
    <div className="line">
      <h2>{title}</h2>
      {link && (
        <button className="link" onClick={onClick}>
          {link}
          <ChevronRight size={15} />
        </button>
      )}
    </div>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    r.current?.showModal();
    return () => r.current?.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={r}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === r.current) close();
      }}
    >
      <div className="modal">
        <div className="line">
          <h2>{title}</h2>
          <button className="ico" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
