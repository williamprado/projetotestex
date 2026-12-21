import CrmLead from "../../../models/CrmLead";
import Contact from "../../../models/Contact";
import { Op, Transaction } from "sequelize";
import {
  getBrazilianPhoneVariants,
  leadPhoneFromContactNumber
} from "../../../helpers/normalizeContactNumber";

interface Params {
  contact: Contact;
  companyId: number;
  transaction?: Transaction;
  beforeFirstMutation?: () => void;
}

const normalizeDocument = (value?: string | null): string | null => {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  return digits.length ? digits : null;
};

const findOrCreateLeadByContact = async ({
  contact,
  companyId,
  transaction,
  beforeFirstMutation
}: Params): Promise<CrmLead | null> => {
  if (!contact || contact.isGroup) {
    return null;
  }

  const normalizedDocument = normalizeDocument(contact.cpfCnpj);
  const normalizedPhone = leadPhoneFromContactNumber(contact.number);
  const email = contact.email || null;
  const name = contact.name || normalizedPhone || "Lead";

  // Primeiro, tenta encontrar um lead vinculado a este contactId
  let lead = await CrmLead.findOne({
    where: {
      companyId,
      contactId: contact.id
    },
    transaction
  });

  // Se não encontrou por contactId, busca por número de telefone ou documento
  if (!lead && (normalizedPhone || normalizedDocument)) {
    const whereConditions: any[] = [];

    if (normalizedPhone) {
      const phoneVariants = getBrazilianPhoneVariants(normalizedPhone);
      whereConditions.push({
        phone: phoneVariants.length
          ? { [Op.in]: phoneVariants }
          : normalizedPhone
      });
    }

    if (normalizedDocument) {
      whereConditions.push({ document: normalizedDocument });
    }

    if (whereConditions.length > 0) {
      lead = await CrmLead.findOne({
        where: {
          companyId,
          [Op.or]: whereConditions
        },
        transaction
      });

      // Se encontrou um lead existente, vincula ao novo contato
      if (lead && lead.contactId !== contact.id) {
        beforeFirstMutation?.();
        await lead.update({ contactId: contact.id }, { transaction });
      }
    }
  }

  if (!lead) {
    // Cria um novo lead apenas se não encontrou nenhum existente
    beforeFirstMutation?.();
    lead = await CrmLead.create(
      {
        companyId,
        contactId: contact.id,
        name,
        email,
        phone: normalizedPhone,
        document: normalizedDocument,
        status: "novo",
        leadStatus: "novo",
        lastActivityAt: new Date()
      },
      { transaction }
    );
  } else {
    // Atualiza as informações do lead existente
    const updates: Partial<CrmLead> = {};
    if (normalizedPhone && normalizedPhone !== lead.phone) {
      updates.phone = normalizedPhone;
    }
    if (email && email !== lead.email) {
      updates.email = email;
    }
    if (contact.name && (!lead.name || lead.name === "Lead")) {
      updates.name = contact.name;
    }
    if (normalizedDocument && normalizedDocument !== lead.document) {
      updates.document = normalizedDocument;
    }
    if (!lead.status) {
      updates.status = lead.leadStatus || "novo";
    }
    if (!lead.leadStatus) {
      updates.leadStatus = lead.status || "novo";
    }
    updates.lastActivityAt = new Date();

    if (Object.keys(updates).length) {
      beforeFirstMutation?.();
      await lead.update(updates, { transaction });
    }
  }

  return lead;
};

export default findOrCreateLeadByContact;
