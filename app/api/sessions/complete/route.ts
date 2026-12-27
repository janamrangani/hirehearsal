// app/api/sessions/complete/route.ts
import { NextRequest, NextResponse } from "next/server";
import { activeSeconds } from "@/lib/duration";
import { getSupabaseServerClient } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  try {
    const { sessionId, accessToken } = await req.json();
    if (!sessionId || !accessToken) {
      return NextResponse.json({ error: "Missing params." }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();

    const { data: { user }, error: authErr } = await supabase.auth.getUser(accessToken);
    if (authErr || !user) {
      return NextResponse.json({ error: "Unauthenticated." }, { status: 401 });
    }

    const completedAt = new Date().toISOString();

    const { data: session } = await supabase
      .from("sessions")
      .select("id")
      .eq("id", sessionId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!session) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }

    const { data: questions } = await supabase.from("questions").select("id").eq("session_id", sessionId);
    const questionIds = (questions ?? []).map((q) => q.id);

    // When the first question, each answer and each score came in
    const [{ data: usage }, { data: answers }, { data: scores }] = await Promise.all([
      supabase.from("interview_usage").select("started_at").eq("session_id", sessionId).maybeSingle(),
      supabase.from("answers").select("created_at").in("question_id", questionIds),
      supabase.from("feedback").select("created_at").eq("session_id", sessionId),
    ]);
    const times = [
      ...(usage ? [usage.started_at] : []),
      ...[...(answers ?? []), ...(scores ?? [])].map((row) => row.created_at),
    ];

    await supabase
      .from("sessions")
      .update({
        status: "completed",
        completed_at: completedAt,
        question_count: questionIds.length,
        duration_seconds: activeSeconds(times),
      })
      .eq("id", sessionId)
      .eq("user_id", user.id);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("sessions/complete error:", err);
    return NextResponse.json({ error: "Failed to complete session." }, { status: 500 });
  }
}
