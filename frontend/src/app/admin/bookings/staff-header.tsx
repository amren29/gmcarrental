import { requireStaff } from "@/lib/server/staff";
import { AdminNavigation, type View } from "./admin-navigation";
import "../workspace.css";

export async function StaffHeader({ active }: { active: View }) {
  const user = await requireStaff();
  const role = user.id === "superadmin" ? "Super Admin" : user.role === "admin" ? "Admin" : "Staff";
  return <AdminNavigation active={active} name={user.name} username={user.username} role={role} />;
}
