# service-monitor

What every process of a service logs, how each one is doing, and the machine
under them — kept in one SQLite file every process writes to, and read from one
page — and the accounts that sign in to read it. Four npm packages from one
repository, like [sqlite3-viewer](https://github.com/cheminfo/sqlite3-viewer):

| Package                                            | What it does                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`service-monitor-backend`](./backend)             | The store, a pino destination, a heartbeat, a job runner, the machine's figures, generic health checks, request statistics, address rules, and a Fastify plugin.                             |
| [`service-monitor-frontend`](./frontend)           | `<LogsViewer>`, `<ProcessesTable>`, `<JobsTable>`, `<HostPanel>`, `<DataPanel>`, `<HealthChecks>`, `<RequestsPanel>`, `<AccessPanel>` and `<AccessStatus>`, on Blueprint and react-cheminfo. |
| [`service-accounts-backend`](./accounts-backend)   | The accounts of a site, with three roles: PBKDF2 passwords, 400-day signed sessions, a SQLite store, the routes, a guard by role, and the administrator the `.env` defines.                  |
| [`service-accounts-frontend`](./accounts-frontend) | `<SignInGate>`, `<SignInForm>`, `<SignInDialog>`, `<AccountsPage>` and `<AccountMenu>`, on Blueprint and react-cheminfo, in react-cheminfo's five languages.                                 |

Each pair talks only through its routes, and each side holds the contract in
its own `types.ts` (the accounts also share `rules.ts`). The accounts do not
need the monitor, nor the monitor the accounts; a site that has both guards
the monitor's routes with the accounts.

## The model

- **One file, at one path**: `<DATA_DIR>/sqlite/monitor.sqlite`, beside the
  service's own `sqlite/db.sqlite`, in every project — `monitorStorePath()`
  returns it. Every process opens it with its own connection; SQLite's
  write-ahead log lets them write at once. The store's tables carry a
  migration record of their own (`service_monitor_schema`), so the host may
  keep tables of its own in the same file. A file made by a version before
  the migrations were merged is refused: delete it, and the tables are made
  again, empty.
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
  read the requests themselves. Requests are kept ninety days, at most ten
  million; their counts by hour, by address and by rule are kept for good, and
  read up to four hundred days at a time.
- **The usage is kept for good.** Each month keeps its requests, visits,
  addresses and bytes, by day, by hour of the day, and by route, status,
  source, address, program and referring site. A month that has ended keeps the
  hundred busiest values of each and sums the others.
