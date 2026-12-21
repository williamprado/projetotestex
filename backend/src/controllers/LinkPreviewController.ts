import { Request, Response } from "express";
import AppError from "../errors/AppError";
import { resolveLinkPreview } from "../services/LinkPreviewService/ResolveLinkPreviewService";

// Pré-visualização de link para o chat. A tela chama com o endereço que
// apareceu na mensagem (ou que o atendente está digitando) e recebe título,
// descrição e imagem já baixada.
//
// Responde 200 com preview nulo quando não há o que mostrar. Um endereço sem
// meta tags é situação normal, não erro: devolver 4xx faria a tela acender
// aviso de falha para algo que simplesmente não tem card.
export const show = async (req: Request, res: Response): Promise<Response> => {
  const url = String(req.query.url || "").trim();
  if (!url) {
    throw new AppError("Informe o endereço do link.", 400);
  }
  if (url.length > 2048) {
    return res.json({ preview: null });
  }

  const preview = await resolveLinkPreview(url);
  return res.json({ preview });
};

export default show;
