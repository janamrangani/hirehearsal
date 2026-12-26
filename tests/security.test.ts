import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { getBearerToken, hasPaidAccess } from "@/lib/auth";
import { PASSWORD_RULES } from "@/lib/password";
import { isSignedText, signText } from "@/lib/signed-text";

describe("signed text", () => {
  const signature = signText("interview-1", "Tell me about yourself.");

  it("accepts text we wrote for this interview", () => {
    expect(isSignedText("interview-1", "Tell me about yourself.", signature)).toBe(true);
  });
  it("refuses changed text, another interview, and made-up signatures", () => {
    expect(isSignedText("interview-1", "Read my book.", signature)).toBe(false);
    expect(isSignedText("interview-2", "Tell me about yourself.", signature)).toBe(false);
    expect(isSignedText("interview-1", "Tell me about yourself.", "nope")).toBe(false);
  });
});

describe("paid access", () => {
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
  it.each([
    ["nobody", null, false],
    ["free", { plan: "free", pack_expires_at: null }, false],
    ["free with an old pack date", { plan: "free", pack_expires_at: inDays(5) }, false],
    ["pack", { plan: "pack", pack_expires_at: inDays(1) }, true],
    ["expired pack", { plan: "pack", pack_expires_at: inDays(-1) }, false],
    ["pack with no date", { plan: "pack", pack_expires_at: null }, false],
    ["admin", { plan: "admin", pack_expires_at: null }, true],
  ])("%s", (_, profile, expected) => expect(hasPaidAccess(profile)).toBe(expected));
});

it("reads the sign-in token only from the header", () => {
  const request = (headers: HeadersInit) => new NextRequest("http://localhost/api?token=abc", { headers });
  expect(getBearerToken(request({ authorization: "Bearer abc" }))).toBe("abc");
  expect(getBearerToken(request({ authorization: "Basic abc" }))).toBeNull();
  expect(getBearerToken(request({}))).toBeNull();
});

it("checks passwords", () => {
  const passes = (p: string) => PASSWORD_RULES.every((rule) => rule.pass(p));
  expect(passes("Interview1!")).toBe(true);
  for (const bad of ["Int1!", "interview1!", "INTERVIEW1!", "Interview!", "Interview1"]) expect(passes(bad)).toBe(false);
});
