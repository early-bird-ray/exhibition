/**
 * Vercel Serverless Function — Anthropic API proxy
 *
 * 브라우저 → /api/anthropic/v1/messages → 이 함수 → https://api.anthropic.com/v1/messages
 *
 * 클라이언트의 x-api-key를 그대로 전달하여 사용자가 본인 키로 호출.
 * CORS 회피용 + anthropic-dangerous-direct-browser-access 헤더 자동 부여.
 */

export const config = {
  runtime: "edge",
};

export default async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(),
    });
  }

  const url = new URL(req.url);
  // rewrite: /api/anthropic/v1/messages → /api/anthropic?path=v1/messages
  const subPath = url.searchParams.get("path") || "";
  url.searchParams.delete("path");
  const qs = url.searchParams.toString();
  const upstreamUrl =
    "https://api.anthropic.com/" + subPath + (qs ? "?" + qs : "");

  // 클라이언트 헤더 복사 + 필수 헤더 보장
  const fwdHeaders = new Headers();
  const allowed = [
    "content-type",
    "x-api-key",
    "anthropic-version",
    "anthropic-beta",
  ];
  for (const name of allowed) {
    const v = req.headers.get(name);
    if (v) fwdHeaders.set(name, v);
  }
  if (!fwdHeaders.get("anthropic-version")) {
    fwdHeaders.set("anthropic-version", "2023-06-01");
  }

  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.text();

  const upstream = await fetch(upstreamUrl, {
    method: req.method,
    headers: fwdHeaders,
    body,
  });

  // 응답 전달 + CORS 헤더
  const respHeaders = new Headers();
  upstream.headers.forEach((v, k) => respHeaders.set(k, v));
  for (const [k, v] of Object.entries(corsHeaders())) {
    respHeaders.set(k, v);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: respHeaders,
  });
}

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, x-api-key, anthropic-version, anthropic-beta",
    "Access-Control-Max-Age": "86400",
  };
}