- **The files of the access log are the archive.** A host writes them with
  [fastify-apache-logs](https://www.npmjs.com/package/fastify-apache-logs), and
  a new store is filled from them by itself.
- **One rule says who, on which routes, and how many requests.** Who is
  everyone or the addresses of a list. A limit is a number of requests in a
  window, from a second to 31 days, and several hold at once: 5 in 5 minutes and
  20 a day.
- **A rule refuses what it does not allow.** It allows a route by name, without
  limit or up to a number of requests. A rule that names no route refuses them
  all. One line may allow every route it does not name.
- **One rule decides alone**: the token's, else the one naming the address, the
  most specific range first, else everyone's. What it refuses, no other rule
  opens. The Access page lists them in that order, and the lines of a rule too:
  a part of a route, the route, then everything else.
- **A rule may be disabled.** It is then skipped as if it were removed, and its
  tokens are refused; everyone's is never disabled.
- **Each route is counted alone**, for each address or for all the rule names
  together. An IPv6 client is counted by its /64.
- **A part of a route may have its own rule.** The host names what a parameter
  asks for, such as a costly algorithm: it is a column beside the route in the
  rules, in the requests and in the statistics. A part has no rights of its
  own: only the rules say what it may do.
- **A list holds ranges and host names.** A host name is looked up every five
  minutes, so its rule follows a machine whose address changes; its last
  addresses stay when a lookup fails.
- **A line may need a token** (`needsToken`): it serves only the holders of a
  token of its rule, and refuses the others with `tokenNeeded`. A line that
  does not say follows the line above it, as for its policy.
- **A token belongs to a rule**, the Who: its holder is served as that rule
  says, from its addresses, on every line, those needing a token included. It
  has a name and a validity, and goes with its rule. Each token is counted
  alone. One that is unknown, has ended, is disabled or comes from another
  address is refused, and so is an address a more specific rule refuses there.
- **A token can be copied again** by whoever may change the rules. The store
  keeps it as it is, so whoever reads its file or a backup can use it. Its holder
  sends it as `Authorization: Bearer <token>`. The requests show the token that
  opened them, and the rule counts them.
- **A client can read what it may do** at `registerAccessStatus`'s route: its
  address, each route, what it used, its requests of the last day, week and 30
  days, and what a token adds. It names no rule.
- **A refusal says why and where to ask for more.** The host gives the text and
  the operator can write another. Every refusal is counted by reason and by
  address, so an address that insists is found and given a rule.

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
| `GET /status`      | the health checks, the machine, every process and every job, read at one instant: what the System page shows but the lines  |

`GET /status` judges the data volume, the container's memory, whether every
process reports and every role in `expectedRoles` runs, whether every job runs
on time, and the errors of the last hour; `checks` adds the host's own.
`readMonitorStatus` reads the same for a host that composes a status of its
own, and `diskCheck`, `memoryCheck`, `processChecks`, `jobChecks`,
`logErrorsCheck` and `sortChecks` are the pieces.

With a `dataDirectory`, it also answers what the directory holds: its size,
each SQLite database with its write-ahead log, and each folder of its
`logs` with the first day and the last write. It is measured behind the
readings, at most once a minute, and less often when it takes long.

A store made before 0.8 is refused at open. `setAsideMonitorStore(file)`
renames it, with its `-wal` and `-shm`, to `monitor-before-0.8.sqlite` first, so
the next open makes a new one. Several processes may call it at once, and it
answers whether this call renamed the file.

### The loggers of a process

`service-monitor-backend/logging` makes the sink, the loggers and the files of
a service's logs once, so a host writes no logger module of its own. `pino` and
`fastify-apache-logs` are its optional peers.

```ts
// src/logger.ts
import { createServiceLogging } from 'service-monitor-backend/logging';

export const { createLogger, keepServiceLog, logSink } = createServiceLogging();
```

- `createLogger('import')` writes JSON lines to the standard output, to
  `logSink` and, once `keepServiceLog(directory)` ran, to the `service` folder
  of the logs, one file a day. Pino's own options take the same name as
  `createLogger({ name: 'import' })`.
- It logs at `LOG_LEVEL`, else `info`, and is silent under the test runner.
  `createServiceLogging({ level, loggerOptions, output })` names another level,
  adds options such as `serializers` to every logger and replaces the
  standard output.

### Health of the server

`registerServerHealth` answers `GET /health`, one address for two readers:

- **The probe of a container** sends no token and gets `{ "status": "ok" }`.
  Nothing is read, so a slow store never fails a probe.
- **A script that watches several servers** sends the token and gets the
  processor, the memory, the disk, the processes, what the data directory
  holds, and the requests of the last hour and the last day.

```ts
registerServerHealth(fastify, {
  store,
  token: process.env.MONITOR_TOKEN,
  dataDirectory: 'data',
});
```

```sh
curl -H "Authorization: Bearer $MONITOR_TOKEN" https://<site>/health
```

- With the token, `status` is `ok`, `warning` or `error`, the worst of the
  `checks`. The answer is a 200 in all three cases.
- The token reads the health and nothing else: no line, no address, no request.
- Another token gets a 401, and so does any token when none is set.
- Register it at the root, and no other `/health` route beside it.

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
  registerAccessStatus,
} from 'service-monitor-backend';

// In the scope of the public routes, before they are declared: judge every
// request by its token or its address, then keep it with what answered it.
await fastify.register(async (scope) => {
  guardAccess(scope, {
    store,
    // Served whatever the rules say, still counted.
    exempt: (request) => accounts.signedIn(request) !== undefined,
    // Told to a refused client after the reason, until the operator writes another.
    refusalMessage: 'For more requests, write to https://example.org/contact',
    // Written once; the operator then changes them as any other rule.
    initialRules: [
      {
        kind: 'everyone',
        routes: [
          {
            route: '/predict',
            policy: 'limit',
            limits: [
              { requests: 5, windowMs: 300_000 },
              { requests: 20, windowMs: 86_400_000 },
            ],
          },
        ],
      },
      {
        kind: 'addresses',
        label: 'Lab',
        addresses: ['192.0.2.0/24', 'lab.example.org'],
        routes: [{ route: '/predict', policy: 'allow' }],
      },
    ],
  });
  recordRequests(scope, { store });
  scope.get('/predict', async (request) => {
    annotateRequest(request, { source: 'cache', detail: { algorithm } });
    return prediction;
  });
});

