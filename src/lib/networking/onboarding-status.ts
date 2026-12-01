export type OnboardingStep = "professional" | "enable-professional" | "service" | "catalog" | "complete";

export type OnboardingStatus = {
  step: OnboardingStep;
};

export const setupCatalogShareValue = "share-catalog";
