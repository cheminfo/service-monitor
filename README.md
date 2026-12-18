# service-monitor

What every process of a service logs, how each one is doing, and the machine
under them — kept in one SQLite file every process writes to, and read from one
page — and the accounts that sign in to read it. Four npm packages from one
repository, like [sqlite3-viewer](https://github.com/cheminfo/sqlite3-viewer):

| Package                                            | What it does                                                                                                                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`service-monitor-backend`](./backend)             | The store, a pino destination, a heartbeat, a job runner, the machine's figures, generic health checks, request statistics, address rules, and a Fastify plugin.            |
| [`service-monitor-frontend`](./frontend)           | `<LogsViewer>`, `<ProcessesTable>`, `<JobsTable>`, `<HostPanel>`, `<HealthChecks>`, `<RequestsPanel>` and `<AccessPanel>`, on Blueprint and react-cheminfo.                 |
| [`service-accounts-backend`](./accounts-backend)   | The accounts of a site, with three roles: PBKDF2 passwords, 400-day signed sessions, a SQLite store, the routes, a guard by role, and the administrator the `.env` defines. |
| [`service-accounts-frontend`](./accounts-frontend) | `<SignInGate>`, `<SignInForm>`, `<SignInDialog>`, `<AccountsPage>` and `<AccountMenu>`, on Blueprint and react-cheminfo, in react-cheminfo's five languages.                |

Each pair talks only through its routes, and each side holds the contract in
its own `types.ts` (the accounts also share `rules.ts`). The accounts do not
need the monitor, nor the monitor the accounts; a site that has both guards
the monitor's routes with the accounts.

## The model

- **One file, at one path**: `<DATA_DIR>/sqlite/monitor.sqlite`, beside the
  service's own `sqlite/db.sqlite`, in every project — `monitorStorePath()`
  returns it. Every process opens it with its own connection; SQLite's
  write-ahead log lets them write at once. The store's tables carry a
  migration record of their own (`service_monitor_version`), so the host may
  keep tables of its own in the same file.
- **A line has a level and a topic.** The level is pino's number, which
  fifo-logger shares: 10 `trace` … 60 `fatal`. The topic is the name of the
  logger that wrote it; a line Fastify wrote for a request is `http`.
- **A process reports itself** every ten seconds: memory, processor share,
  event-loop delay and what it says it is doing. It removes its row when it
  stops, so one that died is told apart by the age of its row.
- **Retention** is a week for the lines below `warn`, at most a million of
  them, and ninety days for warnings and errors. The plugin deletes what is
  past it once an hour while the server runs, in chunks of 5000 rows, yielding
  between them.
- **Reads stay fast at any size.** Warnings and errors have partial indexes of
  their own, so reading them never walks past the request lines; a text search
  reads the most recent 100,000 lines and says when it stopped short.
- **A process declares its jobs**: the work it runs in the background, each
  with when it runs by itself (`everyMs` after its last run, or `dailyAt` a
  time in UTC), whether it also runs at start, and whether an operator may
  start it. It runs them one at a time: what an operator asked for first, then
  what is due. A failure is tried again after an hour, doubled at each further
  failure, never later than the interval; a run a restart stopped is resumed
  at once, the first time only. Every run is kept, the last hundred per job,
  with how it went in one line.
- **A request is kept with what answered it.** The host names a source
  (`cache`, `spinus`, …) and a detail per request; triggers count every
  request by the hour and by address as it is written, so the statistics never
  read the requests themselves. Requests are kept thirty days, at most a
  million; their counts four hundred days.
- **Ranges of addresses have rules**: allowed, limited (so many requests per
  window, per address or for the whole range) or blocked, until a date or for
  good. The most specific range decides; an address no range names follows the
  settings: served, with or without a default limit, or refused when only
  listed ranges are served. A range's statistics are its addresses'.

## Backend

