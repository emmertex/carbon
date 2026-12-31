import { useMemo, useState } from 'react';
import { Pencil, Sparkles, ShoppingCart, Play, Minus, Plus, Clock } from 'lucide-react';
import { createItem, getItem, hasWriteAccess, setItemLink } from '@carbon/core';
import { useQuery } from '@/hooks/useQuery';
import { getCurrentUserId, useStore } from '@/lib/store';
import { patchNoteMeta, readNoteMeta } from '@/lib/noteMeta';
import {
  actionableIssues,
  isBlankRecipe,
  parseServes,
  scaleRecipe,
  splitRecipe,
  type RecipeIssue,
  type UnitMode,
} from '@/lib/recipe';
import { buildRecipeImportPrompt } from '@/lib/recipePrompt';
import { cn } from '@/lib/cn';
import { Markdown } from './Markdown';
import { btnPrimary, btnSecondary, btnIcon, inputCls } from './ui/controls';
import { OptimisePreview } from './OptimisePreview';
import { recipeForm, rowLabel } from '@/lib/recipeForm';
import { RecipeEditor } from './RecipeEditor';
import { RecipeCook } from './RecipeCook';
import { mutate } from '@/lib/mutate';
import { createPortal } from 'react-dom';
import { Modal } from './Modal';

const actionBtn =
  'flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-text-muted hover:bg-surface-2 hover:text-text';

/** Metadata is parsed, not validated (see noteMeta.ts), so every read is a guard. */
function readUnits(v: unknown): UnitMode {
  return v === 'mlCups' || v === 'mlAll' ? v : 'original';
}

