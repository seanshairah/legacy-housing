import { returnSignedLease } from "./leases";
import { beginElectronicSigning, signElectronically } from "./e-signature";
import { reviewSecurityAlert } from "./monitoring";
import { testConnector } from "../integrations";
import { requestTenancyChange, reviewTenancyChange } from "./tenancy";
import { z } from "zod";
import { setSmsMfa, unlockAccount } from "./identity";
import { db, transaction } from "../lib/db";
import { type Actor, permit } from "./access";
import { event } from "./events";
import {
  reserve,
  acceptWaitlist,
  joinWaitlist,
  reviewApplication,
  reselectBed,
  submitApplication,
} from "./inventory";
import {
  issueCharge,
  proposePayment,
  reviewProof,
  refund,
  minor,
  creditCharge,
  applyAvailableCredit,
} from "./finance";
import { reviewDocument } from "./documents";
import {
  issueLease,
  submitSignedLease,
  executeLease,
  checkIn,
  checkOut,
  requestExit,
} from "./leases";
import { createTicket, updateTicket } from "./operations";
import { initiatePaynow, reconcilePaynow } from "./paynow";
import { hash } from "../lib/security";
import {
  assignApplication,
  addApplicationNote,
  updateReviewStage,
} from "./admissions";
import {
  recordPaymentEvidence,
  assignPaymentReviewer,
  openPaymentDispute,
  reviewPaymentDispute,
} from "./payment-evidence";
import {
  createOrganisation,
  updateOrganisation,
  configureOrganisationPaynow,
  grantOrganisationMembership,
  revokeOrganisationMembership,
  permitOrganisation,
} from "./organisations";
import {
  proposeRetentionPolicy,
  approveRetentionPolicy,
  retentionDryRun,
  requestDocumentDeletion,
  approveDocumentDeletion,
  executeDocumentDeletion,
  imposeDocumentHold,
  releaseDocumentHold,
} from "./retention";
const text = (v: unknown) => z.string().trim().min(1).max(5000).parse(v);
export async function command(
  actor: Actor,
  action: string,
  d: Record<string, unknown>,
) {
  if (
    !(
      await db.user.findUnique({
        where: { id: actor.id },
        select: { active: true },
      })
    )?.active
  )
    throw new Error("UNAUTHENTICATED");
  const id = () => text(d.id),
    reason = () => text(d.reason);
  switch (action) {
    case "security.sms_mfa":
      return setSmsMfa(actor, d);
    case "account.unlock":
      return unlockAccount(actor, d);
    case "admissions.assign":
      return assignApplication(actor, id(), d);
    case "admissions.note":
      return addApplicationNote(actor, id(), d);
    case "admissions.stage":
      return updateReviewStage(actor, id(), d);
    case "evidence.update":
      return recordPaymentEvidence(actor, d);
    case "evidence.assign":
      return assignPaymentReviewer(actor, d);
    case "payment.dispute":
      return openPaymentDispute(actor, d);
    case "payment.dispute.review":
      return reviewPaymentDispute(actor, d);
    case "organisation.create":
      return createOrganisation(actor, d);
    case "organisation.update":
      return updateOrganisation(actor, text(d.organisationId), {
        name: d.name,
        legalEntity: d.legalEntity,
        residencyRegion: d.residencyRegion,
        branding: {
          displayName: d.displayName,
          primaryColour: d.primaryColour,
          ...(d.supportEmail ? { supportEmail: d.supportEmail } : {}),
        },
        retentionPolicy: {
          policyReference: d.policyReference,
          noticeVersion: d.noticeVersion,
        },
      });
    case "organisation.payment":
      return configureOrganisationPaynow(actor, text(d.organisationId), {
        mode: d.mode,
        ...(d.integrationKey
          ? {
              credentials: {
                integrationId: d.integrationId,
                integrationKey: d.integrationKey,
                currency: d.currency,
              },
            }
          : {}),
      });
    case "organisation.membership":
      return grantOrganisationMembership(
        actor,
        text(d.organisationId),
        text(d.userId),
        z.enum(["ADMIN", "MEMBER"]).parse(d.role),
      );
    case "organisation.membership.revoke":
      return revokeOrganisationMembership(actor, id(), reason());
    case "retention.policy":
      return proposeRetentionPolicy(actor, d);
    case "retention.policy.approve":
      return approveRetentionPolicy(actor, id(), reason());
    case "retention.preview":
      return retentionDryRun(
        actor,
        text(d.propertyId),
        100,
        typeof d.after === "string" ? d.after : undefined,
      );
    case "retention.request":
      return requestDocumentDeletion(actor, text(d.documentId), reason());
    case "retention.approve":
      return approveDocumentDeletion(actor, id(), reason());
    case "retention.execute":
      return executeDocumentDeletion(actor, id());
    case "retention.hold":
      return imposeDocumentHold(actor, d);
    case "retention.hold.release":
      return releaseDocumentHold(actor, id(), reason());
    case "tenancy.request":
      return requestTenancyChange(actor, d);
    case "tenancy.review":
      return reviewTenancyChange(
        actor,
        id(),
        d.decision === "APPROVED",
        reason(),
      );
    case "connector.test":
      return testConnector(actor, text(d.propertyId), text(d.provider));
    case "consent.sis":
      return transaction(async (tx) => {
        const purpose = "SIS_EXCHANGE";
        await tx.consent.create({
          data: {
            userId: actor.id,
            purpose,
            version: "v1",
            documentHash: hash(
              "I authorize institution-only registration metadata exchange with my property admissions team.",
            ),
          },
        });
        await event(tx, actor.id, null, "consent.sis_recorded", actor.id);
      });
    case "privacy.review":
      return transaction(async (tx) => {
        const r = await tx.privacyRequest.findUniqueOrThrow({
          where: { id: id() },
        });
        await permitOrganisation(actor, r.organisationId, "admin", tx);
        const state = z
          .enum(["IN_REVIEW", "ON_HOLD", "DECLINED"])
          .parse(d.state);
        await tx.privacyRequest.update({
          where: { id: r.id },
          data: { state, resolution: reason() },
        });
        await event(
          tx,
          actor.id,
          null,
          "privacy.reviewed",
          r.id,
          { state, reason: reason(), organisationId: r.organisationId },
          r.userId,
        );
      });
    case "property.create": {
      const data = z
        .object({
          name: z.string().min(3).max(120),
          slug: z.string().regex(/^[a-z0-9-]+$/),
          legalEntity: z.string().min(3).max(150),
          description: z.string().min(20).max(3000),
          location: z.string().min(3).max(200),
          currency: z.enum(["USD", "ZWG"]),
          deposit: z.string(),
          holdMinutes: z.coerce.number().int().min(5).max(1440),
          organisationId: z.string().min(1).default("mipf"),
        })
        .parse(d);
      return transaction(async (tx) => {
        await permitOrganisation(actor, data.organisationId, "admin", tx);
        const { deposit, ...fields } = data;
        const p = await tx.property.create({
          data: { ...fields, depositMinor: minor(deposit) },
        });
        await tx.membership.create({
          data: { userId: actor.id, propertyId: p.id, role: "ADMIN" },
        });
        await event(tx, actor.id, p.id, "property.created", p.id);
        return p;
      });
    }
    case "property.publish":
      return transaction(async (tx) => {
        await permit(actor, text(d.propertyId), "settings", tx);
        if (d.approved !== "on")
          throw new Error("CLIENT_CONTENT_APPROVAL_REQUIRED");
        if (
          !(await tx.bed.count({
            where: {
              room: { floor: { building: { propertyId: text(d.propertyId) } } },
            },
          }))
        )
          throw new Error("ADD_VERIFIED_INVENTORY_FIRST");
        await tx.property.update({
          where: { id: text(d.propertyId) },
          data: { published: true },
        });
        await event(
          tx,
          actor.id,
          text(d.propertyId),
          "property.published",
          text(d.propertyId),
          { clientContentApproved: true },
        );
      });
    case "privacy.request":
      return transaction(async (tx) => {
        const organisationId =
          typeof d.organisationId === "string" && d.organisationId
            ? text(d.organisationId)
            : "mipf";
        // Legacy self-registration creates an identity before an application.
        // Such users retain access to their own MIPF privacy request workflow.
        if (
          organisationId !== "mipf" ||
          (await tx.application.count({ where: { userId: actor.id } }))
        )
          await permitOrganisation(actor, organisationId, "member", tx);
        const request = await tx.privacyRequest.create({
          data: {
            userId: actor.id,
            organisationId,
            type: z
              .enum(["ACCESS", "EXPORT", "CORRECTION", "ERASURE"])
              .parse(d.type),
            reason: reason(),
          },
        });
        await event(tx, actor.id, null, "privacy.requested", request.id, {
          type: request.type,
          organisationId,
        });
        return request;
      });
    case "preferences":
      return transaction(async (tx) => {
        const preferences = await tx.notificationPreference.upsert({
          where: { userId: actor.id },
          create: {
            userId: actor.id,
            email: d.email === "on",
            sms: d.sms === "on",
            whatsapp: d.whatsapp === "on",
          },
          update: {
            email: d.email === "on",
            sms: d.sms === "on",
            whatsapp: d.whatsapp === "on",
          },
        });
        await event(tx, actor.id, null, "preferences.updated", actor.id, {
          email: preferences.email,
          sms: preferences.sms,
          whatsapp: preferences.whatsapp,
        });
        return preferences;
      });
    case "reserve":
      return reserve(actor, {
        ...d,
        consent: d.consent === true || d.consent === "on",
        termsVersion: "application-policy-v1",
      });
    case "waitlist.accept":
      return acceptWaitlist(
        actor,
        id(),
        d.consent === true || d.consent === "on",
        z.string().trim().max(64).optional().parse(d.tenancyTermsHash) ||
          undefined,
      );
    case "waitlist":
      return joinWaitlist(actor, d);
    case "waitlist.priority":
      return transaction(async (tx) => {
        const w = await tx.waitlist.findUniqueOrThrow({ where: { id: id() } });
        await permit(actor, w.propertyId, "admissions", tx);
        const priority = z.coerce
          .number()
          .int()
          .min(0)
          .max(10)
          .parse(d.priority);
        await tx.waitlist.update({ where: { id: w.id }, data: { priority } });
        await event(
          tx,
          actor.id,
          w.propertyId,
          "waitlist.priority_changed",
          w.id,
          { priority, reason: reason() },
        );
      });
    case "reselect":
      return reselectBed(actor, id(), text(d.bedId));
    case "application.submit":
      return submitApplication(actor, id());
    case "application.withdraw":
      return transaction(async (tx) => {
        const a = await tx.application.findUniqueOrThrow({
          where: { id: id() },
          include: { lease: true },
        });
        if (a.userId !== actor.id)
          await permit(actor, a.propertyId, "admissions", tx);
        if (a.status === "ACTIVE" || a.lease?.executedAt)
          throw new Error("USE_EXIT_WORKFLOW");
        await tx.application.update({
          where: { id: a.id },
          data: {
            status: "WITHDRAWN",
            history: {
              create: {
                actorId: actor.id,
                status: "WITHDRAWN",
                reason: reason(),
              },
            },
          },
        });
        await tx.reservation.updateMany({
          where: { applicationId: a.id, state: { in: ["HOLD", "CONFIRMED"] } },
          data: { state: "CANCELLED" },
        });
        await event(
          tx,
          actor.id,
          a.propertyId,
          "application.withdrawn",
          a.id,
          {
            reason: reason(),
            depositDisposition: "REQUIRES_FINANCE_POLICY_REVIEW",
          },
          a.userId,
        );
      });
    case "application.review":
      return reviewApplication(
        actor,
        id(),
        z.enum(["APPROVED", "DECLINED"]).parse(d.decision),
        reason(),
      );
    case "document.retry":
      return transaction(async (tx) => {
        const doc = await tx.document.findUniqueOrThrow({
          where: { id: id() },
        });
        await permit(
          actor,
          doc.propertyId,
          doc.kind === "MEDICAL"
            ? "medical"
            : doc.kind === "PAYMENT_PROOF"
              ? "finance"
              : doc.kind === "SIGNED_LEASE"
                ? "leases"
                : "kyc",
          tx,
        );
        if (doc.state !== "SCAN_FAILED")
          throw new Error("RETRY_REQUIRES_SCAN_FAILURE");
        await tx.document.update({
          where: { id: doc.id },
          data: {
            state: "QUARANTINED",
            scanAttempts: 0,
            nextScanAt: new Date(),
            reason: reason(),
          },
        });
        await event(
          tx,
          actor.id,
          doc.propertyId,
          "document.scan_retried",
          doc.id,
          { reason: reason() },
          doc.userId,
        );
      });
    case "document.review":
      return reviewDocument(actor, id(), d.decision === "APPROVED", reason());
    case "credit.apply":
      return applyAvailableCredit(actor, text(d.userId), text(d.propertyId));
    case "credit":
      return creditCharge(
        actor,
        id(),
        text(d.amount),
        reason(),
        text(d.reference),
      );
    case "charge":
      return issueCharge(actor, d);
    case "payment": {
      // The portal offers Paynow by web checkout or by an express prompt to an
      // EcoCash or OneMoney wallet; all three settle through the same merchant.
      const choice = String(d.method || "");
      const express = /^PAYNOW_(ECOCASH|ONEMONEY)$/.exec(choice)?.[1];
      const payment = await proposePayment(actor, {
        ...d,
        method: express ? "PAYNOW" : d.method,
        paynowChannel: express || "WEB",
      });
      if (payment.method === "PAYNOW")
        return {
          redirect: await initiatePaynow(actor, payment.id, d.walletPhone),
        };
      return payment;
    }
    case "proof.review":
      return reviewProof(
        actor,
        id(),
        z.enum(["APPROVE", "REJECT"]).parse(d.decision),
        reason(),
      );
    case "payment.reconcile": {
      const p = await db.payment.findUniqueOrThrow({ where: { id: id() } });
      await permit(actor, p.propertyId, "finance");
      return reconcilePaynow(p.id);
    }
    case "refund":
      return refund(actor, id(), text(d.amount), reason(), text(d.reference));
    case "lease.issue":
      return issueLease(actor, text(d.applicationId), text(d.templateId));
    case "lease.electronic.begin":
      return beginElectronicSigning(actor, id());
    case "lease.electronic.sign":
      return signElectronically(actor, d);
    case "security.review":
      return reviewSecurityAlert(
        actor,
        id(),
        z.enum(["ACKNOWLEDGED", "RESOLVED"]).parse(d.state),
        text(d.reason),
      );
    case "lease.sign":
      return submitSignedLease(
        actor,
        id(),
        text(d.documentId),
        d.consent === true || d.consent === "on",
      );
    case "lease.return":
      return returnSignedLease(actor, id(), reason());
    case "lease.execute":
      return executeLease(actor, id(), reason());
    case "checkin":
      return checkIn(actor, id());
    case "checkout":
      return checkOut(actor, id(), reason());
    case "exit":
      return requestExit(actor, id(), reason());
    case "ticket":
      return createTicket(actor, d);
    case "ticket.update":
      return updateTicket(actor, id(), d);
    case "profile": {
      const data = z
        .object({
          emergencyName: z.string().min(2).max(120),
          emergencyPhone: z.string().regex(/^\+[1-9]\d{7,14}$/),
        })
        .parse(d);
      await transaction(async (tx) => {
        await tx.user.update({ where: { id: actor.id }, data });
        await event(tx, actor.id, null, "profile.updated", actor.id);
      });
      return;
    }
    case "sessions.revoke":
      return transaction(async (tx) => {
        await tx.session.deleteMany({ where: { userId: actor.id } });
        await event(tx, actor.id, null, "sessions.revoked", actor.id);
      });
    case "bed.block": {
      const b = await db.bed.findUniqueOrThrow({
        where: { id: id() },
        include: {
          room: { include: { floor: { include: { building: true } } } },
        },
      });
      await transaction(async (tx) => {
        const p = b.room.floor.building.propertyId;
        await permit(actor, p, "inventory", tx);
        await tx.$queryRaw`SELECT id FROM "Bed" WHERE id=${b.id} FOR UPDATE`;
        const blocked = d.blocked === "true" || d.blocked === true;
        if (
          blocked &&
          (await tx.reservation.count({
            where: {
              bedId: b.id,
              state: { in: ["ACTIVE", "CONFIRMED", "HOLD"] },
            },
          }))
        )
          throw new Error("BED_HAS_ACTIVE_COMMITMENTS");
        await tx.bed.update({ where: { id: b.id }, data: { blocked } });
        await event(
          tx,
          actor.id,
          p,
          blocked ? "bed.blocked" : "bed.released",
          b.id,
          { reason: reason() },
        );
      });
      return;
    }
    case "membership": {
      const data = z
        .object({
          propertyId: z.string(),
          userId: z.string(),
          role: z.enum([
            "ADMIN",
            "ADMISSIONS",
            "FINANCE",
            "PROPERTY_MANAGER",
            "CARETAKER",
            "KYC",
            "MEDICAL_REVIEWER",
            "AUDITOR",
            "MAINTENANCE_OFFICER",
            "LEASING_OFFICER",
            "FINANCE_APPROVER",
            "PLATFORM_OPERATOR",
          ]),
        })
        .parse(d);
      return transaction(async (tx) => {
        await permit(actor, data.propertyId, "settings", tx);
        const u = await tx.user.findUniqueOrThrow({
          where: { id: data.userId },
        });
        if (!u.mfaConfirmed) throw new Error("STAFF_MUST_ENROLL_MFA_FIRST");
        if (!u.emailVerifiedAt || !u.phoneVerifiedAt)
          throw new Error("VERIFIED_CONTACTS_REQUIRED");
        const m = await tx.membership.upsert({
          where: { userId_propertyId_role: data },
          create: data,
          update: {},
        });
        await tx.session.deleteMany({ where: { userId: u.id } });
        await event(tx, actor.id, data.propertyId, "permission.granted", m.id, {
          role: data.role,
        });
        return m;
      });
    }
    case "api_key.revoke":
      return transaction(async (tx) => {
        const k = await tx.apiKey.findUniqueOrThrow({ where: { id: id() } });
        await permit(actor, k.propertyId, "settings", tx);
        await tx.apiKey.update({
          where: { id: k.id },
          data: { active: false },
        });
        await event(tx, actor.id, k.propertyId, "api_key.revoked", k.id);
      });
    case "membership.revoke": {
      return transaction(async (tx) => {
        const m = await tx.membership.findUniqueOrThrow({
          where: { id: id() },
        });
        await permit(actor, m.propertyId, "settings", tx);
        if (m.userId === actor.id && m.role === "ADMIN")
          throw new Error("CANNOT_REVOKE_OWN_ADMIN_GRANT");
        await tx.membership.delete({ where: { id: m.id } });
        await tx.session.deleteMany({ where: { userId: m.userId } });
        await event(tx, actor.id, m.propertyId, "permission.revoked", m.id, {
          role: m.role,
        });
      });
    }
    case "template": {
      const data = z
        .object({
          propertyId: z.string(),
          title: z.string().min(3).max(120),
          body: z.string().min(100).max(30000),
          legalApproval: z.literal("on"),
          signingDisclosure: z.string().trim().max(4000).optional(),
        })
        .parse(d);
      if (data.signingDisclosure && data.signingDisclosure.length < 30)
        throw new Error("SIGNING_DISCLOSURE_TOO_SHORT");
      return transaction(async (tx) => {
        await permit(actor, data.propertyId, "settings", tx);
        const last = await tx.leaseTemplate.findFirst({
          where: { propertyId: data.propertyId },
          orderBy: { version: "desc" },
        });
        const t = await tx.leaseTemplate.create({
          data: {
            propertyId: data.propertyId,
            title: data.title,
            body: data.body,
            signingDisclosure: data.signingDisclosure || null,
            hash: hash(data.body),
            version: (last?.version || 0) + 1,
            approvedAt: new Date(),
            approvedBy: actor.id,
          },
        });
        await event(tx, actor.id, data.propertyId, "template.approved", t.id, {
          version: t.version,
          hash: t.hash,
        });
        return t;
      });
    }
    case "announcement": {
      const data = z
        .object({
          propertyId: z.string(),
          title: z.string().min(3).max(120),
          body: z.string().min(5).max(3000),
        })
        .parse(d);
      return transaction(async (tx) => {
        await permit(actor, data.propertyId, "operations", tx);
        const a = await tx.announcement.create({ data });
        await event(
          tx,
          actor.id,
          data.propertyId,
          "announcement.published",
          a.id,
        );
        return a;
      });
    }
    case "rateplan": {
      const data = z
        .object({
          propertyId: z.string(),
          roomId: z.preprocess(
            (v) => (v === "" ? undefined : v),
            z.string().optional(),
          ),
          bedId: z.preprocess(
            (v) => (v === "" ? undefined : v),
            z.string().optional(),
          ),
          title: z.string().min(3).max(100),
          startAt: z.coerce.date(),
          endAt: z.coerce.date(),
          minNights: z.coerce.number().int().min(1).max(732),
          priority: z.coerce.number().int().min(0).max(100),
          amount: z.string(),
        })
        .parse(d);
      if (data.endAt <= data.startAt) throw new Error("INVALID_RATE_DATES");
      return transaction(async (tx) => {
        await permit(actor, data.propertyId, "inventory", tx);
        if (data.bedId) {
          const bed = await tx.bed.findUniqueOrThrow({
            where: { id: data.bedId },
            include: {
              room: { include: { floor: { include: { building: true } } } },
            },
          });
          if (bed.room.floor.building.propertyId !== data.propertyId)
            throw new Error("FORBIDDEN");
        }
        if (data.roomId) {
          const room = await tx.room.findUniqueOrThrow({
            where: { id: data.roomId },
            include: { floor: { include: { building: true } } },
          });
          if (room.floor.building.propertyId !== data.propertyId)
            throw new Error("FORBIDDEN");
        }
        const { amount, ...fields } = data;
        const plan = await tx.ratePlan.create({
          data: {
            ...fields,
            roomId: data.roomId || null,
            bedId: data.bedId || null,
            monthlyMinor: minor(amount),
          },
        });
        await event(
          tx,
          actor.id,
          data.propertyId,
          "pricing.rule_created",
          plan.id,
          { title: data.title },
        );
        return plan;
      });
    }
    case "inventory.add": {
      const data = z
        .object({
          propertyId: z.string(),
          building: z.string().min(1).max(80),
          floor: z.string().min(1).max(80),
          level: z.coerce.number().int().min(-5).max(100),
          room: z.string().min(1).max(40),
          category: z.enum(["SINGLE", "SHARED", "PREMIUM", "ACCESSIBLE"]),
          beds: z.coerce.number().int().min(1).max(10),
          monthly: z.string(),
        })
        .parse(d);
      return transaction(async (tx) => {
        await permit(actor, data.propertyId, "inventory", tx);
        const building = await tx.building.upsert({
          where: {
            propertyId_name: {
              propertyId: data.propertyId,
              name: data.building,
            },
          },
          update: {},
          create: { propertyId: data.propertyId, name: data.building },
        });
        const floor = await tx.floor.upsert({
          where: {
            buildingId_level: { buildingId: building.id, level: data.level },
          },
          update: {},
          create: {
            buildingId: building.id,
            level: data.level,
            name: data.floor,
          },
        });
        const room = await tx.room.create({
          data: {
            floorId: floor.id,
            name: data.room,
            category: data.category,
            accessible: data.category === "ACCESSIBLE",
            monthlyMinor: minor(data.monthly),
            beds: {
              create: Array.from({ length: data.beds }, (_, i) => ({
                label: `Space ${i + 1}`,
              })),
            },
          },
        });
        await event(
          tx,
          actor.id,
          data.propertyId,
          "inventory.created",
          room.id,
        );
        return room;
      });
    }
    case "job.retry": {
      return transaction(async (tx) => {
        const job = await tx.outboxEvent.findUniqueOrThrow({
          where: { id: id() },
        });
        if (!job.propertyId)
          throw new Error("IDENTITY_JOBS_REQUIRE_SECURE_OPERATOR_RECOVERY");
        await permit(actor, job.propertyId, "settings", tx);
        await tx.outboxEvent.update({
          where: { id: job.id },
          data: {
            state: "PENDING",
            attempts: 0,
            availableAt: new Date(),
            lockedAt: null,
          },
        });
        await event(tx, actor.id, job.propertyId, "job.retried", job.id);
      });
    }
    default:
      throw new Error("UNKNOWN_COMMAND");
  }
}
