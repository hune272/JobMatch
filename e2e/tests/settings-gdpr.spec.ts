import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * Settings → "Datele tale": the data export downloads a JSON with the account's data and no
 * secrets; the delete form refuses a wrong password without logging out. (The real deletion is
 * covered by apps/api/test/account.spec.ts, so the e2e account survives for the next run.)
 * Also checks that onboarding offers the first ingest (step 3).
 */

const email = process.env.E2E_EMAIL ?? 'e2e@example.com';
const password = process.env.E2E_PASSWORD ?? 'e2e-password-123';

test('settings: data export and delete-account guard; onboarding step 3', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Parolă').fill(password);
  await page.getByRole('button', { name: /intră/i }).click();
  await expect(page).not.toHaveURL(/\/login/);

  await test.step('onboarding shows the first-jobs step', async () => {
    await page.goto('/onboarding');
    await expect(page.getByText('3. Primele joburi')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Adună joburile acum' })).toBeVisible();
  });

  await page.goto('/setari');
  await expect(page.getByText('Datele tale', { exact: true })).toBeVisible();

  await test.step('export downloads my data as JSON', async () => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportă datele' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^jobmatch-export-\d{4}-\d{2}-\d{2}\.json$/);
    const text = readFileSync(await file.path(), 'utf8');
    const data = JSON.parse(text) as { user: { email: string }; resumes: unknown[] };
    expect(data.user.email).toBe(email);
    expect(Array.isArray(data.resumes)).toBe(true);
    expect(text).not.toContain('passwordHash');
  });

  await test.step('a wrong password does not delete the account', async () => {
    await page.getByLabel('Parola', { exact: true }).fill('not-my-password');
    await page.getByLabel(/Scrie ȘTERGE/).fill('ȘTERGE');
    await page.getByRole('button', { name: 'Șterge contul și datele' }).click();
    await expect(page.getByRole('alert')).toContainText('Parola nu e corectă');
    await expect(page).toHaveURL(/\/setari/);
  });
});
