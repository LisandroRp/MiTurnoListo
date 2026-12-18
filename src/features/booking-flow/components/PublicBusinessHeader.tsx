import { ComponentProps } from "react";

import { PublicBusinessDetails } from "@/features/booking-flow/components/PublicBusinessDetails";

export function PublicBusinessHeader(props: ComponentProps<typeof PublicBusinessDetails>) {
  return (
    <header className="grid justify-items-center gap-4 text-center">
      <PublicBusinessDetails {...props} />
    </header>
  );
}
