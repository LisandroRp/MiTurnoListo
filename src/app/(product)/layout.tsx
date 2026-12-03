import { RootDocument } from "@/app/_shared/RootDocument";
import { AuthProvider } from "@/features/auth/components/AuthProvider";
import { SchedulingProvider } from "@/features/scheduling/components/SchedulingProvider";
import { getSubscriptionPrices } from "@/lib/subscription-plans";

export { metadata } from "@/app/_shared/RootDocument";

export default function ProductLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootDocument>
      <AuthProvider>
        <SchedulingProvider subscriptionPrices={getSubscriptionPrices()}>{children}</SchedulingProvider>
      </AuthProvider>
    </RootDocument>
  );
}
