import { type ReactNode } from 'react';
import { CARRIER_NAME } from './carrier';
import { Link } from './router';
import { ActivityScreen, Footer, Header, HoldCards, LearnedScreen, TodayTiles, type LedgerRows } from './Screens';

// The customer app: one shell (carrier, navigation, footer) around one page per route (D-7).
export const NAV: Array<{ to: string; label: string }> = [
  { to: '/', label: 'Today' },
  { to: '/upload', label: 'Send statements' },
  { to: '/payments', label: 'Paid for you' },
  { to: '/learned', label: 'What Caliber learned' },
  { to: '/vendors', label: 'Vendors' },
  { to: '/activity', label: 'Activity' },
  { to: '/connections', label: 'Connections' },
];

export type Route =
  | { page: 'today' }
  | { page: 'upload' }
  | { page: 'case'; txnRef: string }
  | { page: 'payments' }
  | { page: 'learned' }
  | { page: 'vendors' }
  | { page: 'activity' }
  | { page: 'connections' }
  | { page: 'missing' };

export function routeOf(path: string): Route {
  const p = path.replace(/\/+$/, '') || '/';
  const hold = /^\/holds\/([^/]+)$/.exec(p);
  if (hold) {
    try {
      return { page: 'case', txnRef: decodeURIComponent(hold[1]) };
    } catch {
      return { page: 'missing' };
    }
  }
  switch (p) {
    case '/':
      return { page: 'today' };
    case '/upload':
    case '/payments':
    case '/learned':
    case '/vendors':
    case '/activity':
    case '/connections':
      return { page: p.slice(1) } as Route;
    default:
      return { page: 'missing' };
  }
}

function navActive(route: Route, to: string): boolean {
  if (to === '/') return route.page === 'today' || route.page === 'case';
  return route.page === to.slice(1);
}

function TopBar({ connected }: { connected: boolean | undefined }) {
  return (
    <div className="cv-topbar">
      <Link to="/" className="cv-brand">
        Caliber
      </Link>
      <span className="cv-carrier">
        {CARRIER_NAME}
        <span className="cv-chip" title="The carrier, its trucks, drivers, vendors and charges are generated for this demo. Nothing here is a real company.">
          Simulated carrier
        </span>
        {connected === false ? <span className="cv-conn">Connecting to the ledger</span> : null}
      </span>
    </div>
  );
}

function Nav({ route, waiting }: { route: Route; waiting: number }) {
  return (
    <nav className="cv-nav" aria-label="Caliber">
      <ul>
        {NAV.map(n => {
          const active = navActive(route, n.to);
          return (
            <li key={n.to}>
              <Link to={n.to} className={`cv-nav-link ${active ? 'cv-nav-active' : ''}`} aria-current={active ? 'page' : undefined}>
                <span>{n.label}</span>
                {n.to === '/' && waiting > 0 ? <span className="cv-nav-count">{waiting}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function PageTitle({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <header className="cv-pagehead">
      <h1 className="cv-page-h1">{title}</h1>
      {sub ? <p className="cv-sub">{sub}</p> : null}
    </header>
  );
}

function TodayPage({ rows, now, connected }: { rows: LedgerRows; now: Date; connected: boolean | undefined }) {
  return (
    <>
      <Header now={now} date={rows.date} connected={connected} />
      <div className="cv-today-tiles">
        <TodayTiles rows={rows} />
      </div>
      <div className="cv-main">
        <section className="cv-today" aria-labelledby="cv-today-h">
          <h2 id="cv-today-h" className="cv-h2">Waiting for you</h2>
          <HoldCards rows={rows} />
        </section>
        <div className="cv-side">
          <ActivityScreen rows={rows} limit={8} title="Latest" moreHref="/activity" />
        </div>
      </div>
    </>
  );
}

function NotBuilt({ title }: { title: string }) {
  return (
    <>
      <PageTitle title={title} />
      <p className="cv-empty">This page is not built yet.</p>
    </>
  );
}

function Missing() {
  return (
    <>
      <PageTitle title="Nothing here" />
      <p className="cv-empty">
        There is no page at this address. <Link to="/">Go to Today</Link>.
      </p>
    </>
  );
}

function Page({ route, rows, now, connected }: { route: Route; rows: LedgerRows; now: Date; connected: boolean | undefined }) {
  switch (route.page) {
    case 'today':
      return <TodayPage rows={rows} now={now} connected={connected} />;
    case 'learned':
      return (
        <>
          <PageTitle title="What Caliber learned" sub="Every rule comes from an answer you gave. Caliber only uses a rule after you approve it." />
          <LearnedScreen rows={rows} bare />
        </>
      );
    case 'activity':
      return (
        <>
          <PageTitle title="Activity" sub="Everything Caliber and your seat did, newest first." />
          <ActivityScreen rows={rows} bare />
        </>
      );
    case 'upload':
      return <NotBuilt title="Send statements" />;
    case 'case':
      return <NotBuilt title={`Charge ${route.txnRef}`} />;
    case 'payments':
      return <NotBuilt title="Paid for you" />;
    case 'vendors':
      return <NotBuilt title="Vendors" />;
    case 'connections':
      return <NotBuilt title="Connections" />;
    default:
      return <Missing />;
  }
}

export function CustomerPage({ rows, now, connected, path = '/' }: { rows: LedgerRows; now: Date; connected: boolean | undefined; path?: string }) {
  const route = routeOf(path);
  const waiting = rows.holds.filter(h => h.status === 'awaiting_controller').length;
  return (
    <div className="cv">
      <div className="cv-wrap">
        <TopBar connected={connected} />
        <div className="cv-app">
          <Nav route={route} waiting={waiting} />
          <main className="cv-content" data-page={route.page}>
            <Page route={route} rows={rows} now={now} connected={connected} />
          </main>
        </div>
        <Footer />
      </div>
    </div>
  );
}
