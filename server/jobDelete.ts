import { eq, inArray, or } from "drizzle-orm";
import * as schema from "@shared/schema";
import { db } from "./db";

/**
 * Hard-delete a job and every row that FK-references it.
 *
 * Production FKs are ON DELETE NO ACTION unless a later boot migration added
 * CASCADE, so children must be removed (or unlinked) in dependency order.
 * Single-job and bulk-delete both call this through storage.deleteJob().
 */
export async function deleteJobRecords(id: string): Promise<boolean> {
  // Payments must go first: they reference the job AND its proposals/invoices,
  // so deleting proposals/invoices below would violate payments FKs.
  await db.delete(schema.payments).where(or(
    eq(schema.payments.jobId, id),
    inArray(schema.payments.proposalId,
      db.select({ id: schema.proposals.id }).from(schema.proposals).where(eq(schema.proposals.jobId, id))),
    inArray(schema.payments.invoiceId,
      db.select({ id: schema.invoices.id }).from(schema.invoices).where(eq(schema.invoices.jobId, id))),
  ));

  // Conversations point at the quote they converted into — null the pointer
  // (conversations are customer history, not job children)
  await db.update(schema.conversations)
    .set({ convertedToQuoteId: null })
    .where(inArray(schema.conversations.convertedToQuoteId,
      db.select({ id: schema.quotes.id }).from(schema.quotes).where(eq(schema.quotes.jobId, id))));
  await db.update(schema.tasks)
    .set({ linkedJobId: null })
    .where(eq(schema.tasks.linkedJobId, id));

  const jobDiaryIds = db
    .select({ id: schema.jobDiaryEntries.id })
    .from(schema.jobDiaryEntries)
    .where(eq(schema.jobDiaryEntries.jobId, id));
  const jobProposalIds = db
    .select({ id: schema.proposals.id })
    .from(schema.proposals)
    .where(eq(schema.proposals.jobId, id));
  const jobProposalSectionIds = db
    .select({ id: schema.proposalSections.id })
    .from(schema.proposalSections)
    .where(inArray(schema.proposalSections.proposalId, jobProposalIds));

  // photos, videos, and call_records FK job_diary_entries with NO ACTION.
  // photos and videos also FK proposal_sections with NO ACTION, and deleting a
  // proposal cascades those sections. Clear these children before diary rows
  // and proposals.
  await db.delete(schema.photos).where(or(
    eq(schema.photos.jobId, id),
    inArray(schema.photos.jobDiaryEntryId, jobDiaryIds),
  ));
  await db.delete(schema.videos).where(or(
    eq(schema.videos.jobId, id),
    inArray(schema.videos.jobDiaryEntryId, jobDiaryIds),
  ));
  await db.delete(schema.callRecords).where(or(
    eq(schema.callRecords.jobId, id),
    inArray(schema.callRecords.jobDiaryEntryId, jobDiaryIds),
  ));
  await db.update(schema.photos)
    .set({ proposalSectionId: null })
    .where(inArray(schema.photos.proposalSectionId, jobProposalSectionIds));
  await db.update(schema.videos)
    .set({ proposalSectionId: null })
    .where(inArray(schema.videos.proposalSectionId, jobProposalSectionIds));

  await db.delete(schema.jobDiaryEntries).where(eq(schema.jobDiaryEntries.jobId, id));
  await db.delete(schema.proposals).where(eq(schema.proposals.jobId, id));
  await db.delete(schema.jobStaffAssignments).where(eq(schema.jobStaffAssignments.jobId, id));
  await db.delete(schema.communications).where(eq(schema.communications.jobId, id));
  await db.delete(schema.activities).where(eq(schema.activities.jobId, id));
  await db.delete(schema.dailyJobNotes).where(eq(schema.dailyJobNotes.jobId, id));
  await db.delete(schema.equipmentCheckouts).where(eq(schema.equipmentCheckouts.jobId, id));
  await db.delete(schema.generatedDocuments).where(eq(schema.generatedDocuments.jobId, id));
  await db.delete(schema.inventoryTransactions).where(eq(schema.inventoryTransactions.jobId, id));
  await db.delete(schema.invoices).where(eq(schema.invoices.jobId, id));

  const jobJhaIds = db
    .select({ id: schema.jhaAssessments.id })
    .from(schema.jhaAssessments)
    .where(eq(schema.jhaAssessments.jobId, id));
  const jobJhaStepIds = db
    .select({ id: schema.jhaSteps.id })
    .from(schema.jhaSteps)
    .where(inArray(schema.jhaSteps.assessmentId, jobJhaIds));
  await db.delete(schema.jhaStepControls).where(inArray(schema.jhaStepControls.stepId, jobJhaStepIds));
  await db.delete(schema.jhaSteps).where(inArray(schema.jhaSteps.assessmentId, jobJhaIds));
  await db.delete(schema.jhaSignatures).where(inArray(schema.jhaSignatures.assessmentId, jobJhaIds));
  await db.delete(schema.jhaAssessments).where(eq(schema.jhaAssessments.jobId, id));

  // jobs.quote_id FKs quotes, so the pointer must be cleared before the quote row.
  await db.update(schema.jobs)
    .set({ quoteId: null })
    .where(eq(schema.jobs.id, id));
  await db.delete(schema.quotes).where(eq(schema.quotes.jobId, id));

  // review_submissions.request_id FKs review_requests with NO ACTION.
  await db.delete(schema.reviewSubmissions).where(eq(schema.reviewSubmissions.jobId, id));
  await db.delete(schema.reviewRequests).where(eq(schema.reviewRequests.jobId, id));
  await db.delete(schema.reviews).where(eq(schema.reviews.jobId, id));
  await db.delete(schema.riskAssessments).where(eq(schema.riskAssessments.jobId, id));
  await db.delete(schema.safetyIncidents).where(eq(schema.safetyIncidents.jobId, id));
  await db.delete(schema.treeMarkers).where(eq(schema.treeMarkers.jobId, id));
  await db.delete(schema.pendingOutboundMessages).where(eq(schema.pendingOutboundMessages.jobId, id));
  const jobNearMissIds = db.select({ id: schema.nearMissReports.id })
    .from(schema.nearMissReports).where(eq(schema.nearMissReports.jobId, id));
  await db.delete(schema.nearMissAttachments).where(inArray(schema.nearMissAttachments.reportId, jobNearMissIds));
  await db.delete(schema.nearMissWitnesses).where(inArray(schema.nearMissWitnesses.reportId, jobNearMissIds));
  await db.delete(schema.nearMissActions).where(inArray(schema.nearMissActions.reportId, jobNearMissIds));
  await db.delete(schema.nearMissReports).where(eq(schema.nearMissReports.jobId, id));
  await db.delete(schema.toolboxTalkAttendees).where(inArray(schema.toolboxTalkAttendees.talkId,
    db.select({ id: schema.toolboxTalks.id }).from(schema.toolboxTalks).where(eq(schema.toolboxTalks.jobId, id))));
  await db.delete(schema.toolboxTalks).where(eq(schema.toolboxTalks.jobId, id));
  await db.delete(schema.prestartChecklists).where(eq(schema.prestartChecklists.jobId, id));
  const jobSwmsIds = db.select({ id: schema.swmsDocuments.id })
    .from(schema.swmsDocuments).where(eq(schema.swmsDocuments.jobId, id));
  await db.delete(schema.swmsSteps).where(inArray(schema.swmsSteps.swmsId, jobSwmsIds));
  await db.delete(schema.swmsSignatures).where(inArray(schema.swmsSignatures.swmsId, jobSwmsIds));
  await db.delete(schema.swmsDocuments).where(eq(schema.swmsDocuments.jobId, id));
  await db.delete(schema.notifiableEvents).where(eq(schema.notifiableEvents.jobId, id));
  // Belt-and-braces for tables whose schema declares onDelete: cascade —
  // prod FKs are applied via manual SQL and may lack the cascade clause
  await db.delete(schema.invoiceJobAllocations).where(eq(schema.invoiceJobAllocations.jobId, id));
  await db.delete(schema.supplierInvoices).where(eq(schema.supplierInvoices.jobId, id));
  await db.delete(schema.jobSiteMaps).where(eq(schema.jobSiteMaps.jobId, id));
  await db.delete(schema.jobTimelineLinks).where(eq(schema.jobTimelineLinks.jobId, id));
  await db.delete(schema.activeTimers).where(eq(schema.activeTimers.jobId, id));
  await db.delete(schema.jobChecklistCompletions).where(eq(schema.jobChecklistCompletions.jobId, id));
  await db.delete(schema.jobQuotingProcessCompletions).where(eq(schema.jobQuotingProcessCompletions.jobId, id));
  await db.delete(schema.jobRoleCompletions).where(eq(schema.jobRoleCompletions.jobId, id));

  const result = await db.delete(schema.jobs).where(eq(schema.jobs.id, id));
  return (result.rowCount || 0) > 0;
}
