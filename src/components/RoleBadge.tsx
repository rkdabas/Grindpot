import type { BetRoles } from "@/domain/roles";
import { Badge } from "./ui";

/** "Inspector" on the inspector, "Owner" on the creator while there's no inspector. */
export function RoleBadge({ bet, userId }: { bet: BetRoles; userId: string }) {
  if (userId === bet.inspector_id) return <Badge tone="accent">🕵️ Inspector</Badge>;
  if (!bet.inspector_id && userId === bet.created_by) return <Badge>Owner</Badge>;
  return null;
}
