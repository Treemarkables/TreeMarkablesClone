// ============================================================================
// AI Voice Agent — Twilio Media Streams ↔ OpenAI Realtime API bridge.
//
// When a caller presses 1 on the inbound IVR menu (see /api/webhooks/twilio-ivr
// in routes.ts), Twilio opens a bidirectional WebSocket to
// /api/voice-agent/stream carrying the call audio as base64 G.711 μ-law @ 8kHz.
// Each connection gets a VoiceAgentSession that opens a matching OpenAI
// Realtime WebSocket configured for g711_ulaw in AND out, so audio is piped in
// both directions with zero transcoding.
//
// The agent runs a quote-triage conversation (it never gives prices), captures
// structured lead data via the `capture_lead` tool, and on teardown hands the
// transcript + captured fields to processVoiceAgentCall() which creates the
// customer / lead job / diary entry / notification.
//
// Failure design: if the OpenAI socket won't connect or dies mid-call, we close
// the Twilio socket WITHOUT hanging up the call — the TwiML after </Connect>
// then redirects the caller to the normal dial-Jules flow (?mode=dial). On a
// successful conversation we hang up via the Twilio REST API, so that redirect
// never fires.
// ============================================================================
import type http from "http";
import { createHmac, timingSafeEqual } from "crypto";
import WebSocket, { WebSocketServer } from "ws";
import { storage } from "../storage";
import { getBusinessIdentity } from "../businessIdentity";
import { buildBusinessKnowledgeBlock } from "../aiKnowledge";
import { getTradePreset } from "../trades/presets";
import { getTwilioClient } from "./twilioClient";
import { processVoiceAgentCall, type CapturedLead, type TranscriptTurn } from "./voiceAgentLead";
import { bookSiteVisit, checkSiteVisitSlots } from "./voiceReceptionistCalendar";
import { sendReceptionistSms } from "./voiceReceptionistSms";
import type { BusinessSettings } from "@shared/schema";

const STREAM_TOKEN_TTL_MS = 5 * 60 * 1000;

function tokenSecret(): string {
  // The Twilio auth token doubles as the HMAC secret — it's already required
  // for webhook signature validation, so no new env var.
  return process.env.TWILIO_AUTH_TOKEN || process.env.SESSION_SECRET || "";
}

function signStreamToken(callSid: string, expiry: number): string {
  return createHmac("sha256", tokenSecret()).update(`${callSid}.${expiry}`).digest("hex");
}

// Minted into the <Stream url> by the IVR webhook. WS upgrades can't go
// through Twilio signature validation, so the URL carries this instead.
export function mintStreamToken(callSid: string): string {
  const expiry = Date.now() + STREAM_TOKEN_TTL_MS;
  return `${expiry}.${signStreamToken(callSid, expiry)}`;
}

// Full verification needs the CallSid, which Twilio only sends in the stream's
// `start` message — so the upgrade check is structural (expiry not passed) and
// the binding check happens on `start`.
export function verifyStreamTokenStructure(token: string): boolean {
  const [expiryStr, sig] = token.split(".");
  const expiry = Number(expiryStr);
  return Boolean(sig && Number.isFinite(expiry) && expiry > Date.now() && tokenSecret());
}

