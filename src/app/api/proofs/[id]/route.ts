import { getCurrentUser } from "@/server/auth";
import { getCheckIn, getMembership } from "@/server/repo";
import { readImage } from "@/server/storage";

/** Proof photos are private to the bet's members. With Cloudinary, the image is fetched server-side so its URL never reaches the browser. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const ci = await getCheckIn((await params).id);
  if (!ci?.proof_path || !(await getMembership(ci.bet_id, user.id))) return new Response("Not found", { status: 404 });
  try {
    const { data, mime } = await readImage(ci.proof_path);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": mime,
        // Photos are deleted a few days after the check-in, so don't let browsers keep them long.
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
