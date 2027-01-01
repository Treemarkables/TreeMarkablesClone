/**
 * Job-card diary SMS and email. These are the same send and diary writes
 * POST /api/communications/sms and POST /api/communications/email already use.
 */
import { randomUUID } from "node:crypto";
import type { Response } from "express";
import { getBusinessIdentity } from "./businessIdentity";
import { beginProposalSend, releaseProposalSend } from "./proposalSendClaim";
import { rejectQuoteSendIfLeadSourceMissing } from "./quoteSendLeadSourceGuard";
import { emailService } from "./services/emailService";
import { smsService } from "./services/smsService";
import { storage } from "./storage";

export async function sendDiarySms(body: Record<string, unknown>, res: Response): Promise<void> {
  try {
    const { to, message, jobId, customerId, proposalId } = body;

    if (!to || !message) {
      res.status(400).json({
        success: false,
        message: "Phone number and message are required",
      });
      return;
    }

    console.log("📱 Sending SMS via diary:", { to, message: String(message).substring(0, 50) + "..." });

    if (proposalId) {
      const proposal = await storage.getProposal(String(proposalId));
      const leadSourceBlock = await rejectQuoteSendIfLeadSourceMissing({
        jobId: proposal?.jobId || (typeof jobId === "string" ? jobId : null),
        customerId: proposal?.customerId || (typeof customerId === "string" ? customerId : null),
      });
      if (leadSourceBlock) {
        res.status(leadSourceBlock.status).json(leadSourceBlock.body);
        return;
      }

      const sendClaim = await beginProposalSend(String(proposalId), "sms", String(to));
      if (sendClaim === "duplicate") {
        console.log(`📱 Suppressed duplicate proposal SMS for ${proposalId} → ${to}`);
        res.json({
          success: true,
          deduped: true,
          message: "SMS already sent",
        });
        return;
      }
    }

    let success = false;
    try {
      success = await smsService.sendSMS({ to: String(to), message: String(message) });
    } catch (sendError) {
      if (proposalId) await releaseProposalSend(String(proposalId), "sms", String(to));
      throw sendError;
    }
    if (!success && proposalId) {
      await releaseProposalSend(String(proposalId), "sms", String(to));
    }

    if (success) {
      if (jobId) {
        try {
          const job = await storage.getJob(String(jobId));
          if (job && !job.jobContactPhone && !job.jobContactMobile) {
            await storage.updateJob(String(jobId), { jobContactPhone: String(to) } as unknown as Parameters<typeof storage.updateJob>[1]);
            console.log(`📱 Saved phone ${to} to job ${jobId} contact`);
          }
          if (job?.customerId) {
            const customer = await storage.getCustomer(job.customerId);
            if (customer && !customer.phone && !customer.mobile) {
              await storage.updateCustomer(job.customerId, { phone: String(to) });
              console.log(`📱 Saved phone ${to} to customer ${job.customerId}`);
            }
          }
        } catch (e) {
          console.warn("Failed to save phone from diary SMS:", e);
        }
      }

      let proposalNumber: string | null = null;
      if (proposalId) {
        try {
          const proposal = await storage.getProposal(String(proposalId));
          proposalNumber = proposal?.proposalNumber || null;
        } catch {
          /* non-fatal */
        }
      }

      const diaryEntry = await storage.createJobDiaryEntry({
        jobId: String(jobId),
        entryType: "sms",
        title: proposalNumber ? `Proposal Sent via SMS: ${proposalNumber}` : "SMS Sent",
        description: String(message),
        authorName: "System",
        metadata: { phoneNumber: to, ...(proposalId ? { proposalId, proposalNumber } : {}) },
      });

      if (proposalId) {
        try {
          const sentProposal = await storage.getProposal(String(proposalId));
          const closed = sentProposal && ["accepted", "accepted_pending_deposit", "rejected", "declined"].includes(sentProposal.status);
          if (sentProposal && !closed) {
            await storage.updateProposal(String(proposalId), {
              status: "sent",
              sentDate: sentProposal.sentDate ?? new Date(),
              deliveryMethod: "sms",
            });
            if (sentProposal.jobId) {
              const smsJob = await storage.getJob(sentProposal.jobId);
              const jobUpdate: {
                lastActivityAt: Date;
                quotePresentedDate: Date;
                status?: string;
              } = {
                lastActivityAt: new Date(),
                quotePresentedDate: smsJob?.quotePresentedDate ?? new Date(),
              };
              if (smsJob && smsJob.status === "lead") jobUpdate.status = "quote";
              await storage.updateJob(sentProposal.jobId, jobUpdate as unknown as Parameters<typeof storage.updateJob>[1]);
            }
          }
        } catch (stampError) {
          console.error("Proposal SMS sent, but the sent status was not saved:", stampError);
        }
      }

      res.json({
        success: true,
        message: "SMS sent successfully",
        diaryEntry,
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Failed to send SMS",
    });
  } catch (error) {
    console.error("Error sending SMS:", error);
    res.status(500).json({ success: false, message: "Error sending SMS" });
  }
}

export async function sendDiaryEmail(body: Record<string, unknown>, res: Response): Promise<void> {
  try {
    const { to, subject, message, jobId, tags } = body;

    if (!to || !subject || !message) {
      res.status(400).json({
        success: false,
        message: "Email address, subject, and message are required",
      });
      return;
    }

    console.log("📧 Sending email via diary:", { to, subject, jobId });

    const text = String(message);
    const isReviewRequest = text.toLowerCase().includes("review") && (
      text.includes("facebook.com") ||
      text.includes("google.com/local/writereview") ||
      text.includes("leave us a review") ||
      text.includes("leave a review") ||
      text.includes("leave the team a review")
    );

    const emailIdentity = getBusinessIdentity(await storage.getBusinessSettings());
    const emailResult = await emailService.sendEmail({
      to: String(to),
      fromName: emailIdentity.name || undefined,
      subject: String(subject),
      text,
      html: `<p>${text.replace(/\n/g, "<br>")}</p>`,
      jobNumber: jobId ? String(jobId) : undefined,
    });

    if (emailResult.success) {
      let reviewRequestId: string | undefined;

      if (isReviewRequest && jobId) {
        try {
          const job = await storage.getJob(String(jobId));
          if (job && job.customerId) {
            const customer = await storage.getCustomer(job.customerId);
            const token = randomUUID().replace(/-/g, "");

            const reviewRequest = await storage.createReviewRequest({
              jobId: String(jobId),
              customerId: job.customerId,
              token,
              status: "sent",
              sentAt: new Date(),
              sentBy: "System",
              sentVia: "email",
              customerName: customer?.name || (job as { customerName?: string }).customerName || "Customer",
              customerEmail: String(to),
              customerPhone: customer?.phone || (job as { customerPhone?: string }).customerPhone,
              jobNumber: job.jobNumber,
              jobAddress: job.address,
            });
            reviewRequestId = reviewRequest.id;
            console.log(`📊 Review request tracked for job ${job.jobNumber}:`, reviewRequestId);
          }
        } catch (reviewError) {
          console.error("Error creating review request record:", reviewError);
        }
      }

      const diaryEntry = await storage.createJobDiaryEntry({
        jobId: String(jobId),
        entryType: "email",
        title: `Email: ${subject}`,
        description: `Email sent to ${to}\n\nMessage:\n${text}`,
        authorName: "System",
        tags: Array.isArray(tags) ? tags : undefined,
        metadata: {
          sendgridMessageId: emailResult.messageId,
          isReviewRequest,
          reviewRequestId,
          to,
          subject,
        },
      });

      res.json({
        success: true,
        message: "Email sent successfully",
        diaryEntry,
        reviewRequestTracked: !!reviewRequestId,
      });
      return;
    }

    console.error("📧 Diary email send failed:", emailResult.error || "Unknown error");
    res.status(500).json({
      success: false,
      message: emailResult.error || "Failed to send email",
    });
  } catch (error) {
    console.error("Error sending email:", error);
    res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : "Error sending email",
    });
  }
}

export async function invokeDiarySend(
  send: (body: Record<string, unknown>, res: Response) => Promise<void>,
  body: Record<string, unknown>,
): Promise<{ status: number; body: unknown }> {
  let statusCode = 200;
  let settled = false;
  let resolve!: (value: { status: number; body: unknown }) => void;
  const finished = new Promise<{ status: number; body: unknown }>((resolver) => {
    resolve = resolver;
  });
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      if (!settled) {
        settled = true;
        resolve({ status: statusCode, body: payload });
      }
      return res;
    },
  };
  await send(body, res as unknown as Response);
  if (!settled) {
    return { status: 500, body: { success: false, message: "Message send did not respond" } };
  }
  return finished;
}
