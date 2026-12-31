import { test, expect } from '../fixtures/client';
import { flushClientDb, gotoFresh } from '../helpers/app';

for (const width of [1366, 390]) {
  test(`Library edits, pinning and recipe conversion survive reload at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 820 });
    await gotoFresh(page, '/notes');
    await page.getByRole('button', { name: 'New note', exact: true }).click();
    const title = page.getByRole('textbox', { name: 'Document title' });
    await title.fill('Dinner plan');
    await title.press('Enter');
    const editor = page.locator('.tiptap-notes');
    await editor.fill('Bring the basil');
    await page.getByRole('button', { name: 'Pin to library' }).click();
    await page.getByRole('button', { name: 'Return to previous view' }).click();
    await page.getByRole('searchbox', { name: 'Search Notes' }).fill('BASIL');
    await expect(page.getByRole('heading', { name: 'Pinned' })).toBeVisible();
    await page.getByRole('link', { name: /Dinner plan/ }).click();
    await expect(page.getByRole('button', { name: 'Unpin', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Recipe', exact: true }).click();
    await expect(page).toHaveURL(/\/recipes\/[^/]+$/);
    await flushClientDb(page);
    await gotoFresh(page, '/recipes');
    await page.getByRole('link', { name: /Dinner plan/ }).click();
    await page.getByRole('button', { name: 'Notes', exact: true }).click();
    await expect(page).toHaveURL(/\/notes\/[^/]+$/);
    await expect(title).toHaveValue('Dinner plan');
    await expect(
      page.getByRole('button', { name: 'Notes, click or press Enter to edit' }),
    ).toContainText('Bring the basil');
    await expect(page.locator('main')).toBeVisible();
    expect(await page.locator('main').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  });
}
