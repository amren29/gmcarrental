import { MessageCircle } from "lucide-react";

export function SendWhatsApp({ reference }: { reference: string }) {
  return (
    <div className="flex max-w-full flex-col items-start gap-1">
      <a href={"/admin/bookings/whatsapp?reference=" + encodeURIComponent(reference)}
        target="_blank" rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#ccdcd4] px-4 font-bold hover:bg-[#eff5f1]">
        <MessageCircle size={17} aria-hidden="true" /> Send via WhatsApp
      </a>
      <p className="text-xs font-medium text-[#52695f]">Review the draft and tap Send in WhatsApp.</p>
    </div>
  );
}
