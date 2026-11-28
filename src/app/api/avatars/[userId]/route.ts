import { getCurrentUser } from "@/server/auth";
import { getUser } from "@/server/repo";
import { readImage } from "@/server/storage";

/** Uploaded avatars, visible to anyone who is signed in. The URL carries a version (?v=) so it can be cached for long. */
export async function GET(_req: Request, { params }: { params: Promise<{ userId: string }> }) {
  if (!(await getCurrentUser())) return new Response("Unauthorized", { status: 401 });
  const u = await getUser((await params).userId);
  if (!u?.avatar_path) return new Response("Not found", { status: 404 });
  try {
    const { data, mime } = await readImage(u.avatar_path);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": mime,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
