import { check } from "@/lib/proxy";

export const dynamic = "force-dynamic";

const UPSTREAM = process.env.HSK_RPC_UPSTREAM ?? "https://mainnet.hsk.xyz";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const error = check(body);
  if (error) return Response.json({ error }, { status: 403 });
  try {
    const res = await fetch(UPSTREAM, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "alphaproof-web/1.0" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return Response.json({ error: `upstream returned ${res.status}` }, { status: 502 });
    return new Response(await res.text(), { headers: { "content-type": "application/json" } });
  } catch {
    return Response.json({ error: "upstream unreachable" }, { status: 502 });
  }
}
