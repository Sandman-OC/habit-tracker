import { Fragment, useEffect, useState } from 'react';
import { nightOf, weekOf } from '@habit/shared';
import { api, type DataObject, type DataPage as Page } from '../api.ts';

// The tables a person reads most come first; any other table or view a later
// migration adds follows by name.
const FIRST = ['habits', 'checkins', 'weekly_progress'];
const tabOrder = (a: DataObject, b: DataObject) => {
  const ia = FIRST.indexOf(a.name);
  const ib = FIRST.indexOf(b.name);
  if (ia !== ib) return (ia === -1 ? FIRST.length : ia) - (ib === -1 ? FIRST.length : ib);
  return a.name.localeCompare(b.name);
};

function initialTab(): string | null {
  return new URLSearchParams(location.search).get('table');
}

/** The read-only data page at /data: one tab per table and view, 100 rows a page, newest first. */
export function DataPage() {
  const [tables, setTables] = useState<DataObject[] | null>(null);
  const [active, setActive] = useState<string | null>(initialTab);
  const [pageNo, setPageNo] = useState(1);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .dataTables()
      .then((r) => {
        const sorted = [...r.tables].sort(tabOrder);
        setTables(sorted);
        setActive((a) => (a && sorted.some((t) => t.name === a) ? a : (sorted[0]?.name ?? null)));
      })
      .catch((err: Error) => setError(err instanceof TypeError ? 'Cannot reach the habit server. Is Tailscale connected?' : err.message));
  }, []);

  useEffect(() => {
    if (!active) return;
    let stale = false;
    api
      .dataTable(active, pageNo)
      .then((p) => !stale && (setPage(p), setError(null)))
      .catch((err: Error) => !stale && setError(err.message));
    return () => {
      stale = true;
    };
  }, [active, pageNo]);

  const choose = (name: string) => {
    setActive(name);
    setPageNo(1);
    setPage(null);
    history.replaceState(null, '', `/data?table=${encodeURIComponent(name)}`);
  };

  // Rows of tonight's night (or, in a table with only weeks, this week) are shaded.
  const now = new Date();
  const tonight = nightOf(now);
  const thisWeek = weekOf(tonight);
  const shadeBy = page ? (page.columns.includes('day') ? 'day' : page.columns.includes('week') ? 'week' : null) : null;
  const shadeAt = shadeBy ? page!.columns.indexOf(shadeBy) : -1;
  const shadeValue = shadeBy === 'day' ? tonight : thisWeek;
  const first = page ? (page.page - 1) * page.pageSize + 1 : 0;

  return (
    <main className="data-page" data-testid="data-page">
      <header className="data-head">
        <a href="/" className="data-back">
          ‹ Dashboard
        </a>
        <h1>DATA</h1>
        <span className="data-note">Read-only</span>
      </header>
      {error ? <div className="banner">{error}</div> : null}
      {tables ? (
        <nav className="data-tabs" role="tablist" aria-label="Tables and views">
          {tables.map((t) => (
            <button
              key={t.name}
              type="button"
              role="tab"
              aria-selected={t.name === active}
              className={`data-tab${t.name === active ? ' active' : ''}`}
              onClick={() => choose(t.name)}
              data-testid={`tab-${t.name}`}
            >
              {t.name}
              <span className="data-count">{t.rows}</span>
              {t.kind === 'view' ? <span className="data-kind">view</span> : null}
            </button>
          ))}
        </nav>
      ) : null}
      {page && page.name === active ? (
        <section className="card data-card" aria-label={page.name}>
          <p className="data-summary" data-testid="data-summary">
            {page.total === 0 ? 'No rows yet' : `Rows ${first}–${first + page.rows.length - 1} of ${page.total}, newest first`}
          </p>
          <div className="data-scroll">
            <table className="data-table" data-testid="data-table">
              <thead>
                <tr>
                  {page.columns.map((c) => (
                    <th key={c} scope="col">
                      {c.split('_').map((part, k, all) => (
                        <Fragment key={k}>
                          {k < all.length - 1 ? `${part}_` : part}
                          <wbr />
                        </Fragment>
                      ))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row, i) => (
                  <tr key={i} className={shadeAt >= 0 && row[shadeAt] === shadeValue ? 'now' : undefined}>
                    {row.map((v, j) => (
                      <td key={j} className={v === null ? 'null' : typeof v === 'number' ? 'num' : undefined}>
                        {v === null ? 'NULL' : String(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {page.pages > 1 ? (
            <div className="data-pager">
              <button type="button" disabled={page.page <= 1} onClick={() => setPageNo(page.page - 1)}>
                Newer
              </button>
              <span>
                Page {page.page} of {page.pages}
              </span>
              <button type="button" disabled={page.page >= page.pages} onClick={() => setPageNo(page.page + 1)}>
                Older
              </button>
            </div>
          ) : null}
        </section>
      ) : !error ? (
        <p className="data-summary">Loading…</p>
      ) : null}
    </main>
  );
}
