export type CleanupKind = "booking" | "block" | "car" | "user";

export type CleanupItem = {
  key: string;
  kind: CleanupKind;
  id: string;
  title: string;
  detail: string;
  vehicle?: string;
  payments?: number;
  handover?: boolean;
  messages?: number;
  sending?: boolean;
  photos?: number;
  links?: number;
};

export type CleanupSnapshot = {
  version: string;
  items: CleanupItem[];
};

// A vehicle has no database foreign key back to its bookings or maintenance
// blocks. Never cascade into these records without explicit selection.
export function selectionIssue(selected: CleanupItem[]) {
  if (selected.some(item => item.sending)) return "sending";
  const links = new Map<string, number>();
  for (const item of selected) {
    if (item.vehicle) links.set(item.vehicle, (links.get(item.vehicle) ?? 0) + 1);
  }
  if (selected.some(item => item.kind === "car" && item.links !== (links.get(item.id) ?? 0))) return "linked";
  return null;
}
