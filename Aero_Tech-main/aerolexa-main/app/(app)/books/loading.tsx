import { TableSkeleton } from "@/components/ui/feedback";

/** Client books — a table of books, each opening its own ledger workspace. */
export default function Loading() {
  return <TableSkeleton rows={7} columns={5} />;
}
