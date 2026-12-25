import SemiPagination from "@douyinfe/semi-ui/lib/es/pagination";
import "./Pagination.css";
import { type ReactNode, useState } from "react";

const PAGE_SIZE = 10;

export function Pagination<T>({
  items,
  children,
}: {
  items: readonly T[];
  children: (item: T) => ReactNode;
}) {
  const [selected, setPage] = useState(1);
  const count = Math.ceil(items.length / PAGE_SIZE);
  if (!count) return null;
  const page = Math.min(selected, count);
  return (
    <>
      {items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(children)}
      <PageFooter total={items.length} page={page} onChange={setPage} />
    </>
  );
}

export function PaginationPlaceholder({ missing = false }: { missing?: boolean }) {
  return <PageFooter total={missing ? null : 0} page={1} />;
}

function PageFooter({
  total,
  page,
  onChange,
}: {
  total: number | null;
  page: number;
  onChange?: (page: number) => void;
}) {
  return (
    <footer className="pagination">
      <small>
        共 {total ?? "—"} 项，每页 {PAGE_SIZE} 项
      </small>
      <SemiPagination
        currentPage={page}
        pageSize={PAGE_SIZE}
        total={total ?? 0}
        onPageChange={onChange}
      />
    </footer>
  );
}
