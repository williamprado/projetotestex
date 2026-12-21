import { Op, QueryTypes } from "sequelize";
import sequelize from "../../database";
import Contact from "../../models/Contact";
import logger from "../../utils/logger";
import {
  isTemporaryContactNumber,
  normalizeLid
} from "../../helpers/normalizeContactNumber";

/**
 * Consolida contatos "fantasma" criados pelo endereçamento LID do WhatsApp.
 *
 * Contexto do bug (produção, empresa 154): quando uma conversa chega com
 * `remoteJid` no formato `<digits>@lid` e o PN (número real) não está
 * resolvido, o fluxo antigo gravava um número aleatório `temp-<timestamp>`
 * — único a cada mensagem. A deduplicação por número nunca casava, então
 * cada mensagem criava OUTRO contato. Resultado observado: 63 contatos para
 * o mesmo LID, 666 contatos com número `lid-*`/`temp-*`, tickets e mensagens
 * espalhados entre eles.
 *
 * Este serviço agrupa por (empresa, LID), escolhe um vencedor e consolida os
 * demais:
 *  1. move as referências (tickets, mensagens, leads, financeiro...) para o
 *     vencedor;
 *  2. resolve conflitos nas tabelas de vínculo com chave única;
 *  3. só então remove o perdedor;
 *  4. normaliza a identidade do vencedor.
 *
 * É idempotente, nunca cruza empresas e aceita `dryRun` para inspeção.
 */

/** Quoting de identificador. Nomes vêm do catálogo do banco ou de lista fixa. */
const quoteIdent = (name: string): string =>
  `"${String(name).replace(/"/g, '""')}"`;

type NumberKind = "real" | "placeholder" | "exotic";

/**
 * Classifica o campo `number` de um contato.
 *  - real: telefone (10 a 13 dígitos, com ou sem formatação);
 *  - placeholder: identificador interno (`lid-*`, `temp-*`) ou lixo numérico;
 *  - exotic: identificador de canal do hub (`zernio:*`, `email:*`).
 *
 * Contatos "exotic" NUNCA entram em consolidação automática: trocar o número
 * deles quebraria o roteamento do hub. O grupo inteiro é ignorado.
 */
const classifyNumber = (value?: string | null): NumberKind => {
  const raw = String(value ?? "").trim();
  if (!raw) return "placeholder";
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return "exotic";
  if (isTemporaryContactNumber(raw)) return "placeholder";
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "placeholder";
  if (digits.length >= 10 && digits.length <= 13) return "real";
  return "placeholder";
};

const digitsOf = (value?: string | null): string =>
  String(value ?? "").replace(/\D/g, "");

/**
 * Tabelas de vínculo com chave única (contato + entidade). O UPDATE direto
 * estouraria a constraint quando vencedor e perdedor já compartilham o item,
 * então as linhas conflitantes do perdedor são descartadas antes.
 *
 * `ContactCustomFields` e `ContactGroups` NÃO entram aqui: não possuem coluna
 * de entidade relacionada, então um UPDATE simples basta.
 */
const UNIQUE_LINK_TABLES: Array<{
  table: string;
  contactColumn: string;
  keyColumn: string;
}> = [
  { table: "ContactTags", contactColumn: "contactId", keyColumn: "tagId" },
  { table: "ContactWallets", contactColumn: "contactId", keyColumn: "walletId" },
  {
    table: "crm_client_contacts",
    contactColumn: "contact_id",
    keyColumn: "client_id"
  }
];

interface ReferenceColumn {
  table: string;
  column: string;
}

/**
 * Descobre em tempo de execução TODAS as colunas que apontam para Contacts.
 * Preferimos isso a uma lista fixa: o schema tem dezenas dessas colunas e
 * novas tabelas deixariam lixo órfão após a exclusão do perdedor.
 */
const discoverReferenceColumns = async (): Promise<ReferenceColumn[]> => {
  const rows = await sequelize.query<{
    table_name: string;
    column_name: string;
  }>(
    `select table_name, column_name
       from information_schema.columns
      where table_schema = 'public'
        and table_name <> 'Contacts'
        and column_name in ('contactId', 'contact_id')`,
    { type: QueryTypes.SELECT }
  );

  return rows.map(row => ({ table: row.table_name, column: row.column_name }));
};

