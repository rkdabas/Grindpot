import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/forms";
import { getCurrentUser } from "@/server/auth";
import { markRead } from "@/server/notify";

/** Marks a notification read, then sends the user to wherever it points. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  const row = await markRead(user.id, (await params).id);
  return NextResponse.redirect(new URL(safeNext(row?.link ?? "/notifications"), req.url));
}
