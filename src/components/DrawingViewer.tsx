'use client';
import { useEffect, useState, useRef } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  MapPin,
  Columns2,
  Expand,
  Shrink,
} from 'lucide-react';
import { type Doc, pad } from './workspaceShared';
import { workspaceRequest } from './useLiveWorkspace';
export type Pin = { x: number; y: number; page: number };
export type Comment = {
  id: number;
  author_id: string;
  body: string;
  page: number | null;
  x: number | null;
  y: number | null;
};
const drawable = (d: Doc) => ['PDF', 'PNG', 'JPEG', 'JPG'].includes(d.ext);
function useFile(doc?: Doc) {
  const [result, set] = useState<{
    id: string;
    pdf?: PDFDocumentProxy;
    image?: string;
    error?: string;
  }>();
  useEffect(() => {
    if (!doc || !drawable(doc)) return;
    const id = doc.id,
      controller = new AbortController();
    let cleanup: () => void = () => {};
    async function load() {
      const { url } = await workspaceRequest('/api/workspace', { action: 'preview', id });
      if (controller.signal.aborted) return;
      const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) throw Error();
      const content = await res.blob();
      if (doc?.ext === 'PDF') {
        const lib = await import('pdfjs-dist');
        lib.GlobalWorkerOptions.workerSrc = '/workspace-assets/pdf.worker.min.mjs';
        const data = await content.arrayBuffer();
        if (controller.signal.aborted) return;
        const task = lib.getDocument({ data, isEvalSupported: false });
        cleanup = () => {
          void task.destroy();
        };
        const pdf = await task.promise;
        if (!controller.signal.aborted) set({ id, pdf });
      } else {
        if (controller.signal.aborted) return;
        const image = URL.createObjectURL(content);
        cleanup = () => URL.revokeObjectURL(image);
        set({ id, image });
      }
    }
    load().catch(() => {
      if (!controller.signal.aborted) set({ id, error: 'Preview unavailable.' });
    });
    return () => {
      controller.abort();
      cleanup();
    };
  }, [doc?.id, doc?.ext]);
  return result?.id === doc?.id ? result : undefined;
}
function Sheet({ pdf, page, width }: { pdf: PDFDocumentProxy; page: number; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null),
    [error, fail] = useState(false);
  useEffect(() => {
    let cancelled = false,
      task: RenderTask | undefined;
    fail(false);
    pdf
      .getPage(page)
      .then((sheet) => {
        if (cancelled || !ref.current) return;
        const unit = sheet.getViewport({ scale: 1 });
        const viewport = sheet.getViewport({
          scale: Math.min(width / unit.width, Math.sqrt(12000000 / (unit.width * unit.height))),
        });
        const canvas = ref.current;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        task = sheet.render({ canvas, viewport });
        return task.promise;
      })
      .catch(() => {
        if (!cancelled) fail(true);
      });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, page, width]);
  return error ? (
    <p>Sheet unavailable.</p>
  ) : (
    <canvas
      ref={ref}
      aria-label={'Sheet ' + page}
      style={{ width: '100%', height: 'auto', display: 'block' }}
    />
  );
}
type Props = {
  doc: Doc;
  previous?: Doc;
  page: number;
  setPage: (n: number) => void;
  notes: Comment[];
  pin: Pin | null;
  onPin?: (p: Pin) => void;
  download: (d: Doc[]) => void;
  say: (s: string) => void;
};
export default function DrawingViewer({
  doc,
  previous,
  page,
  setPage,
  notes,
  pin,
  onPin,
  download,
  say,
}: Props) {
  const [zoom, scale] = useState(1),
    [full, expand] = useState(false),
    [split, compare] = useState(false),
    [other, second] = useState(1),
    [placing, mark] = useState(false);
  const primary = useFile(doc),
    prior = useFile(split ? previous : undefined),
    count = primary?.pdf?.numPages || 1;
  const drag = useRef<number[]>([]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        expand(false);
        mark(false);
      }
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  function column(item: Doc, num: number, secondary = false) {
    const file = secondary && previous ? prior : primary;
    return (
      <div className="sheetCol">
        {split && (
          <div className="line compareTitle">
            Rev {pad(item.revision)}
            {file?.pdf && (
              <select
                aria-label={secondary ? 'Reference sheet' : 'Current sheet'}
                value={num}
                onChange={(e) => (secondary ? second(+e.target.value) : setPage(+e.target.value))}
              >
                {Array.from({ length: file.pdf.numPages }, (_, i) => (
                  <option value={i + 1} key={i}>
                    Sheet {i + 1}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        <div
          className={'board ' + (placing ? 'placing' : '')}
          onPointerDown={(e) => {
            if (placing || (e.target as Element).closest('button')) return;
            const a = e.currentTarget;
            drag.current = [e.clientX + a.scrollLeft, e.clientY + a.scrollTop];
            a.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!drag.current.length || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            e.currentTarget.scrollTo(drag.current[0] - e.clientX, drag.current[1] - e.clientY);
          }}
          onPointerUp={() => (drag.current = [])}
        >
          {!drawable(item) || file?.error ? (
            <button className="ksbtn" onClick={() => download([item])}>
              {file?.error} Download to view
            </button>
          ) : !file ? (
            <p>Opening file…</p>
          ) : (
            <div
              className="paper"
              style={{ width: zoom * 100 + '%' }}
              onClick={(e) => {
                if (!placing || secondary) return;
                const r = e.currentTarget.getBoundingClientRect();
                onPin?.({
                  x: ((e.clientX - r.x) / r.width) * 100,
                  y: ((e.clientY - r.y) / r.height) * 100,
                  page: num,
                });
                mark(false);
                expand(false);
              }}
            >
              {file.pdf ? (
                <Sheet pdf={file.pdf} page={num} width={Math.min(4200, Math.round(1650 * zoom))} />
              ) : (
                <img src={file.image} alt={item.title} draggable={false} />
              )}
              {!secondary &&
                [...notes, pin].map(
                  (c, i) =>
                    c?.page === num &&
                    c.x != null &&
                    c.y != null && (
                      <button
                        key={i}
                        className="pin"
                        style={{ top: c.y + '%', left: c.x + '%' }}
                        title={'body' in c ? c.body : 'New pin'}
                        onClick={(e) => {
                          e.stopPropagation();
                          if ('body' in c) say(c.body);
                        }}
                      >
                        {i + 1}
                      </button>
                    ),
                )}
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <section className={'viewer card ' + (full ? 'full' : '')}>
      <div className="bar controls">
        {count > 1 && (
          <>
            <button title="Previous sheet" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft />
            </button>
            <b>
              {page} / {count}
            </b>
            <button title="Next sheet" disabled={page >= count} onClick={() => setPage(page + 1)}>
              <ChevronRight />
            </button>
          </>
        )}
        {drawable(doc) && (
          <>
            <button title="Zoom out" onClick={() => scale(Math.max(0.5, zoom - 0.25))}>
              <ZoomOut />
            </button>
            <button title="Fit width" onClick={() => scale(1)}>
              {zoom * 100}%
            </button>
            <button title="Zoom in" onClick={() => scale(Math.min(5, zoom + 0.25))}>
              <ZoomIn />
            </button>
            {onPin && (
              <button
                className={placing ? 'on' : ''}
                onClick={() => {
                  mark(!placing);
                  compare(false);
                }}
              >
                <MapPin />
                Pin note
              </button>
            )}
          </>
        )}
        {(previous || count > 1) && (
          <button
            className={split ? 'on' : ''}
            onClick={() => {
              compare(!split);
              mark(false);
              second(previous ? 1 : page === 1 ? 2 : page - 1);
            }}
          >
            <Columns2 />
            {split ? 'Single view' : previous ? 'Compare revisions' : 'Compare sheets'}
          </button>
        )}
        <button
          className="right"
          title={full ? 'Exit full screen' : 'Full screen'}
          onClick={() => expand(!full)}
        >
          {full ? <Shrink /> : <Expand />}
        </button>
      </div>
      {placing && <p className="hint">Tap the drawing to place a comment.</p>}
      <div className="canvases">
        {column(doc, page)}
        {split && column(previous || doc, other, true)}
      </div>
      {primary?.pdf && count > 1 && (
        <div className="strip">
          {Array.from({ length: count }, (_, i) => (
            <button className={i + 1 === page ? 'current' : ''} key={i} onClick={() => setPage(i + 1)}>
              {Math.abs(page - i - 1) <= 8 && <Sheet pdf={primary.pdf!} page={i + 1} width={115} />}
              {pad(i + 1)}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
