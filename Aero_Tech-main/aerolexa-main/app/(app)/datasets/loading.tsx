import { GallerySkeleton } from "@/components/ui/feedback";

/** Datasets — a gallery of uploaded datasets. */
export default function Loading() {
  return <GallerySkeleton items={6} />;
}
