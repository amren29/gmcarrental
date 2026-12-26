import { redirect } from "next/navigation";

export default function LegacyConfirmation() {
  redirect("/request-status");
}
