import { Suspense } from "react";

import { RootDocument } from "@/app/_shared/RootDocument";
import { MetaPixel } from "@/components/composed/MetaPixel";

export { metadata } from "@/app/_shared/RootDocument";

export default function CommercialLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootDocument analytics={<Suspense fallback={null}><MetaPixel /></Suspense>}>
      {children}
    </RootDocument>
  );
}