```ts
import pino from 'pino';
import {
  LogSink,
  monitorStoreOpener,
  monitorStorePath,
  serviceMonitorPlugin,
  startHeartbeat,
} from 'service-monitor-backend';

// Once per process. Each stream takes every level: the logger's decides.
const sink = new LogSink();
const logger = pino(
  { name: 'importer' }, // the topic
  pino.multistream([
    { level: 'trace', stream: pino.destination(1) },
    { level: 'trace', stream: sink },
  ]),
);

// Opened on first use, shared by every caller, tried again after a failure.
const store = monitorStoreOpener(
  monitorStorePath(process.env.DATA_DIR ?? 'data'),
);
// Lines logged before the store opens wait for it.
const heartbeat = startHeartbeat({ store: store(), role: 'import', sink });
heartbeat.activity.entries = 12_000;

// In the server: the routes, behind the host's authentication. The plugin also
// deletes the lines past their retention, once an hour.
await fastify.register(serviceMonitorPlugin, {
  prefix: '/v1/admin/monitor',
  store,
  dataDirectory: 'data',
  preHandler: requireAdmin, // a callback or an async hook
  expectedRoles: { scheduler: 'no source is imported again' },
});
```

| Route              | Answers                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `GET /logs`        | a page of lines, the newest first; `minLevel`, `topic` and `role` (repeatable), `q`, `before`, `after`, `limit`             |
| `GET /logs/facets` | the topics and roles that have logged, with when each last did                                                              |
| `GET /processes`   | what every process reported in the last day, each marked stale once it missed three beats                                   |
| `GET /host`        | the machine's processor, memory and data volume, and the container's when it runs in one                                    |
| `GET /jobs`        | every job the processes declared: when it runs, its last run, its next, and the run going on                                |
| `POST /jobs/:id`   | ask the process running a job to run it: 202 with when, 404 for a job nobody declares, 409 for one that only runs by itself |
| `GET /status`      | the health checks, the machine, every process and every job, read at one instant: what a monitor page shows but the lines   |

`GET /status` judges the data volume, the container's memory, whether every
process reports and every role in `expectedRoles` runs, whether every job runs
on time, and the errors of the last hour; `checks` adds the host's own.
`readMonitorStatus` reads the same for a host that composes a status of its
own, and `diskCheck`, `memoryCheck`, `processChecks`, `jobChecks`,
`logErrorsCheck` and `sortChecks` are the pieces.

### Jobs

```ts
import { startHeartbeat, startJobRunner } from 'service-monitor-backend';

const HOUR = 3_600_000;
const heartbeat = startHeartbeat({ store: store(), role: 'sync', sink });
const runner = startJobRunner({
  store: store(),
  role: 'sync',
  heartbeat, // its activity says what runs, or what is next
  logger,
  jobs: [
    {
      id: 'sync',
      title: 'Sync with COD',
      what: 'Mirror COD, index what changed, then read what it brought.',
      schedule: { everyMs: 24 * HOUR, firstDelayMs: 5 * 60_000 },
      run: async ({ progress, signal }) => {
        progress('rsync running');
        const indexed = await syncOnce(signal);
        return `${indexed} entries indexed`; // the run's one line
      },
    },
    {
      id: 'measures',
      title: 'Measure every entry again',
      what: 'Read the bonds, angles and torsions of every entry again.',
      atStart: true, // resumes what a restart stopped
      confirm: 'Every entry is read again, which takes about a day.',
      // An operator's run redoes everything; the run at start what is left.
      run: async ({ trigger }) => measure({ all: trigger === 'request' }),
    },
  ],
});
process.once('SIGTERM', () => void runner.stop()); // the running job's signal aborts
```

