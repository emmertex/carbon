import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, Sun, Timer, X } from 'lucide-react';
import { settingsKey } from '@/lib/identity';
import { rowLabel, stepSeconds, type RecipeForm } from '@/lib/recipeForm';
import { cn } from '@/lib/cn';
import { Modal } from './Modal';
import { Markdown } from './Markdown';
import { btnIcon, btnPrimary, btnSecondary } from './ui/controls';

interface Progress {
  done: string[];
  timers: Record<string, number>;
  revision: number;
}
function revision(text: string) {
  let n = 0;
  for (let i = 0; i < text.length; i++) n = (31 * n + text.charCodeAt(i)) | 0;
  return n;
}
function readProgress(key: string, rev: number): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (
      saved?.revision === rev &&
      Array.isArray(saved.done) &&
      saved.timers &&
      typeof saved.timers === 'object'
    )
      return saved;
  } catch {
    /* storage unavailable */
  }
  return { done: [], timers: {}, revision: rev };
}
function useWakeLock() {
  const [wanted, setWanted] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    let lock: WakeLockSentinel | undefined;
    async function acquire() {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (!active) {
          void next.release();
          return;
        }
        lock = next;
        setFailed(false);
        next.addEventListener('release', () => {
          if (active && document.visibilityState === 'visible') setWanted(false);
        });
      } catch {
        if (active) {
          setFailed(true);
          setWanted(false);
        }
      }
    }
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, [wanted]);
  return { wanted, setWanted, failed };
}

function duration(total: number) {
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

function Countdown({ until, stop }: { until: number; stop: () => void }) {
  const [now, setNow] = useState(Date.now);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (now >= until) return;
    const t = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(t);
  }, [until, now]);
  return (
    <button className={cn(btnSecondary, left === 0 && 'bg-accent text-accent-fg')} onClick={stop}>
      <span role={left ? 'timer' : 'alert'}>{left ? duration(left) : 'Time’s up'}</span>
      <X size={15} /> Stop
    </button>
  );
}

export function RecipeCook({
  id,
  title,
  body,
  form,
  controls,
  onExit,
}: {
  id: string;
  title: string;
  body: string;
  form: RecipeForm;
  controls: ReactNode;
  onExit: () => void;
}) {
  const key = settingsKey('carbon.cook', id);
  const [state, setState] = useState(() => readProgress(key, revision(body)));
  const [method, setMethod] = useState(true);
  const { wanted, setWanted, failed } = useWakeLock();
  const count = form.steps.filter((s) => !s.group).length;
  const done = form.steps.filter((s, i) => !s.group && state.done.includes('s' + i)).length;
  const current = form.steps.findIndex((s, i) => !s.group && !state.done.includes('s' + i));
  function update(next: Progress) {
    setState(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* in-memory only */
    }
  }
  function toggle(id: string) {
    update({
      ...state,
      done: state.done.includes(id) ? state.done.filter((v) => v !== id) : [...state.done, id],
    });
  }
  let step = 0;
  return createPortal(
    <Modal
      labelledBy="cook-title"
      onClose={onExit}
      closeOnBackdrop={false}
      backdropClassName="p-0"
      panelClassName="h-[100dvh] w-full overflow-y-auto rounded-none bg-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-8">
        <header className="flex flex-wrap items-center gap-3 border-b border-border pb-3">
          <h2 id="cook-title" className="mr-auto text-xl font-bold">
            {title}
          </h2>
          {'wakeLock' in navigator && (
            <label className="flex items-center gap-2 text-sm">
              <Sun size={16} /> Keep awake
              <input type="checkbox" checked={wanted} onChange={(e) => setWanted(e.target.checked)} />
            </label>
          )}
          {failed && <span className="text-xs text-warning">Screen lock unavailable</span>}
          <button className={btnSecondary} onClick={onExit}>
            <X size={16} /> Exit cook mode
          </button>
        </header>
        {controls}
        {form.intro && <Markdown>{form.intro}</Markdown>}
        <div className="flex gap-5 border-b border-border md:hidden">
          {['Ingredients', 'Method'].map((label, i) => (
            <button
              key={i}
              className={cn('pb-2', method === !!i && 'border-b-2 border-accent text-accent')}
              aria-pressed={method === !!i}
              onClick={() => setMethod(!!i)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid items-start gap-6 md:grid-cols-[2fr_3fr]">
          <section
            className={cn(
              'space-y-3 rounded-xl border border-border bg-surface-2 p-4 md:block',
              method && 'hidden',
            )}
          >
            <h3 className="text-xl font-semibold">Ingredients</h3>
            {form.ingredients.map((r, i) =>
              r.group ? (
                <h4 key={i} className="font-semibold">
                  {r.text}
                </h4>
              ) : (
                <label
                  key={i}
                  className={cn(
                    'flex items-center gap-3 py-1',
                    state.done.includes('i' + i) && 'text-text-muted line-through',
                  )}
                >
                  <input
                    className="size-5 shrink-0 accent-accent"
                    type="checkbox"
                    checked={state.done.includes('i' + i)}
                    onChange={() => toggle('i' + i)}
                  />
                  <Markdown className="text-lg">{rowLabel(r)}</Markdown>
                </label>
              ),
            )}
          </section>
          <section className={cn('min-w-0 space-y-3 md:block', !method && 'hidden')}>
            <header className="flex justify-between">
              <h3 className="text-xl font-semibold">Method</h3>
              <span>
                {done} of {count} complete
              </span>
            </header>
            <progress
              className="h-2 w-full accent-accent"
              value={done}
              max={count || 1}
              aria-label="Recipe progress"
            />
            {form.steps.map((r, i) => {
              if (r.group)
                return (
                  <h4 key={i} className="font-semibold">
                    {r.text}
                  </h4>
                );
              const id = 's' + i,
                checked = state.done.includes(id),
                seconds = stepSeconds(r.text);
              return (
                <div
                  key={i}
                  className={cn('space-y-3 rounded-xl p-3', i === current && 'bg-accent-soft')}
                >
                  <div
                    className={cn(
                      'flex items-start gap-3',
                      checked && 'text-text-muted line-through',
                    )}
                  >
                    <span className="font-semibold">{++step}.</span>
                    <Markdown className="text-lg">{r.text}</Markdown>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {seconds &&
                      (state.timers[id] ? (
                        <Countdown
                          until={state.timers[id]!}
                          stop={() => {
                            const timers = { ...state.timers };
                            delete timers[id];
                            update({ ...state, timers });
                          }}
                        />
                      ) : (
                        !checked && (
                          <button
                            className={btnPrimary}
                            onClick={() =>
                              update({
                                ...state,
                                timers: { ...state.timers, [id]: Date.now() + seconds * 1000 },
                              })
                            }
                          >
                            <Timer size={16} /> Start {duration(seconds)} timer
                          </button>
                        )
                      ))}
                    <button className={btnSecondary} onClick={() => toggle(id)}>
                      {checked ? 'Undo' : 'Mark done'}
                    </button>
                  </div>
                </div>
              );
            })}
            {Object.keys(state.timers).length > 0 && (
              <p className="text-xs text-text-muted">
                Visual timers only. Keep this screen open to see when time is up.
              </p>
            )}
          </section>
        </div>
        {form.notes && <Markdown>{form.notes}</Markdown>}
        <button
          className={cn(btnIcon, 'flex items-center gap-2 text-sm')}
          onClick={() => update({ ...state, done: [], timers: {} })}
        >
          <RotateCcw size={15} /> Reset progress
        </button>
      </div>
    </Modal>,
    document.body,
  );
}
