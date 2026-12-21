import { QueryTypes, Transaction } from "sequelize";
import sequelize from "../../database";
import AppError from "../../errors/AppError";

export const query = async (
  statement: string,
  params: any,
  transaction?: Transaction
): Promise<any[]> =>
  sequelize.query<any>(statement, {
    replacements: params,
    transaction,
    type: QueryTypes.SELECT
  });
export const id = (value: any): number => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0)
    throw new AppError("Identificador inválido.", 400);
  return n;
};
export const locked = async <T>(
  companyId: number,
  action: (tx: Transaction) => Promise<T>
): Promise<T> =>
  sequelize.transaction(async tx => {
    await query(
      "SELECT pg_advisory_xact_lock(71245,:companyId)",
      { companyId },
      tx
    );
    return action(tx);
  });
export const owned = async (
  table: "quick_reply_groups" | "quick_reply_stages" | "quick_replies",
  companyId: number,
  value: any,
  tx?: Transaction
) => {
  const [row] = await query(
    `SELECT * FROM ${table} WHERE id=:id AND "companyId"=:companyId`,
    { id: id(value), companyId },
    tx
  );
  if (!row) throw new AppError("Registro não encontrado nesta empresa.", 404);
  return row;
};
export const destination = async (
  companyId: number,
  group: any,
  stage: any,
  tx?: Transaction,
  legacy = false
) => {
  if (group === null || group === "" || group === undefined) {
    if (stage !== undefined && stage !== null && stage !== "")
      throw new AppError("Resposta avulsa não pode ter etapa.", 400);
    return { groupId: null, stageId: null };
  }
  const g = await owned("quick_reply_groups", companyId, group, tx);
  if ((stage === undefined || stage === "") && legacy) {
    const [initial] = await query(
      'SELECT * FROM quick_reply_stages WHERE "companyId"=:companyId AND "groupId"=:groupId ORDER BY "sortOrder",id LIMIT 1',
      { companyId, groupId: g.id },
      tx
    );
    stage = initial?.id;
  }
  const s = await owned("quick_reply_stages", companyId, stage, tx);
  if (s.groupId !== g.id)
    throw new AppError("Etapa não pertence ao funil selecionado.", 400);
  return { groupId: g.id, stageId: s.id };
};
export const nextOrder = async (
  companyId: number,
  stageId: number | null,
  tx?: Transaction
) => {
  const [r] = await query(
    'SELECT COALESCE(MAX("sortOrder"),-1)+1 AS position FROM quick_replies WHERE "companyId"=:companyId AND "stageId" IS NOT DISTINCT FROM :stageId',
    { companyId, stageId },
    tx
  );
  return Number(r.position);
};
export const moveReply = async (companyId: number, replyId: any, body: any) =>
  locked(companyId, async tx => {
    const reply = await owned("quick_replies", companyId, replyId, tx);
    const dest = await destination(companyId, body.groupId, body.stageId, tx);
    if (body.expected) {
      const currentSource = await query(
        'SELECT id FROM quick_replies WHERE "companyId"=:companyId AND "stageId" IS NOT DISTINCT FROM :stageId ORDER BY "sortOrder",id',
        { companyId, stageId: reply.stageId },
        tx
      );
      const currentTarget = await query(
        'SELECT id FROM quick_replies WHERE "companyId"=:companyId AND "stageId" IS NOT DISTINCT FROM :stageId ORDER BY "sortOrder",id',
        { companyId, stageId: dest.stageId },
        tx
      );
      if (
        JSON.stringify(currentSource.map(r => r.id)) !==
          JSON.stringify(body.expected.sourceIds) ||
        JSON.stringify(currentTarget.map(r => r.id)) !==
          JSON.stringify(body.expected.targetIds)
      )
        throw new AppError("O quadro mudou. Atualize antes de reordenar.", 409);
    }
    const targets = await query(
      'SELECT id FROM quick_replies WHERE "companyId"=:companyId AND "stageId" IS NOT DISTINCT FROM :stageId AND id<>:id ORDER BY "sortOrder",id',
      { companyId, stageId: dest.stageId, id: reply.id },
      tx
    );
    const position =
      body.index === undefined ? targets.length : Number(body.index);
    if (
      !Number.isInteger(position) ||
      position < 0 ||
      position > targets.length
    )
      throw new AppError("Posição inválida. Atualize o quadro.", 409);
    targets.splice(position, 0, { id: reply.id });
    await query(
      'UPDATE quick_replies SET "groupId"=:groupId,"stageId"=:stageId,"updatedAt"=now() WHERE id=:id AND "companyId"=:companyId RETURNING id',
      { ...dest, companyId, id: reply.id },
      tx
    );
    for (let i = 0; i < targets.length; i++)
      await query(
        'UPDATE quick_replies SET "sortOrder"=:position WHERE id=:id AND "companyId"=:companyId RETURNING id',
        { position: i, id: targets[i].id, companyId },
        tx
      );
    return { moved: true };
  });
export const deleteContainer = async (
  companyId: number,
  table: "quick_reply_groups" | "quick_reply_stages",
  value: any,
  body: any
) =>
  locked(companyId, async tx => {
    const row = await owned(table, companyId, value, tx);
    const field = table === "quick_reply_groups" ? "groupId" : "stageId";
    const replies = await query(
      `SELECT id FROM quick_replies WHERE "companyId"=:companyId AND "${field}"=:id ORDER BY "sortOrder",id`,
      { companyId, id: row.id },
      tx
    );
    if (replies.length) {
      if (!Object.prototype.hasOwnProperty.call(body, "destination"))
        throw new AppError(
          "Escolha o destino das respostas antes de excluir.",
          400
        );
      const d = body.destination;
      if (
        !d ||
        typeof d !== "object" ||
        !Object.prototype.hasOwnProperty.call(d, "groupId")
      )
        throw new AppError("Destino explícito obrigatório.", 400);
      const dest = await destination(companyId, d.groupId, d.stageId, tx);
      if (
        (field === "groupId" && dest.groupId === row.id) ||
        (field === "stageId" && dest.stageId === row.id)
      )
        throw new AppError("Escolha outro destino.", 400);
      let position = await nextOrder(companyId, dest.stageId, tx);
      for (const r of replies)
        await query(
          'UPDATE quick_replies SET "groupId"=:groupId,"stageId"=:stageId,"sortOrder"=:position,"updatedAt"=now() WHERE id=:id AND "companyId"=:companyId RETURNING id',
          { ...dest, position: position++, id: r.id, companyId },
          tx
        );
    }
    if (field === "groupId")
      await query(
        'DELETE FROM quick_reply_stages WHERE "groupId"=:id AND "companyId"=:companyId RETURNING id',
        { id: row.id, companyId },
        tx
      );
    await query(
      `DELETE FROM ${table} WHERE id=:id AND "companyId"=:companyId RETURNING id`,
      { id: row.id, companyId },
      tx
    );
    return { removed: true, relocated: replies.length };
  });
