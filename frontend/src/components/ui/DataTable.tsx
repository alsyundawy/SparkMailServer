import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";

export interface DataColumn<T> {
  readonly key: string;
  readonly header: string;
  readonly render: (row: T) => React.ReactNode;
  readonly sortValue?: (row: T) => string | number;
  readonly align?: "left" | "right";
}

interface DataTableProps<T> {
  readonly rows: ReadonlyArray<T>;
  readonly columns: ReadonlyArray<DataColumn<T>>;
  readonly getRowId: (row: T) => string;
  readonly searchFilter?: (row: T, query: string) => boolean;
  readonly pageSize?: number;
  readonly actionsHeader?: React.ReactNode;
  readonly emptyMessage?: string;
}

export function DataTable<T>({
  rows,
  columns,
  getRowId,
  searchFilter,
  pageSize = 10,
  actionsHeader,
  emptyMessage,
}: DataTableProps<T>) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed || !searchFilter) {
      return rows;
    }
    return rows.filter((r) => searchFilter(r, trimmed));
  }, [rows, query, searchFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(
    safePage * pageSize,
    safePage * pageSize + pageSize,
  );

  return (
    <div className="space-y-3">
      {(searchFilter || actionsHeader) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {searchFilter && (
            <div className="relative flex-1 min-w-0 w-full sm:min-w-[200px] sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder={t("common.search")}
                aria-label={t("common.search")}
                className="w-full rounded-lg border border-border-subtle bg-bg-elevated pl-8 pr-3 py-1.5 text-xs text-text-primary placeholder:text-text-muted"
              />
            </div>
          )}
          {actionsHeader}
        </div>
      )}

      <div className="w-full overflow-x-auto rounded-lg border border-border-subtle">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border-subtle bg-bg-elevated text-[11px] font-bold uppercase tracking-wider text-text-secondary">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`px-3 py-2.5 whitespace-nowrap ${col.align === "right" ? "text-right" : "text-left"}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle/70 bg-bg-card">
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-8 text-center text-xs text-text-secondary"
                >
                  {emptyMessage ?? t("common.empty")}
                </td>
              </tr>
            ) : (
              pageRows.map((row) => (
                <tr
                  key={getRowId(row)}
                  className="hover:bg-bg-elevated/60 transition-colors"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3 py-2.5 align-middle ${col.align === "right" ? "text-right" : "text-left"}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-text-secondary">
          <span className="font-mono tabular-nums">
            {safePage + 1} / {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-text-primary disabled:opacity-40"
            >
              {t("common.previous")}
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="rounded border border-border-subtle bg-bg-elevated px-2.5 py-1.5 text-text-primary disabled:opacity-40"
            >
              {t("common.next")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
