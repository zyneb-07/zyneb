import { TableSkeleton } from "@/components/ui/feedback";

/** Compliance calendar — obligations with owners and due dates. */
export default function Loading() {
  return <TableSkeleton rows={10} columns={5} />;
}