// Outside the guarded scope, so a client past its limits still reads why.
registerAccessStatus(fastify, { store, path: '/v1/access/status' });
```

`parts` names the parts of a route, such as the values of a parameter: an
algorithm, a mode. A rule then says what it allows on a route, and on one of its
parts, each in a field of its own.

```ts
guardAccess(scope, {
  store,
  parts: {
    name: 'algorithm', // the heading of their column, and the word a refused client reads
    parts: [
      { route: '/predict', part: 'fast' },
      { route: '/predict', part: 'network' },
    ],
    // Read once the query and the body are validated.
    partOf: (request) => request.query.algorithm,
  },
  initialRules: [
    {
      kind: 'everyone',
      routes: [
        {
          route: '/predict',
          policy: 'limit',
          limits: [{ requests: 60, windowMs: 60_000 }],
        },
        { route: '/predict', part: 'fast', policy: 'allow' },
        // Only the holders of a token, within the limits of /predict.
        { route: '/predict', part: 'network', needsToken: true },
      ],
    },
  ],
});
```

Inside a rule, the line of a part comes first, then the one of its route, then
the one of every route, which refuses unless the rule says otherwise. A line
with no `policy` takes it, and its limits, from the line above; one with no
`needsToken` takes that too. The requests of a route are counted together
whatever their part, but for a part whose own line gives the policy, counted
alone. A part of a route the scope does not have stops the server, rather than
leave it open.

`dependsOn` names the routes answered from others:

```ts
guardAccess(scope, {
  store,
  dependsOn: {
    '/report': [{ route: '/items', part: 'full' }, { route: '/users' }],
  },
});
```

The rules do not name `/report`. Each of its requests is judged on every place
it uses. It counts once on each, or on none when one of them refuses it, and is
kept under its own route. A dependence the rules cannot name stops the server.

A refused client gets `{ statusCode, error, message, refusal }`: why in one
sentence then the refusal text, and the reason as a word.

| `refusal`      | Status                  | Why                                                                                                       |
| -------------- | ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `blocked`      | 403                     | the rule naming its address refuses the route                                                             |
| `unlisted`     | 403                     | no rule names it, and everyone's refuses the route                                                        |
| `tokenNeeded`  | 401                     | the line that decides serves only the holders of a token, and it sent none                                |
| `tokenRefused` | 401                     | its token is unknown, has ended, is disabled, is for other addresses, or a rule refuses its address there |
| `limit`        | 429, with `retry-after` | it used one of its limits up                                                                              |

A caller held to limits reads what is left in `x-ratelimit-limit`,
`x-ratelimit-remaining` and `x-ratelimit-reset`. For a page of another site to
read them, list them in the `exposedHeaders` of the host's CORS. The processes
sharing a store add up what they served, and a restart forgets nothing.

The plugin answers the statistics and changes the rules; `accessChangeConfig`
and `accessChanger` work as `jobRequestConfig` and `jobRequester` do, and
`requestRetention` sets how long requests are kept.

### The access log fills a new store

```ts
import { apacheLogs } from 'fastify-apache-logs';

apacheLogs(fastify, { directory: 'data/logs' }); // on the root, before the routes
await fastify.register(async (scope) => {
  recordRequests(scope, { store, logsDirectory: 'data/logs' });
  // the routes recorded
});
```

Delete the store and start the server: it reads `data/logs/http/access_log*`
from the oldest day while it answers, about 20,000 lines a second, and only the
lines of the routes of the scope. A reading cut short goes on at the next
start. Give one scope only its `logsDirectory`; a `retention` given to the
plugin goes to `recordRequests` too.

- **What a line does not say stays unknown**: the time an answer took, its
  source and detail, the part of its route, and the rule that decided. A 429 is
  counted as refused by a limit, a 401 and a 403 as blocked.
- **The access rules, their tokens and the job runs are not in the log.** They
  are lost with the store: back it up before deleting it.

| Route                             | Answers                                                                                                                                             |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /requests`                   | a page of requests, the newest first; `address`, `ruleId`, `route`, `part`, `source`, `access`, `failed`, `before`, `limit`                         |
| `GET /requests/stats`             | the requests of a period by source, by access, and by route and part, by the hour up to a week; `route` and `part`, `ruleId` or `address`           |
| `GET /requests/addresses`         | the addresses of a period, the busiest first, with the rule that decided each; `q`, `sort`, `order`, `offset`, `limit`                              |
| `GET /requests/refused`           | the requests refused over a period by reason, and the addresses refused, the most refused first; `address`, `q`, `sort`, `order`, `offset`, `limit` |
| `GET /usage`                      | every month since the service counts, with its requests, visits and addresses                                                                       |
| `GET /usage/:month`               | a month, `2026-12`, by day, by hour, and its busiest routes, statuses, sources, addresses, programs and referring sites; 404 when empty             |
| `GET /access`                     | the routes and their parts, the host names and every rule, with its requests over the period and what is used of its limits                         |
| `GET /access/decision`            | what the rules say of `address` on each route, what it used of its limits, and why                                                                  |
| `POST /access/rules`              | add a rule for addresses: 201; 400 with the reason, 409 when its addresses already have a rule                                                      |
| `POST /access/rules/:id/tokens`   | create a token for the rule, `{ label, expiresAt }`: 201 with the token; 404 when no rule that can have one has the id                              |
| `GET /access/rules/:id/token`     | a token whole, to whoever may change the rules; 404 when the id is not one, 409 when it was created before tokens were kept                         |
| `PUT`, `DELETE /access/rules/:id` | change or remove a rule, its tokens with it; everyone's is only changed                                                                             |
| `PATCH /access/rules/:id`         | `{ disabled }`: skip a rule or a token, or take it into account again                                                                               |
| `PUT /access/settings`            | the text a refused client is told                                                                                                                   |

