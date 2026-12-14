import { apiError, requireApiAdmin } from "@/lib/api";
import { assignSlot, updateSlotBox } from "@/lib/services/signatures";
import { audit } from "@/lib/db";

export const runtime = "nodejs";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = requireApiAdmin(req);
    const { id } = await ctx.params;
    const slotId = Number(id);
    const body = (await req.json().catch(() => ({}))) as {
      signature_id?: number | null;
      x?: number;
      y?: number;
      w?: number;
      h?: number;
    };
    if (body.signature_id !== undefined) {
      assignSlot(slotId, body.signature_id === null ? null : Number(body.signature_id));
    }
    if ([body.x, body.y, body.w, body.h].some((v) => v !== undefined)) {
      updateSlotBox(slotId, {
        x: body.x !== undefined ? Number(body.x) : undefined,
        y: body.y !== undefined ? Number(body.y) : undefined,
        w: body.w !== undefined ? Number(body.w) : undefined,
        h: body.h !== undefined ? Number(body.h) : undefined,
      });
    }
    audit(user, "signature_slot.update", "signature_slot", slotId, body);
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
