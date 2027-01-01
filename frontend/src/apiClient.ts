import type {
  RefusalsQuery,
  RequestFilters,
  RequestStatsQuery,
} from './requests/requestSearch.ts';
import { requestsSearch, searchOf } from './requests/requestSearch.ts';
import type {
  AccessResponse,
  AccessRule,
  AccessRuleInput,
  AccessSettings,
  AccessSettingsInput,
  AccessToken,
  AccessTokenInput,
  AddressCheckResponse,
  CreatedAccessToken,
  HostMetrics,
  JobRequestResponse,
  JobsResponse,
  LogFacetsResponse,
  LogLevel,
  LogsResponse,
  MonitorStatus,
  ProcessesResponse,
  RefusalsResponse,
  RequestAddressesResponse,
  RequestStatsResponse,
  RequestsResponse,
  RowsQuery,
  StatisticsMonthResponse,
  StatisticsResponse,
  UsageMonthResponse,
  UsageResponse,
} from './types.ts';

/**
 * Which lines a reader asks for.
 */
export interface LogFilters {
  /**
   * The least severe level shown.
   */
  minLevel: LogLevel;
  /**
   * Only these topics; every topic when empty.
   */
  topics: readonly string[];
  /**
   * Only the processes with these roles; every one when empty.
   */
  roles: readonly string[];
  /**
   * Text the message holds; any message when blank.
   */
  text: string;
}

/**
 * Where in the lines a page starts.
 */
export interface LogPage {
  /**
   * The lines older than this id.
   * @default undefined — from the newest
   */
  before?: number;
  /**
   * The lines newer than this id, the oldest first.
   * @default undefined
   */
  after?: number;
  /**
   * @default 200
   */
  limit?: number;
}

/**
 * A client for the routes of the `service-monitor-backend` plugin.
 * @param apiBasePath - where the plugin is mounted, e.g. `/v1/monitor`; no
 *   trailing slash
 * @param fetcher - the fetch to call, to carry the host's authentication
 * @returns a method per route
 */
export function createMonitorClient(
  apiBasePath: string,
  fetcher: typeof fetch = fetch.bind(globalThis),
) {
  /**
   * Call one route.
   * @param path - the route, with its query
   * @param init - the method, for a route that is not read
   * @returns what it answered
   */
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetcher(`${apiBasePath}${path}`, init);
    if (!response.ok) {
      throw new Error(
        `${apiBasePath}${path} answered ${response.status}: ${await readErrorMessage(response)}`,
      );
    }
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }

  return {
    logs: (filters: LogFilters, page: LogPage = {}) =>
      request<LogsResponse>(`/logs?${logsSearch(filters, page)}`),
    facets: () => request<LogFacetsResponse>('/logs/facets'),
    processes: () => request<ProcessesResponse>('/processes'),
    host: () => request<HostMetrics>('/host'),
    status: () => request<MonitorStatus>('/status'),
    jobs: () => request<JobsResponse>('/jobs'),
    startJob: (id: string) =>
      request<JobRequestResponse>(`/jobs/${encodeURIComponent(id)}`, {
        method: 'POST',
      }),
    requests: (filters: RequestFilters = {}) =>
      request<RequestsResponse>(`/requests?${requestsSearch(filters)}`),
    requestStats: (query: RequestStatsQuery = {}) =>
      request<RequestStatsResponse>(
        `/requests/stats?${searchOf({ ...query })}`,
      ),
    requestAddresses: (
      query: RowsQuery & { from?: number; to?: number } = {},
    ) =>
      request<RequestAddressesResponse>(
        `/requests/addresses?${searchOf({ ...query })}`,
      ),
    refusals: (query: RefusalsQuery = {}) =>
      request<RefusalsResponse>(`/requests/refused?${searchOf({ ...query })}`),
    usage: () => request<UsageResponse>('/usage'),
    usageMonth: (month: string) =>
      request<UsageMonthResponse>(`/usage/${encodeURIComponent(month)}`),
    statistics: () => request<StatisticsResponse>('/statistics'),
    statisticsMonth: (month: string) =>
      request<StatisticsMonthResponse>(
        `/statistics/${encodeURIComponent(month)}`,
      ),
    access: (period: { from?: number; to?: number } = {}) =>
      request<AccessResponse>(`/access?${searchOf(period)}`),
    checkAddress: (address: string) =>
      request<AddressCheckResponse>(
        `/access/decision?${searchOf({ address })}`,
      ),
    addRule: (input: AccessRuleInput) =>
      request<AccessRule>('/access/rules', sending('POST', input)),
    addToken: (ruleId: number, input: AccessTokenInput) =>
      request<CreatedAccessToken>(
        `/access/rules/${ruleId}/tokens`,
        sending('POST', input),
      ),
    readToken: (id: number) =>
      request<AccessToken>(`/access/rules/${id}/token`),
    changeRule: (id: number, input: AccessRuleInput) =>
      request<AccessRule>(`/access/rules/${id}`, sending('PUT', input)),
    disableRule: (id: number, disabled: boolean) =>
      request<AccessRule>(
        `/access/rules/${id}`,
        sending('PATCH', { disabled }),
      ),
    removeRule: (id: number) =>
      request<undefined>(`/access/rules/${id}`, { method: 'DELETE' }),
    changeAccessSettings: (settings: AccessSettingsInput) =>
      request<AccessSettings>('/access/settings', sending('PUT', settings)),
  };
}

/**
 * A client of the monitor's routes.
 */
export type MonitorClient = ReturnType<typeof createMonitorClient>;

/**
 * The query of `GET /logs`: a topic or a role repeated for each, and nothing
 * written that is left at its default.
 * @param filters - which lines
 * @param page - where the page starts
 * @returns the query, without its `?`
 */
export function logsSearch(filters: LogFilters, page: LogPage = {}): string {
  const query = new URLSearchParams();
  if (filters.minLevel !== 'trace') query.set('minLevel', filters.minLevel);
  for (const topic of filters.topics) query.append('topic', topic);
  for (const role of filters.roles) query.append('role', role);
  const text = filters.text.trim();
  if (text !== '') query.set('q', text);
  if (page.before !== undefined) query.set('before', String(page.before));
  if (page.after !== undefined) query.set('after', String(page.after));
  if (page.limit !== undefined) query.set('limit', String(page.limit));
  return query.toString();
}

/**
 * The options of a request sending a body as JSON.
 * @param method - the method
 * @param body - what is sent
 * @returns the options
 */
function sending(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/**
 * What a failed response says went wrong.
 * @param response - the response
 * @returns its message, or its status text
 */
async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: string;
      message?: string;
    };
    return body.message ?? body.error ?? response.statusText;
  } catch {
    return response.statusText;
  }
}