### The statistics of a site's client

`serviceStatisticsPlugin` answers how much a service is used, and nothing else:
no address, no program, no refusal, no error, nothing of the server. A site
gives it to its client, who must not read the monitor. With
service-accounts-backend, the client is an account with the role `read`, and
the monitor asks for `write`:

```ts
await fastify.register(
  async (scope) => {
    accounts.protect(scope); // any account, the client's included
    await scope.register(serviceStatisticsPlugin, { prefix: '/admin', store });
  },
  { prefix: '/v1' },
);
await fastify.register(
  async (scope) => {
    accounts.protect(scope, { role: 'write' }); // the operator
    await scope.register(serviceMonitorPlugin, {
      prefix: '/admin/monitor',
      store,
    });
  },
  { prefix: '/v1' },
);
```

| Route                    | Answers                                                                       |
| ------------------------ | ----------------------------------------------------------------------------- |
| `GET /statistics`        | the visits, visitors and requests of every month, the refused ones left out   |
| `GET /statistics/:month` | a month, `2026-12`, by day, by hour and by route; 404 when no request came in |

### The drawing of a database schema

`service-monitor-backend/schema` reads what the migrations of a SQLite database
created and draws it as one standalone SVG, kept in the repository as
`docs/schema.svg`: a box per table and view, a line from every foreign key to
the key it points at, and the list of triggers. It has no dependency. A test
that compares the kept drawing with the one drawn today fails while a migration
has not been drawn.

```ts
import { writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  FLAGS_LEGEND,
  drawSchema,
  drawingProblems,
  layOutDrawing,
  parseSchema,
  readSchemaSql,
  siteTitle,
} from 'service-monitor-backend/schema';

const database = new DatabaseSync(':memory:'); // a scratch database
await migrate(database); // the host's own migrations
const options = {
  title: siteTitle(SITE.name, { lead: SITE.brand, alt: SITE.brandAlt }),
  legend: `Drawn by npm run schema-svg. ${FLAGS_LEGEND}.`,
  linkColor: SITE.brand,
  groups: [
    {
      heading: 'db.sqlite — my site',
      notes: ['Written by the migrations in backend/src/db/migrations.'],
      schema: parseSchema(readSchemaSql(database)),
      places: PLACES, // Map<table, { x, y, tint }>
      triggersHeading: 'Triggers',
    },
  ],
};

writeFileSync('docs/schema.svg', drawSchema(options));
// In a test: nothing runs into anything.
expect(drawingProblems(layOutDrawing(options))).toStrictEqual([]);
```

- `readSchemaSql` returns the statements SQLite keeps in `sqlite_schema`, leaving
  out its own tables (`sqlite_sequence`), the tables behind a virtual table and
  the migrations tool's `schemaversion`; `ignoredTables` names others.
  `readSchemaStatements` keeps each statement with its table, to sort the tables
  of several owners into groups.
- `places` says where each table goes. The boxes of a column share its `x` and
  stack in the order of the map; a table without a place is drawn in rows under
  the others, so a new table is shown rather than lost.
- Each entry of `groups` is a frame. `external: true` dots it, for the tables a
  library creates; a foreign key is drawn across the frames too. The list of
  triggers stands beside the notes when it is no longer than they are, else
  under the last column.
