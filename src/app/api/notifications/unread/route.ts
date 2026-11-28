import { getCurrentUser } from "@/server/auth";
import { unreadCount } from "@/server/notify";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ count: 0 }, { status: 401 });
  return Response.json({ count: await unreadCount(user.id) }, { headers: { "Cache-Control": "no-store" } });
}
