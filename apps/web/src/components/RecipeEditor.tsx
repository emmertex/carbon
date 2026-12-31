import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { pasteRecipe, recipeForm, recipeMarkdown, row, type RecipeRow } from '@/lib/recipeForm';
import { Modal } from './Modal';
import { btnIcon, btnPrimary, btnSecondary, inputCls } from './ui/controls';

function Rows({
  rows,
  onChange,
  method = false,
}: {
  rows: RecipeRow[];
  onChange: (rows: RecipeRow[]) => void;
  method?: boolean;
}) {
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || from >= rows.length || to >= rows.length) return;
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  }
  const label = method ? 'step' : 'ingredient';
  const add = 'flex items-center gap-1 text-sm text-accent hover:underline';
  return (
    <section className="@container min-w-0 space-y-3">
      <h3 className="text-lg font-semibold">{method ? 'Method' : 'Ingredients'}</h3>
      {rows.map((r, i) => {
        function change(key: keyof RecipeRow, value: string) {
          onChange(rows.map((v, j) => (i === j ? { ...v, [key]: value } : v)));
        }
        const kind = r.group ? 'group' : label;
        const dragType = 'application/x-carbon-recipe-' + label;
        return (
          <div
            key={i}
            className="flex items-start gap-1 border-b border-border pb-2"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes(dragType)) e.preventDefault();
            }}
            onDrop={(e) => {
              if (!e.dataTransfer.types.includes(dragType)) return;
              e.preventDefault();
              e.stopPropagation();
              move(Number(e.dataTransfer.getData(dragType)), i);
            }}
          >
            <span
              draggable
              className="mt-2 hidden cursor-grab text-text-muted sm:block"
              title="Drag to reorder"
              onDragStart={(e) => e.dataTransfer.setData(dragType, String(i))}
            >
              <GripVertical size={16} />
            </span>
            {method && !r.group && (
              <span className="mt-1 rounded-lg bg-surface-2 px-2 text-sm font-semibold">
                {rows.slice(0, i + 1).filter((v) => !v.group).length}
              </span>
            )}
            <div className="min-w-0 flex-1 @min-[410px]:flex @min-[410px]:gap-1">
              {!method && !r.group && (
                <div className="mb-1 flex gap-1 @min-[410px]:mb-0 @min-[410px]:w-[48%] @min-[410px]:shrink-0">
                  <input
                    className={inputCls + ' min-w-0 w-1/2'}
                    placeholder="Amount"
                    aria-label={'Amount ' + (i + 1)}
                    value={r.amount}
                    onChange={(e) => change('amount', e.target.value)}
                  />
                  <input
                    list="recipe-units"
                    className={inputCls + ' min-w-0 w-1/2'}
                    placeholder="Unit"
                    aria-label={'Unit ' + (i + 1)}
                    value={r.unit}
                    onChange={(e) => change('unit', e.target.value)}
                  />
                </div>
              )}
              {method && !r.group ? (
                <textarea
                  className={inputCls + ' w-full'}
                  rows={3}
                  placeholder="Describe this step"
                  aria-label={'Step ' + (i + 1)}
                  value={r.text}
                  onChange={(e) => change('text', e.target.value.replace(/\r?\n/g, ' '))}
                />
              ) : (
                <input
                  className={inputCls + ' w-full min-w-0 ' + (r.group ? 'font-semibold' : '')}
                  placeholder={r.group ? 'Group heading' : 'Ingredient'}
                  aria-label={kind + ' ' + (i + 1)}
                  value={r.text}
                  required={!!r.amount || !!r.unit}
                  onChange={(e) => change('text', e.target.value)}
                />
              )}
            </div>
            <div className="flex flex-col @min-[410px]:flex-row">
              <button
                type="button"
                className={btnIcon}
                disabled={i === 0}
                aria-label={'Move ' + kind + ' up'}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                className={btnIcon}
                disabled={i === rows.length - 1}
                aria-label={'Move ' + kind + ' down'}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                className={btnIcon}
                aria-label={'Delete ' + kind}
                onClick={() => onChange(rows.filter((_, j) => j !== i))}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-4">
        <button className={add} type="button" onClick={() => onChange([...rows, row()])}>
          <Plus size={14} /> Add {label}
        </button>
        <button className={add} type="button" onClick={() => onChange([...rows, row('', true)])}>
          <Plus size={14} /> Add group
        </button>
      </div>
    </section>
  );
}