function readCount(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

function formatCount(n: number): string {
  return String(Math.round(n * 100) / 100);
}

function formatFactor(f: number): string {
  const r = Math.round(f * 1000) / 1000;
  if (r === 0.25) return '¼';
  if (r === 0.5) return '½';
  if (r === 0.75) return '¾';
  return String(r);
}

/** Quote an offending ingredient line back at the user, without its bullet. */
function sampleLine(line: string): string {
  const t = line
    .replace(/^[\s*+-]+/, '')
    .replace(/^\d+\.\s*/, '')
    .trim();
  return t.length > 48 ? t.slice(0, 47) + '…' : t;
}

function issueMessage(all: RecipeIssue[]): string | null {
  const issues = actionableIssues(all);
  if (issues.length === 0) return null;
  // Prefer an issue that can name a line — it is the one the user can act on.
  const quotable = issues.find((i) => i.line.trim() !== '');
  if (quotable) {
    const what =
      quotable.reason === 'unknown-unit'
        ? 'Some units can’t be converted'
        : 'Some amounts couldn’t be read';
    return `${what} (${sampleLine(quotable.line)}). Check these quantities before cooking.`;
  }
  if (issues.some((i) => i.reason === 'no-ingredients-section')) {
    return 'This note has no Ingredients section, so only the prose is scaled. Add a “## Ingredients” heading in Markdown.';
  }
  if (issues.some((i) => i.reason === 'no-serves-line')) {
    return 'This recipe has no Serves line, so the scale is a multiplier. Add “Serves: 4” under Ingredients.';
  }
  return 'This recipe couldn’t be scaled cleanly.';
}

interface Props {
  id: string;
  body: string;
  onEdit: () => void;
  onReplace: (next: string) => void;
  className?: string;
}

export function RecipeView(props: Props) {
  return <RecipePage key={props.id} {...props} />;
}

/** Scaling is display-only. The editor always starts with the unscaled body. */
function RecipePage({ id, body, onEdit, onReplace, className }: Props) {
  const convention = useStore((s) => s.uiPrefs.cupConvention);
  const nlEnabled = useStore((s) => s.nlEnabled);
  const item = useQuery((db) => getItem(db, id), [id]);
  const title = item?.title || 'Recipe';
  const stored = item && readNoteMeta(item).recipe;
  const units = readUnits(stored?.units);
  const [mode, setMode] = useState<'read' | 'edit' | 'paste' | 'cook' | 'optimise' | 'shop'>('read');
  const [custom, setCustom] = useState<string | null>(null);
  const close = () => setMode('read');

  const serves = useMemo(() => parseServes(splitRecipe(body).body), [body]);
  const base = readCount(serves?.value) ?? 1;
  const target = readCount(stored?.servings) ?? base;
  const factor = target / base;
  const scaled = useMemo(
    () => scaleRecipe(body, { factor, units, convention }),
    [body, factor, units, convention],
  );
  const split = useMemo(() => splitRecipe(scaled.text), [scaled.text]);
  const form = useMemo(() => recipeForm(scaled.text), [scaled.text]);
  const methodText = /^## (?:Procedure|Method|Directions|Instructions)[ \t]*$/im.exec(split.head);
  const blank = isBlankRecipe(body);
  const banner = issueMessage(scaled.issues);

  function change(n: number) {
    if (Number.isFinite(n) && n >= 0.01 && n <= 100000 && n !== target)
      patchNoteMeta(id, { recipe: { servings: n } });
    setCustom(null);
  }
  async function copyImportPrompt() {
    try {
      await navigator.clipboard.writeText(buildRecipeImportPrompt(convention));
      useStore.getState().showToast({ message: 'Prompt copied — paste it on the recipe page' });
    } catch {
      useStore.getState().showToast({ message: 'Copy failed — clipboard unavailable here' });
    }
  }

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center rounded-lg border border-border bg-surface">
        <button
          type="button"
          className={btnIcon}
          disabled={target <= 1}
          aria-label="Decrease servings"
          onClick={() => change(target - 1)}
        >
          <Minus size={17} />
        </button>
        <label className="flex items-center gap-1 border-x border-border px-2 py-1 text-sm font-semibold">
          <input
            type="number"
            aria-label={serves ? 'Servings' : 'Multiplier'}
            className="w-[4.5rem] bg-transparent text-right"
            min="0.01"
            max="100000"
            step="any"
            inputMode="decimal"
            value={custom ?? formatCount(target)}
            onChange={(e) => setCustom(e.target.value)}
            onBlur={(e) => change(Number(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') setCustom(null);
            }}
          />
          {serves ? 'servings' : '× recipe'}
        </label>
        <button
          type="button"
          className={btnIcon}
          aria-label="Increase servings"
          onClick={() => change(target + 1)}
        >
          <Plus size={17} />
        </button>
      </div>
      <select
        className={cn(inputCls, 'text-xs')}
        aria-label="Recipe units"
        value={units}
        onChange={(e) => patchNoteMeta(id, { recipe: { units: readUnits(e.target.value) } })}
      >
        <option value="original">Original units</option>
        <option value="mlCups">mL for cups</option>
        <option value="mlAll">mL for all</option>
      </select>
      <select
        className={cn(inputCls, 'text-xs')}
        aria-label="Scale recipe"
        value=""
        onChange={(e) => change(base * Number(e.target.value))}
      >
        <option value="" disabled>
          ×{formatFactor(factor)}
        </option>
        {[0.5, 1, 2, 4].map((n) => (
          <option key={n} value={n}>
            {n === 1 ? 'Original' : '×' + formatFactor(n)} ({formatCount(n * base)})
          </option>
        ))}
      </select>
      {factor !== 1 && (
        <button type="button" className="text-xs text-accent" onClick={() => change(base)}>
          Reset to {formatCount(base)}
        </button>
      )}
      {banner && (
        <p className="w-full rounded-lg border border-warning/40 bg-warning/10 p-2 text-xs">
          {banner}
        </p>
      )}
    </div>
  );
  const ingredients = form?.ingredients.filter((r) => !r.group).map(rowLabel) ?? [];
  const cookable = !blank && form?.steps.some((r) => !r.group);
  return (
    <>
      <div className={cn('@container space-y-4', className)}>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={blank ? btnPrimary : btnSecondary}
            onClick={() => setMode('edit')}
          >
            <Pencil size={15} /> {blank ? 'Start recipe' : 'Edit'}
          </button>
          {blank && (
            <button type="button" className={btnSecondary} onClick={() => setMode('paste')}>
              Paste recipe
            </button>
          )}
          {cookable && (
            <button type="button" className={btnPrimary} onClick={() => setMode('cook')}>
              <Play size={15} /> Start cooking
            </button>
          )}
          <button type="button" className={actionBtn} onClick={onEdit}>
            Rich editor
          </button>
          {nlEnabled && (
            <button type="button" className={actionBtn} onClick={() => setMode('optimise')}>
              <Sparkles size={14} /> Optimise
            </button>
          )}
        </div>
        {blank ? (
          <div className="rounded-xl border border-dashed border-border p-5 text-sm text-text-muted">
            Enter ingredients and steps, or paste a recipe with Ingredients, Serves and Method
            headings.
            <button
              type="button"
              onClick={copyImportPrompt}
              className="mt-2 block font-medium text-accent hover:underline"
            >
              Copy browser-assistant prompt
            </button>
          </div>
        ) : (
          <>
            {form?.intro && <Markdown>{form.intro}</Markdown>}
            {(form?.prep || form?.cook) && (
              <div className="flex items-center gap-3 text-sm text-text-muted">
                <Clock size={15} />
                {form.prep && form.prep + ' min prep'} {form.cook && form.cook + ' min cook'}
              </div>
            )}
            {controls}
            <div className="grid items-start gap-4 @min-[672px]:grid-cols-[2fr_3fr]">
              <aside className="min-w-0 space-y-3 rounded-xl border border-border bg-surface p-4 @min-[672px]:sticky @min-[672px]:top-4">
                <h2 className="text-xl font-semibold">Ingredients</h2>
                {form ? (
                  form.ingredients.map((r, i) =>
                    r.group ? (
                      <h3 key={i} className="font-semibold">
                        {r.text}
                      </h3>
                    ) : (
                      <Markdown key={i}>{rowLabel(r)}</Markdown>
                    ),
                  )
                ) : split.body.trim() ? (
                  <Markdown>{split.body}</Markdown>
                ) : (
                  <p>No ingredients section.</p>
                )}
                {!!ingredients.length && (
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 border-t border-border pt-3 text-sm font-medium text-accent"
                    onClick={() => setMode('shop')}
                  >
                    <ShoppingCart size={16} /> Add to shopping list
                  </button>
                )}
              </aside>
              <section className="min-w-0 space-y-4 rounded-xl border border-border bg-surface p-4">
                {form ? (
                  <>
                    <h2 className="text-xl font-semibold">Method</h2>
                    <Markdown>
                      {methodText ? split.head.slice(methodText.index + methodText[0].length) : ''}
                    </Markdown>
                  </>
                ) : (
                  split.head.trim() && <Markdown>{split.head}</Markdown>
                )}
                {split.tail.trim() && <Markdown>{split.tail}</Markdown>}
              </section>
            </div>
          </>
        )}
      </div>
      {(mode === 'edit' || mode === 'paste') && (
        <RecipeEditor
          body={body}
          paste={mode === 'paste'}
          onCancel={close}
          onSave={(next) => {
            onReplace(next);
            close();
          }}
        />
      )}
      {mode === 'cook' && form && (
        <RecipeCook
          key={body}
          id={id}
          title={title}
          body={body}
          form={form}
          controls={controls}
          onExit={close}
        />
      )}
      {mode === 'optimise' && (
        <OptimisePreview
          body={body}
          convention={convention}
          onCancel={close}
          onReplace={(next) => {
            onReplace(next);
            close();
          }}
        />
      )}
      {mode === 'shop' && (
        <Shopping key={scaled.text} items={ingredients} title={title} id={id} close={close} />
      )}
    </>
  );
}

function Shopping({
  items,
  title,
  id,
  close,
}: {
  items: string[];
  title: string;
  id: string;
  close: () => void;
}) {
  const [selected, setSelected] = useState(() => items.map(() => true));
  function create() {
    const ownerId = getCurrentUserId();
    mutate(
      (db, dev) =>
        db.transaction(() => {
          const list = createItem(db, dev, { type: 'task', title: 'Shopping · ' + title, ownerId });
          items.forEach((text, i) => {
            if (selected[i])
              createItem(db, dev, { type: 'task', title: text, parentId: list.id, ownerId });
          });
          if (!ownerId || hasWriteAccess(db, id, ownerId)) setItemLink(db, dev, list.id, id);
        }),
      'create',
    );
    useStore.getState().showToast({ message: 'Shopping list added to Inbox' });
    close();
  }
  return createPortal(
    <Modal labelledBy="shopping-title" onClose={close} panelClassName="w-full max-w-md space-y-3 p-5">
      <h2 id="shopping-title" className="text-lg font-bold">
        Shopping · {title}
      </h2>
      <p className="text-sm text-text-muted">
        Create a task in Inbox with the selected ingredients as subtasks.
      </p>
      <div className="max-h-[50dvh] overflow-y-auto">
        {items.map((text, i) => (
          <label className="flex items-center gap-2 py-1.5" key={i}>
            <input
              type="checkbox"
              checked={selected[i]}
              onChange={() => setSelected(selected.map((v, j) => (i === j ? !v : v)))}
            />
            {text}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button className={btnSecondary} onClick={close}>
          Cancel
        </button>
        <button className={btnPrimary} onClick={create} disabled={!selected.some(Boolean)}>
          Add to Inbox
        </button>
      </div>
    </Modal>,
    document.body,
  );
}
