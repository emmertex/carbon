import { expect, test } from '../fixtures/client';
import { flushClientDb, gotoFresh, waitForApp } from '../helpers/app';

for (const width of [390, 1366]) {
  test('Recipe fields, serving scale and shopping link at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await gotoFresh(page, '/recipes');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('New recipe').click();
    await page.getByLabel('Document title').fill('Tomato pasta');
    await button('Start recipe').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Amount 1').fill('2');
    await dialog.getByLabel('ingredient 1').fill('× 400 g tins tomatoes');
    await dialog.getByLabel('Step 1').fill('Simmer for 5 minutes.');
    await button('Save recipe').click();
    await button('Increase servings').click();
    await expect(page.getByRole('spinbutton', { name: 'Servings' })).toHaveValue('5');
    await expect(page.getByText('2.5 × 400 g tins tomatoes', { exact: true })).toBeVisible();
    await button('Start cooking').click();
    await dialog.getByRole('button', { name: /Start .* timer/ }).click();
    await expect(dialog.getByRole('timer')).toBeVisible();
    await button('Mark done').click();
    await button('Exit cook mode').click();
    await button('Add to shopping list').click();
    await button('Add to Inbox').click();
    await flushClientDb(page);
    await page.reload();
    await waitForApp(page);
    await expect(page.getByRole('region', { name: 'Item links' })).toContainText(
      'Shopping · Tomato pasta',
    );
    await button('Start cooking').click();
    await expect(dialog.getByText('1 of 1 complete')).toBeVisible();
    await button('Exit cook mode').click();
    await button('Edit').click();
    await expect(dialog.getByLabel('Amount 1')).toHaveValue('2');
  });
}
