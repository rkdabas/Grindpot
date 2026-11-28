import { cache } from "react";
import { avatarSrc } from "@/lib/avatar";
import { all } from "./db";

/** Avatar URLs for everyone who has one, loaded once per request. */
export const avatarMap = cache(async () => {
  const rows = await all<{ id: string; avatar_path: string | null; avatar_url: string | null }>(
    "SELECT id, avatar_path, avatar_url FROM users WHERE avatar_path IS NOT NULL OR avatar_url IS NOT NULL",
  );
  return new Map(rows.map((r) => [r.id, avatarSrc(r)]));
});

export const avatarOf = async (userId: string) => (await avatarMap()).get(userId) ?? null;
