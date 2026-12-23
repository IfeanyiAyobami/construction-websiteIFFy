'use client';
import { useState, useEffect, useRef } from 'react';
import { ChevronLeft, Star, Download, Link2, Upload, Send, X, Check } from 'lucide-react';
import { type Staff, workspaceRequest } from './useLiveWorkspace';
import {
  Avatar,
  Heading,
  Modal,
  Pill,
  save,
  pad,
  bytes,
  due,
  canEdit,
  reviewers,
  toDoc,
  type WorkspaceData,
  type Doc,
  type Run,
} from './workspaceShared';
import DrawingViewer, { type Comment, type Pin } from './DrawingViewer';
type Props = {
  doc: Doc;
  data: WorkspaceData;
  me: Staff;
  person: (id: string | null) => string;
  star: (d: Doc) => void;
  upload: (d: Doc) => void;
  download: (ds: Doc[]) => void;
  bin: (ids: string[], restore: boolean) => void;
  run: Run;
  busy: boolean;
  back: () => void;
  say: (s: string) => void;
};
export default function Review({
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
  back,
  say,
}: Props) {
  const [selected, select] = useState(doc.id),
    [page, setPage] = useState(1),
    [mode, tab] = useState('Review'),
    [decision, decide] = useState(''),
    [reason, why] = useState(''),
    [issue, warn] = useState(''),
    [note, write] = useState(''),
    [pin, point] = useState<Pin | null>(null),
    [notes, setNotes] = useState<Comment[]>([]),
    [failure, fail] = useState(''),
    [refresh, reload] = useState(0);
  const composer = useRef<HTMLTextAreaElement>(null);
  const versions = data.documents
    .filter((v) => v.root_id === doc.root_id)
    .sort((a, b) => b.revision - a.revision)
    .map((d) => toDoc(d, data));
  const index = Math.max(
      0,
      versions.findIndex((v) => v.id === selected),
    ),
    src = versions[index],
    current = !doc.deleted && index === 0;
  const author = me.user_id === doc.uploaded_by,
    editable = current && canEdit(doc, me),
    draft = doc.status === 'draft';
  const review =
    current &&
    doc.status === 'in_review' &&
    !author &&
    (me.role === 'admin' || (me.role === 'reviewer' && doc.reviewer_id === me.user_id));
  const reviewer = reviewers(data).find((p) => p.user_id === src.reviewer_id);
  const actions = data.events
    .filter((a) => a.document_id === src.id)
    .map((a) =>
      [
        new Date(a.created_at).toLocaleString('en-GB'),
        person(a.actor_id),
        a.action.replaceAll('_', ' '),
      ].join(' · '),
    );
  function version(id: string) {
    select(id);
    setPage(1);
    point(null);
    write('');
    tab('Review');
  }
  useEffect(() => {
    let valid = true;
    setNotes([]);
    fail('');
    if (data.collaboration)
      workspaceRequest('/api/workspace?thread=' + src.id)
        .then((rows) => {
          if (valid) setNotes(rows);
        })
        .catch((e) => {
          if (valid) fail(e.message);
        });
    return () => {
      valid = false;
    };
  }, [src.id, refresh, data.collaboration]);
  const choose = (action: string) => {
    decide(action);
    why('');
    warn('');
  };
  const share = () =>
    run(async () => {
      const { url } = await workspaceRequest('/api/workspace', {
        action: 'download',
        id: src.id,
        share: true,
      });
      await navigator.clipboard.writeText(url);
      say('Link copied. Anyone with this link can download for 60 seconds.');
    });
  const decisionText =
    decision === 'approved'
      ? 'Approve revision'
      : decision === 'revision_requested'
        ? 'Request changes'
        : 'Submit for review';
  return (
    <>
      <div className="crumb">
        <button onClick={back}>
          <ChevronLeft size={17} />
          Back
        </button>{' '}
        / {src.project} / {src.category}
      </div>
      <div className="title detail">
        <div>
          <h1>{src.title}</h1>
          <div className="bar">
            <b>Rev {pad(src.revision)}</b>
            <Pill d={src} />
            <span>{bytes(src.size_bytes)}</span>
            {index > 0 && (
              <button className="link" onClick={() => version(doc.id)}>
                Return to latest
              </button>
            )}
          </div>
        </div>
        <div className="bar">
          {data.collaboration &&
            (doc.deleted ? (
              canEdit(doc, me) && (
                <button className="ksbtn" onClick={() => bin([doc.id], true)}>
                  Restore
                </button>
              )
            ) : (
              <button
                className="ico"
                onClick={() => star(doc)}
                title="Star document"
                aria-pressed={doc.star}
              >
                <Star size={20} fill={doc.star ? '#daa23e' : 'none'} />
              </button>
            ))}
          <button className="ico" title="Copy 60-second link" onClick={share}>
            <Link2 size={19} />
          </button>
          <button className="ksbtn ghost" onClick={() => download([src])}>
            <Download size={17} />
            Download
          </button>
        </div>
      </div>
      <div className="review">
        <DrawingViewer
          key={src.id}
          doc={src}
          previous={versions[index + 1]}
          {...{ page, setPage, notes, pin, download, say }}
          onPin={
            current && data.collaboration
              ? (p) => {
                  point(p);
                  tab('Review');
                  requestAnimationFrame(() => composer.current?.focus());
                }
              : undefined
          }
        />
        <section className="card discussion">
          <div className="tabs">
            {['Review', 'Revisions', 'Activity'].map((t) => (
              <button key={t} className={mode === t ? 'on' : ''} onClick={() => tab(t)}>
                {t}
              </button>
            ))}
          </div>
          {mode === 'Review' ? (
            <>
              <div className="task">
                <Avatar name={person(src.reviewer_id)} />
                <span className="grow">
                  {person(src.reviewer_id)}
                  <small>{src.reviewer_id === me.user_id ? 'Assigned to you' : 'Reviewer'}</small>
                </span>
                {src.due && <span className="due">{due(src.due)}</span>}
              </div>
              {current && author && draft && (
                <label>
                  Assign reviewer
                  <select
                    disabled={busy}
                    value={src.reviewer_id || ''}
                    onChange={(e) => {
                      const reviewer_id = e.target.value;
                      run(async () => {
                        await data.mutate({ action: 'assign', id: src.id, reviewer_id });
                        say('Reviewer assigned');
                      });
                    }}
                  >
                    <option value="" disabled>
                      Choose a reviewer
                    </option>
                    {reviewers(data).map((r) => (
                      <option key={r.user_id} value={r.user_id}>
                        {r.display_name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {editable && draft && data.notificationsConfigured && (
                <label>
                  Review by
                  <input
                    type="date"
                    disabled={busy}
                    value={doc.due}
                    onChange={(e) => {
                      const deadline = e.target.value || null;
                      run(async () => {
                        await data.mutate({ action: 'set_deadline', id: doc.id, deadline });
                        say('Review deadline updated');
                      });
                    }}
                  />
                </label>
              )}
              {src.review_note && (
                <p className="hint">
                  {person(src.reviewed_by)}: {src.review_note}
                </p>
              )}
              {review && (
                <div className="decisions">
                  <button className="ksbtn ghost" onClick={() => choose('revision_requested')}>
                    Request changes
                  </button>
                  <button className="ksbtn" onClick={() => choose('approved')}>
                    <Check size={17} />
                    Approve
                  </button>
                </div>
              )}
              {current && author && (draft || doc.status === 'revision_requested') && (
                <button
                  className="ksbtn"
                  disabled={busy || !reviewer}
                  onClick={() => choose('in_review')}
                >
                  Submit for review
                </button>
              )}
              {editable && doc.status === 'revision_requested' && (
                <button className="ksbtn ghost" onClick={() => upload(doc)}>
                  Upload revision
                </button>
              )}
              {data.collaboration && (
                <>
                  <Heading
                    title={'Comments (' + notes.length + ')'}
                    link="Refresh"
                    onClick={() => reload((n) => n + 1)}
                  />
                  <div className="thread">
                    {failure ? (
                      <p role="alert">{failure}</p>
                    ) : notes.length ? (
                      notes.map((c, i) => (
                        <div key={c.id}>
                          <b>{person(c.author_id)}</b>
                          {c.page && (
                            <button
                              className="link"
                              onClick={() => {
                                setPage(c.page!);
                                document
                                  .querySelector('.ka-workspace .viewer')
                                  ?.scrollIntoView({ block: 'center' });
                              }}
                            >
                              Pin {i + 1} · Sheet {c.page}
                            </button>
                          )}
                          <p>{c.body}</p>
                        </div>
                      ))
                    ) : (
                      <p>No comments yet.</p>
                    )}
                  </div>
                  {current && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        run(async () => {
                          await data.mutate({
                            action: 'comment',
                            ids: [doc.id],
                            note: note.trim(),
                            ...pin,
                          });
                          write('');
                          point(null);
                          reload((n) => n + 1);
                        });
                      }}
                    >
                      {pin && (
                        <button type="button" className="link" onClick={() => point(null)}>
                          Pin on sheet {pin.page}
                          <X size={14} />
                        </button>
                      )}
                      <textarea
                        ref={composer}
                        value={note}
                        maxLength={4000}
                        onChange={(e) => write(e.target.value)}
                        placeholder="Write a comment…"
                        aria-label="Write a comment"
                      />
                      <button className="ksbtn ghost" disabled={busy || !note.trim()}>
                        <Send size={15} />
                        Post comment
                      </button>
                    </form>
                  )}
                </>
              )}
            </>
          ) : mode === 'Activity' ? (
            <>
              {actions.map((a, i) => (
                <div className="task" key={i}>
                  {a}
                </div>
              ))}
              {!actions.length ? (
                <p>No recent activity for this revision.</p>
              ) : (
                <button
                  className="link"
                  onClick={() =>
                    save(new Blob([[src.title, ...actions].join('\n')]), 'Review history.txt')
                  }
                >
                  Export recent history
                </button>
              )}
            </>
          ) : (
            <>
              {versions.map((v, i) => (
                <button key={v.id} className="task" onClick={() => version(v.id)}>
                  Rev {pad(v.revision)} · {i ? 'Previous' : 'Current'}
                  <Pill d={v} />
                </button>
              ))}
              {editable && doc.status !== 'in_review' && (
                <button className="ksbtn ghost" onClick={() => upload(doc)}>
                  <Upload size={16} />
                  Upload revision
                </button>
              )}
            </>
          )}
        </section>
      </div>
      {decision && (
        <Modal
          title={decisionText}
          close={() => {
            if (!busy) choose('');
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                try {
                  await data.mutate({
                    action: 'review',
                    id: doc.id,
                    status: decision,
                    note: reason.trim(),
                  });
                  choose('');
                  say('Review updated');
                } catch (e) {
                  warn((e as Error).message);
                }
              });
            }}
          >
            <p>
              {doc.title} · Rev {pad(doc.revision)}
            </p>
            <p>
              {decision === 'in_review'
                ? 'Send this draft to ' + person(doc.reviewer_id) + ' for review?'
                : decision === 'approved'
                  ? 'Approve this revision and close the review?'
                  : 'Explain what the author should change.'}
            </p>
            {decision !== 'in_review' && (
              <textarea
                placeholder="Decision note"
                aria-label="Decision note"
                maxLength={4000}
                required={decision === 'revision_requested'}
                value={reason}
                onChange={(e) => why(e.target.value)}
              />
            )}
            {issue && <p role="alert">{issue}</p>}
            <button
              className="ksbtn"
              disabled={busy || (decision === 'revision_requested' && !reason.trim())}
            >
              {decisionText}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
