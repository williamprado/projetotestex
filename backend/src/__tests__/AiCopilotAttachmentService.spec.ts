import fs from "fs";
import {
  analyzeCopilotAttachments,
  resolveLocalAttachmentPath,
  saveCopilotAttachment
} from "../services/AiCopilotService/AiCopilotAttachmentService";
import { readDocumentWithChain, readMediaWithChain } from "../services/AIProviderService/AiMediaService";

jest.mock("../services/AIProviderService/AiMediaService", () => ({
  readDocumentWithChain: jest.fn(),
  readMediaWithChain: jest.fn()
}));

const mediaReader = readMediaWithChain as jest.Mock;
const documentReader = readDocumentWithChain as jest.Mock;

describe("AiCopilotAttachmentService global media routing", () => {
  const companyId = 987654;
  const savedPaths: string[] = [];

  afterEach(() => {
    savedPaths.splice(0).forEach(file => fs.rmSync(file, { force: true }));
    mediaReader.mockReset();
    documentReader.mockReset();
  });

  it("sends local company images through the global media chain", async () => {
    mediaReader.mockResolvedValue({ text: "A imagem mostra um gráfico." , provider: "nvidia", model: "vision" });
    const attachment = await saveCopilotAttachment({
      companyId,
      buffer: Buffer.from("fake-image"),
      mimetype: "image/png",
      originalname: "grafico.png"
    });
    const localPath = resolveLocalAttachmentPath(companyId, attachment.url);
    expect(localPath).toBeTruthy();
    savedPaths.push(localPath as string);

    const context = await analyzeCopilotAttachments(companyId, [attachment]);

    expect(mediaReader).toHaveBeenCalledWith(
      Buffer.from("fake-image").toString("base64"),
      "image/png",
      expect.objectContaining({ prompt: expect.stringContaining("Analise esta imagem") })
    );
    expect(context).toContain("A imagem mostra um gráfico.");
    expect(context).toContain("nvidia/vision");
    expect(documentReader).not.toHaveBeenCalled();
  });

  it("sends local PDFs through the global document chain", async () => {
    documentReader.mockResolvedValue({ text: "Documento com dados de faturamento.", provider: "gemini", model: "flash", via: "media_text" });
    const attachment = await saveCopilotAttachment({
      companyId,
      buffer: Buffer.from("fake-pdf"),
      mimetype: "application/pdf",
      originalname: "relatorio.pdf"
    });
    const localPath = resolveLocalAttachmentPath(companyId, attachment.url);
    expect(localPath).toBeTruthy();
    savedPaths.push(localPath as string);

    const context = await analyzeCopilotAttachments(companyId, [attachment]);

    expect(documentReader).toHaveBeenCalledWith(
      Buffer.from("fake-pdf"),
      expect.objectContaining({ prompt: expect.stringContaining("Leia este PDF") })
    );
    expect(context).toContain("Documento com dados de faturamento.");
    expect(context).toContain("gemini/flash");
    expect(mediaReader).not.toHaveBeenCalled();
  });

  it("does not fetch arbitrary remote attachments", async () => {
    const context = await analyzeCopilotAttachments(companyId, [{
      url: "https://example.invalid/image.png",
      mimetype: "image/png",
      name: "external.png"
    }]);

    expect(context).toContain("conteúdo não disponível");
    expect(mediaReader).not.toHaveBeenCalled();
    expect(documentReader).not.toHaveBeenCalled();
  });
});