export function verifyStreamToken(token: string, callSid: string): boolean {
  const [expiryStr, sig] = token.split(".");
  const expiry = Number(expiryStr);
  if (!sig || !Number.isFinite(expiry) || expiry < Date.now() || !tokenSecret()) return false;
  const expected = signStreamToken(callSid, expiry);
  if (sig.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}

// ----------------------------------------------------------------------------
// Agent prompt + tool
// ----------------------------------------------------------------------------

function buildAgentInstructions(settings: BusinessSettings | null, callerPhone: string): string {
  const identity = getBusinessIdentity(settings);
  const preset = getTradePreset(settings?.industry);
  const extra = (settings?.voiceAgentExtraInstructions || "").trim();
  const serviceArea = (settings?.voiceAgentServiceAreaNote || "").trim();
  return [
    `You are the friendly phone receptionist for ${identity.name}, a New Zealand ${identity.discipline} business. Speak naturally and concisely — this is a phone call, so keep each reply to one or two short sentences. Use New Zealand English.`,
    ``,
    `Your job is to take the enquiry, collect the details ${identity.ownerName || "the owner"} needs, and book a site visit when it is safe to do so. Work through these one at a time (don't interrogate — keep it conversational):`,
    `1. The caller's name.`,
    `2. Confirm the best phone number. The caller ID is ${callerPhone || "unknown"}. Confirm it is the best number to reach them on — do not ask them to read out their number unless they say it isn't.`,
    `3. The site address (street, suburb, town).`,
    `4. A clear description of what they need done. Relevant terms for this trade: ${preset.aiVocabulary}.`,
    `5. Access, urgency, and anything else ${identity.ownerName || "the owner"} should know.`,
    ``,
    `Rules:`,
    `- NEVER quote a price, estimate, price range, hourly rate, or guess at cost — not even a rough idea. Always explain that a site visit is needed to price the work properly.`,
    `- Collect the caller's name, phone number (or confirm caller ID), site address, and a clear description of the work.`,
    `- Urgent or hazardous jobs (storm damage, a fallen tree blocking access, work near power lines, or anything that sounds dangerous): do NOT book a normal quote slot. Stay calm, capture every detail, call flag_urgent_job, then capture_lead with urgency emergency or urgent.`,
    `- For normal quote visits, call check_site_visit_slots, offer a few real open times, and only call book_site_visit after the caller confirms a slot, their name, phone, address, and job summary.`,
    `- If check_site_visit_slots or book_site_visit says calendar fallback, capture the caller's preferred days and times with capture_lead and do not invent a booked appointment.`,
    `- Call capture_lead whenever you have new or corrected details, and set conversationComplete to true once everything is covered.`,
    `- Close a booked call by repeating the visit day, time, and address. Close an unbooked call by saying the details have been passed on and someone will be in touch. Thank them for calling.`,
    `- If the caller asks for something you can't help with (existing job queries, invoices, complaints), take a message in the notes and let them know ${identity.ownerName || "the owner"} will follow up.`,
    serviceArea ? `- Service area note from the business: ${serviceArea}` : ``,
    buildBusinessKnowledgeBlock(settings),
    extra ? `\nAdditional instructions from the business owner:\n${extra}` : ``,
  ].join("\n");
}

const CAPTURE_LEAD_TOOL = {
  type: "function" as const,
  name: "capture_lead",
  description:
    "Record the quote-request details gathered so far. Call this whenever you learn new or corrected details, and again with conversationComplete=true when the conversation has covered everything and you are about to say goodbye.",
  parameters: {
    type: "object",
    properties: {
      callerName: { type: "string", description: "The caller's name" },
      address: { type: "string", description: "Service address (street, suburb, town)" },
      jobDescription: { type: "string", description: "What work the caller needs done" },
      treeDetails: { type: "string", description: "Details: number of trees, size, species, etc." },
      access: { type: "string", description: "Site access notes (truck access, tight access, slopes)" },
      urgency: {
        type: "string",
        enum: ["emergency", "urgent", "normal", "flexible"],
        description: "How urgent the work is",
      },
      preferredTiming: { type: "string", description: "Preferred timing for the work or a site visit" },
      notes: { type: "string", description: "Anything else worth passing on" },
      confirmedPhone: { type: "string", description: "Best contact number, if different from caller ID" },
      conversationComplete: {
        type: "boolean",
        description: "true once all questions are covered and you are wrapping up the call",
      },
      bookedSlotStart: { type: "string", description: "ISO start of a confirmed site-visit slot, if booked" },
      urgent: { type: "boolean", description: "true when the job is urgent or hazardous" },
    },
    required: ["conversationComplete"],
  },
};

const CHECK_SLOTS_TOOL = {
  type: "function" as const,
  name: "check_site_visit_slots",
  description:
    "Look up open site-visit times on the business Google Calendar. Use this for normal quote visits after you know roughly what the job is. Do not use it for urgent or hazardous jobs.",
  parameters: {
    type: "object",
    properties: {
      preferredTiming: { type: "string", description: "Any timing preference the caller already mentioned" },
    },
  },
};

const BOOK_SLOT_TOOL = {
  type: "function" as const,
  name: "book_site_visit",
  description:
    "Book a confirmed site visit onto the business Google Calendar. Only call this after the caller has agreed a specific slot and you have their name, phone, site address, and job summary. Never book urgent or hazardous jobs.",
  parameters: {
    type: "object",
    properties: {
      start: { type: "string", description: "ISO start time of the chosen slot from check_site_visit_slots" },
      callerName: { type: "string" },
      callerPhone: { type: "string" },
      address: { type: "string" },
      jobSummary: { type: "string" },
    },
    required: ["start", "callerName", "address", "jobSummary"],
  },
};

const FLAG_URGENT_TOOL = {
  type: "function" as const,
  name: "flag_urgent_job",
  description:
    "Flag an urgent or hazardous job. Captures details and sends an immediate SMS alert to the business owner. Do not book a normal quote slot.",
  parameters: {
    type: "object",
    properties: {
      callerName: { type: "string" },
      callerPhone: { type: "string" },
      address: { type: "string" },
      jobSummary: { type: "string" },
      hazard: { type: "string", description: "Why this is urgent or hazardous" },
    },
    required: ["jobSummary"],
  },
};

const REALTIME_TOOLS = [CAPTURE_LEAD_TOOL, CHECK_SLOTS_TOOL, BOOK_SLOT_TOOL, FLAG_URGENT_TOOL];

// ----------------------------------------------------------------------------
// Per-call session
// ----------------------------------------------------------------------------

// The GA `gpt-realtime` protocol renamed several session/event fields vs the
// `gpt-4o-realtime-preview` family. We pick the wire format from the model name
// and accept both event spellings on the way back.
function isLegacyRealtimeModel(model: string): boolean {
  return model.includes("4o") || model.includes("preview");
}

class VoiceAgentSession {
  private twilioWs: WebSocket;
  private openaiWs: WebSocket | null = null;
  private token: string;
  private streamSid = "";
  private callSid = "";
  private callerPhone = "";
  private settings: BusinessSettings | null = null;
  private businessId = "";
  private transcript: TranscriptTurn[] = [];
  private capturedLead: CapturedLead | null = null;
  private urgentAlertSent = false;
  private startedAt = 0;
  private finished = false;
  private hangUpOnFinish = false;
  private wrapUpAfterResponse = false;
  private responseActive = false;
  private maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
  private startTimeout: ReturnType<typeof setTimeout> | null = null;
  private model = process.env.VOICE_AGENT_MODEL || "gpt-realtime";

  constructor(twilioWs: WebSocket, token: string) {
    this.twilioWs = twilioWs;
    this.token = token;
    // Twilio sends `start` immediately after connecting; a socket that never
    // does is not Twilio.
    this.startTimeout = setTimeout(() => {
      if (!this.callSid) this.finish("no start message");
    }, 10_000);
    twilioWs.on("message", (raw) => this.onTwilioMessage(raw));
    twilioWs.on("close", () => this.finish("twilio socket closed"));
    twilioWs.on("error", (err) => {
      console.error("🎙️ Voice agent: Twilio socket error:", err);
      this.finish("twilio socket error");
    });
  }

  private onTwilioMessage(raw: WebSocket.RawData) {
    let msg: any;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    switch (msg.event) {
      case "start": {
        if (this.startTimeout) clearTimeout(this.startTimeout);
        this.streamSid = String(msg.start?.streamSid || "");
        this.callSid = String(msg.start?.callSid || "");
        this.callerPhone = String(msg.start?.customParameters?.callerPhone || "");
        this.businessId = String(msg.start?.customParameters?.businessId || "");
        if (!verifyStreamToken(this.token, this.callSid)) {
          console.error(`🎙️ Voice agent: stream token mismatch for call ${this.callSid}`);
          this.twilioWs.close();
          return;
        }
        this.startedAt = Date.now();
        console.log(`🎙️ Voice agent: stream started for call ${this.callSid} from ${this.callerPhone || "unknown"}`);
        void this.startOpenAi();
        break;
      }
      case "media": {
        if (this.openaiWs?.readyState === WebSocket.OPEN && msg.media?.payload) {
          // Twilio media payload is already base64 μ-law — forward untouched.
          this.openaiWs.send(JSON.stringify({ type: "input_audio_buffer.append", audio: msg.media.payload }));
        }
        break;
      }
      case "stop": {
        this.finish("caller hung up / stream stopped");
        break;
      }
      default:
        break;
    }
  }

  private async startOpenAi() {
    try {
      this.settings = this.businessId
        ? (await storage.getBusinessSettingsForBusiness(this.businessId)) ?? (await storage.getBusinessSettings())
        : await storage.getBusinessSettings();
    } catch (err) {
      console.error("🎙️ Voice agent: settings load failed, using defaults:", err);
    }

    const maxMinutes = Math.min(Math.max(this.settings?.voiceAgentMaxMinutes || 10, 2), 30);
    this.maxDurationTimer = setTimeout(() => this.onMaxDuration(), maxMinutes * 60_000);

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      console.error("🎙️ Voice agent: OPENAI_API_KEY missing — falling back to dial flow");
      this.twilioWs.close();
      return;
    }

    const ws = new WebSocket(`wss://api.openai.com/v1/realtime?model=${encodeURIComponent(this.model)}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        // The beta header is required by the preview models but actively
        // rejected by GA (`beta_api_shape_disabled`) — send it only for legacy.
        ...(isLegacyRealtimeModel(this.model) ? { "OpenAI-Beta": "realtime=v1" } : {}),
      },
    });
    this.openaiWs = ws;

    ws.on("open", () => {
      ws.send(JSON.stringify(this.buildSessionUpdate()));
      // Agent speaks first — greet, then start the triage questions.
      ws.send(
        JSON.stringify({
          type: "response.create",
          response: { instructions: "Greet the caller warmly and ask for their name to get started." },
        }),
      );
    });
    ws.on("message", (raw) => this.onOpenAiMessage(raw));
    ws.on("close", () => {
      // OpenAI dropped while the call is still live → close the Twilio socket
      // WITHOUT hanging up, so the TwiML fallback dials Jules.
      this.finish("openai socket closed");
    });
    ws.on("error", (err) => {
      console.error("🎙️ Voice agent: OpenAI socket error:", err);
      this.finish("openai socket error");
    });
  }

  private buildSessionUpdate(): object {
    const instructions = buildAgentInstructions(this.settings, this.callerPhone);
    const voice = this.settings?.voiceAgentVoice || "marin";
    if (isLegacyRealtimeModel(this.model)) {
      return {
        type: "session.update",
        session: {
          modalities: ["text", "audio"],
          input_audio_format: "g711_ulaw",
          output_audio_format: "g711_ulaw",
          voice,
          instructions,
          input_audio_transcription: { model: "whisper-1" },
          turn_detection: { type: "server_vad" },
          tools: REALTIME_TOOLS,
          tool_choice: "auto",
        },
      };
    }
    return {
      type: "session.update",
      session: {
        type: "realtime",
        output_modalities: ["audio"],
        audio: {
          input: {
            format: { type: "audio/pcmu" },
            turn_detection: { type: "server_vad" },
            transcription: { model: "gpt-4o-mini-transcribe" },
          },
          output: {
            format: { type: "audio/pcmu" },
            voice,
          },
        },
        instructions,
        tools: REALTIME_TOOLS,
        tool_choice: "auto",
      },
    };
  }

  private onOpenAiMessage(raw: WebSocket.RawData) {
    let event: any;
    try {
      event = JSON.parse(raw.toString());
    } catch {
      return;
    }
    switch (event.type) {
      // Audio out — GA and legacy spellings.
      case "response.output_audio.delta":
      case "response.audio.delta": {
        if (this.twilioWs.readyState === WebSocket.OPEN && this.streamSid && event.delta) {
          this.twilioWs.send(
            JSON.stringify({ event: "media", streamSid: this.streamSid, media: { payload: event.delta } }),
          );
        }
        break;
      }
      // Barge-in: caller started talking — drop whatever the agent was saying.
      case "input_audio_buffer.speech_started": {
        if (this.twilioWs.readyState === WebSocket.OPEN && this.streamSid) {
          this.twilioWs.send(JSON.stringify({ event: "clear", streamSid: this.streamSid }));
        }
        if (this.responseActive && this.openaiWs?.readyState === WebSocket.OPEN) {
          this.openaiWs.send(JSON.stringify({ type: "response.cancel" }));
        }
        break;
      }
      case "response.created": {
        this.responseActive = true;
        break;
      }
      case "response.done": {
        this.responseActive = false;
        if (this.wrapUpAfterResponse) {
          // The goodbye has been spoken — give the tail audio a moment to play
          // out of Twilio's buffer, then end the call for real.
          setTimeout(() => {
            this.hangUpOnFinish = true;
            this.finish("conversation complete");
          }, 3_000);
        }
        break;
      }
      // Caller-side transcript — same event name in GA and legacy.
      case "conversation.item.input_audio_transcription.completed": {
        const text = String(event.transcript || "").trim();
        if (text) this.transcript.push({ role: "caller", text });
        break;
      }
      // Agent-side transcript — GA and legacy spellings.
      case "response.output_audio_transcript.done":
      case "response.audio_transcript.done": {
        const text = String(event.transcript || "").trim();
        if (text) this.transcript.push({ role: "agent", text });
        break;
      }
      case "response.function_call_arguments.done": {
        void this.onFunctionCall(event);
        break;
      }
      case "error": {
        // Non-fatal protocol errors (e.g. cancel with no active response) are
        // logged and ignored; the socket close handler covers fatal ones.
        console.error("🎙️ Voice agent: OpenAI event error:", JSON.stringify(event.error || event));
        break;
      }
      default:
        break;
    }
  }

  private replyToTool(callId: string, output: unknown) {
    if (this.openaiWs?.readyState !== WebSocket.OPEN) return;
    this.openaiWs.send(
      JSON.stringify({
        type: "conversation.item.create",
        item: {
          type: "function_call_output",
          call_id: callId,
          output: JSON.stringify(output),
        },
      }),
    );
    this.openaiWs.send(JSON.stringify({ type: "response.create" }));
  }

  private async onFunctionCall(event: { name?: string; arguments?: string; call_id?: string }) {
    const name = String(event.name || "capture_lead");
    if (name === "check_site_visit_slots") {
      const result = await checkSiteVisitSlots(this.settings);
      this.replyToTool(String(event.call_id || ""), result);
      return;
    }
    if (name === "book_site_visit") {
      await this.onBookSiteVisit(event);
      return;
    }
    if (name === "flag_urgent_job") {
      await this.onFlagUrgent(event);
      return;
    }
    this.onCaptureLead(event);
  }

  private async onBookSiteVisit(event: { arguments?: string; call_id?: string }) {
    let args: Record<string, string> = {};
    try {
      args = JSON.parse(event.arguments || "{}");
    } catch {
      args = {};
    }
    if (this.capturedLead?.urgent || this.capturedLead?.urgency === "emergency" || this.capturedLead?.urgency === "urgent") {
      this.replyToTool(String(event.call_id || ""), {
        booked: false,
        instruction: "This job is urgent or hazardous. Do not book a normal quote slot. Capture the details and wrap up.",
      });
      return;
    }
    const result = await bookSiteVisit({
      settings: this.settings,
      startIso: String(args.start || ""),
      callerName: String(args.callerName || this.capturedLead?.callerName || ""),
      callerPhone: String(args.callerPhone || this.capturedLead?.confirmedPhone || this.callerPhone),
      address: String(args.address || this.capturedLead?.address || ""),
      jobSummary: String(args.jobSummary || this.capturedLead?.jobDescription || ""),
    });
    if (result.booked && result.start) {
      this.capturedLead = {
        ...(this.capturedLead || {}),
        callerName: args.callerName || this.capturedLead?.callerName,
        address: args.address || this.capturedLead?.address,
        jobDescription: args.jobSummary || this.capturedLead?.jobDescription,
        confirmedPhone: args.callerPhone || this.capturedLead?.confirmedPhone,
        bookedSlotStart: result.start,
        bookedSlotEnd: result.end,
        calendarEventId: result.eventId || undefined,
      };
    }
    this.replyToTool(String(event.call_id || ""), result);
  }

  private async onFlagUrgent(event: { arguments?: string; call_id?: string }) {
    let args: Record<string, string> = {};
    try {
      args = JSON.parse(event.arguments || "{}");
    } catch {
      args = {};
    }
    this.capturedLead = {
      ...(this.capturedLead || {}),
      callerName: args.callerName || this.capturedLead?.callerName,
      confirmedPhone: args.callerPhone || this.capturedLead?.confirmedPhone,
      address: args.address || this.capturedLead?.address,
      jobDescription: args.jobSummary || this.capturedLead?.jobDescription,
      notes: args.hazard || this.capturedLead?.notes,
      urgency: "emergency",
      urgent: true,
    };
    if (!this.urgentAlertSent) {
      this.urgentAlertSent = true;
      const identity = getBusinessIdentity(this.settings);
      const alertPhone =
        (this.settings?.voiceAgentUrgentAlertPhone || "").trim() ||
        (this.settings?.businessPhone || "").trim() ||
        identity.phone;
      const caller = args.callerPhone || this.callerPhone || "unknown";
      const body = [
        `Urgent call for ${identity.name || "your business"}:`,
        args.callerName || "Caller",
        caller,
        args.address || "address not given",
        args.jobSummary || "urgent job",
        args.hazard || "",
      ]
        .filter(Boolean)
        .join(" — ");
      if (alertPhone) {
        void sendReceptionistSms(alertPhone, body, this.settings?.businessId ?? undefined);
      }
    }
    this.replyToTool(String(event.call_id || ""), {
      status: "flagged",
      next: "Stay calm, confirm the details, and tell the caller the owner has been alerted. Do not book a normal quote slot.",
    });
  }

  private onCaptureLead(event: { arguments?: string; call_id?: string }) {
    let args: CapturedLead = { conversationComplete: false };
    try {
      args = JSON.parse(event.arguments || "{}") as CapturedLead;
    } catch {
      // Malformed arguments — keep whatever we captured previously.
    }
    this.capturedLead = { ...(this.capturedLead || {}), ...args };
    const complete = args.conversationComplete === true;
    console.log(`🎙️ Voice agent: capture_lead (complete=${complete}) for call ${this.callSid}`);
    this.replyToTool(String(event.call_id || ""), {
      status: "saved",
      next: complete
        ? "Say a brief goodbye now — the details are saved."
        : "Details saved. Continue the conversation.",
    });
    if (complete) this.wrapUpAfterResponse = true;
  }

  private onMaxDuration() {
    console.log(`🎙️ Voice agent: max duration reached for call ${this.callSid}`);
    if (this.openaiWs?.readyState === WebSocket.OPEN) {
      this.wrapUpAfterResponse = true;
      this.openaiWs.send(
        JSON.stringify({
          type: "response.create",
          response: {
            instructions:
              "Time is up — apologise briefly, say the details so far have been passed on and a quote will follow shortly, and say goodbye.",
          },
        }),
      );
      // Belt and braces if the wrap-up response never completes.
      setTimeout(() => {
        this.hangUpOnFinish = true;
        this.finish("max duration hard stop");
      }, 20_000);
    } else {
      this.finish("max duration reached");
    }
  }

  // Single-fire teardown. Closes both sockets, optionally hangs up the call
  // via REST (success path only), and hands off to the post-call pipeline.
  private finish(reason: string) {
    if (this.finished) return;
    this.finished = true;
    if (this.maxDurationTimer) clearTimeout(this.maxDurationTimer);
    if (this.startTimeout) clearTimeout(this.startTimeout);
    console.log(`🎙️ Voice agent: session ended (${reason}) for call ${this.callSid || "unknown"}`);

    try {
      if (this.openaiWs && this.openaiWs.readyState <= WebSocket.OPEN) this.openaiWs.close();
    } catch { /* already closing */ }
    try {
      if (this.twilioWs.readyState <= WebSocket.OPEN) this.twilioWs.close();
    } catch { /* already closing */ }

    if (this.hangUpOnFinish && this.callSid) {
      getTwilioClient()
        .then((client) => client.calls(this.callSid).update({ status: "completed" }))
        .catch((err) => console.error("🎙️ Voice agent: REST hangup failed:", err));
    }

    // Anything captured — even a partial conversation — becomes a lead.
    if (this.callSid && (this.transcript.length > 0 || this.capturedLead)) {
      const durationSec = this.startedAt ? Math.round((Date.now() - this.startedAt) / 1000) : 0;
      processVoiceAgentCall({
        callSid: this.callSid,
        callerPhone: this.capturedLead?.confirmedPhone || this.callerPhone,
        transcriptTurns: this.transcript,
        capturedLead: this.capturedLead,
        durationSec,
        businessId: this.businessId || this.settings?.businessId || undefined,
      }).catch((err) => console.error("🎙️ Voice agent: post-call pipeline failed:", err));
    }
  }
}

// ----------------------------------------------------------------------------
// WSS attachment
// ----------------------------------------------------------------------------

export function attachVoiceAgentWss(server: http.Server): void {
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    // Only claim our path. Returning (not destroying) on a non-match is what
    // keeps Vite's HMR WebSocket alive in dev — both listeners coexist.
    const url = req.url || "";
    if (!url.startsWith("/api/voice-agent/stream")) return;
    const token = new URL(url, "http://localhost").searchParams.get("token") || "";
    if (!verifyStreamTokenStructure(token)) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      new VoiceAgentSession(ws, token);
    });
  });
  console.log("🎙️ Voice agent WebSocket endpoint attached at /api/voice-agent/stream");
}