A job resolves with its one line, or `{ summary, failed: true }` for a run
that went through without doing all it should; one that throws failed, with
the error's message. `dueAt` replaces the schedule's rule for a job that
keeps its own (a source's state, a backoff of its own); its `schedule` then
only says when, in words. Job ids are unique across the service: the store is
shared, and a request names the job alone. One process per role.

The server lets an operator start them through the plugin, with the role the
host's guard asks for, and names who asked:

```ts
await fastify.register(serviceMonitorPlugin, {
  prefix: '/v1/admin/monitor',
  store,
  jobRequestConfig: { accountRole: 'write' }, // read by service-accounts' guard
  jobRequester: (request) => request.signedInAccount?.username ?? null,
});
```

### Requests and access

```ts
import {
  annotateRequest,
  guardAccess,
  recordRequests,
} from 'service-monitor-backend';

// In the scope of the public routes: refuse or limit by address, then keep
// every request with what answered it.
await fastify.register(async (scope) => {
  guardAccess(scope, {
    store,
    // Served whatever the rules say, still counted.
    exempt: (request) => accounts.signedIn(request) !== undefined,
  });
  recordRequests(scope, { store });
  scope.get('/predict', async (request) => {
    annotateRequest(request, { source: 'cache', detail: { algorithm } });
    return prediction;
  });
});
```

A blocked address gets 403 and one over its limit 429 with `retry-after`,
each with a sentence saying why. The plugin answers the statistics and changes
the rules; `accessChangeConfig` and `accessChanger` work as `jobRequestConfig`
and `jobRequester` do, and `requestRetention` sets how long requests are kept.

| Route                              | Answers                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /requests`                    | a page of requests, the newest first; `address`, `route`, `source`, `access`, `failed`, `before`, `limit`    |
| `GET /requests/stats`              | the requests of a period by source, by access and by route, by the hour up to a week; `rangeId` or `address` |
| `GET /requests/addresses`          | the busiest addresses of a period, with the range each falls in                                              |
| `GET /access`                      | the settings and every range, with its requests over the period                                              |
| `GET /access/decision`             | what the rules say of `address`, and why                                                                     |
| `POST /access/ranges`              | add a range: 201, 400 with the reason, 409 when its addresses already have a rule                            |
| `PUT`, `DELETE /access/ranges/:id` | change or remove a range                                                                                     |
| `PUT /access/settings`             | the rule for the addresses no range names                                                                    |

## Frontend

```tsx
import 'service-monitor-frontend/styles.css';
import { ServiceMonitor } from 'service-monitor-frontend';

<ServiceMonitor
  apiBasePath="/v1/admin/monitor"
  fetcher={adminFetch} // the host's authentication, when a cookie does not carry it
  section={section} // a MonitorSection, from the address
  onSectionChange={navigateToSection}
  canStartJobs={role === 'write' || role === 'admin'} // shows the Run now buttons
  sections={[...DEFAULT_MONITOR_SECTIONS, 'requests', 'access']} // a host that records requests
  canManageAccess={role === 'write' || role === 'admin'} // shows the rule controls
/>;
```

`<ServiceMonitor>` is the whole page: a tab per section, the status read again
every ten seconds while it is on show. Give it the same `fetcher` at every
render. The Jobs tab lists every job: what it does, the process running it,
when it runs, how its last run went and when it runs next, or what it is doing
now; with `canStartJobs`, a button runs it now, asking first for a job that
says what it costs. The Requests tab charts the requests of a period by
source, access or route, totals each route, and lists the latest requests,
filtered by address, source, access or failure. The Access tab holds the
settings, the ranges with their requests (a click charts one), the busiest
addresses, and a check of what the rules say of one address; with
`canManageAccess`, ranges are added, changed and removed there.
`<LogsViewer>`, `<ProcessesTable>`, `<JobsTable>`, `<HostPanel>`,
`<HealthChecks>`, `<RequestsPanel>` and `<AccessPanel>` are its parts, for a
host whose page holds more. The panels are styled with
the tokens of react-cheminfo's `chrome.css`.

## Development

```sh
npm install
npm run test   # tests, types, lint and format, both packages
npm run tsc    # build lib/ in both packages, which a linked host reads
```

## License

[MIT](./LICENSE)
