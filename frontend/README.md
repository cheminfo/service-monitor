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

## The System and Accounts pages of a site

`service-monitor-frontend/operator` draws the two pages every site's operator
has, the same way on every site: System and Accounts, behind the sign-in of
[`service-accounts-frontend`](https://www.npmjs.com/package/service-accounts-frontend)
(0.4.0 or later, an optional peer that only this entry needs).

```tsx
import {
  OperatorAccountMenu,
  OperatorPage,
} from 'service-monitor-frontend/operator';

// `accounts` is createAccountSession(createAccountsClient(api)), or undefined
// on a site whose server has no operator, which then draws nothing.
const api = withBase('/v1/admin');

<OperatorPage
  page="system" // or "accounts": the page the address names
  store={accounts}
  api={api} // where the operator's routes are; the monitor's are under /monitor
  section={systemSection} // the section the address names, the overview when none
  onSection={setSystemSection} // told the section a tab asks for, `null` for the overview
/>;

// The account's menu in the bar, with both pages.
<SiteHeader
  account={
    <OperatorAccountMenu
      store={accounts}
      href={(page) => withBase(`/${page}`)}
      onOpen={setActiveTab}
    />
  }
/>;
```

- **`<OperatorPage page store api …>`** is the System or the Accounts page, and
  downloads the code of the one that is opened. Every other prop is
  `<OperatorSystemPage>`'s, and reaches it when `page` is `"system"`.
- **`<OperatorSystemPage store api note? gate? …>`** is the sign-in form until
  somebody has signed in, then the monitor over `${api}/monitor`, sending the
  requests with the session's own `fetch`. An account that writes or
  administers sees the Run now buttons and the controls of the access rules; one
  that only reads does not. `gate={false}` leaves out the form, for a site that
  already gates the page. `hostSections`, `sectionPanels`,
  `renderRequestPicture`, `refreshMs` and the rest of `<ServiceMonitor>`'s props
  pass through.
- **`<OperatorAccountsPage store note?>`** is `<AccountsPage>` for the
  administrators, behind `<SignInGate role="admin">`.
- **`<OperatorMonitor …>`** is the monitor alone, for a site with a sign-in of
  its own: all seven sections (`ALL_MONITOR_SECTIONS`) unless `sections` says
  fewer, and `mayWrite` for the buttons that change something. Given `onSection`,
  the address owns the section: `section` is read from it, a name this page does
  not offer is the overview, and the overview is `null` going back. Without it,
  the tabs keep the section. `className` is the class of the box it sits in, for
  the layout the site gives its pages. A site with no accounts package imports it
  from `service-monitor-frontend` itself, whose entry loads none.
- **`<OperatorAccountMenu store href onOpen>`** is the account's menu in the
  bar: System for every account, Accounts for an administrator, then Sign out.
  `href(page)` is the address of a page under the site's mount path, so each entry
  stays a link; `onOpen(page)` opens it in the app. Where `store` is undefined, or
  nobody is signed in, it draws nothing. A site that has System among the pages
  of its bar passes `pages={['accounts']}`, and `onSignedOut` leaves a page that
  needs an account.
- **`operatorRoutes(t?)`** is the two entries of the site's route table: titled
  in the tab, never indexed, `/system` answering every section below it. `t` is
  `useChromeT()` in a component, or `catalogTranslate(CHROME_CATALOG, language)`
  from `react-cheminfo/core` where there is none; left out, English.
- **`OPERATOR_PAGE_IDS`**, **`isOperatorPage(name)`** and the type
  **`OperatorPageId`** name the two pages (`system`, `accounts`) in a router or a
  tab list.
- **`service-monitor-frontend/operator-pages`** holds `operatorRoutes`,
  `OPERATOR_PAGE_IDS`, `isOperatorPage` and `OperatorPageId` alone, with no
  React, no Blueprint and no stylesheet behind them. A route table that a Vite
  config, a prerender or a unit test imports takes them from there: the
  components' entry loads React, Blueprint and the monitor.
- **The monitor's styles** come with `<OperatorPage>`, when the System page
  opens. A site that draws `<OperatorSystemPage>` or `<OperatorMonitor>` itself
  imports `service-monitor-frontend/styles.css` in the module it loads late.
- The words (`System`, and what each sign-in form says signing in gives access
  to) are react-cheminfo's chrome, in the language of the page; a react-cheminfo
  that does not have them yet reads the English. `note` and `accountsNote` replace
  them.
- The pages are `data-testid="system-page"` and `data-testid="accounts-page"`,
  which a site's end-to-end tests read.

More in the [repository's README](https://github.com/cheminfo/service-monitor).

## License

[MIT](./LICENSE)
