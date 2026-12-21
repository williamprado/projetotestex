import Contact from "../../models/Contact";
import CrmClient from "../../models/CrmClient";
import CrmLead from "../../models/CrmLead";
import FinanceiroFatura from "../../models/FinanceiroFatura";

// Descobre o contato de WhatsApp de uma fatura: o contato do cliente do CRM,
// o contato do lead, ou um contato já cadastrado com o telefone do
// cliente/lead. Sem contato não há como cobrar pelo WhatsApp.

const onlyDigits = (value: unknown) => String(value || "").replace(/\D/g, "");

const phoneCandidates = (raw: string): string[] => {
  const digits = onlyDigits(raw);
  if (!digits) return [];
  const list = new Set<string>([digits]);
  // Números brasileiros salvos sem o DDI 55
  if (digits.length === 10 || digits.length === 11) list.add(`55${digits}`);
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    list.add(digits.slice(2));
  }
  return Array.from(list);
};

export interface InvoiceContactResolution {
  contact: Contact | null;
  client: CrmClient | null;
  lead: CrmLead | null;
}

export const resolveInvoiceContact = async (
  invoice: FinanceiroFatura
): Promise<InvoiceContactResolution> => {
  const client = (invoice.client as CrmClient | null) || null;
  const lead = (invoice.lead as CrmLead | null) || null;

  let contact: Contact | null = (client?.contact as Contact | null) || null;

  if (!contact && lead?.contactId) {
    contact = await Contact.findOne({
      where: { id: lead.contactId, companyId: invoice.companyId }
    });
  }

  if (!contact) {
    const candidates = [
      ...phoneCandidates(lead?.phone || ""),
      ...phoneCandidates(client?.phone || "")
    ];
    for (const number of candidates) {
      contact = await Contact.findOne({
        where: { companyId: invoice.companyId, number }
      });
      if (contact) break;
    }
  }

  return { contact, client, lead };
};

export default resolveInvoiceContact;