/**
 * Conta as linhas de uma tabela apontando para o contato. Feito antes do
 * UPDATE porque o Sequelize v5 não devolve contagem confiável de linhas
 * afetadas em `sequelize.query` sem `type` explícito.
 */
const countRows = async (
  table: string,
  column: string,
  contactId: number,
  transaction: any
): Promise<number> => {
  const rows = await sequelize.query<{ total: number }>(
    `select count(*)::int as total from ${quoteIdent(table)} where ${quoteIdent(column)} = :contactId`,
    { replacements: { contactId }, type: QueryTypes.SELECT, transaction }
  );
  return Number(rows[0]?.total ?? 0);
};

const moveUniqueLinks = async (
  loserId: number,
  winnerId: number,
  transaction: any
): Promise<Record<string, number>> => {
  const moved: Record<string, number> = {};

  for (const link of UNIQUE_LINK_TABLES) {
    const table = quoteIdent(link.table);
    const contactColumn = quoteIdent(link.contactColumn);
    const keyColumn = quoteIdent(link.keyColumn);

    const total = await countRows(
      link.table,
      link.contactColumn,
      loserId,
      transaction
    );
    if (!total) continue;

    // Linhas que colidiriam com o vencedor são descartadas antes do UPDATE.
    await sequelize.query(
      `delete from ${table}
        where ${contactColumn} = :loserId
          and ${keyColumn} in (
            select ${keyColumn} from ${table} where ${contactColumn} = :winnerId
          )`,
      { replacements: { loserId, winnerId }, transaction }
    );
    await sequelize.query(
      `update ${table} set ${contactColumn} = :winnerId where ${contactColumn} = :loserId`,
      { replacements: { loserId, winnerId }, transaction }
    );

    moved[link.table] = total;
  }

  return moved;
};

const moveAllReferences = async (
  loserId: number,
  winnerId: number,
  referenceColumns: ReferenceColumn[],
  transaction: any
): Promise<Record<string, number>> => {
  const moved: Record<string, number> = {};
  const handled = new Set(
    UNIQUE_LINK_TABLES.map(link => `${link.table}.${link.contactColumn}`)
  );

  for (const reference of referenceColumns) {
    if (handled.has(`${reference.table}.${reference.column}`)) continue;

    const total = await countRows(
      reference.table,
      reference.column,
      loserId,
      transaction
    );
    if (!total) continue;

    // Sem catch: um erro aqui aborta a transação do grupo. Engolir o erro
    // deixaria a transação em estado abortado e as operações seguintes
    // falhariam silenciosamente.
    await sequelize.query(
      `update ${quoteIdent(reference.table)} set ${quoteIdent(reference.column)} = :winnerId where ${quoteIdent(reference.column)} = :loserId`,
      { replacements: { loserId, winnerId }, transaction }
    );

    moved[reference.table] = total;
  }

  return moved;
};

const scoreContact = (contact: Contact): number => {
  let value = 0;
  if (classifyNumber(contact.number) === "real") value += 1000;
  if (contact.urlPicture) value += 100;
  if (contact.profilePicUrl && !/nopicture/i.test(String(contact.profilePicUrl))) {
    value += 50;
  }
  const name = String(contact.name || "").trim();
  if (name && name !== contact.number && !/^\+?\d+$/.test(name)) value += 20;
  return value;
};

const pickWinner = (contacts: Contact[]): Contact =>
  [...contacts].sort((a, b) => {
    const byScore = scoreContact(b) - scoreContact(a);
    if (byScore !== 0) return byScore;
    // Empate: o mais antigo representa o histórico original.
    return a.id - b.id;
  })[0];

export interface PhantomMergeEntry {
  companyId: number;
  lid: string;
  winnerId: number;
  winnerNumber: string;
  loserIds: number[];
  moved: Record<string, number>;
  deleted: boolean;
  reason?: string;
}

