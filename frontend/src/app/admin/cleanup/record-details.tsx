import type { CleanupItem } from "@/lib/cleanup";

function related(item: CleanupItem) {
  return [
    item.payments && (item.payments === 1 ? "1 payment entry" : item.payments + " payment entries"),
    item.handover && "Handover record",
    item.messages && (item.messages === 1 ? "1 WhatsApp log" : item.messages + " WhatsApp logs"),
    item.photos && (item.photos === 1 ? "1 uploaded photo" : item.photos + " uploaded photos"),
  ].filter(Boolean).join(" · ");
}

export function RecordDetails({ item }: { item: CleanupItem }) {
  const extra = related(item);
  return (
    <span className="min-w-0 text-sm leading-5 wrap-anywhere">
      <span className="block font-extrabold">{item.title}</span>
      <span className="mt-1 block text-[#52695f]">{item.detail}</span>
      {extra && <span className="mt-1 block font-semibold text-amber-900">{extra}</span>}
    </span>
  );
}
