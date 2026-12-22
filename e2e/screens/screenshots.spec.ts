import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { DEMO_JOBS } from './demo-jobs';

/**
 * Fills a fresh demo stack (AI_PROVIDER=mock) with the sample CV and invented jobs, then saves
 * the main screens to docs/screenshots. Run: pnpm --filter @jobmatch/e2e screenshots
 */

const email = process.env.E2E_EMAIL ?? 'e2e@example.com';
const password = process.env.E2E_PASSWORD ?? 'e2e-password-123';
const OUT = resolve(__dirname, '../../docs/screenshots');
const SAMPLE_CV = resolve(__dirname, '../../apps/api/test/fixtures/sample-cv.pdf');

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });

test('screenshots of the main screens', async ({ page, request }) => {
  const login = await request.post('/api/v1/auth/login', { data: { email, password } });
  const { accessToken } = (await login.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${accessToken}` };

  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Parolă').fill(password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).not.toHaveURL(/\/login/);

  await page.goto('/onboarding');
  await page.locator('input[type=file]').setInputFiles(SAMPLE_CV);
  await page.getByRole('link', { name: 'Verifică profilul →' }).click();
  await page.getByRole('button', { name: 'Confirmă profilul' }).click();
  await expect(page.getByRole('button', { name: 'Profil confirmat' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'profile');

  for (const text of DEMO_JOBS) {
    const res = await request.post('/api/v1/jobs/import', { headers, data: { text } });
    expect(res.status()).toBe(202);
  }
  await expect
    .poll(async () => {
      const res = await request.get('/api/v1/jobs?pageSize=50', { headers });
      const body = (await res.json()) as { items: Array<{ match?: unknown }> };
      return body.items.filter((j) => j.match).length;
    })
    .toBe(DEMO_JOBS.length);

  const jobs = (
    (await (await request.get('/api/v1/jobs?sort=score&pageSize=50', { headers })).json()) as {
      items: Array<{ id: string; title: string }>;
    }
  ).items;
  // Tracker: a few jobs in different columns.
  const statuses = ['applied', 'interview', 'saved', 'saved', 'rejected'];
  for (const [i, status] of statuses.entries()) {
    await request.post('/api/v1/applications', { headers, data: { jobId: jobs[i].id, status } });
  }

  await page.goto('/joburi?sort=score');
  await expect(page.getByRole('article').first()).toBeVisible();
  await shot(page, 'jobs');

  await page.goto(`/joburi/${jobs[0].id}`);
  await expect(page.getByLabel(/^Scor \d+ din 100/).first()).toBeVisible();
  await shot(page, 'job-detail');

  await page.goto('/recomandari');
  await expect(page.getByRole('heading', { name: 'Recomandări' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await shot(page, 'recommendations');

  await page.goto('/skill-gap');
  await page.waitForLoadState('networkidle');
  await shot(page, 'skill-gap');

  // Wide screen: the five columns side by side (narrower screens scroll them sideways).
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/tracker');
  await expect(page.getByText(jobs[0].title).first()).toBeVisible();
  await shot(page, 'tracker');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByText(jobs[0].title).first()).toBeVisible();
  await shot(page, 'tracker-mobile');
});
