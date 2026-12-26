// Real Stripe signature checks and a real database. Nothing is sent to Stripe.
import Stripe from "stripe";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDatabase, type Database } from "./helpers/database";

let db: Database;
vi.mock("@/lib/supabase", () => ({ getSupabaseServerClient: () => db.client() }));
import { POST } from "@/app/api/webhook/route";

beforeAll(async () => { db = await createDatabase(); });
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

function notice(userId: string, paymentId: string, { status = "paid", secret = "whsec_pretend" } = {}) {
  const payload = JSON.stringify({
    id: "evt_1", object: "event", type: "checkout.session.completed",
    data: { object: { id: paymentId, payment_status: status, amount_total: 1700, currency: "usd", metadata: { userId } } },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
  return POST(new NextRequest("http://localhost/api/webhook", { method: "POST", body: payload, headers: { "stripe-signature": signature } }));
}
const profile = (id: string) => db.one<any>("select * from profiles where id = $1", [id]);

describe("payments", () => {
  it("gives a paying user 30 days of the pack", async () => {
    const user = await db.addUser();
    expect((await notice(user, "cs_a")).status).toBe(200);
    const { plan, pack_expires_at } = await profile(user);
    expect(plan).toBe("pack");
    expect((pack_expires_at - Date.now()) / 86_400_000).toBeCloseTo(30, 0);
    expect(await db.count("payment_history", "user_id = $1 and amount_cents = 1700", [user])).toBe(1);
  });

  it("refuses a notice that Stripe didn't sign", async () => {
    const user = await db.addUser();
    expect((await notice(user, "cs_b", { secret: "whsec_wrong" })).status).toBe(400);
    expect((await profile(user)).plan).toBe("free");
  });

  it("gives nothing until the payment has gone through", async () => {
    const user = await db.addUser();
    await notice(user, "cs_c", { status: "unpaid" });
    expect((await profile(user)).plan).toBe("free");
  });

  it("doesn't refill the pack when Stripe sends the same notice twice", async () => {
    const user = await db.addUser();
    await notice(user, "cs_d");
    const first = await profile(user);
    expect((await notice(user, "cs_d")).status).toBe(200);
    expect((await profile(user)).pack_started_at).toEqual(first.pack_started_at);
  });

  it("starts a fresh pack for a second payment", async () => {
    const user = await db.addUser();
    await notice(user, "cs_e");
    const first = await profile(user);
    await notice(user, "cs_f");
    expect((await profile(user)).pack_started_at.getTime()).toBeGreaterThan(first.pack_started_at.getTime());
  });

  it("keeps an admin an admin", async () => {
    const user = await db.addUser("admin");
    await notice(user, "cs_g");
    expect((await profile(user)).plan).toBe("admin");
  });
});
