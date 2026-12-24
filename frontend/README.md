# service-monitor-frontend

The System page of a service: the logs of every process by topic and level,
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
every ten seconds while it is on show. Every site calls it System, at
`/system`, and has its tabs in one order: Overview, Requests, Usage, Access,
Jobs, Processes, Logs, then the site's own. Give it the same `fetcher` at every
render. With `renderRequestPicture`, the latest requests switch between a
table and a grid of cards, each card topped by what the host draws from the
request's `detail` (a molecule, say). The access rules show as a table or as
a tree: who each rule names, each line it tries, and what that line gives. `<LogsViewer>`, `<ProcessesTable>`, `<JobsTable>`, `<HostPanel>`, `<DataPanel>`,
`<HealthChecks>`, `<RequestsPanel>` and `<AccessPanel>` are its parts, for a host whose page holds more. `<AccessStatus url="/v1/access/status" />` is a public page: what the reader's address, and a token it types, may send. The panels are styled with
the tokens of react-cheminfo's `chrome.css`.

A site adds tabs and panels of its own:

```tsx
<ServiceMonitor
  apiBasePath="/v1/admin/monitor"
  section={section} // a MonitorSection, or 'history'
  onSectionChange={navigateToSection}
  hostSections={[
    {
      id: 'history',
      title: 'History',
      content: history && <History of={history} />,
      reading: { readAt: history?.readAt, error, reload }, // optional
    },
  ]}
  sectionPanels={{ overview: <IndexProgress /> }}
/>
```

- `hostSections` come after Logs, in the order given. Their ids are part of the
  type of `section` and `onSectionChange`.
- With a `reading`, the page shows when it was made, why it failed, a Refresh
  button, and a spinner until it first answers. The site makes the reading, and
  repeats it.
- `sectionPanels` adds a panel to a shared section: under the machine in the
  Overview, below the section in the others.
- Draw each panel as `<section className="monitor-panel">` with an `<h2>`, to
  look like the shared ones.

More in the [repository's README](https://github.com/cheminfo/service-monitor).

## License

[MIT](./LICENSE)
