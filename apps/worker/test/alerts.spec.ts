import { alertDue, alertEmail, unsubscribeToken } from '../src/alerts/alert-email';

describe('saved-search alerts', () => {
  const now = new Date('2026-12-22T10:00:00Z');
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000);

  it('is due once per period, never when off', () => {
    expect(alertDue({ alertFrequency: 'none', lastAlertAt: hoursAgo(1000) }, now)).toBe(false);
    expect(alertDue({ alertFrequency: 'daily', lastAlertAt: hoursAgo(23) }, now)).toBe(false);
    expect(alertDue({ alertFrequency: 'daily', lastAlertAt: hoursAgo(24) }, now)).toBe(true);
    expect(alertDue({ alertFrequency: 'weekly', lastAlertAt: hoursAgo(100) }, now)).toBe(false);
    expect(alertDue({ alertFrequency: 'weekly', createdAt: hoursAgo(168) }, now)).toBe(true);
  });

  it('builds the e-mail with links, scores and an unsubscribe link (escaped)', () => {
    const mail = alertEmail({
      searchName: 'Backend <Cluj>',
      jobs: [
        { id: 'j1', title: 'Junior Backend', company: 'Acme', location: 'Cluj-Napoca', score: 81 },
      ],
      total: 3,
      webUrl: 'http://localhost:8080',
      unsubscribeUrl: 'http://localhost:3000/api/v1/saved-searches/s1/unsubscribe?token=t',
    });
    expect(mail.subject).toBe('JobMatch: 3 joburi noi pentru „Backend <Cluj>”');
    expect(mail.text).toContain('[81] Junior Backend – Acme, Cluj-Napoca');
    expect(mail.text).toContain('http://localhost:8080/joburi/j1');
    expect(mail.text).toContain('…și încă 2.');
    expect(mail.html).toContain('Backend &lt;Cluj&gt;');
    expect(mail.html).toContain('Oprește alerta');
  });

  it('signs the unsubscribe link per search', () => {
    expect(unsubscribeToken('a', 's')).toHaveLength(32);
    expect(unsubscribeToken('a', 's')).not.toBe(unsubscribeToken('b', 's'));
    expect(unsubscribeToken('a', 's')).not.toBe(unsubscribeToken('a', 'other'));
  });
});
