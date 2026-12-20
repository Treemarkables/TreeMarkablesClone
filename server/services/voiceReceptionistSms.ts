/**
 * Twilio SMS for receptionist confirmations and urgent owner alerts.
 * Falls back to the existing SMS service if Twilio cannot send, so a
 * confirmation still leaves the platform when the NZ gateway is configured.
 */
import { getTwilioClient, getTwilioFromPhoneNumber } from "./twilioClient";
import { smsService } from "./smsService";

function normalizeNzPhone(phone: string): string {
  const cleaned = phone.replace(/\D/g, "");
  if (!cleaned) return phone;
  if (cleaned.startsWith("64")) return `+${cleaned}`;
  if (cleaned.startsWith("0")) return `+64${cleaned.substring(1)}`;
  if (phone.startsWith("+")) return phone;
  return phone;
}

export async function sendReceptionistSms(to: string, message: string, businessId?: string): Promise<boolean> {
  const dest = normalizeNzPhone(to.trim());
  if (!dest || dest === "unknown") return false;

  try {
    const client = await getTwilioClient();
    const from = (await getTwilioFromPhoneNumber()) || process.env.TWILIO_PHONE_NUMBER || "";
    if (from) {
      await client.messages.create({ to: dest, from, body: message });
      console.log(`📱 Receptionist Twilio SMS sent to ${dest}`);
      return true;
    }
  } catch (err) {
    console.error("📱 Receptionist Twilio SMS failed, trying fallback gateway:", err);
  }

  try {
    return await smsService.sendSMS({ to: dest, message, businessId, feature: "voice_receptionist" });
  } catch (err) {
    console.error("📱 Receptionist fallback SMS failed:", err);
    return false;
  }
}
