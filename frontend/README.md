# service-monitor-frontend

The page of a service's monitor: the logs of every process by topic and level,
the processes, the jobs, the machine and the health checks, and, for a host
that records them, the requests and the address rules, read from the routes of
[`service-monitor-backend`](https://www.npmjs.com/package/service-monitor-backend).
Built on Blueprint and react-cheminfo, which the host provides with React.

```sh
npm install service-monitor-frontend
```

```tsx
import 'service-monitor-frontend/styles.css';
import {
  DEFAULT_MONITOR_SECTIONS,
  ServiceMonitor,
} from 'service-monitor-frontend';

<ServiceMonitor
  apiBasePath="/v1/admin/monitor"
  fetcher={adminFetch} // the host's authentication, when a cookie does not carry it
  section={section} // a MonitorSection, from the address
  onSectionChange={navigateToSection}
  sections={[...DEFAULT_MONITOR_SECTIONS, 'requests', 'usage', 'access']}
  canManageAccess={isAdmin}
  renderRequestPicture={(request) => <Picture of={request.detail} />} // optional
/>;
```

`<ServiceMonitor>` is the whole page: a tab per section, the status read again
every ten seconds while it is on show. Give it the same `fetcher` at every
render. With `renderRequestPicture`, the latest requests switch between a
table and a grid of cards, each card topped by what the host draws from the
request's `detail` (a molecule, say). The access rules show as a table or as
a tree: who each rule names, each line it tries, and what that line gives. `<LogsViewer>`, `<ProcessesTable>`, `<JobsTable>`, `<HostPanel>`, `<DataPanel>`,
`<HealthChecks>`, `<RequestsPanel>` and `<AccessPanel>` are its parts, for a host whose page holds more. `<AccessStatus url="/v1/access/status" />` is a public page: what the reader's address, and a token it types, may send. The panels are styled with
the tokens of react-cheminfo's `chrome.css`.

More in the [repository's README](https://github.com/cheminfo/service-monitor).

## License

[MIT](./LICENSE)
