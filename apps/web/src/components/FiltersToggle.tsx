import { useState, type ReactNode } from 'react';
import { ArrowUpDown, ListFilter, PanelsTopLeft } from 'lucide-react';
import { useFeature } from '@/hooks/useFeature';
import {
  anyFilterActive,
  DEFAULT_FILTERS,
  SORT_LABELS,
  type SortKey,
  type ViewPrefs,
} from '@/lib/views';
import { describeExpr } from '@/lib/filter-expr';

export function ViewToolbar({
  prefs,
  onChange,
  filters,
  children,
  saved,
}: {
  prefs: ViewPrefs;
  onChange: (prefs: ViewPrefs) => void;
  filters: ReactNode;
  children: ReactNode;
  saved?: boolean;
}) {
  const [panel, setPanel] = useState<'filters' | 'display' | null>(null);
  const controls = useFeature('viewControls');
  const display = useFeature('showBar');
  const active = prefs.mode === 'advanced' ? !!prefs.expr : anyFilterActive(prefs.filters);
  const style =
    'inline-flex items-center gap-1.5 rounded-md py-1.5 px-2 text-text-muted hover:bg-surface-2 aria-expanded:bg-accent-soft aria-expanded:text-accent';
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-1 text-xs font-medium">
        {controls && (
          <button
            className={style}
            aria-expanded={panel === 'filters'}
            onClick={() => setPanel(panel === 'filters' ? null : 'filters')}
          >
            <ListFilter size={15} /> Filter
          </button>
        )}
        {(controls || prefs.sort !== 'manual') && (
          <label className={style + ' relative cursor-pointer'}>
            <ArrowUpDown size={15} /> {prefs.sort === 'manual' ? 'Sort' : SORT_LABELS[prefs.sort]}
            <select
              aria-label="Sort"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              value={prefs.sort}
              onChange={(e) => onChange({ ...prefs, sort: e.target.value as SortKey })}
            >
              {Object.entries(SORT_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {display && (
          <button
            className={style}
            aria-expanded={panel === 'display'}
            onClick={() => setPanel(panel === 'display' ? null : 'display')}
          >
            <PanelsTopLeft size={15} /> Display
          </button>
        )}
        {active && (
          <button
            className="max-w-full truncate rounded-md bg-accent-soft px-2 py-1 text-accent"
            onClick={() => {
              if (saved && !window.confirm('Remove the filters from this saved view?')) return;
              onChange({ ...prefs, filters: { ...DEFAULT_FILTERS }, mode: 'basic', expr: null });
            }}
          >
            {prefs.mode === 'advanced' && prefs.expr ? describeExpr(prefs.expr) + ' · ' : ''}Clear
            filters ×
          </button>
        )}
      </div>
      {panel === 'filters' && controls && filters}
      {panel === 'display' && display && children}
    </>
  );
}
