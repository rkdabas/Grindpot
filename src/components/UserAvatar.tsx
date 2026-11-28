import { avatarOf } from "@/server/avatars";
import { Avatar } from "./ui";

/** Server component: an Avatar that looks up the user's photo. */
export async function UserAvatar({ id, name, size, ring }: { id: string; name: string; size?: number; ring?: string }) {
  return <Avatar id={id} name={name} size={size} ring={ring} src={await avatarOf(id)} />;
}
