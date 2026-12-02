import { NextRequest, NextResponse } from "next/server";
import { requireAuthUser } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import {
  deleteChinaPayQrImage,
  getChinaPayPublicConfig,
  readChinaPayQrImage,
  saveChinaPayQrImage,
  type ChinaPayMethod,
} from "@/lib/china-pay";

export const dynamic = "force-dynamic";

function parseMethod(raw: string | null): ChinaPayMethod | null {
  if (raw === "wechat" || raw === "alipay") return raw;
  return null;
}

export async function GET(req: NextRequest) {
  const method = parseMethod(req.nextUrl.searchParams.get("method"));
  if (!method) {
    return NextResponse.json({ error: "method 仅支持 wechat 或 alipay" }, { status: 400 });
  }
  const preview = req.nextUrl.searchParams.get("preview") === "1";
  if (preview) {
    const user = await requireAuthUser(req);
    if (!user || !hasAdminPermission(user, "billing")) {
      return forbiddenAdminPermissionResponse("预览收款码");
    }
  } else {
    const pub = getChinaPayPublicConfig();
    if (!pub.enabled) {
      return new NextResponse("Not Found", { status: 404 });
    }
  }

  const qr = readChinaPayQrImage(method);
  if (!qr) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const download = req.nextUrl.searchParams.get("download") === "1";
  const ext = qr.mime === "image/jpeg" ? "jpg" : qr.mime === "image/webp" ? "webp" : "png";
  const headers: Record<string, string> = {
    "Content-Type": qr.mime,
    "Cache-Control": "private, max-age=120",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
  };
  if (download) {
    headers["Content-Disposition"] = `attachment; filename="workagent-geo-${method}-pay.${ext}"`;
  }

  return new NextResponse(new Uint8Array(qr.buffer), {
    status: 200,
    headers,
  });
}

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user || !hasAdminPermission(user, "billing")) {
    return forbiddenAdminPermissionResponse("上传收款码");
  }

  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  let method: ChinaPayMethod | null = null;
  let buf: Buffer | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) {
      return NextResponse.json({ error: "表单解析失败" }, { status: 400 });
    }
    method = parseMethod(String(form.get("method") || ""));
    const file = form.get("file");
    if (file && typeof file === "object" && "arrayBuffer" in file) {
      const ab = await (file as Blob).arrayBuffer();
      buf = Buffer.from(ab);
    }
  } else {
    const body = (await req.json().catch(() => null)) as {
      method?: string;
      dataUrl?: string;
    } | null;
    method = parseMethod(body?.method || null);
    const dataUrl = String(body?.dataUrl || "");
    const match = dataUrl.match(/^data:image\/(?:png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (match) {
      buf = Buffer.from(match[1], "base64");
    }
  }

  if (!method || !buf) {
    return NextResponse.json(
      { error: "请提供有效的收款通道（wechat / alipay）和 PNG / JPG / WEBP 图片" },
      { status: 400 }
    );
  }

  const saved = saveChinaPayQrImage(method, buf);
  if (!saved.ok) {
    return NextResponse.json({ error: saved.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true, method, mime: saved.mime });
}

export async function DELETE(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user || !hasAdminPermission(user, "billing")) {
    return forbiddenAdminPermissionResponse("删除收款码");
  }
  const method = parseMethod(req.nextUrl.searchParams.get("method"));
  if (!method) {
    return NextResponse.json({ error: "method 仅支持 wechat 或 alipay" }, { status: 400 });
  }
  deleteChinaPayQrImage(method);
  return NextResponse.json({ ok: true, method });
}
