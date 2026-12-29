import { env } from "node:process";
import { z } from "zod";
import { whatsAppNumber } from "../whatsapp";

type Kind = "request" | "invoice" | "receipt";
type CloudKind = Kind | "qr";
type CloudDocument = {
  kind: Kind;
  reference: string;
  number: string;
  filename: string;
  caption: string;
  pdf: Uint8Array;
  image?: Uint8Array;
};
type Transport = (url: string, init: RequestInit) => Promise<Response>;

export class CloudError extends Error {
  constructor(message: string, public readonly uncertain = false) {
    super(message);
    this.name = "CloudError";
  }
}

function configuration(kind: CloudKind | "enquiry") {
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
  if (kind === "qr" && template && ["REQUEST", "INVOICE", "RECEIPT"].some(
    suffix => env["GM_WHATSAPP_TEMPLATE_" + suffix]?.trim() === template,
  )) return null;
  // Automatic alerts have no customer-initiated session or document header.
  if (kind === "enquiry" && (!template || ["REQUEST", "INVOICE", "RECEIPT", "QR"].some(
    suffix => env["GM_WHATSAPP_TEMPLATE_" + suffix]?.trim() === template,
  ))) return null;
  return { token, template, language, base: "https://graph.facebook.com/" + version + "/" + phoneId };
}

export function enquiryCloudReady(): boolean {
  return configuration("enquiry") !== null;
}

export function cloudMode(kind: CloudKind): "off" | "session" | "template" {
  const config = configuration(kind);
  return !config ? "off" : config.template ? "template" : "session";
}

const uploadResult = z.object({ id: z.string().regex(/^[\w.:-]{1,128}$/) });
const messageResult = z.object({ messages: z.tuple([
  z.object({ id: z.string().regex(/^[\w.:+/=-]{1,512}$/) }),
]) });

// This is a server-rendered image. Check its PNG signature and 8-bit RGB/RGBA header
// before handing it to the provider, without re-encoding the payment code.
const pngHeader = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
function validImage(bytes: Uint8Array) {
  return bytes.byteLength >= 33 && bytes.byteLength <= 5_000_000 &&
    pngHeader.every((byte, index) => bytes[index] === byte) &&
    bytes[24] === 8 && (bytes[25] === 2 || bytes[25] === 6);
}

function failure(uncertain: boolean) {
  return uncertain
    ? new CloudError("WhatsApp did not confirm the result. Check the chat before sending again.", true)
    : new CloudError("WhatsApp couldn’t accept the message. Check the connection and account settings.");
}

type Config = NonNullable<ReturnType<typeof configuration>>;

async function post(
  { base, token }: Config, transport: Transport, endpoint: "media" | "messages", body: FormData | string,
): Promise<unknown> {
  const sending = endpoint === "messages";
  let response: Response;
  try {
    response = await transport(base + "/" + endpoint, {
      method: "POST", body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000),
      headers: { Authorization: "Bearer " + token, ...(sending && { "Content-Type": "application/json" }) },
    });
  } catch {
    // A timed-out send may already have reached the recipient. Never retry automatically.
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

async function sendMessage(config: Config, transport: Transport, number: string, message: object) {
  const sent = messageResult.safeParse(await post(config, transport, "messages", JSON.stringify({
    messaging_product: "whatsapp", recipient_type: "individual", to: number, ...message,
  })));
  if (!sent.success) throw failure(true);
  return { messageId: sent.data.messages[0].id };
}

export async function sendEnquiryAlert(
  { number, reference }: { number: string; reference: string },
  transport: Transport = fetch,
): Promise<{ messageId: string }> {
  const config = configuration("enquiry");
  if (!config) throw new CloudError("WhatsApp enquiry alerts aren’t configured.");
  if (typeof number !== "string" || whatsAppNumber(number) !== number ||
      typeof reference !== "string" || !/^EN-[A-F0-9]{12}$/.test(reference)) {
    throw new CloudError("Check the admin WhatsApp number and enquiry reference.");
  }
  return sendMessage(config, transport, number, {
    type: "template",
    template: {
      name: config.template,
      language: { code: config.language },
      components: [{ type: "body", parameters: [{ type: "text", text: reference }] }],
    },
  });
}

export async function sendCloudDocument(input: CloudDocument, transport: Transport = fetch): Promise<{ messageId: string }> {
  const image = input.image !== undefined;
  const bytes = input.image ?? input.pdf;
  const config = configuration(image ? "qr" : input.kind);
  if (!config) throw new CloudError("WhatsApp delivery isn’t configured for this document.");
  const validFile = image
    ? input.kind === "request" && !input.pdf.byteLength && /^[\w][\w .-]{0,124}\.png$/i.test(input.filename) && validImage(bytes)
    : /^[\w][\w .-]{0,124}\.pdf$/i.test(input.filename) && input.pdf.byteLength > 0;
  if (!/^[1-9]\d{7,14}$/.test(input.number) || !/^[\w-]{1,80}$/.test(input.reference) ||
      !validFile ||
      (!config.template && (!input.caption.trim() || input.caption.length > 1024 || /https?:\/\//i.test(input.caption)))) {
    throw new CloudError("Check the phone number and document details before sending.");
  }

  const { template, language } = config;
  const media = new FormData();
  const contentType = image ? "image/png" : "application/pdf";
  media.set("messaging_product", "whatsapp");
  media.set("type", contentType);
  media.set("file", new Blob([new Uint8Array(bytes)], { type: contentType }), input.filename);
  const upload = uploadResult.safeParse(await post(config, transport, "media", media));
  if (!upload.success) throw failure(false);

  const type = image ? "image" : "document";
  const attachment = image ? { id: upload.data.id } : { id: upload.data.id, filename: input.filename };
  const message = template ? {
    type: "template",
    template: {
      name: template,
      language: { code: language },
      components: [
        { type: "header", parameters: [{ type, [type]: attachment }] },
        { type: "body", parameters: [{ type: "text", text: input.reference }] },
      ],
    },
  } : { type, [type]: { ...attachment, caption: input.caption } };
  return sendMessage(config, transport, input.number, message);
}
