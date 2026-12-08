"use client";

import Link from "next/link";
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { StatusBadge } from "@/components/ui";
import type { BookRow } from "@/lib/services/catalog";

const columns: ColumnDef<BookRow>[] = [
  { accessorKey: "title", header: "Title", cell: ({ row }) => <Link className="font-medium text-ink hover:text-primary-ink hover:underline" href={`/admin/books/${row.original.id}`}>{row.original.title}</Link> },
  { accessorKey: "author", header: "Author", cell: ({ getValue }) => String(getValue() ?? "—") },
  { accessorKey: "category", header: "Category", cell: ({ getValue }) => String(getValue() ?? "—") },
  {
    accessorKey: "copies_total",
    header: "Copies",
    cell: ({ row }) => <span className="whitespace-nowrap"><span className={row.original.copies_available === 0 ? "text-red-700" : "text-ink"}>{row.original.copies_available}</span> available / {row.original.copies_total} total</span>,
  },
  { accessorKey: "is_active", header: "Catalogue", cell: ({ getValue }) => getValue() ? <StatusBadge status="active" label="Active" /> : <StatusBadge status="archived" label="Archived" /> },
];

export function BookTable({ data }: { data: BookRow[] }) {
  const [sorting, setSorting] = useState<SortingState>([{ id: "title", desc: false }]);
  // TanStack Table exposes imperative state; React Compiler intentionally skips memoizing this hook.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({ data, columns, state: { sorting }, onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() });
  return <div className="table-wrap">
    <table className="data-table">
      <thead><tr>{table.getHeaderGroups().flatMap((group) => group.headers).map((header) => {
        const sorted = header.column.getIsSorted();
        return <th key={header.id} aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}>
          <button onClick={header.column.getToggleSortingHandler()} className={`inline-flex items-center gap-1 hover:text-ink ${sorted ? "text-ink" : ""}`}>
            {flexRender(header.column.columnDef.header, header.getContext())}
            {sorted === "asc" ? <ArrowUp aria-hidden="true" className="size-3.5" /> : sorted === "desc" ? <ArrowDown aria-hidden="true" className="size-3.5" /> : <ChevronsUpDown aria-hidden="true" className="size-3.5 opacity-40" />}
          </button>
        </th>;
      })}</tr></thead>
      <tbody>{table.getRowModel().rows.map((row) => <tr key={row.id}>{row.getVisibleCells().map((cell) => <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}
