import type { AtsKind, FeedSource, JobLocation, Salary } from '@jobmatch/shared';
import type { HttpClient } from '../http/http-client';

/** A job as a connector returns it, already in the common shape. */
export interface RawJob {
  sourceId: string;
  url: string;
  /** ATS connectors may leave it out: the followed company's name is used. */
  company?: string;
  title: string;
  location: JobLocation;
  /** Plain text. Undefined = not fetched this time (keep the stored one). */
  description?: string;
  postedAt?: Date;
  salary?: Salary;
}

export interface ConnectorContext {
  http: HttpClient;
  /** Seconds to keep responses cached. */
  ttlSec: number;
  /** Lets a connector skip detail requests for jobs it already stored. */
  isKnown?: (sourceId: string) => Promise<boolean>;
}

export interface AtsConnector {
  kind: AtsKind;
  /** All open jobs on the company's board. */
  fetchJobs(token: string, ctx: ConnectorContext): Promise<RawJob[]>;
  /** Does a board with this token exist (and list at least one job, where 404 is not used)? */
  probe(token: string, ctx: ConnectorContext): Promise<boolean>;
}

export interface FeedInput {
  /** From the preferences, without "Remote". */
  cities: string[];
  keywords: string[];
}

export interface FeedConnector {
  name: FeedSource;
  /** Why the source can't run (e.g. missing API key); undefined = enabled. */
  disabledReason(env: NodeJS.ProcessEnv): string | undefined;
  /** Minimum cache time for this source, whatever the global setting (source terms). */
  minTtlSec?: number;
  fetchJobs(ctx: ConnectorContext, input: FeedInput, env: NodeJS.ProcessEnv): Promise<RawJob[]>;
}

export function toDate(value: string | number | undefined | null): Date | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const d =
    typeof value === 'number'
      ? new Date(value)
      : new Date(value.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) UTC$/, '$1T$2Z'));
  return Number.isNaN(d.getTime()) ? undefined : d;
}
