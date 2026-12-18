import Link from "next/link";

import { BrandMark } from "@/components/composed/BrandMark";

export function PublicBrandFooter() {
  return (
    <footer className="flex shrink-0 justify-end bg-shell px-4 py-1 sm:px-6 lg:px-8">
      <Link href="/" className="inline-flex items-center gap-2 rounded-sm text-xs text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
        <span>Powered by</span>
        <BrandMark variant="full" size="sm" />
      </Link>
    </footer>
  );
}
