import { resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * The main flow of the spec, in one browser session: log in → upload the CV → confirm the
 * profile → jobs with scores → recommendations → save a job → tracker.
 * Needs a fresh database and AI_PROVIDER=mock on the API and the worker.
 */

const email = process.env.E2E_EMAIL ?? 'e2e@example.com';
const password = process.env.E2E_PASSWORD ?? 'e2e-password-123';
const SAMPLE_CV = resolve(__dirname, '../../apps/api/test/fixtures/sample-cv.pdf');

const JOBS = [
  {
    title: 'Junior Backend Developer (E2E)',
    text: `Junior Backend Developer (E2E)
We build APIs for a logistics platform in Cluj-Napoca, remote friendly.
Requirements: TypeScript, Node.js, Express, MongoDB and Git. Nice to have: Docker.
Junior level, English B2.`,
  },
  {
    title: 'Data Engineer (E2E)',
    text: `Data Engineer (E2E)
Pipelines for a fintech in Bucharest. Requirements: Scala, Apache Spark, Kafka, Airflow and
Snowflake. Nice to have: Terraform. Senior level, 5 years of experience.`,
  },
];

async function apiToken(request: APIRequestContext) {
  const res = await request.post('/api/v1/auth/login', { data: { email, password } });
  expect(res.ok(), `login: HTTP ${res.status()}`).toBeTruthy();
  return ((await res.json()) as { accessToken: string }).accessToken;
}

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Parolă').fill(password);
  await page.getByRole('button', { name: /intră|autentific|login/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test('login → CV → profile → scored jobs → recommendations → tracker', async ({
  page,
  request,
}) => {
  await login(page);

  await test.step('upload the sample CV and wait for the profile', async () => {
    await page.goto('/onboarding');
    await page.locator('input[type=file]').setInputFiles(SAMPLE_CV);
    await expect(page.getByText(/^CV v\d+:/)).toBeVisible();
    await page.getByRole('link', { name: 'Verifică profilul →' }).click();
  });

  await test.step('confirm the profile', async () => {
    await expect(page).toHaveURL(/\/profil/);
    await expect(page.getByText(/^Skilluri \(\d+\)$/)).toBeVisible();
    await expect(page.locator('input[value="TypeScript"]')).toBeVisible();
    await page.getByRole('button', { name: 'Confirmă profilul' }).click();
    await expect(page.getByRole('button', { name: 'Profil confirmat' })).toBeVisible();
  });

  await test.step('import two jobs (pasted text) and wait until they are scored', async () => {
    const token = await apiToken(request);
    const headers = { Authorization: `Bearer ${token}` };
    for (const job of JOBS) {
      const res = await request.post('/api/v1/jobs/import', { headers, data: { text: job.text } });
      expect(res.status(), await res.text()).toBe(202);
    }
    await expect
      .poll(
        async () => {
          const res = await request.get('/api/v1/jobs?sort=score&pageSize=50', { headers });
          const body = (await res.json()) as {
            items: Array<{ title: string; match?: { score: number } }>;
          };
          return body.items.filter((j) => j.title.endsWith('(E2E)') && j.match).length;
        },
        { timeout: 90_000, intervals: [1_000, 2_000, 5_000] },
      )
      .toBe(JOBS.length);
  });

  await test.step('the jobs list shows scores, best match first', async () => {
    await page.goto('/joburi?sort=score');
    const first = page.getByRole('article').first();
    await expect(first).toContainText(JOBS[0].title);
    await expect(first.getByLabel(/^Scor \d+ din 100/)).toBeVisible();
  });

  await test.step('recommendations: the backend job is a match', async () => {
    await page.goto('/recomandari');
    await expect(page.getByRole('heading', { name: 'Recomandări' })).toBeVisible();
    await expect(page.getByText(JOBS[0].title).first()).toBeVisible();
  });

  await test.step('save the job and find it in the tracker', async () => {
    await page.getByText(JOBS[0].title).first().click();
    await expect(page).toHaveURL(/\/joburi\/[a-f0-9]{24}/);
    await page.getByRole('button', { name: 'Salvează', exact: true }).click();
    await page.goto('/tracker');
    await expect(page.getByRole('heading', { name: 'Tracker' })).toBeVisible();
    await expect(page.getByText(JOBS[0].title)).toBeVisible();
  });
});
