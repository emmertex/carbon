import { ingredientFields, isBlankRecipe, splitRecipe } from './recipe';

export interface RecipeRow {
  group: boolean;
  amount: string;
  unit: string;
  text: string;
}
export function row(text = '', group = false): RecipeRow {
  return { group, amount: '', unit: '', text };
}
export interface RecipeForm {
  intro: string;
  prep: string;
  cook: string;
  servings: string;
  ingredients: RecipeRow[];
  steps: RecipeRow[];
  notes: string;
}

function parseList(list: string, method: boolean): RecipeRow[] | null {
  const rows: RecipeRow[] = [];
  for (const line of list.split('\n')) {
    if (!line.trim()) continue;
    const group = /^###\s+(.+)$/.exec(line);
    if (group) {
      rows.push(row(group[1], true));
      continue;
    }
    const match = /^(?:\d+\.|[-*+])\s+(.+)$/.exec(line);
    // Don't flatten tables, nested lists, photos, code blocks or continuation
    // paragraphs. The existing Markdown editor handles these documents losslessly.
    if (!match) return null;
    rows.push(method ? row(match[1]) : { group: false, ...ingredientFields(match[1]!) });
  }
  return rows;
}

/** Structural editing is opt-in, with Markdown still the authoritative format.
 * Preserve extra content before the procedure and after the notes heading. */
export function recipeForm(md: string): RecipeForm | null {
  if (isBlankRecipe(md))
    return {
      intro: '',
      prep: '',
      cook: '',
      servings: '4',
      ingredients: [row()],
      steps: [row()],
      notes: '',
    };
  const { head, heading, body, tail } = splitRecipe(md.replace(/\r\n/g, '\n'));
  if (!heading || !/^## Ingredients\s*$/i.test(heading)) return null;
  const method = /^## (?:Procedure|Method|Directions|Instructions)\s*$/im.exec(head);
  const servings = /^\s*Serves:\s*(\d+(?:\.\d+)?)[ \t]*(?:\n|$)/i.exec(body);
  if (!servings || (tail && !/^## Notes[ \t]*(?:\n|$)/i.test(tail))) return null;
  const ingredients = parseList(body.slice(servings[0].length), false);
  const steps = parseList(method ? head.slice(method.index + method[0].length) : '', true);
  if (!ingredients || !steps) return null;
  let intro = (method ? head.slice(0, method.index) : head).trim();
  const times = /(?:^|\n)Prep: (\d+|–) min · Cook: (\d+|–) min$/.exec(intro);
  if (times) intro = intro.slice(0, times.index).trim();
  return {
    intro,
    prep: times?.[1] === '–' ? '' : (times?.[1] ?? ''),
    cook: times?.[2] === '–' ? '' : (times?.[2] ?? ''),
    servings: servings[1]!,
    ingredients,
    steps,
    notes: tail.replace(/^## Notes[ \t]*\n?/i, '').replace(/\n+$/, ''),
  };
}

export function rowLabel(r: RecipeRow): string {
  return [r.amount, r.unit, r.text]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

export function recipeMarkdown(form: RecipeForm): string {
  function list(rows: RecipeRow[], method: boolean) {
    let index = 0;
    return rows
      .filter((r) => rowLabel(r))
      .map((r) => {
        if (r.group) {
          index = 0;
          return '\n### ' + r.text.trim() + '\n';
        }
        return (method ? ++index + '. ' : '* ') + rowLabel(r);
      })
      .join('\n')
      .trim();
  }
  const times =
    form.prep || form.cook
      ? 'Prep: ' + (form.prep || '–') + ' min · Cook: ' + (form.cook || '–') + ' min'
      : '';
  return (
    [
      form.intro,
      times,
      '## Procedure',
      list(form.steps, true),
      '## Ingredients\nServes: ' + form.servings,
      list(form.ingredients, false),
      form.notes.trim() && '## Notes\n\n' + form.notes.trim(),
    ]
      .filter(Boolean)
      .join('\n\n') + '\n'
  );
}

/** Convenient plain-text paste. Only recognise explicit heading lines and keep
 * any already formatted Markdown intact for direct editing. */
export function pasteRecipe(text: string): string {
  if (/^#/m.test(text) || !/^ingredients:?\s*$/im.test(text)) return text;
  const form = recipeForm('')!;
  form.servings = '';
  form.ingredients = [];
  form.steps = [];
  let part: 'intro' | 'ingredients' | 'steps' | 'notes' = 'intro';
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^ingredients:?$/i.test(line)) {
      part = 'ingredients';
      continue;
    }
    if (/^(procedure|method|directions|instructions):?$/i.test(line)) {
      part = 'steps';
      continue;
    }
    if (/^notes:?$/i.test(line)) {
      part = 'notes';
      continue;
    }
    const serves = /^serves:?\s*(\d+(?:\.\d+)?)$/i.exec(line);
    if (serves && !form.servings) {
      form.servings = serves[1]!;
      continue;
    }
    if (part === 'notes' || part === 'intro') form[part] += (form[part] ? '\n' : '') + line;
    else form[part].push(row(line.replace(/^(?:\d+\.|[-*+•])\s+/, '')));
  }
  return form.servings ? recipeMarkdown(form) : text;
}

/** The first duration, including adjacent descending units ("1 h 20 min").
 * A new instruction containing a later time starts its own duration. */
export function stepSeconds(text: string): number | null {
  const parts = text.matchAll(
    /(?<![\d./])(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi,
  );
  let seconds = 0;
  let previousEnd = 0;
  let previousScale = Infinity;
  for (const part of parts) {
    const scale = { h: 3600, m: 60, s: 1 }[part[2]![0]!.toLowerCase()]!;
    if (
      scale >= previousScale ||
      (previousEnd && !/^\s*(?:and\s+)?$/i.test(text.slice(previousEnd, part.index)))
    )
      break;
    seconds += Number(part[1]) * scale;
    previousEnd = part.index + part[0].length;
    previousScale = scale;
  }
  const rounded = Math.round(seconds);
  return Number.isSafeInteger(rounded) && rounded > 0 ? rounded : null;
}
