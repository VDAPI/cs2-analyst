import { PagerNav } from "./pager-nav";

/** Page `page` (1-based) of `count` items, `size` per page. */
export function pageSlice<T>(items: T[], page: number, size: number): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { items: items.slice((p - 1) * size, p * size), page: p, pages };
}

/** Prev / numbered / next links; `href(n)` builds each page's URL. Renders nothing for one page. */
export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  // First, last, and two around the current page.
  const shown = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  // A server page can't hand `href` itself to the client, only the finished links.
  return (
    <PagerNav
      page={page}
      links={shown.map((n) => ({ page: n, href: href(n) }))}
      prev={page > 1 ? href(page - 1) : undefined}
      next={page < pages ? href(page + 1) : undefined}
    />
  );
}
