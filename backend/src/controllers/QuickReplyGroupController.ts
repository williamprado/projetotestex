import { Request, Response } from "express";
import AppError from "../errors/AppError";
import {
  query,
  locked,
  owned,
  id,
  deleteContainer
} from "../services/QuickReplyService/Organization";

const fields = (body: any) => {
  const name = String(body.name || "").trim(),
    description = String(body.description || "").trim();
  if (!name || name.length > 120 || description.length > 1000)
    throw new AppError(
      "Informe nome (até 120 caracteres) e descrição (até 1000).",
      400
    );
  const sortOrder =
    body.sortOrder === undefined ? null : Number(body.sortOrder);
  if (
    sortOrder !== null &&
    (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 1000000)
  )
    throw new AppError("Ordenação inválida.", 400);
  return { name, description, sortOrder };
};
export const index = async (req: Request, res: Response) =>
  res.json(
    await query(
      'SELECT * FROM quick_reply_groups WHERE "companyId"=:companyId ORDER BY "sortOrder",id',
      { companyId: req.user.companyId }
    )
  );
export const stages = async (req: Request, res: Response) =>
  res.json(
    await query(
      'SELECT * FROM quick_reply_stages WHERE "companyId"=:companyId ORDER BY "sortOrder",id',
      { companyId: req.user.companyId }
    )
  );
const save = async (req: Request, stage: boolean) =>
  locked(req.user.companyId, async tx => {
    const companyId = req.user.companyId,
      f = fields(req.body),
      table = stage ? "quick_reply_stages" : "quick_reply_groups";
    if (req.params.id) {
      const current = await owned(table, companyId, req.params.id, tx);
      const [saved] = await query(
        `UPDATE ${table} SET name=:name,description=:description,"sortOrder"=:sortOrder,"updatedAt"=now() WHERE id=:id AND "companyId"=:companyId RETURNING *`,
        {
          ...f,
          sortOrder: f.sortOrder ?? current.sortOrder,
          id: current.id,
          companyId
        },
        tx
      );
      return saved;
    }
    const groupId = stage
      ? (await owned("quick_reply_groups", companyId, req.body.groupId, tx)).id
      : null;
    const [last] = await query(
      `SELECT COALESCE(MAX("sortOrder"),-1)+1 AS position FROM ${table} WHERE "companyId"=:companyId ${
        stage ? 'AND "groupId"=:groupId' : ""
      }`,
      { companyId, groupId },
      tx
    );
    const [saved] = await query(
      stage
        ? 'INSERT INTO quick_reply_stages("companyId","groupId",name,description,"sortOrder") VALUES(:companyId,:groupId,:name,:description,:sortOrder) RETURNING *'
        : 'INSERT INTO quick_reply_groups("companyId",name,description,"sortOrder","stagesInitialized","createdAt","updatedAt") VALUES(:companyId,:name,:description,:sortOrder,true,now(),now()) RETURNING *',
      {
        ...f,
        companyId,
        groupId,
        sortOrder: f.sortOrder ?? Number(last.position)
      },
      tx
    );
    if (!stage)
      await query(
        'INSERT INTO quick_reply_stages("companyId","groupId",name) VALUES(:companyId,:groupId,\'Geral\') RETURNING id',
        { companyId, groupId: saved.id },
        tx
      );
    return saved;
  });
export const store = async (req: Request, res: Response) =>
  res.json(await save(req, false));
export const update = store;
export const saveStage = async (req: Request, res: Response) =>
  res.json(await save(req, true));
const reorder = async (req: Request, stage: boolean) =>
  locked(req.user.companyId, async tx => {
    const companyId = req.user.companyId,
      table = stage ? "quick_reply_stages" : "quick_reply_groups",
      items = req.body[stage ? "stages" : "groups"];
    if (
      !Array.isArray(items) ||
      items.length > 500 ||
      new Set(items.map(x => id(x.id))).size !== items.length
    )
      throw new AppError("Lista de ordenação inválida.", 400);
    const rows = [];
    for (const item of items)
      rows.push(await owned(table, companyId, item.id, tx));
    if (stage && new Set(rows.map(r => r.groupId)).size > 1)
      throw new AppError("Ordene etapas de um único funil.", 400);
    for (let i = 0; i < items.length; i++)
      await query(
        `UPDATE ${table} SET "sortOrder"=:position,"updatedAt"=now() WHERE id=:id AND "companyId"=:companyId RETURNING id`,
        { companyId, id: items[i].id, position: i },
        tx
      );
    return { sorted: true };
  });
export const sort = async (req: Request, res: Response) =>
  res.json(await reorder(req, false));
export const sortStages = async (req: Request, res: Response) =>
  res.json(await reorder(req, true));
export const remove = async (req: Request, res: Response) =>
  res.json(
    await deleteContainer(
      req.user.companyId,
      "quick_reply_groups",
      req.params.id,
      req.body || {}
    )
  );
export const removeStage = async (req: Request, res: Response) =>
  res.json(
    await deleteContainer(
      req.user.companyId,
      "quick_reply_stages",
      req.params.id,
      req.body || {}
    )
  );
