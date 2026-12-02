import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v84-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v84.sqlite");
process.env.SESSION_SECRET = "v84-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v84@geopulse.test";

const dbMod = await import("@/lib/db");
const autoMod = await import("@/lib/geo/llm-autodiscover");
const discoverRoute = await import("@/app/api/settings/discover-llm/route");
const settingsRoute = await import("@/app/api/settings/route");
const testLlmRoute = await import("@/app/api/settings/test-llm/route");

describe("v8.4.0 Zero-Friction LLM Auto-Discovery (URL + Key Only)", () => {
  let userApiKey = "";

  beforeEach(() => {
    vi.restoreAllMocks();
    const db = dbMod.getDb();
    db.exec(`DELETE FROM users WHERE email != 'demo@geopulse.ai';`);
    const created = dbMod.createUser({
      email: "byok@company.test",
      password: "ByokUserPassword123!",
      name: "BYOK User",
    });
    userApiKey = created.apiKey;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("normalizes pasted URLs cleanly and enforces SSRF protection", () => {
    expect(autoMod.normalizeLlmBaseUrl("api.deepseek.com")).toBe("https://api.deepseek.com/v1");
    expect(autoMod.normalizeLlmBaseUrl("https://api.openai.com/v1/chat/completions")).toBe(
      "https://api.openai.com/v1"
    );
    expect(autoMod.normalizeLlmBaseUrl("https://dashscope.aliyuncs.com")).toBe(
      "https://dashscope.aliyuncs.com/compatible-mode/v1"
    );
    expect(autoMod.normalizeLlmBaseUrl("https://my-relay.example.com/v1/models")).toBe(
      "https://my-relay.example.com/v1"
    );

    expect(() => autoMod.normalizeLlmBaseUrl("http://127.0.0.1:8080/v1")).toThrow(/SSRF/);
    expect(() => autoMod.normalizeLlmBaseUrl("http://169.254.169.254/latest")).toThrow(/SSRF/);
    expect(() => autoMod.normalizeLlmBaseUrl("http://localhost:3000/v1")).toThrow(/SSRF/);
  });

  it("auto-discovers provider & ranks best chat model from /models via POST /api/settings/discover-llm", async () => {
    const unauth = await discoverRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/settings/discover-llm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ llmBaseUrl: "https://api.openai.com/v1", llmApiKey: "sk-test" }),
      })
    );
    expect(unauth.status).toBe(401);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            { id: "text-embedding-3-small" },
            { id: "whisper-1" },
            { id: "tts-1" },
            { id: "gpt-4o" },
            { id: "gpt-4o-mini" },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const res = await discoverRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/settings/discover-llm", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": userApiKey,
        },
        body: JSON.stringify({
          llmBaseUrl: "https://api.openai.com/v1/chat/completions",
          llmApiKey: "sk-live-mock-key",
        }),
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.provider).toBe("openai");
    expect(data.normalizedBaseUrl).toBe("https://api.openai.com/v1");
    expect(data.recommendedModel).toBe("gpt-4o-mini");
    expect(data.availableModels).toEqual(["gpt-4o-mini", "gpt-4o"]);
  });

  it("saves URL + Key only via PATCH /api/settings and auto-fills provider & recommended model", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "https://my-custom-gateway.example.com/models") {
        return new Response("Not Found", { status: 404 });
      }
      if (url === "https://my-custom-gateway.example.com/v1/models") {
        return new Response(
          JSON.stringify({
            data: [{ id: "bge-large-zh" }, { id: "deepseek-chat" }, { id: "qwen-plus" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("Unexpected", { status: 500 });
    });

    const res = await settingsRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/settings", {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          "x-api-key": userApiKey,
        },
        body: JSON.stringify({
          llmBaseUrl: "https://my-custom-gateway.example.com",
          llmApiKey: "sk-gateway-test-1234",
        }),
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.user.llmProvider).toBe("custom");
    expect(data.user.llmBaseUrl).toBe("https://my-custom-gateway.example.com/v1");
    expect(data.user.llmModel).toBe("deepseek-chat");
    expect(data.user.hasLlmApiKey).toBe(true);
    expect(data.autoDetected?.recommendedModel).toBe("deepseek-chat");
  });

  it("tests connectivity using ONLY URL + Key via POST /api/settings/test-llm", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/models")) {
        return new Response(
          JSON.stringify({ data: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }] }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/chat/completions")) {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "OK" } }] }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const res = await testLlmRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/settings/test-llm", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": userApiKey,
        },
        body: JSON.stringify({
          llmBaseUrl: "api.deepseek.com",
          llmApiKey: "sk-ds-test-9999",
        }),
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.provider).toBe("deepseek");
    expect(data.model).toBe("deepseek-chat");
    expect(data.availableModels).toContain("deepseek-reasoner");
  });
});
