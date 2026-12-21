import crypto from "crypto";
import { CreateOptions, Op } from "sequelize";
import sequelize from "../../database";
import AppError from "../../errors/AppError";
import LeadIntakeWebhook from "../../models/LeadIntakeWebhook";
import LeadIntakeDelivery from "../../models/LeadIntakeDelivery";
import CrmLead from "../../models/CrmLead";
import Contact from "../../models/Contact";
import Opportunity from "../../models/Opportunity";
import PipelineStage from "../../models/PipelineStage";
import User from "../../models/User";
import Tag from "../../models/Tag";
import LeadTag from "../../models/LeadTag";
import PublishCrmLeadEventService from "../PipelineServices/PublishCrmLeadEventService";
import { sql } from "./SiteStore";
import { object, text, validateSubmission } from "./SiteValidation";
import { processExternal } from "./ExternalDelivery";
import CreateOpportunityService from "../OpportunityServices/CreateOpportunityService";
import CompanyLeadFieldSetting from "../../models/CompanyLeadFieldSetting";
import CrmLeadCustomFieldValue from "../../models/CrmLeadCustomFieldValue";

export const acceptSubmission = async (companyId: number, doc: any, body: any): Promise<any> => {
  const form = doc.published_content?.form;
  const key = text(body.idempotencyKey, 80);
  if (!/^[a-zA-Z0-9_-]{16,80}$/.test(key)) throw new AppError("Chave de envio inválida.", 400);
  if (body.website) throw new AppError("Envio não aceito.", 422);
  if (body.privacy !== true) throw new AppError("Confirme o aviso de privacidade.", 422);
  const values = validateSubmission(form, body.fields);
  const mapped: any = {};
  form.fields.forEach((f: any) => {
    if (f.mapping) mapped[f.mapping] = values[f.key];
  });
  if (mapped.email) mapped.email = String(mapped.email).toLowerCase();
  const utms = object(body.utms),
    attribution: any = {};
  ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(k => {
    attribution[k] = text(utms[k], 200);
  });
  const payload = {
    values,
    mapped,
    attribution,
    page: {
      id: doc.id,
      slug: doc.slug,
      kind: doc.kind,
      url: text(body.url, 2000),
      referrer: text(body.referrer, 2000)
    },
    consent: {
      privacy: true,
      marketing: body.marketing === true,
      at: new Date().toISOString(),
      notice: form.privacy,
      marketingNotice: form.marketing
    }
  };
  const id = crypto.randomUUID();
  // Persist first. CRM processing may fail; the accepted submission still has a durable protocol.
  await sql(
    `INSERT INTO public_submissions(id,company_id,document_id,idempotency_key,payload,destination,external_status)
    VALUES(:id,:companyId,:doc,:key,CAST(:payload AS jsonb),CAST(:destination AS jsonb),:external) ON CONFLICT(document_id,idempotency_key) DO NOTHING RETURNING id`,
    {
      id,
      companyId,
      doc: doc.id,
      key,
      payload: JSON.stringify(payload),
      destination: JSON.stringify(form.destination),
      external: form.destination.external?.enabled ? "pending" : "disabled"
    }
  );
  const [saved] = await sql(
    "SELECT id,status FROM public_submissions WHERE company_id=:companyId AND document_id=:doc AND idempotency_key=:key",
    { companyId, doc: doc.id, key }
  );
  return {
    protocol: saved.id,
    accepted: true,
    status: saved.status,
    success: form.success,
    redirect: form.redirect
  };
};

