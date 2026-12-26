import { redirect } from "next/navigation";

// Historical links carried a client-supplied price and no verifiable payment.
export default function LegacyCheckout() {
  redirect("/request-status");
}
