'use client';
import React, { useState, useEffect, useRef } from 'react';
import { type LucideIcon, LogOut } from 'lucide-react';
import { useLiveWorkspace, type Project, type Staff, type Client } from './useLiveWorkspace';
import {
  Avatar,
  Type,
  Pill,
  Heading,
  Empty,
  Modal,
  pad,
  date,
  fmt,
  due,
  bytes,
  labels as statuses,
  codes,
  categories,
  icon,
  downloadFiles,
  picture,
  toDoc,
  canEdit,
  type Doc,
  type Run,
} from './workspaceShared';
import StaffManagement from './StaffManagement';
import Review from './WorkspaceReview';
import { UploadDialog, EditRecord, Preferences, addExamples } from './WorkspaceForms';
import './workspace-ui.css';
import {
  LayoutDashboard,
  FolderClosed,
  Files,
  ClipboardCheck,
  UsersRound,
  History,
  Settings2,
  Search,
  Bell,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Upload,
  CalendarDays,
  Clock3,
  HardDrive,
  PanelLeft,
  Sun,
  Moon,
  Menu,
  X,
  Plus,
  Star,
  Trash2,
  Grid2X2,
  List,
  FolderOpen,
  MapPin,
  Download,
  MoreHorizontal,
  RefreshCw,
  Building2,
  RotateCcw,
  Eye,
  BriefcaseBusiness,
  FileCheck2,
} from 'lucide-react';
const nav = [
  ['Overview', LayoutDashboard],
  ['Projects', FolderClosed],
  ['Documents', Files],
  ['Approvals', ClipboardCheck],
  ['Starred', Star],
  ['Team', UsersRound],
  ['Clients', BriefcaseBusiness],
  ['Activity', History],
  ['Recycle bin', Trash2],
  ['Settings', Settings2],
] as const;
function People({ list }: { list: Staff[] }) {
  return (
    <div className="gallery">
      {list.map((p) => (
        <div className="card summary" key={p.user_id}>
          <Avatar name={p.display_name} />
          <div>
            <b>{p.display_name}</b>
            <small>
              {p.role}
              {p.active === false ? ' · Inactive' : ''}
            </small>
          </div>
        </div>
      ))}
    </div>
  );
}
export default function DocumentWorkspace({ initialSection = 'Overview' }: { initialSection?: string }) {
  const data = useLiveWorkspace(true);
  const [page, screen] = useState(initialSection),
    [sel, select] = useState(''),
    [project, pr] = useState(''),
    [filter, fil] = useState('All'),
    [folder, fold] = useState('All'),
    [grid, tiles] = useState(false),
    [checked, tick] = useState<string[]>([]),
    [query, q] = useState(''),
    [modal, m] = useState(''),
    [dark, theme] = useState(() => {
      try {
        return localStorage.ksMode === 'dark';
      } catch {
        return false;
      }
    }),
    [mini, collapse] = useState(false),
    [drawer, menu] = useState(false),
    [toast, say] = useState(''),
    [day, setDay] = useState(''),
    [tab, setTab] = useState('Files'),
    [source, changeSource] = useState<Doc | null>(null),
    [client, setClient] = useState<Client>(),
    [busy, setBusy] = useState(false),
    [problem, fail] = useState(''),
    [pending, setPending] = useState<string[]>([]);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!toast) return;
    let t = setTimeout(() => say(''), 4200);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    try {
      localStorage.ksMode = dark ? 'dark' : 'light';
    } catch {}
  }, [dark]);
  useEffect(() => {
    let key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        search.current?.focus();
      }
      if (e.key === 'Escape') {
        q('');
        menu(false);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  if (!data.session)
    return (
      <div className="ws-loading">
        {data.error ? (
          <div role="alert">
            {data.error} <button onClick={() => location.reload()}>Try again</button>
          </div>
        ) : (
          'Opening documents…'
        )}
      </div>
    );
  const me = data.session.member,
    admin = me.role === 'admin',
    people = data.members;
  const person = (id: string | null) =>
    people.find((p) => p.user_id === id)?.display_name || (id ? 'Staff member' : 'Unassigned');
  const latest = new Map<string, Doc>();
  for (const record of data.documents)
    if ((latest.get(record.root_id)?.revision || 0) < record.revision)
      latest.set(record.root_id, toDoc(record, data));
  const docs = [...latest.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const doc = latest.get(sel),
    active = docs.filter((d) => !d.deleted),
    queue = active
      .filter((d) => d.status === 'in_review')
      .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')),
    mine = queue.filter((d) => d.reviewer_id === me.user_id),
    approved = active.filter((d) => d.status === 'approved');
  const ps = [...data.projects];
  for (const d of active)
    if (!ps.some((p) => p.name === d.project))
      ps.push({
        id: '',
        name: d.project,
        location: '',
        phase: '',
        progress: 0,
        featured: false,
        client_id: null,
        image_url: '',
      });
  const featured = ps.find((p) => p.featured) || ps[0],
    meta = ps.find((p) => p.name === project);
  const folders = Array.from(new Set([...categories, ...active.map((d) => d.category), 'General']));
  const quota = Number(data.settings.storage_capacity_bytes),
    percent = quota ? Math.round((100 * data.totalBytes) / quota) : 0;
  const storage = bytes(data.totalBytes) + (quota ? ' of ' + bytes(quota) + ' used' : ' used');
  const run: Run = async (fn) => {
    if (busy) return;
    setBusy(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    m('');
    changeSource(null);
    fail('');
  };
  const reset = () => {
    menu(false);
    close();
    q('');
    tick([]);
    select('');
    setTab('Files');
    setDay('');
    window.scrollTo(0, 0);
  };
  const go = (s: string, f = 'All', p = '') => {
    reset();
    screen(s);
    fil(f);
    pr(p);
    fold('All');
  };
  const open = (d: Doc) => {
    tick([]);
    q('');
    menu(false);
    close();
    select(d.root_id);
    window.scrollTo(0, 0);
  };
  const upload = (base: Doc | null = null) => {
    changeSource(base);
    m('upload');
  };
  const update = (action: string, ids: string[]) =>
    run(async () => {
      await data.mutate({ action, ids });
      tick([]);
      close();
      if (['bin', 'restore'].includes(action)) select('');
      say(
        (
          {
            bin: 'Moved to recycle bin',
            restore: 'Restored to documents',
            star: 'Added to Starred',
            unstar: 'Removed from Starred',
          } as Record<string, string>
        )[action],
      );
    });
  const star = (d: Doc) => update(d.star ? 'unstar' : 'star', [d.id]);
  const bin = (ids: string[], restore = false) => {
    setPending(ids);
    m(restore ? 'restore' : 'bin');
  };
  const stars = () => update('star', checked);
  const match = (s: string) => s.toLowerCase().includes(query.toLowerCase().trim());
  const hits = active.filter((d) =>
    match([d.title, d.project, d.category, person(d.uploaded_by), d.file_name].join(' ')),
  );
  const view = (page === 'Approvals' ? (filter === 'Mine' ? mine : queue) : docs).filter(
    (d) =>
      d.deleted === (page === 'Recycle bin') &&
      (page !== 'Starred' || d.star) &&
      (!project || d.project === project) &&
      (folder === 'All' || d.category === folder) &&
      (filter === 'All' || filter === 'Mine' || statuses[codes.indexOf(d.status)] === filter) &&
      (!day || d.due === day),
  );
  const download = (list: Doc[]) =>
    run(async () => {
      if (!list.length) throw Error('Choose at least one document.');
      await downloadFiles(list);
      tick([]);
      close();
    });
  const logout = () =>
    run(async () => {
      const response = await fetch('/api/workspace/session', { method: 'DELETE' });
      if (!response.ok) throw Error('Could not sign out.');
      location.assign('/workspace');
    });
  const alerts = () => m('notifications');
  const sidebar = (s: string, I: LucideIcon) => (
    <button
      key={s}
      title={s}
      className={'wsnav ' + ((doc ? 'Documents' : page) === s ? 'active' : '')}
      onClick={() => go(s, s === 'Approvals' ? 'Mine' : 'All')}
    >
      {icon(I, 19)}
      <span>{s}</span>
      {s === 'Approvals' && mine.length > 0 && <b>{mine.length}</b>}
    </button>
  );
  const tools = (
    <>
      <button
        title={dark ? 'Light mode' : 'Dark mode'}
        aria-label="Toggle appearance"
        className="ico"
        onClick={() => theme(!dark)}
      >
        {icon(dark ? Sun : Moon, 20)}
      </button>
      <button className="ico bell" aria-label="Notifications" onClick={alerts}>
        <Bell size={20} />
        {data.notifications.some((n) => !n.read_at) && <i />}
      </button>
      <button className="profile" onClick={() => m('account')}>
        <Avatar name={me.display_name} />
        <span>
          {me.display_name}
          <small>{me.role}</small>
        </span>
        <ChevronDown size={15} />
      </button>
    </>
  );

  const up = (
    <button className="ksbtn" onClick={() => upload()}>
      <Upload size={17} />
      Upload<span className="wide"> document</span>
    </button>
  );
  const row = (d: Doc) => (
    <button key={d.id} className="task" onClick={() => open(d)}>
      <Type d={d} />
      <span className="grow">
        {d.title}
        <small>
          {d.project} · Rev {pad(d.revision)}
        </small>
      </span>
      <span className={'due ' + (d.due && d.due <= date() ? 'urgent' : d.due === date(1) ? 'soon' : '')}>
        {due(d.due)}
      </span>
      <ChevronRight size={16} />
    </button>
  );
  const docList = (list: Doc[], brief = false) => (
    <div className={grid && !brief ? 'tiles' : 'rows'}>
      {!list.length ? (
        <Empty>No documents here yet.</Empty>
      ) : (
        <>
          {(brief || !grid) && (
            <div className="dr caps">
              <span>Document name</span>
              <span>Project</span>
              <span>Revision</span>
              <span>Status</span>
              <span>Owner</span>
              <span>Updated</span>
              <i />
            </div>
          )}
          {list.map((d) => (
            <div key={d.id} className="dr entry" onClick={() => open(d)}>
              {grid && !brief && (
                <div className="thumb">
                  <Type d={d} />
                </div>
              )}
              <div className="name">
                {!brief && (
                  <input
                    type="checkbox"
                    aria-label={'Select ' + d.title}
                    checked={checked.includes(d.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() =>
                      tick(
                        checked.includes(d.id) ? checked.filter((i) => i !== d.id) : [...checked, d.id],
                      )
                    }
                  />
                )}
                <Type d={d} />
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    open(d);
                  }}
                >
                  {d.title}
                </button>
              </div>
              <span className="projectLabel">{d.project}</span>
              <span className="rev">Rev {pad(d.revision)}</span>
              <Pill d={d} />
              <div className="owner">
                <Avatar name={person(d.uploaded_by)} />
                {person(d.uploaded_by).split(' ')[0]}
              </div>
              <span className="when">{d.when === date() ? 'Today' : fmt(d.when)}</span>
              <button
                className="ico more"
                aria-label={'Options for ' + d.title}
                onClick={(e) => {
                  e.stopPropagation();
                  changeSource(d);
                  m('more');
                }}
              >
                <MoreHorizontal size={19} />
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  );
  const history = (list = data.events) => (
    <div>
      {list.map((event) => {
        const record = data.documents.find((d) => d.id === event.document_id);
        const current = record && latest.get(record.root_id);
        return (
          <button
            key={event.id}
            className="task"
            disabled={!current}
            onClick={() => current && open(current)}
          >
            <Avatar name={person(event.actor_id)} />
            <span className="grow">
              {person(event.actor_id)}
              <small>
                {event.action.replaceAll('_', ' ')} · {record?.title}{' '}
                {record ? '· Rev ' + pad(record.revision) : ''}
              </small>
            </span>
            <small>
              {new Date(event.created_at).toLocaleString('en-GB', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </small>
          </button>
        );
      })}
      {!list.length && <Empty>No activity yet.</Empty>}
    </div>
  );
  const title =
    page === 'Overview' ? null : meta ? meta.name : page === 'Approvals' ? 'Review queue' : page;
  const toolbar = (
    <div className="bar">
      {page === 'Approvals' ? (
        <>
          <div className="switch">
            {['Mine', 'All'].map((f) => (
              <button
                key={f}
                className={filter === f ? 'on' : ''}
                onClick={() => {
                  fil(f);
                  tick([]);
                  setDay('');
                }}
              >
                {f === 'Mine'
                  ? 'Assigned to me (' + mine.length + ')'
                  : 'All reviews (' + queue.length + ')'}
              </button>
            ))}
          </div>
          <label className="duedate">
            <CalendarDays size={17} />
            <input
              aria-label="Filter by deadline"
              type="date"
              value={day}
              onChange={(e) => {
                tick([]);
                setDay(e.target.value);
              }}
            />
          </label>
          {day && (
            <button
              className="link"
              onClick={() => {
                tick([]);
                setDay('');
              }}
            >
              Clear date
            </button>
          )}
        </>
      ) : (
        <>
          <select
            aria-label="Status filter"
            value={filter}
            onChange={(e) => {
              fil(e.target.value);
              tick([]);
            }}
          >
            <option value="All">All statuses</option>
            {statuses.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <select
            aria-label="Folder filter"
            value={folder}
            onChange={(e) => {
              fold(e.target.value);
              tick([]);
            }}
          >
            <option value="All">All folders</option>
            {folders.map((f, i) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </>
      )}
      <div className="switch right">
        {[List, Grid2X2].map((I, i) => (
          <button
            key={i}
            title={i ? 'Grid view' : 'List view'}
            className={grid === !!i ? 'on' : ''}
            onClick={() => tiles(!!i)}
          >
            {icon(I)}
          </button>
        ))}
      </div>
    </div>
  );
  const filesView = (
    <>
      {toolbar}
      <section className="card">
        <div className="line">
          <h2>
            {view.length} document{view.length === 1 ? '' : 's'}
          </h2>
          {view.length > 0 && (
            <button
              className="link"
              onClick={() => tick(checked.length === view.length ? [] : view.map((d) => d.id))}
            >
              {checked.length === view.length ? 'Deselect all' : 'Select all'}
            </button>
          )}
        </div>
        {checked.length > 0 && (
          <div className="bar bulk">
            <strong>{checked.length} selected</strong>
            <button onClick={() => download(view.filter((d) => checked.includes(d.id)))}>
              <Download size={16} />
              Download
            </button>
            {data.collaboration && page !== 'Recycle bin' && (
              <button onClick={stars}>
                <Star size={16} />
                Star
              </button>
            )}
            {data.collaboration &&
              view
                .filter((d) => checked.includes(d.id))
                .every((d) => canEdit(d, me) && d.status !== 'in_review') && (
                <button onClick={() => bin(checked, page === 'Recycle bin')}>
                  {page === 'Recycle bin' ? 'Restore' : 'Move to bin'}
                </button>
              )}
            <button aria-label="Clear selection" onClick={() => tick([])}>
              <X size={17} />
            </button>
          </div>
        )}
        {docList(view)}
      </section>
    </>
  );
  const address = doc ? doc.title : meta ? meta.name : page;
  return (
    <div className={'ka-workspace ' + (dark ? 'dark ' : '')}>
      <div
        className={'app ' + (mini ? 'mini ' : '') + (drawer ? 'drawer ' : '') + (doc ? 'reviewing' : '')}
      >
        {drawer && (
          <button className="scrim" aria-label="Close navigation" onClick={() => menu(false)} />
        )}
        <aside>
          <button className="brand" onClick={() => go('Overview')}>
            <img src="/brand/ka-monogram-white.svg" alt="" />
            <span>
              KONSADEM<small>ASSOCIATES LTD</small>
            </span>
          </button>
          <nav>
            {nav.map(([s, I], i) => (
              <React.Fragment key={s}>
                {[0, 5].includes(i) && (
                  <label className="caps">{i === 0 ? 'Workspace' : 'Management'}</label>
                )}
                {sidebar(s, I)}
              </React.Fragment>
            ))}
          </nav>
          <div className="storage">
            <svg viewBox="0 0 240 170" preserveAspectRatio="none">
              {Array.from({ length: 19 }, (_, i) => (
                <path
                  key={i}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth=".7"
                  d={
                    'M -5 ' +
                    (46 + i * 7) +
                    ' C 120 ' +
                    (20 + i * 3) +
                    ', 111 ' +
                    (220 - i * 9) +
                    ', 260 ' +
                    (65 - i * 4)
                  }
                />
              ))}
            </svg>
            <div className="line">
              <HardDrive size={18} />
              Storage<span>{quota ? percent + '%' : ''}</span>
            </div>
            <progress value={percent} max={100} />
            <small>{storage}</small>
          </div>
          <button className="signout" onClick={logout} title="Sign out">
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        </aside>
        <div className="body">
          <header>
            <button className="ico desktop" title="Toggle sidebar" onClick={() => collapse(!mini)}>
              <PanelLeft size={19} />
            </button>
            <button className="ico phone" aria-label="Open menu" onClick={() => menu(true)}>
              <Menu size={23} />
            </button>
            <div className="search">
              <Search size={18} />
              <input
                ref={search}
                aria-label="Search workspace"
                value={query}
                onChange={(e) => q(e.target.value)}
                placeholder="Search workspace…"
              />
              {query ? (
                <button aria-label="Clear search" onClick={() => q('')}>
                  <X size={16} />
                </button>
              ) : (
                <kbd>⌘ K</kbd>
              )}
            </div>
            <div className="tools">{tools}</div>
            {query && (
              <>
                <div className="shade" onClick={() => q('')} />
                <div className="results card">
                  <Heading title="Search results" link="Close" onClick={() => q('')} />
                  {ps
                    .filter((p) => match(p.name))
                    .map((p) => (
                      <button
                        className="task"
                        key={p.name}
                        onClick={() => go('Projects', 'All', p.name)}
                      >
                        <FolderOpen size={18} />
                        {p.name}
                        <small>Project</small>
                      </button>
                    ))}
                  {people
                    .filter((p) => match(p.display_name))
                    .map((p) => (
                      <button className="task" key={p.user_id} onClick={() => go('Team')}>
                        <Avatar name={p.display_name} />
                        {p.display_name}
                        <small>{p.role}</small>
                      </button>
                    ))}
                  {data.clients
                    .filter((p) => match(p.name))
                    .map((p) => (
                      <button className="task" key={p.id} onClick={() => go('Clients')}>
                        <Building2 />
                        {p.name}
                      </button>
                    ))}
                  {hits.map((d) => (
                    <button className="task" key={d.id} onClick={() => open(d)}>
                      <Type d={d} />
                      <span className="grow">
                        {d.title}
                        <small>{d.project}</small>
                      </span>
                      <Pill d={d} />
                    </button>
                  ))}
                  {!hits.length &&
                    ![...ps, ...data.clients].some((p) => match(p.name)) &&
                    !people.some((p) => match(p.display_name)) && <Empty>No matches found.</Empty>}
                </div>
              </>
            )}
          </header>
          <main key={address} aria-busy={busy}>
            {(data.error || data.configuration) && (
              <div className="hint" role="alert">
                {data.error || data.configuration}{' '}
                <button className="link" onClick={() => data.reload()}>
                  Refresh
                </button>
              </div>
            )}
            {!data.collaboration && (admin || page === 'Starred' || page === 'Recycle bin') && (
              <p className="hint">
                {admin
                  ? 'Run migration 007 in Supabase to enable stars, comments and the recycle bin.'
                  : 'Contact your administrator to enable this feature.'}
              </p>
            )}
            {problem && !modal && (
              <p className="hint" role="alert">
                {problem} <button onClick={() => fail('')}>Dismiss</button>
              </p>
            )}
            {doc ? (
              <Review
                key={doc.id}
                {...{
                  doc,
                  data,
                  me,
                  person,
                  star,
                  upload,
                  download,
                  bin,
                  run,
                  busy,
                  back: () => select(''),
                  say,
                }}
              />
            ) : (
              <>
                {title && (
                  <div className="title">
                    <div>
                      {meta && (
                        <button className="link" onClick={() => go('Projects')}>
                          <ChevronLeft size={16} />
                          All projects
                        </button>
                      )}
                      <h1>{title}</h1>
                    </div>
                    {['Documents', 'Starred', 'Approvals'].includes(page) || meta ? (
                      up
                    ) : admin && page === 'Projects' ? (
                      <button className="ksbtn" onClick={() => m('project')}>
                        <Plus />
                        New project
                      </button>
                    ) : admin && page === 'Clients' ? (
                      <button
                        className="ksbtn"
                        onClick={() => {
                          setClient(undefined);
                          m('client');
                        }}
                      >
                        <Plus />
                        New client
                      </button>
                    ) : (
                      <button className="ico" title="Refresh" onClick={() => data.reload()}>
                        <RefreshCw size={18} />
                      </button>
                    )}
                  </div>
                )}
                {page === 'Overview' && (
                  <>
                    <div className="title home">
                      <div>
                        <h1>
                          Good{' '}
                          {new Date().getHours() < 12
                            ? 'morning'
                            : new Date().getHours() < 18
                              ? 'afternoon'
                              : 'evening'}
                          , {me.display_name.split(' ')[0]}.
                        </h1>
                        <p>
                          {fmt(date(), {
                            weekday: 'long',
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })}
                          <span>·</span>
                          {mine.length
                            ? mine.length +
                              ' review' +
                              (mine.length === 1 ? '' : 's') +
                              ' waiting for you'
                            : 'Reviews up to date'}
                        </p>
                      </div>
                      {up}
                    </div>
                    <div className="ks-stats">
                      {(
                        [
                          [FolderClosed, 'Active projects', ps.length, 'Projects', 'All'],
                          [Clock3, 'My reviews', mine.length, 'Approvals', 'Mine'],
                          [Files, 'Documents', active.length, 'Documents', 'All'],
                          [FileCheck2, 'Approved', approved.length, 'Documents', 'Approved'],
                        ] as const
                      ).map(([I, name, n, to, f], i) => (
                        <button key={name} className={'ks-stat s' + i} onClick={() => go(to, f)}>
                          <span className="statIcon">{icon(I, 21)}</span>
                          <span>
                            {name}
                            <strong>{n}</strong>
                          </span>
                          <svg aria-hidden viewBox="0 0 72 32">
                            <defs>
                              <linearGradient id={'g' + i} x1="0" y1="0" x2="0" y2="1">
                                <stop stopColor="currentColor" stopOpacity=".23" />
                                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                              </linearGradient>
                            </defs>
                            {[0, 1].map((k) => (
                              <path
                                key={k}
                                fill={k ? 'url(#g' + i + ')' : 'none'}
                                stroke={k ? 'none' : 'currentColor'}
                                strokeWidth="2"
                                strokeLinecap="round"
                                d={
                                  [
                                    'M1 25L12 19L23 21L34 12L44 16L56 9L63 10L71 3',
                                    'M1 16L12 20L21 10L31 16L41 7L53 21L61 14L71 17',
                                    'M1 25L11 20L21 21L30 14L42 16L52 9L61 12L71 4',
                                    'M1 25L12 21L23 23L32 12L41 14L52 7L62 10L71 2',
                                  ][i] + (k ? 'V32H1Z' : '')
                                }
                              />
                            ))}
                          </svg>
                        </button>
                      ))}
                    </div>
                    <div className="duo">
                      <article
                        className="feature"
                        style={{
                          backgroundImage:
                            'linear-gradient(90deg,rgba(3,38,32,.97) 0%,rgba(3,38,32,.81) 35%,rgba(3,38,32,.10) 85%),url(' +
                            JSON.stringify(
                              featured ? picture(featured) : '/workspace-assets/engineers-drawings.jpg',
                            ) +
                            ')',
                        }}
                      >
                        <label className="caps">
                          <i />
                          Featured project
                        </label>
                        {featured ? (
                          <>
                            <h2>{featured.name}</h2>
                            <p>
                              <MapPin size={15} />
                              {featured.location || 'Location not set'}
                            </p>
                            <div className="phase">
                              <div className="line">
                                {featured.phase || 'Planning'}
                                <b>{featured.progress}%</b>
                              </div>
                              <progress max={100} value={featured.progress} />
                            </div>
                            <button
                              className="ksbtn light"
                              onClick={() => go('Projects', 'All', featured.name)}
                            >
                              Open project <ChevronRight size={16} />
                            </button>
                          </>
                        ) : (
                          <>
                            <h2>Start your first project</h2>
                            <p>Organise drawings and reviews by project.</p>
                            {admin ? (
                              <button className="ksbtn light" onClick={() => m('project')}>
                                New project
                              </button>
                            ) : (
                              up
                            )}
                          </>
                        )}
                      </article>
                      <section className="card tasks">
                        <Heading
                          title="Needs your attention"
                          link="View all"
                          onClick={() => go('Approvals', 'Mine')}
                        />
                        {mine.slice(0, 3).map(row)}
                        {!mine.length && <Empty>You’re all caught up.</Empty>}
                      </section>
                    </div>
                    <section className="card recent">
                      <Heading
                        title="Recent documents"
                        link="All documents"
                        onClick={() => go('Documents')}
                      />
                      {docList(
                        [...active].sort((a, b) => b.when.localeCompare(a.when)).slice(0, 5),
                        true,
                      )}
                    </section>
                    <div className="duo low">
                      <section className="card">
                        <Heading
                          title="Recent activity"
                          link="View activity"
                          onClick={() => go('Activity')}
                        />
                        {history(data.events.slice(0, 4))}
                      </section>
                      <section className="card">
                        <Heading title="Document status" />
                        <div className="distribution">
                          {statuses.map((s, i) => (
                            <i
                              key={i}
                              className={'p' + i}
                              style={{
                                width:
                                  (100 * active.filter((d) => d.status === codes[i]).length) /
                                    (active.length || 1) +
                                  '%',
                              }}
                            />
                          ))}
                        </div>
                        {statuses.map((s, i) => (
                          <button key={s} className="task" onClick={() => go('Documents', s)}>
                            <Pill d={{ status: codes[i] }} />
                            <b className="right">{active.filter((d) => d.status === codes[i]).length}</b>
                            <ChevronRight size={15} />
                          </button>
                        ))}
                      </section>
                    </div>
                  </>
                )}
                {['Documents', 'Approvals', 'Starred', 'Recycle bin'].includes(page) && filesView}
                {page === 'Projects' && !meta && (
                  <div className="gallery">
                    {!ps.length && <Empty>No projects yet.</Empty>}
                    {ps.map((p) => (
                      <button
                        key={p.name}
                        className="card project"
                        onClick={() => go('Projects', 'All', p.name)}
                      >
                        <img src={picture(p)} alt="" />
                        <h2>{p.name}</h2>
                        <p>
                          {p.location} · {active.filter((d) => d.project === p.name).length} documents
                        </p>
                        <div className="line">
                          {p.phase}
                          <b>{p.progress}%</b>
                        </div>
                        <progress max="100" value={p.progress} />
                      </button>
                    ))}
                  </div>
                )}
                {meta && (
                  <>
                    <div className="card summary">
                      <img src={picture(meta)} alt="" />
                      <div className="grow">
                        <h2>
                          {data.clients.find((c) => c.id === meta.client_id)?.name ||
                            'No client assigned'}
                        </h2>
                        <p>
                          {meta.location} · {meta.phase}
                        </p>
                      </div>
                      <div>
                        <b>{meta.progress}% complete</b>
                        <progress max="100" value={meta.progress} />
                      </div>
                      {admin && (
                        <button className="link" onClick={() => m('project')}>
                          Edit project
                        </button>
                      )}
                    </div>
                    <div className="tabs">
                      {['Files', 'Drawings', 'Reviews', 'Team', 'Activity'].map((t) => (
                        <button
                          key={t}
                          className={tab === t ? 'on' : ''}
                          onClick={() => {
                            setTab(t);
                            fil(t === 'Reviews' ? 'In review' : 'All');
                            fold(t === 'Drawings' ? folders[0] : 'All');
                            tick([]);
                          }}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                    {tab === 'Files' && folder === 'All' && (
                      <div className="folders">
                        {folders.map((n, i) => (
                          <button
                            className="card"
                            key={i}
                            onClick={() => {
                              fold(n);
                              tick([]);
                            }}
                          >
                            <FolderClosed size={25} />
                            <span>
                              {n}
                              <small>
                                {active.filter((d) => d.project === project && d.category === n).length}{' '}
                                files
                              </small>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {tab === 'Team' ? (
                      <People
                        list={people.filter((p) =>
                          active.some(
                            (d) =>
                              d.project === project &&
                              (d.uploaded_by === p.user_id || d.reviewer_id === p.user_id),
                          ),
                        )}
                      />
                    ) : tab === 'Activity' ? (
                      <section className="card">
                        {history(
                          data.events.filter(
                            (a) =>
                              data.documents.find((d) => d.id === a.document_id)?.project === project,
                          ),
                        )}
                      </section>
                    ) : (
                      filesView
                    )}
                  </>
                )}
                {page === 'Team' && (
                  <>
                    <People list={people} />
                    <StaffManagement
                      members={people}
                      currentUser={me.user_id}
                      isAdmin={admin}
                      reload={data.reload}
                    />
                  </>
                )}
                {page === 'Clients' && (
                  <section className="card">
                    {data.clients.map((c) => (
                      <div className="task" key={c.id}>
                        <Building2 />
                        <div className="grow">
                          {c.name}
                          <small>{[c.email, c.phone].filter(Boolean).join(' · ')}</small>
                          {ps
                            .filter((p) => p.client_id === c.id)
                            .map((p) => (
                              <button
                                className="link"
                                key={p.name}
                                onClick={() => go('Projects', 'All', p.name)}
                              >
                                {p.name}
                              </button>
                            ))}
                        </div>
                        {admin && (
                          <button
                            className="link"
                            onClick={() => {
                              setClient(c);
                              m('client');
                            }}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    ))}
                    {!data.clients.length && <Empty>No clients yet.</Empty>}
                  </section>
                )}
                {page === 'Activity' && <section className="card">{history()}</section>}
                {page === 'Settings' && (
                  <Preferences {...{ admin, dark, theme, data, storage, run, busy, say }} />
                )}
                {admin && (page === 'Settings' || (page === 'Overview' && !docs.length)) && (
                  <section className="card">
                    <Heading title="Structural drawings" />
                    <p>
                      Import Nice Terrace and the 4 Bedroom Residence as private drafts. Existing copies
                      are skipped.
                    </p>
                    <button
                      className="ksbtn ghost"
                      disabled={busy}
                      onClick={() => run(async () => say(await addExamples(data)))}
                    >
                      {busy ? 'Working…' : 'Import drawings'}
                    </button>
                  </section>
                )}
              </>
            )}
          </main>
          {!doc && (
            <div className="dock">
              {(
                [
                  ['Overview', LayoutDashboard],
                  ['Projects', FolderClosed],
                  ['Upload', Plus],
                  ['Documents', Files],
                  ['Approvals', ClipboardCheck],
                ] as const
              ).map(([s, I]) => (
                <button
                  key={s}
                  className={s === page ? 'on' : ''}
                  onClick={() => (s === 'Upload' ? upload() : go(s, s === 'Approvals' ? 'Mine' : 'All'))}
                >
                  {icon(I, 21)}
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
        {modal && (
          <Modal
            title={
              modal === 'more'
                ? source?.title || 'Document'
                : modal === 'account'
                  ? me.display_name
                  : modal === 'notifications'
                    ? 'Notifications'
                    : modal === 'project'
                      ? meta
                        ? 'Edit project'
                        : 'New project'
                      : modal === 'client'
                        ? client
                          ? 'Edit client'
                          : 'New client'
                        : modal === 'upload'
                          ? source
                            ? 'Upload revision'
                            : 'Upload documents'
                          : modal === 'restore'
                            ? 'Restore documents?'
                            : 'Move to recycle bin?'
            }
            close={() => {
              if (!busy) close();
            }}
          >
            {modal === 'more' && source && (
              <>
                <button className="task" onClick={() => open(source)}>
                  <Eye />
                  Open document
                </button>
                {data.collaboration && !source.deleted && (
                  <button className="task" onClick={() => star(source)}>
                    <Star />
                    {source.star ? 'Remove from Starred' : 'Add to Starred'}
                  </button>
                )}
                <button className="task" onClick={() => download([source])}>
                  <Download />
                  Download copy
                </button>
                {data.collaboration && canEdit(source, me) && source.status !== 'in_review' && (
                  <button className="task" onClick={() => bin([source.id], source.deleted)}>
                    {source.deleted ? (
                      <>
                        <RotateCcw />
                        Restore document
                      </>
                    ) : (
                      <>
                        <Trash2 />
                        Move to recycle bin
                      </>
                    )}
                  </button>
                )}
              </>
            )}
            {(modal === 'bin' || modal === 'restore') && (
              <>
                <p>
                  {pending.length} selected.{' '}
                  {modal === 'bin'
                    ? 'This hides all revisions for the team. Files can be restored later.'
                    : 'All revisions will be restored.'}
                </p>
                <button className="ksbtn" disabled={busy} onClick={() => update(modal, pending)}>
                  Confirm
                </button>
              </>
            )}
            {modal === 'notifications' && (
              <>
                {data.notifications.map((n) => (
                  <button
                    className="task"
                    key={n.id}
                    onClick={() =>
                      run(async () => {
                        const item = data.documents.find((d) => d.id === n.document_id);
                        if (!n.read_at) await data.mutate({ action: 'mark_notification', id: n.id });
                        if (item) open(toDoc(item, data));
                      })
                    }
                  >
                    <Bell />
                    <span>
                      {!n.read_at && <b>New · </b>}
                      {n.message}
                      <small>{new Date(n.created_at).toLocaleString('en-GB')}</small>
                    </span>
                  </button>
                ))}
                {mine.map(row)}
                {!mine.length && !data.notifications.length && <p>No notifications.</p>}
              </>
            )}
            {modal === 'account' && (
              <>
                <p>
                  {me.role} · {data.settings.workspace_name}
                </p>
                <button className="task" onClick={() => go('Settings')}>
                  <Settings2 />
                  Preferences
                </button>
                <button className="task" onClick={logout}>
                  <LogOut />
                  Sign out
                </button>
              </>
            )}
            {(modal === 'project' || modal === 'client') && (
              <EditRecord
                kind={modal}
                project={meta}
                {...{ client, data, run, busy }}
                done={() => {
                  close();
                  go(modal === 'project' ? 'Projects' : 'Clients');
                  say('Saved');
                }}
              />
            )}
            {modal === 'upload' && (
              <UploadDialog
                {...{ data, source, project, folder, folders, run, busy }}
                projects={ps}
                done={() => {
                  go('Documents', 'Draft');
                  say('Drafts saved');
                }}
              />
            )}
            {problem && (
              <p role="alert" className="hint">
                {problem}
              </p>
            )}
          </Modal>
        )}
        {toast && (
          <div key={toast} className="toast" role="status">
            {toast}
            <button aria-label="Dismiss" onClick={() => say('')}>
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
