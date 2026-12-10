import { Skeleton } from "@/components/ui/primitives";

/** Task queue — a header, three summary cards and a list of rows. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading tasks</span>
      <Skeleton className="mb-2 h-3.5 w-24" />
      <Skeleton className="mb-2 h-8 w-56" />
      <Skeleton className="mb-7 h-4 w-full max-w-xl" />
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-[68px]" />
        ))}
      </div>
      <Skeleton className="mb-5 h-[86px]" />
      <Skeleton className="h-80" />
    </div>
  );
}
