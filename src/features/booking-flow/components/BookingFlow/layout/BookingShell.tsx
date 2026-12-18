import { ReactNode } from "react";

import { cx } from "@/components/ui/utils";
import { PublicBrandFooter } from "@/features/booking-flow/components/PublicBrandFooter";

export function BookingShell({
  children,
  className,
  theme = "coral",
  mode = "public"
}: {
  children: ReactNode;
  className?: string;
  theme?: string;
  mode?: "public" | "preview";
}) {
  const isPublic = mode === "public";

  return (
    <div className={cx(`theme-${theme} text-primary`, isPublic ? "flex min-h-screen flex-col bg-page" : "bg-transparent")}>
      <main className={isPublic ? "flex flex-1 flex-col px-4 py-8 sm:px-6 lg:px-8" : undefined}>
        <div className={cx("mx-auto grid w-full max-w-6xl gap-6", isPublic ? "flex-1" : "min-h-[calc(100vh-4rem)]", className)}>{children}</div>
      </main>
      {isPublic ? <PublicBrandFooter /> : null}
    </div>
  );
}
