import type { Metadata } from "next";

import { RegistrationMeasurement } from "@/features/auth/components/RegistrationMeasurement";

export const metadata: Metadata = {
  title: "Preparando tu registro",
  robots: { index: false, follow: false }
};

export default function RegistrationMeasurementPage() {
  return <RegistrationMeasurement />;
}