export function RecipeEditor({
  body,
  paste,
  onCancel,
  onSave,
}: {
  body: string;
  paste: boolean;
  onCancel: () => void;
  onSave: (md: string) => void;
}) {
  const [original] = useState(body);
  const [initial] = useState(() => (paste ? null : recipeForm(body)));
  const [form, setForm] = useState(initial);
  const [raw, setRaw] = useState(paste ? '' : body);
  const [error, setError] = useState('');
  const changed = original !== body;
  function switchMode() {
    setError('');
    if (form) {
      setRaw(form === initial ? original : recipeMarkdown(form));
      setForm(null);
    } else {
      const parsed = recipeForm(paste ? pasteRecipe(raw) : raw);
      if (!parsed)
        setError(
          'Use a numbered Method, Ingredients with a Serves: line and bulleted ingredients, or save as Markdown to keep this layout.',
        );
      else setForm(parsed);
    }
  }
  const title = paste ? 'Paste recipe' : 'Edit recipe';
  return createPortal(
    <Modal labelledBy="recipe-edit" closeOnBackdrop={false} panelClassName="w-full max-w-5xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) return;
          const next = form ? (form === initial ? original : recipeMarkdown(form)) : raw;
          if (!next.trim()) return;
          onSave(next);
        }}
        className="flex max-h-[90dvh] flex-col"
      >
        <header className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <h2 id="recipe-edit" className="mr-auto font-bold">
            {title}
          </h2>
          <button className={btnSecondary} type="button" onClick={switchMode}>
            {form ? 'Markdown' : paste ? 'Parse recipe' : 'Fields'}
          </button>
          <button className={btnSecondary} type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className={btnPrimary} disabled={changed || (!form && !raw.trim())}>
            Save recipe
          </button>
        </header>
        {changed && (
          <p className="p-3 text-danger" role="alert">
            This recipe changed elsewhere. Copy your edits from Markdown before reopening it.
          </p>
        )}
        {error && (
          <p className="p-3 text-warning" role="alert">
            {error}
          </p>
        )}
        <div className="min-h-0 space-y-5 overflow-y-auto p-4 sm:p-6">
          {form ? (
            <>
              {form.intro && (
                <label className="block text-sm">
                  Introduction
                  <textarea
                    className={inputCls + ' mt-1 w-full'}
                    value={form.intro}
                    onChange={(e) => setForm({ ...form, intro: e.target.value })}
                  />
                </label>
              )}
              <div className="grid grid-cols-3 gap-2 border-b border-border pb-5">
                {(['servings', 'prep', 'cook'] as const).map((k) => (
                  <label key={k} className="text-sm capitalize">
                    {k}
                    {k !== 'servings' ? ' (min)' : ''}
                    <input
                      className={inputCls + ' mt-1 w-full'}
                      type="number"
                      inputMode="decimal"
                      required={k === 'servings'}
                      step={k === 'servings' ? 'any' : 1}
                      min={k === 'servings' ? 0.01 : 0}
                      value={form[k]}
                      onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <datalist id="recipe-units">
                {['g', 'kg', 'mL', 'L', 'tsp', 'tbsp', 'cup', 'cloves'].map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
              <div className="grid gap-6 md:grid-cols-2">
                <Rows
                  rows={form.ingredients}
                  onChange={(ingredients) => setForm({ ...form, ingredients })}
                />
                <Rows rows={form.steps} method onChange={(steps) => setForm({ ...form, steps })} />
              </div>
              <details className="border-t border-border pt-4">
                <summary className="cursor-pointer font-medium">Notes and source</summary>
                <textarea
                  rows={4}
                  className={inputCls + ' mt-2 w-full'}
                  aria-label="Notes and source"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </details>
            </>
          ) : (
            <>
              {paste && (
                <p className="text-sm text-text-muted">
                  Paste Markdown or plain text with Serves, Ingredients and Method headings. Choose
                  Parse recipe to check the fields before saving.
                </p>
              )}
              <textarea
                aria-label="Recipe Markdown"
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                className={inputCls + ' h-[55dvh] w-full font-mono'}
              />
            </>
          )}
        </div>
      </form>
    </Modal>,
    document.body,
  );
}
