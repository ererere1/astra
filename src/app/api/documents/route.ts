import { apiError, requireApiUser } from "@/lib/api";
import { createTicketAndDocument, listDocuments, type CreateDocumentInput } from "@/lib/services/documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request) {
  try {
    requireApiUser(req);
    const url = new URL(req.url);
    const result = listDocuments({
      q: url.searchParams.get("q") || undefined,
      type: url.searchParams.get("type") || undefined,
      dateFrom: url.searchParams.get("dateFrom") || undefined,
      dateTo: url.searchParams.get("dateTo") || undefined,
      page: Number(url.searchParams.get("page") || "1"),
      pageSize: Number(url.searchParams.get("pageSize") || "20"),
    });
    return Response.json(result);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = requireApiUser(req);
    const body = (await req.json()) as CreateDocumentInput;
    const result = await createTicketAndDocument(body, user);
    return Response.json(result, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
