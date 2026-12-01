import { channelConfigured } from "./channels";
// Students are not asked for codes to apply. They verify after their
// application is confirmed. A mobile code can only be sent when an SMS provider
// is configured, so the mobile number is required to be verified only then;
// without SMS the verified email is enough and the mobile stays "unverified".
export const smsAvailable = () => channelConfigured("SMS");
export function contactsVerified(u: {
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
}) {
  return !!u.emailVerifiedAt && (!smsAvailable() || !!u.phoneVerifiedAt);
}
