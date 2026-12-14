import { authServerMetadata, json, preflight } from "@/lib/mcp/http";

export const dynamic = "force-dynamic";
export const GET = (req: Request) => json(authServerMetadata(req));
export const OPTIONS = preflight;
