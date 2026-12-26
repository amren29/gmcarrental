import { env } from "node:process";
import { z } from "zod";

type Kind = "request" | "invoice" | "receipt";
type CloudDocument = {
  kind: Kind;
  reference: string;
  number: string;
  filename: string;
  caption: string;
  pdf: Uint8Array;
};
type Transport = (url: string, init: RequestInit) => Promise<Response>;

export class CloudError extends Error {
  constructor(message: string, public readonly uncertain = false) {
    super(message);
    this.name = "CloudError";
  }
}

function configuration(kind: Kind) {
  if (typeof window !== "undefined") return null;
  const token = env.GM_WHATSAPP_TOKEN?.trim();
  const phoneId = env.GM_WHATSAPP_PHONE_ID?.trim();
  const version = env.GM_WHATSAPP_API_VERSION?.trim() || "v27.0";
  const template = env["GM_WHATSAPP_TEMPLATE_" + kind.toUpperCase()]?.trim();
  const language = env.GM_WHATSAPP_LANGUAGE?.trim() || "en";
  if (!token || !/^[!-~]+$/.test(token) || !phoneId || !/^[1-9]\d{0,31}$/.test(phoneId) ||
      !/^v[1-9]\d{0,2}\.\d{1,2}$/.test(version)) return null;
  // A broken template setting must never fall back to a free-form session message.
  if (template && (!/^[a-z0-9_]{1,512}$/.test(template) || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language))) return null;
  return { token, template, language, base: "https://graph.facebook.com/" + version + "/" + phoneId };
}

export function cloudMode(kind: Kind): "off" | "session" | "template" {
  const config = configuration(kind);
  return !config ? "off" : config.template ? "template" : "session";
}

const uploadResult = z.object({ id: z.string().regex(/^[\w.:-]{1,128}$/) });
const messageResult = z.object({ messages: z.tuple([
  z.object({ id: z.string().regex(/^[\w.:+/=-]{1,512}$/) }),
]) });

function failure(uncertain: boolean) {
  return uncertain
    ? new CloudError("WhatsApp did not confirm the result. Check the chat before sending again.", true)
    : new CloudError("WhatsApp couldn’t accept the document. Check the connection and account settings.");
}

export async function sendCloudDocument(input: CloudDocument, transport: Transport = fetch): Promise<{ messageId: string }> {
  const config = configuration(input.kind);
  if (!config) throw new CloudError("WhatsApp delivery isn’t configured for this document.");
  if (!/^[1-9]\d{7,14}$/.test(input.number) || !/^[\w-]{1,80}$/.test(input.reference) ||
      !/^[\w][\w .-]{0,124}\.pdf$/i.test(input.filename) || !input.pdf.byteLength ||
      (!config.template && (!input.caption.trim() || input.caption.length > 1024 || /https?:\/\//i.test(input.caption)))) {
    throw new CloudError("Check the phone number and document details before sending.");
  }

  const { token, template, base, language } = config;
  async function post(endpoint: "media" | "messages", body: FormData | string): Promise<unknown> {
    const sending = endpoint === "messages";
    let response: Response;
    try {
      response = await transport(base + "/" + endpoint, {
        method: "POST", body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000),
        headers: { Authorization: "Bearer " + token, ...(sending && { "Content-Type": "application/json" }) },
      });
    } catch {
      // A timed-out send may already have reached the customer. Never retry automatically.
      throw failure(sending);
    }
    if (!response.ok) {
      const rejected = response.status >= 400 && response.status < 500 && response.status !== 408;
      throw failure(sending && !rejected);
    }
    try {
      return await response.json();
    } catch {
      throw failure(sending);
    }
  }

  const media = new FormData();
  media.set("messaging_product", "whatsapp");
  media.set("type", "application/pdf");
  media.set("file", new Blob([new Uint8Array(input.pdf)], { type: "application/pdf" }), input.filename);
  const upload = uploadResult.safeParse(await post("media", media));
  if (!upload.success) throw failure(false);

  const document = { id: upload.data.id, filename: input.filename };
  const message = template ? {
    type: "template",
    template: {
      name: template,
      language: { code: language },
      components: [
        { type: "header", parameters: [{ type: "document", document }] },
        { type: "body", parameters: [{ type: "text", text: input.reference }] },
      ],
    },
  } : { type: "document", document: { ...document, caption: input.caption } };
  const sent = messageResult.safeParse(await post("messages", JSON.stringify({
    messaging_product: "whatsapp", recipient_type: "individual", to: input.number, ...message,
  })));
  if (!sent.success) throw failure(true);
  return { messageId: sent.data.messages[0].id };
}
