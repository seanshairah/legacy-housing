import { db } from "../lib/db";
// Outbound messaging adapters. Every adapter talks to one fixed provider host,
// sends the outbox id as an idempotency key and never follows redirects.
// Providers are the Fund's own accounts: Resend (email), SMSPop (SMS) and the
// WhatsApp Business Cloud API. Nothing is reported as sent unless the provider
// accepted it.
export type Channel = "EMAIL" | "SMS" | "WHATSAPP";
export class ChannelNotConfigured extends Error {
  constructor(channel: Channel) {
    super(
      `${channel === "WHATSAPP" ? "WHATSAPP" : channel}_PROVIDER_NOT_CONFIGURED`,
    );
  }
}
export class QuotaDeferred extends Error {
  constructor(public readonly until: Date) {
    super("EMAIL_QUOTA_DEFERRED");
  }
}
export function channelConfigured(channel: Channel) {
  if (channel === "EMAIL")
    return !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  if (channel === "SMS")
    return !!(process.env.SMSPOP_API_KEY && process.env.SMSPOP_SENDER_ID);
  return !!(
    process.env.WHATSAPP_ACCESS_TOKEN &&
    process.env.WHATSAPP_PHONE_NUMBER_ID &&
    process.env.WHATSAPP_TEMPLATE
  );
}
async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  failure: string,
) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (!response.ok) throw new Error(failure);
}
export async function sendEmail(
  to: string,
  subject: string,
  text: string,
  key: string,
) {
  if (!channelConfigured("EMAIL")) throw new ChannelNotConfigured("EMAIL");
  await post(
    "https://api.resend.com/emails",
    {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Idempotency-Key": key,
    },
    { from: process.env.EMAIL_FROM, to, subject, text },
    "EMAIL_DELIVERY_FAILED",
  );
}
export async function sendSms(phone: string, message: string, key: string) {
  if (!channelConfigured("SMS")) throw new ChannelNotConfigured("SMS");
  await post(
    "https://smspop.co.zw/api/campaigns",
    {
      Authorization: `Bearer ${process.env.SMSPOP_API_KEY}`,
      "Idempotency-Key": key,
    },
    {
      sender_id: process.env.SMSPOP_SENDER_ID,
      recipients: [phone.replace(/^\+/, "")],
      message,
    },
    "SMS_DELIVERY_FAILED",
  );
}
// Business-initiated WhatsApp messages must use a template the Fund has had
// approved by Meta. The template takes one body parameter: the message text.
export async function sendWhatsapp(phone: string, text: string, key: string) {
  if (!channelConfigured("WHATSAPP"))
    throw new ChannelNotConfigured("WHATSAPP");
  const number = process.env.WHATSAPP_PHONE_NUMBER_ID!;
  if (!/^\d{5,20}$/.test(number)) throw new Error("WHATSAPP_NUMBER_ID_INVALID");
  await post(
    `https://graph.facebook.com/v21.0/${number}/messages`,
    {
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
      "Idempotency-Key": key,
    },
    {
      messaging_product: "whatsapp",
      to: phone.replace(/^\+/, ""),
      type: "template",
      biz_opaque_callback_data: key,
      template: {
        name: process.env.WHATSAPP_TEMPLATE,
        language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en" },
        components: [
          {
            type: "body",
            parameters: [{ type: "text", text: text.slice(0, 1000) }],
          },
        ],
      },
    },
    "WHATSAPP_DELIVERY_FAILED",
  );
}
// The package includes 3,000 emails a month and no more than 100 a day. Days and
// months follow Harare time (UTC+2, no daylight saving). A small daily reserve
// is kept for verification and recovery codes so bulk notices cannot lock
// people out of their accounts.
const HARARE_OFFSET_MS = 2 * 3600000;
export const emailLimits = () => ({
  monthly: Number(process.env.EMAIL_MONTHLY_LIMIT || 3000),
  daily: Number(process.env.EMAIL_DAILY_LIMIT || 100),
  identityReserve: Number(process.env.EMAIL_IDENTITY_RESERVE || 10),
});
export function emailWindows(now = new Date()) {
  const local = new Date(now.getTime() + HARARE_OFFSET_MS);
  const dayStart = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) -
      HARARE_OFFSET_MS,
  );
  const monthStart = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - HARARE_OFFSET_MS,
  );
  const nextDay = new Date(dayStart.getTime() + 86400000);
  const nextMonth = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) -
      HARARE_OFFSET_MS,
  );
  return { dayStart, monthStart, nextDay, nextMonth };
}
export async function emailUsage(now = new Date()) {
  const w = emailWindows(now);
  const [today, month] = await Promise.all([
    db.delivery.count({
      where: {
        channel: "EMAIL",
        state: "DELIVERED",
        deliveredAt: { gte: w.dayStart },
      },
    }),
    db.delivery.count({
      where: {
        channel: "EMAIL",
        state: "DELIVERED",
        deliveredAt: { gte: w.monthStart },
      },
    }),
  ]);
  return { today, month, ...emailLimits(), ...w };
}
export async function assertEmailQuota(identity: boolean, now = new Date()) {
  const u = await emailUsage(now);
  const reserve = identity ? 0 : u.identityReserve;
  if (u.month >= u.monthly - reserve) throw new QuotaDeferred(u.nextMonth);
  if (u.today >= u.daily - reserve) throw new QuotaDeferred(u.nextDay);
}
