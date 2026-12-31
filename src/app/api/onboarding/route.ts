import { NextRequest, NextResponse } from "next/server";

import { getSupabaseAdminClient } from "@/lib/networking/clients/supabase-admin";
import type { OnboardingStatus } from "@/lib/networking/onboarding-status";

function status(step: OnboardingStatus["step"]) {
  return NextResponse.json({ step } satisfies OnboardingStatus, {
    headers: { "Cache-Control": "private, no-store" }
  });
}

async function handleOnboarding(request: NextRequest, completeSetup: boolean) {
  const businessId = request.nextUrl.searchParams.get("businessId")?.trim();
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return NextResponse.json({ error: "Missing authorization token." }, { status: 401 });
  if (!businessId) return NextResponse.json({ error: "Missing business ID." }, { status: 400 });

  try {
    const supabase = getSupabaseAdminClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return NextResponse.json({ error: "Invalid session." }, { status: 401 });

    const membership = await supabase.from("business_memberships").select("role")
      .eq("business_id", businessId).eq("user_id", user.id).maybeSingle();
    if (membership.error) throw membership.error;
    if (!membership.data || !["owner", "admin"].includes(membership.data.role)) {
      return NextResponse.json({ error: "Insufficient permissions." }, { status: 403 });
    }

    const business = await supabase.from("businesses").select("onboarding_completed_at").eq("id", businessId).single();
    if (business.error) throw business.error;
    if (business.data.onboarding_completed_at) return status("complete");

    const [appointments, professionals, services] = await Promise.all([
      supabase.from("appointments").select("id").eq("business_id", businessId).eq("source", "public").limit(1),
      supabase.from("employees").select("is_public").eq("business_id", businessId)
        .eq("is_active", true).order("is_public", { ascending: false, nullsFirst: false }).limit(1),
      supabase.from("services").select("id").eq("business_id", businessId).eq("is_active", true).limit(1)
    ]);
    if (appointments.error || professionals.error || services.error) {
      throw appointments.error ?? professionals.error ?? services.error;
    }

    const professional = professionals.data?.[0];
    const hasService = Boolean(services.data?.length);
    if (!appointments.data?.length) {
      if (!professional) return completeSetup ? prerequisitesMissing() : status("professional");
      if (!professional.is_public) return completeSetup ? prerequisitesMissing() : status("enable-professional");
      if (!hasService) {
        if (completeSetup) return prerequisitesMissing();
        return status("service");
      }
      if (!completeSetup) return status("catalog");
    }

    const completion = await supabase.from("businesses")
      .update({ onboarding_completed_at: new Date().toISOString() })
      .eq("id", businessId).is("onboarding_completed_at", null);
    if (completion.error) throw completion.error;
    return status("complete");
  } catch {
    return NextResponse.json({ error: "Unable to check onboarding status." }, { status: 500 });
  }
}

function prerequisitesMissing() {
  return NextResponse.json({ error: "Create a professional and a service first." }, { status: 409 });
}

export function GET(request: NextRequest) {
  return handleOnboarding(request, false);
}

export function POST(request: NextRequest) {
  return handleOnboarding(request, true);
}
