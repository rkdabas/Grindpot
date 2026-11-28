/** The image URL for a user's avatar: their upload (versioned, so it can be cached), else their Google picture, else none. */
export function avatarSrc(u: { id: string; avatar_path: string | null; avatar_url: string | null }): string | null {
  if (u.avatar_path) {
    let h = 0;
    for (const ch of u.avatar_path) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `/api/avatars/${u.id}?v=${h.toString(36)}`;
  }
  return u.avatar_url;
}