export interface PhantomMergeReport {
  dryRun: boolean;
  scannedContacts: number;
  scannedGroups: number;
  mergedGroups: number;
  deletedContacts: number;
  movedReferences: number;
  entries: PhantomMergeEntry[];
  skipped: PhantomMergeEntry[];
}

interface MergeParams {
  companyId?: number;
  /** Quando informado, processa apenas esse LID. */
  lid?: string;
  /** Limite de GRUPOS processados (nunca corta um grupo no meio). */
  limitGroups?: number;
  dryRun?: boolean;
}

/**
 * Agrupa por (empresa, LID). O `companyId` faz parte da chave de propósito:
 * o mesmo LID pode existir em tenants diferentes e consolidar entre eles
 * moveria tickets e mensagens de uma empresa para outra.
 */
const buildGroups = (contacts: Contact[]): Map<string, Contact[]> => {
  const groups = new Map<string, Contact[]>();

  for (const contact of contacts) {
    const digits = normalizeLid(contact.lid);
    if (!digits) continue;
    const key = `${contact.companyId}:${digits}`;
    const current = groups.get(key) || [];
    current.push(contact);
    groups.set(key, current);
  }

  return groups;
};

const MergeLidPhantomContactsService = async ({
  companyId,
  lid,
  limitGroups,
  dryRun = true
}: MergeParams = {}): Promise<PhantomMergeReport> => {
  const report: PhantomMergeReport = {
    dryRun,
    scannedContacts: 0,
    scannedGroups: 0,
    mergedGroups: 0,
    deletedContacts: 0,
    movedReferences: 0,
    entries: [],
    skipped: []
  };

  const where: any = {
    lid: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }] }
  };
  if (companyId) where.companyId = companyId;
  if (lid) {
    const digits = normalizeLid(lid);
    where.lid = { [Op.in]: [`${digits}@lid`, digits] };
  }

  const contacts = await Contact.findAll({ where, order: [["id", "ASC"]] });

  report.scannedContacts = contacts.length;

  const groups = buildGroups(contacts);
  report.scannedGroups = groups.size;

  if (!groups.size) return report;

  const referenceColumns = dryRun ? [] : await discoverReferenceColumns();
  let processedGroups = 0;

  for (const [key, members] of groups) {
    if (limitGroups && processedGroups >= limitGroups) break;
    if (members.length < 2) continue;

    const placeholderMembers = members.filter(
      contact => classifyNumber(contact.number) === "placeholder"
    );
    // Grupo sem fantasma não precisa de consolidação.
    if (!placeholderMembers.length) continue;

    processedGroups += 1;

    const [groupCompanyId, ...digitsParts] = key.split(":");
    const digits = digitsParts.join(":");

    const winner = pickWinner(members);
    const losers = members.filter(contact => contact.id !== winner.id);

    const entry: PhantomMergeEntry = {
      companyId: Number(groupCompanyId),
      lid: `${digits}@lid`,
      winnerId: winner.id,
      winnerNumber: winner.number,
      loserIds: losers.map(contact => contact.id),
      moved: {},
      deleted: false
    };

    // Segurança: qualquer contato do grupo com número de canal do hub
    // (`zernio:*`, `email:*`) torna o grupo ambíguo. Não tocar.
    const exoticMembers = members.filter(
      contact => classifyNumber(contact.number) === "exotic"
    );
    if (exoticMembers.length) {
      entry.reason = `Grupo contém contato de canal do hub (${exoticMembers
        .map(contact => contact.number)
        .join(", ")}) — requer revisão manual`;
      report.skipped.push(entry);
      continue;
    }

    // Números reais distintos no mesmo LID podem ser pessoas diferentes.
    const distinctRealNumbers = new Set(
      members
        .filter(contact => classifyNumber(contact.number) === "real")
        .map(contact => String(contact.number))
    );
    if (distinctRealNumbers.size > 1) {
      entry.reason = `LID com ${distinctRealNumbers.size} números reais distintos — requer revisão manual`;
      report.skipped.push(entry);
      continue;
    }

    if (dryRun) {
      report.mergedGroups += 1;
      report.entries.push(entry);
      continue;
    }

    const transaction = await sequelize.transaction();

    try {
      // 1. Mover todas as referências dos perdedores.
      for (const loser of losers) {
        const uniqueMoved = await moveUniqueLinks(
          loser.id,
          winner.id,
          transaction
        );
        const moved = await moveAllReferences(
          loser.id,
          winner.id,
          referenceColumns,
          transaction
        );
        entry.moved = { ...entry.moved, ...uniqueMoved, ...moved };
      }

      // 2. Remover os perdedores ANTES de renumerar o vencedor: se um deles
      //    já usar o número interno estável, a troca colidiria na constraint.
      for (const loser of losers) {
        await loser.destroy({ transaction });
      }

      // 3. Normalizar a identidade do vencedor.
      const patch: Partial<Record<string, any>> = {};
      const winnerKind = classifyNumber(winner.number);

      // O formato do `lid` só é reescrito quando os dígitos divergem. Leitores
      // que comparam `lid` por igualdade continuam funcionando.
      if (normalizeLid(winner.lid) !== digits) {
        patch.lid = `${digits}@lid`;
      }

      if (winnerKind === "real") {
        patch.isLid = false;
        // Nunca converter um JID `@lid` legítimo: os engines whatsmeow/wacalls
        // usam `<digits>@lid` como chatId canônico. Só reparamos o JID falso
        // gerado pelo fluxo antigo (`lid-<digits>@s.whatsapp.net`).
        if (/^(lid|temp)-/i.test(String(winner.remoteJid || ""))) {
          patch.remoteJid = `${digitsOf(winner.number)}@s.whatsapp.net`;
        }
      } else {
        // Sem PN conhecido: número interno estável e JID canônico `@lid`.
        patch.isLid = true;
        if (winner.number !== `lid-${digits}`) {
          patch.number = `lid-${digits}`;
        }
        if (winner.remoteJid !== `${digits}@lid`) {
          patch.remoteJid = `${digits}@lid`;
        }
      }

      if (!winner.urlPicture) {
        const withPicture = members.find(contact => !!contact.urlPicture);
        if (withPicture?.urlPicture) patch.urlPicture = withPicture.urlPicture;
      }
      if (
        !winner.profilePicUrl ||
        /nopicture/i.test(String(winner.profilePicUrl))
      ) {
        const withProfile = members.find(
          contact =>
            contact.profilePicUrl &&
            !/nopicture/i.test(String(contact.profilePicUrl))
        );
        if (withProfile?.profilePicUrl) {
          patch.profilePicUrl = withProfile.profilePicUrl;
        }
      }
      if (
        !winner.name ||
        winner.name === winner.number ||
        /^\+?\d+$/.test(String(winner.name || ""))
      ) {
        const withName = members.find(contact => {
          const name = String(contact.name || "").trim();
          return name && name !== contact.number && !/^\+?\d+$/.test(name);
        });
        if (withName?.name) patch.name = withName.name;
      }

      if (Object.keys(patch).length) {
        await winner.update(patch, { transaction });
      }

      await transaction.commit();

      entry.deleted = true;
      report.mergedGroups += 1;
      report.deletedContacts += losers.length;
      report.movedReferences += Object.values(entry.moved).reduce(
        (total, value) => total + value,
        0
      );
      report.entries.push(entry);

      logger.info(
        `[mergeLidPhantoms] Empresa ${groupCompanyId} LID ${digits}: contatos ${losers
          .map(loser => loser.id)
          .join(",")} consolidados em ${winner.id} (${winner.number})`
      );
    } catch (error: any) {
      await transaction.rollback();
      entry.reason = `Falha ao consolidar: ${error?.message}`;
      report.skipped.push(entry);
      logger.error(
        `[mergeLidPhantoms] Falha ao consolidar empresa ${groupCompanyId} LID ${digits}: ${error?.message}`
      );
    }
  }

  return report;
};

export default MergeLidPhantomContactsService;
