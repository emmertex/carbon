import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RECIPE_TEMPLATE, scaleRecipe } from './recipe';
import { buildRecipeImportPrompt } from './recipePrompt';
import { recipeForm, recipeMarkdown, row, stepSeconds, pasteRecipe } from './recipeForm';

test('the existing recipe import format survives editing with groups, stages and notes', () => {
  const prompt = buildRecipeImportPrompt('au');
  const md = prompt.slice(prompt.lastIndexOf('## Buttermilk Pancakes'));
  const form = recipeForm(md);
  assert.ok(form);
  assert.equal(form.intro, '## Buttermilk Pancakes');
  assert.deepEqual(
    form.ingredients.filter((r) => r.group).map((r) => r.text),
    ['Batter', 'To serve'],
  );
  assert.deepEqual(
    form.steps.filter((r) => r.group).map((r) => r.text),
    ['Batter', 'Cook'],
  );
  assert.match(form.notes, /No buttermilk/);
  form.prep = '10';
  form.cook = '25';
  assert.deepEqual(recipeForm(recipeMarkdown(form)), form);
});

test('the template creates an empty editable document, quantities remain separate from text', () => {
  const f = recipeForm(RECIPE_TEMPLATE)!;
  assert.equal(f.servings, '4');
  f.ingredients = [{ ...row('flour'), amount: '1 1/2', unit: 'cups' }, row('salt to taste')];
  f.steps = [row('Mix.'), row('Bake for 15 minutes.')];
  const md = recipeMarkdown(f);
  assert.deepEqual(recipeForm(md), f);
  const doubled = scaleRecipe(md, { factor: 2, units: 'original', convention: 'au' });
  assert.equal(recipeForm(doubled.text)?.ingredients[0]?.amount, '3');
  assert.equal(recipeForm(md)?.ingredients[0]?.amount, '1 1/2');
});

test('unstructured Markdown never gets flattened into fields', () => {
  for (const md of [
    '## Ingredients\nServes: 3\n* sugar\n  * nested',
    '## Procedure\n![image](abc)\n## Ingredients\nServes: 4\n* salt',
    '## Ingredients\nServes: 2-4\n* 1 cup water',
    '## Ingredients\nServes: 4\n* water\n## Storage\nCool.',
  ]) {
    assert.equal(recipeForm(md), null);
    assert.equal(pasteRecipe(md), md);
  }
});

test('plain-text paste and duration recognition work offline', () => {
  const md = pasteRecipe(
    'Tomatoes\nServes 3\nIngredients:\n• 500 g tomatoes\n3 cloves garlic\nMethod\n1. Roast at 200 °C for 25 minutes.\nNotes\nAdd basil.',
  );
  const f = recipeForm(md)!;
  assert.equal(f.servings, '3');
  assert.equal(f.ingredients[1]?.unit, 'cloves');
  assert.equal(stepSeconds(f.steps[0]!.text), 1500);
  assert.equal(stepSeconds('Rest 1.5 hours.'), 5400);
  assert.equal(stepSeconds('Heat to 200 °C.'), null);
  assert.equal(stepSeconds('Cook for 1 hour and 15 minutes then rest for 5 minutes.'), 4500);
  assert.equal(stepSeconds('Stir for 2 min 30 sec.'), 150);
  assert.equal(stepSeconds('Add 500 mL.'), null);
});
