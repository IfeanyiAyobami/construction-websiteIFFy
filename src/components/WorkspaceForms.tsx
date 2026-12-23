'use client';
import { useState } from 'react';
import { CloudUpload, HardDrive, Sun, Moon } from 'lucide-react';
import { Heading, date, reviewers, type Doc, type Run, type WorkspaceData } from './workspaceShared';
import { type Project, type Client } from './useLiveWorkspace';
type Common = { data: WorkspaceData; run: Run; busy: boolean; done: () => void };
const fields = (form: HTMLFormElement) => {
  const f = new FormData(form);
  return (k: string) => String(f.get(k) || '').trim();
};
export async function addExamples(data: WorkspaceData) {
  const examples = [
    ['terrace', 'NICE_TERRACE_IFFYnity_Structures_IO.pdf', 'Nice Terrace'],
    ['residence', '4_BEDROOM_IFFYnity_Structures_IO.pdf', '4 Bedroom Residence'],
  ];
  let added = 0;
  for (const [key, file, project] of examples) {
    if (data.documents.some((d) => d.file_name === file)) continue;
    const response = await fetch('/api/workspace/examples?drawing=' + key, { cache: 'no-store' });
    if (!response.ok)
      throw Error(
        'Could not open the private drawing. Check the private-documents folder on the server.',
      );
    if (!data.projects.some((p) => p.name === project))
      await data.mutate({
        action: 'save_project',
        name: project,
        location: '',
        phase: 'Structural design',
        progress: 0,
        client_id: null,
        featured: !data.projects.length && !added,
      });
    await data.upload(
      new File([await response.blob()], file, { type: 'application/pdf' }),
      {
        title: project + ' – Structural drawings',
        project,
        category: 'Structural drawings',
        reviewer_id: '',
      },
      null,
      () => {},
    );
    added++;
  }
  return added
    ? added + ' drawing(s) saved as private drafts.'
    : 'The drawings have already been imported.';
}
export function UploadDialog({
  data,
  source,
  project,
  folder,
  folders,
  projects,
  busy,
  run,
  done,
}: Common & {
  source: Doc | null;
  project: string;
  folder: string;
  folders: string[];
  projects: Project[];
}) {
  const [files, choose] = useState<File[]>([]),
    [progress, loading] = useState(0),
    [error, fail] = useState('');
  const accept = (list: FileList | null) => {
    const items = Array.from(list || []);
    const message =
      items.length > (source ? 1 : 20)
        ? 'Select up to ' + (source ? 1 : 20) + ' files.'
        : items.some(
              (file) =>
                !file.size ||
                file.size > 52428800 ||
                !/[.](pdf|png|jpg|jpeg|docx?|xlsx?|dwg)$/i.test(file.name),
            )
          ? 'Choose supported, non-empty files up to 50 MB each.'
          : '';
    fail(message);
    choose(message ? [] : items);
    loading(0);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const v = fields(e.currentTarget);
        run(async () => {
          if (!v('project')) throw Error('Enter the project name.');
          for (const [i, file] of files.entries()) {
            const saved = await data.upload(
              file,
              {
                title: source?.title || v('title') || file.name.slice(0, 200),
                project: v('project'),
                category: v('folder'),
                reviewer_id: v('reviewer'),
              },
              source,
              (n) => loading(Math.round((i * 100 + n) / files.length)),
            );
            choose(files.slice(i + 1));
            if (v('due')) {
              try {
                await data.mutate({ action: 'set_deadline', id: saved.id, deadline: v('due') });
              } catch {
                throw Error('Draft saved. Set its deadline in Review before submitting.');
              }
            }
          }
          done();
        });
      }}
    >
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy) accept(e.dataTransfer.files);
        }}
      >
        <CloudUpload size={28} />
        {files.length ? files.map((f) => f.name).join(', ') : 'Drop files here or browse'}
        <input
          disabled={busy}
          type="file"
          multiple={!source}
          accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.dwg"
          onChange={(e) => accept(e.target.files)}
        />
      </label>
      <small>PDF, images, Word, Excel or DWG · 50 MB per file</small>
      {error && <p role="alert">{error}</p>}
      {!source && files.length === 1 && (
        <label>
          Title
          <input name="title" key={files[0].name} maxLength={200} placeholder={files[0].name} />
        </label>
      )}
      <label>
        Project
        <input
          name="project"
          readOnly={!!source}
          list="ks-projects"
          maxLength={200}
          required
          defaultValue={source?.project || project || projects[0]?.name || ''}
        />
      </label>
      <datalist id="ks-projects">
        {projects.map((p) => (
          <option key={p.name} value={p.name} />
        ))}
      </datalist>
      <label>
        Folder
        <select
          name="folder"
          disabled={!!source}
          defaultValue={source?.category || (folder === 'All' ? 'General' : folder)}
        >
          {folders.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </label>
      <label>
        Reviewer
        <select name="reviewer" defaultValue={source?.reviewer_id || ''}>
          <option value="">Assign later</option>
          {reviewers(data).map((p) => (
            <option key={p.user_id} value={p.user_id}>
              {p.display_name}
            </option>
          ))}
        </select>
      </label>
      {data.notificationsConfigured && (
        <label>
          Review by
          <input name="due" type="date" min={date()} />
        </label>
      )}
      {busy && <progress value={progress} max={100} />}
      <button className="ksbtn" disabled={busy || !files.length}>
        {busy ? 'Uploading ' + progress + '%' : files.length > 1 ? 'Save drafts' : 'Save draft'}
      </button>
    </form>
  );
}
export function EditRecord({
  kind,
  project,
  client,
  data,
  run,
  busy,
  done,
}: Common & { kind: 'project' | 'client'; project?: Project; client?: Client }) {
  const isProject = kind === 'project',
    item = isProject ? project : client;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const v = fields(e.currentTarget);
        run(async () => {
          await data.mutate({
            id: item?.id || undefined,
            name: v('name'),
            ...(isProject
              ? {
                  action: 'save_project',
                  location: v('location'),
                  phase: v('phase'),
                  progress: Number(v('progress')),
                  featured: !!v('featured'),
                  client_id: v('client') || null,
                  image_url: v('image'),
                }
              : { action: 'save_client', phone: v('phone'), email: v('email') }),
          });
          done();
        });
      }}
    >
      <label>
        Name
        <input
          name="name"
          maxLength={200}
          defaultValue={item?.name}
          required
          readOnly={isProject && !!project && data.documents.some((d) => d.project === project.name)}
        />
      </label>
      {isProject ? (
        <>
          <label>
            Location
            <input name="location" maxLength={200} defaultValue={project?.location} />
          </label>
          <label>
            Phase
            <input name="phase" maxLength={200} defaultValue={project?.phase || 'Planning'} />
          </label>
          <label>
            Completion (%)
            <input
              type="number"
              min={0}
              max={100}
              name="progress"
              defaultValue={project?.progress || 0}
            />
          </label>
          <label>
            Client
            <select name="client" defaultValue={project?.client_id || ''}>
              <option value="">Unassigned</option>
              {data.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Project image URL
            <input name="image" type="url" placeholder="https://" defaultValue={project?.image_url} />
          </label>
          <label>
            <span>
              <input name="featured" type="checkbox" defaultChecked={project?.featured} /> Featured
              project
            </span>
          </label>
        </>
      ) : (
        <>
          <label>
            Email
            <input name="email" type="email" maxLength={254} defaultValue={client?.email} />
          </label>
          <label>
            Phone
            <input name="phone" type="tel" maxLength={80} defaultValue={client?.phone} />
          </label>
        </>
      )}
      <button className="ksbtn" disabled={busy}>
        Save {kind}
      </button>
    </form>
  );
}
export function Preferences({
  admin,
  dark,
  theme,
  data,
  storage,
  run,
  busy,
  say,
}: Omit<Common, 'done'> & {
  admin: boolean;
  dark: boolean;
  theme: (v: boolean) => void;
  storage: string;
  say: (s: string) => void;
}) {
  return (
    <section className="card">
      <Heading title="Workspace preferences" />
      <button className="task" onClick={() => theme(!dark)}>
        {dark ? <Sun /> : <Moon />}
        <span className="grow">
          Appearance<small>Switch to {dark ? 'light' : 'dark'} mode</small>
        </span>
        {dark ? 'Dark' : 'Light'}
      </button>
      <div className="task">
        <HardDrive />
        <span>
          {storage}
          <small>Includes the latest 1,000 revisions, including recycled files.</small>
        </span>
      </div>
      {admin && (
        <form
          className="prefs"
          onSubmit={(e) => {
            e.preventDefault();
            const v = fields(e.currentTarget);
            run(async () => {
              await data.mutate({
                action: 'save_settings',
                workspace_name: v('name'),
                storage_capacity_bytes: Math.round(Number(v('capacity')) * 1073741824),
              });
              say('Preferences saved');
            });
          }}
        >
          <label>
            Workspace name
            <input name="name" required defaultValue={data.settings.workspace_name} maxLength={200} />
          </label>
          <label>
            Storage capacity (GB)
            <input
              type="number"
              min="0"
              step="any"
              name="capacity"
              defaultValue={data.settings.storage_capacity_bytes / 1073741824}
            />
          </label>
          <button disabled={busy} className="ksbtn">
            Save preferences
          </button>
        </form>
      )}
    </section>
  );
}
