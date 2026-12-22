import { createHmac } from 'node:crypto';
import type { AlertFrequency } from '@jobmatch/shared';

/** Plain functions (no Nest): when an alert is due, its unsubscribe token and its e-mail. */

const DAY = 86_400_000;
export const ALERT_PERIOD_MS: Record<Exclude<AlertFrequency, 'none'>, number> = {
  daily: DAY,
  weekly: 7 * DAY,
};

export function alertDue(
  s: { alertFrequency?: AlertFrequency; lastAlertAt?: Date; createdAt?: Date },
  now = new Date(),
): boolean {
  if (!s.alertFrequency || s.alertFrequency === 'none') return false;
  const last = s.lastAlertAt ?? s.createdAt;
  if (!last) return true;
  // A few minutes early is fine: the check runs every hour.
  return (
    now.getTime() - new Date(last).getTime() >= ALERT_PERIOD_MS[s.alertFrequency] - 10 * 60_000
  );
}

/** Same function in the API (saved-searches): the link in the e-mail turns the alert off. */
export function unsubscribeToken(searchId: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(`unsubscribe:${searchId}`)
    .digest('base64url')
    .slice(0, 32);
}

export interface AlertJob {
  id: string;
  title: string;
  company: string;
  location: string;
  score?: number;
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export function alertEmail(input: {
  searchName: string;
  jobs: AlertJob[];
  total: number;
  webUrl: string;
  unsubscribeUrl: string;
}) {
  const { searchName, jobs, total, webUrl, unsubscribeUrl } = input;
  const subject = `JobMatch: ${total} ${total === 1 ? 'job nou' : 'joburi noi'} pentru „${searchName}”`;
  const line = (j: AlertJob) =>
    `${j.score !== undefined ? `[${j.score}] ` : ''}${j.title} – ${j.company}${j.location ? `, ${j.location}` : ''}`;
  const more = total > jobs.length ? `\n…și încă ${total - jobs.length}.` : '';
  const text =
    `Joburi noi pentru căutarea „${searchName}”:\n\n` +
    jobs.map((j) => `- ${line(j)}\n  ${webUrl}/joburi/${j.id}`).join('\n') +
    `${more}\n\nOprește alerta: ${unsubscribeUrl}\n`;
  const html =
    `<p>Joburi noi pentru căutarea <b>${esc(searchName)}</b>:</p><ul>` +
    jobs
      .map(
        (j) =>
          `<li><a href="${esc(`${webUrl}/joburi/${j.id}`)}">${esc(j.title)}</a> – ${esc(j.company)}` +
          `${j.location ? `, ${esc(j.location)}` : ''}${j.score !== undefined ? ` · scor <b>${j.score}</b>` : ''}</li>`,
      )
      .join('') +
    `</ul>${more ? `<p>${esc(more.trim())}</p>` : ''}` +
    `<p style="color:#666;font-size:12px">Primești acest e-mail pentru că ai pornit alerta în JobMatch. ` +
    `<a href="${esc(unsubscribeUrl)}">Oprește alerta</a></p>`;
  return { subject, text, html };
}