export const processSubmission = async (id: string): Promise<void> => {
  let event: any = null;
  try {
    await sequelize.transaction(async transaction => {
      const [sub] = await sql(
        "SELECT * FROM public_submissions WHERE id=:id AND status='pending' AND next_at<=now() FOR UPDATE SKIP LOCKED",
        { id },
        transaction
      );
      if (!sub) return;
      const companyId = sub.company_id;
      // Sequelize 5 supports hooks at runtime, but its CreateOptions omits the flag.
      // Keep relinking hooks disabled while the intake transaction owns CRM linkage.
      const createOptions: CreateOptions & { hooks: false } = { transaction, hooks: false };
      // Database lock works across replicas, unlike an in-process mutex.
      await sql("SELECT pg_advisory_xact_lock(71243,:companyId)", { companyId }, transaction);
      const hook = await LeadIntakeWebhook.findOne({
        where: { id: sub.destination.webhookId, companyId, active: true },
        transaction
      });
      const stage =
        hook &&
        (await PipelineStage.findOne({
          where: { id: sub.destination.stageId || hook.stageId, companyId },
          transaction
        }));
      if (!hook || !stage) throw new Error("DESTINATION_UNAVAILABLE");
      const owner = sub.destination.ownerUserId;
      if (owner && !(await User.findOne({ where: { id: owner, companyId }, transaction })))
        throw new Error("OWNER_UNAVAILABLE");
      const f = sub.payload.mapped;
      const alternatives: any[] = [];
      if (f.phone) alternatives.push({ phone: f.phone });
      if (f.email) alternatives.push({ email: { [Op.iLike]: f.email } });
      let lead = await CrmLead.findOne({
        where: { companyId, [Op.or]: alternatives },
        order: [["id", "ASC"]],
        transaction
      });
      let contact: Contact | null = null;
      if (f.phone) {
        contact = await Contact.findOne({ where: { companyId, number: f.phone }, transaction });
        if (!contact)
          contact = await Contact.create(
            {
              companyId,
              number: f.phone,
              name: f.name,
              email: f.email || "",
              isGroup: false,
              isManualName: true
            } as any,
            createOptions
          );
      }
      const created = !lead;
      if (!lead)
        lead = await CrmLead.create(
          {
            companyId,
            name: f.name,
            phone: f.phone || null,
            email: f.email || null,
            companyName: f.companyName || "",
            ownerUserId: owner || null,
            contactId: contact?.id || null,
            pipelineId: stage.pipelineId,
            stageId: stage.id,
            source: "Página de conversão",
            campaign: sub.payload.attribution.utm_campaign || sub.payload.page.slug,
            medium: sub.payload.attribution.utm_medium || "",
            status: "novo",
            notes: text(f.notes, 4000),
            lastActivityAt: new Date()
          } as any,
          createOptions
        );
      // Reuse an open card by default. A new campaign card is an explicit administrator policy.
      let opportunity = await Opportunity.findOne({
        where: {
          companyId,
          leadId: lead.id,
          pipelineId: stage.pipelineId,
          ...(sub.destination.newOpportunity ? { status: "OPEN" } : {})
        },
        order: [["id", "DESC"]],
        transaction
      });
      if (!opportunity)
        opportunity = await CreateOpportunityService({
          companyId,
          leadId: lead.id,
          contactId: contact?.id || lead.contactId || undefined,
          pipelineId: stage.pipelineId,
          stageId: stage.id,
          assignedUserId: owner || undefined,
          title: lead.name,
          transaction
        });
      const tagId = sub.destination.tagId || hook.tagId;
      if (tagId && (await Tag.findOne({ where: { id: tagId, companyId }, transaction })))
        await LeadTag.findOrCreate({ where: { leadId: lead.id, tagId }, transaction });
      for (const [mapping, value] of Object.entries(f)) {
        if (!mapping.startsWith("custom:")) continue;
        const fieldId = Number(mapping.slice(7));
        if (
          !(await CompanyLeadFieldSetting.findOne({
            where: { id: fieldId, companyId, isCustom: true, active: true },
            transaction
          }))
        )
          throw new Error("CUSTOM_FIELD_UNAVAILABLE");
        const [custom] = await CrmLeadCustomFieldValue.findOrCreate({
          where: { companyId, leadId: lead.id, fieldId },
          defaults: { companyId, leadId: lead.id, fieldId, value: String(value) },
          transaction
        });
        await custom.update({ value: String(value) }, { transaction });
      }
      await LeadIntakeDelivery.create(
        {
          companyId,
          webhookId: hook.id,
          status: "success",
          source: "conversion_page",
          payload: { submission_id: sub.id, ...sub.payload },
          mapped: f,
          leadId: lead.id,
          opportunityId: opportunity.id
        } as any,
        { transaction }
      );
      await hook.update(
        {
          lastStatus: "success",
          lastReceivedAt: new Date(),
          receivedCount: Number(hook.receivedCount || 0) + 1
        },
        { transaction }
      );
      await sql(
        "UPDATE public_submissions SET status='processed',lead_id=:lead,opportunity_id=:opp,error=NULL,attempts=attempts+1 WHERE id=:id RETURNING id",
        { id, lead: lead.id, opp: opportunity.id },
        transaction
      );
      event = {
        companyId,
        leadId: lead.id,
        opportunityId: opportunity.id,
        event: created ? "lead.created" : "lead.updated"
      };
    });
    if (event) await PublishCrmLeadEventService(event);
  } catch {
    // Store a stable error code, never payloads, tokens or raw provider messages.
    await sql(
      "UPDATE public_submissions SET attempts=attempts+1,error='CRM_DELIVERY_FAILED',status=CASE WHEN attempts>=7 THEN 'failed' ELSE 'pending' END,next_at=now()+LEAST(3600,power(2,attempts+1)*30)*interval '1 second' WHERE id=:id AND status='pending' RETURNING id",
      { id }
    );
  }
};
let busy = false;
export const sweepSubmissions = async (): Promise<void> => {
  if (busy) return;
  busy = true;
  try {
    const pending = await sql(
      "SELECT id FROM public_submissions WHERE status='pending' AND next_at<=now() ORDER BY created_at LIMIT 3"
    );
    for (const s of pending) await processSubmission(s.id);
    const external = await sql(
      "SELECT id FROM public_submissions WHERE status='processed' AND external_status IN ('pending','sending') AND external_next_at<=now() ORDER BY created_at LIMIT 3"
    );
    for (const s of external) await processExternal(s.id);
  } finally {
    busy = false;
  }
};
