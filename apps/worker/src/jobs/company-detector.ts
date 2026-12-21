import { detectAtsFromUrl, robotsDisabledReason, type AtsKind } from '@jobmatch/shared';
import { ATS_CONNECTORS } from './connectors/ats';
import type { ConnectorContext } from './connectors/types';

export interface Detection {
  ats: AtsKind;
  token: string;
  /** How it was found, for the log. */
  via: 'url' | 'page' | 'name';
}

/** ATS board links that career pages embed or link to. */
const BOARD_LINK =
  /https?:\/\/(?:boards|job-boards|boards-api)\.greenhouse\.io\/[^\s"'<>]+|https?:\/\/jobs(?:\.eu)?\.lever\.co\/[^\s"'<>]+|https?:\/\/jobs\.ashbyhq\.com\/[^\s"'<>]+|https?:\/\/(?:jobs|careers)\.smartrecruiters\.com\/[^\s"'<>]+|https?:\/\/[a-z0-9-]+\.recruitee\.com[^\s"'<>]*/gi;

/** "Bit Defender S.R.L." → ["bitdefender", "bit-defender", "BitDefender"]. */
export function slugCandidates(name: string): string[] {
  const words = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(s\.?r\.?l\.?|s\.?a\.?|gmbh|ltd|inc|llc|romania)\b/gi, ' ')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (!words.length) return [];
  return [
    ...new Set([
      words.join('').toLowerCase(),
      words.join('-').toLowerCase(),
      words.map((w) => w[0].toUpperCase() + w.slice(1)).join(''),
    ]),
  ];
}

/**
 * Finds the ATS a company uses: from its careers URL if it is an ATS board, else from the ATS
 * links on its careers page, else by asking each ATS for a board named like the company.
 */
export async function detectCompanyAts(
  company: { name: string; careersUrl?: string },
  ctx: ConnectorContext,
): Promise<Detection | null> {
  const probe = async (ats: AtsKind, token: string) =>
    ATS_CONNECTORS.find((c) => c.kind === ats)!.probe(token, ctx);

  if (company.careersUrl) {
    const direct = detectAtsFromUrl(company.careersUrl);
    if (direct) return (await probe(direct.ats, direct.token)) ? { ...direct, via: 'url' } : null;
    const html = await ctx.http.getText(company.careersUrl, { ttlSec: ctx.ttlSec });
    const seen = new Set<string>();
    for (const link of html.match(BOARD_LINK) ?? []) {
      const found = detectAtsFromUrl(link.replace(/&amp;/g, '&'));
      if (!found || seen.has(`${found.ats}:${found.token}`)) continue;
      seen.add(`${found.ats}:${found.token}`);
      if (await probe(found.ats, found.token)) return { ...found, via: 'page' };
    }
  }

  for (const connector of ATS_CONNECTORS) {
    if (robotsDisabledReason(connector.kind, process.env)) continue;
    for (const token of slugCandidates(company.name)) {
      try {
        if (await connector.probe(token, ctx)) return { ats: connector.kind, token, via: 'name' };
      } catch {
        // One ATS refusing (robots.txt, 5xx) must not stop the others.
      }
    }
  }
  return null;
}
