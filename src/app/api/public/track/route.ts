import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { recordVisitorBeacon } from "@/lib/visitor-tracking";

const trackSchema = z.object({
  sessionId: z.string().min(10).max(52),
  eventType: z.enum(["pageview", "dwell", "click"]),
  path: z.string().max(200).optional(),
  referrer: z.string().max(300).optional(),
  utmSource: z.string().max(64).optional(),
  utmMedium: z.string().max(64).optional(),
  utmCampaign: z.string().max(80).optional(),
  deviceType: z.enum(["desktop", "mobile"]).optional(),
  dwellDeltaSec: z.number().min(0).max(600).optional(),
  clickLabel: z.string().max(100).optional(),
  clickTarget: z.string().max(160).optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit({ key: `pub-track:${ip}`, limit: 120, windowMs: 10 * 60_000 });
  if (!rl.allowed) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = trackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const recorded = recordVisitorBeacon({
    ...parsed.data,
    headers: req.headers,
  });

  return NextResponse.json({ ok: recorded });
}