- `minWidth` (1600) is the narrowest the drawing is, and where a table without
  a place wraps to the next row.
- `drawingProblems` finds boxes closer than 20px, a box out of its frame, a
  line through a box and text over a box or a line. It checks geometry only:
  look at the drawing too.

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
  sections={[...DEFAULT_MONITOR_SECTIONS, 'requests', 'usage', 'access']} // a host that records requests
  canManageAccess={role === 'write' || role === 'admin'} // shows the rule controls
/>;
```

`<ServiceMonitor>` is the whole System page: a tab per section, the status read
again every ten seconds while it is on show. Every site calls it System, at
`/system`, and has its tabs in one order: Overview, Requests, Usage, Access,
Jobs, Processes, Logs, then the site's own. Give it the same `fetcher` at every
render. The Jobs tab lists every job: what it does, the process running it,
when it runs, how its last run went and when it runs next, or what it is doing
now; with `canStartJobs`, a button runs it now, asking first for a job that
says what it costs. The Requests tab charts the requests of a period by
source, access or route, totals each route and each of its parts, and lists the
latest requests, filtered by address, rule, source, access or failure. The
Usage tab charts the last twelve months, totals every month, and shows one in
detail, its lists ordered by a click on a head, searched and exported. The
Access tab lists every rule, a row for each route or part it names, a key on
those that need a token, and a column for each window, with its requests (a
click charts them), and under its name, its tokens; then what the rules say of
one address, the refused addresses by reason, the busiest addresses, and the
text a refused client reads. The refused and the busiest addresses are ordered by
a click on a head, searched (`47.80 refused:>20`), read page by page and exported
as CSV or TSV. With `canManageAccess`, all of it is changed
there: a rule is added, changed, disabled or removed, its ranges drawn bit by
bit, its limits as a tree of its own lines with a Token box on each, a line
for a route or a part added from a menu only where it differs from the line
for every route, and its tokens listed, created and shown at once, in its
dialog too.
`<LogsViewer>`, `<ProcessesTable>`, `<JobsTable>`, `<HostPanel>`, `<DataPanel>`,
`<HealthChecks>`, `<RequestsPanel>` and `<AccessPanel>` are its parts, for a
host whose page holds more. The panels are styled with
the tokens of react-cheminfo's `chrome.css`.

`<ServiceStatistics>` is the page of a site's client, over
`serviceStatisticsPlugin`: the visits by month, by day and by hour, and the
routes the site gives a name to.

```tsx
<ServiceStatistics
  apiBasePath="/v1/admin" // the prefix serviceStatisticsPlugin is registered with
  fetcher={adminFetch}
  note="The searches and the pages of the catalog."
  routeNames={ROUTE_NAMES} // { '/v1/items': 'Searches' }; the others are not listed
/>
```

A site adds to the page rather than building its own around these parts:
`hostSections` are tabs of its own, after Logs in the order given, and
`sectionPanels` are panels of its own in the shared sections. See the
[package's README](./frontend/README.md).

A site with an operator does not wire either of its pages by hand: the System
page and the Accounts page, behind the sign-in, are one component of
`service-monitor-frontend/operator`.

```tsx
import { OperatorPage } from 'service-monitor-frontend/operator';

<OperatorPage
  page="system" // or "accounts", from the address
  store={accounts} // undefined where the server has no operator: nothing is drawn
  api={withBase('/v1/admin')}
  section={systemSection}
  onSection={setSystemSection}
/>;
```

It loads its code when a page is opened, shows all seven sections, gives the
buttons that change something to the accounts that write, and reads what each
form says in react-cheminfo's chrome words. `<OperatorAccountMenu>` is the
account's menu with the two pages, and `operatorRoutes()` their entries of the
route table, which a Vite config or a test imports from
`service-monitor-frontend/operator-pages`, with no React behind it.
`<AccountMenu>` and `useAccountSession` of
`service-accounts-frontend` take an undefined `store` on such a site, so its bar
and its About need no condition of their own.

```tsx
import { AccessStatus } from 'service-monitor-frontend';

<AccessStatus url="/v1/access/status" />;
```

`<AccessStatus>` is the public page of `registerAccessStatus`'s route: what the
reader's address may send on each route, what it used, what it sent lately, and
what a token it types adds. It needs no sign-in.

## Development

```sh
npm install
npm run test   # tests, types, lint and format, both packages
npm run tsc    # build lib/ in both packages, which a linked host reads
```

## License

[MIT](./LICENSE)
