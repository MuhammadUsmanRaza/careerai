import { Link, useLocation } from "react-router-dom";

/** Page numbers with gaps (…) like Flask-SQLAlchemy's iter_pages(left 2, around current, right 2). */
function pageNumbers(page, pages) {
  const out = [];
  let last = 0;
  for (let n = 1; n <= pages; n++) {
    if (n <= 2 || (n >= page - 2 && n < page + 5) || n > pages - 2) {
      if (last + 1 !== n) out.push(null);
      out.push(n);
      last = n;
    }
  }
  return out;
}

/** Pagination links that keep the current query string and change only ?page=. */
export default function Pagination({ pagination }) {
  const location = useLocation();
  if (!pagination || pagination.pages <= 1) return null;
  const href = (p) => {
    const q = new URLSearchParams(location.search);
    q.set("page", p);
    return `${location.pathname}?${q}`;
  };
  const { page, pages, has_prev: hasPrev, has_next: hasNext } = pagination;
  return (
    <nav className="p-3" aria-label="Pagination">
      <ul className="pagination pagination-sm mb-0 justify-content-center">
        <li className={`page-item ${hasPrev ? "" : "disabled"}`}>
          {hasPrev ? <Link className="page-link" to={href(page - 1)}>‹</Link> : <span className="page-link">‹</span>}
        </li>
        {pageNumbers(page, pages).map((p, i) => (p
          ? <li key={p} className={`page-item ${p === page ? "active" : ""}`}><Link className="page-link" to={href(p)}>{p}</Link></li>
          : <li key={`gap${i}`} className="page-item disabled"><span className="page-link">…</span></li>))}
        <li className={`page-item ${hasNext ? "" : "disabled"}`}>
          {hasNext ? <Link className="page-link" to={href(page + 1)}>›</Link> : <span className="page-link">›</span>}
        </li>
      </ul>
    </nav>
  );
}
