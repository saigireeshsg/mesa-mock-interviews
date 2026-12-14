import { json, preflight, resourceMetadata } from "@/lib/mcp/http";

export const dynamic = "force-dynamic";
export const GET = (req: Request) => json(resourceMetadata(req));
export const OPTIONS = preflight;
