import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FileText, FileCode2, Loader2, Trash2, Upload, ExternalLink } from "lucide-react";
import { gestorFinancasApiUpload } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

// Registro da nota fiscal emitida no site do emissor: número, chave de
// acesso, tomador, valor, data de emissão e os arquivos (PDF e XML). Fica
// vinculada à fatura paga escolhida em "Aguardando emissão" ou pode ser
// registrada avulsa. Upload via multipart para /financeiro/notas-fiscais.

export type FaturaResumo = {
  id: number;
  descricao?: string;
  valor?: string | number;
  status?: string;
  dataPagamento?: string | null;
  dataVencimento?: string | null;
  clientId?: number | null;
  leadId?: number | null;
  client?: { id?: number; name?: string; companyName?: string; document?: string; email?: string } | null;
  lead?: { id?: number; name?: string; email?: string; phone?: string } | null;
};

export type NotaFiscalRecord = {
  id: number;
  numero: string;
  chaveAcesso?: string | null;
  tomador?: string;
  tomadorDocumento?: string | null;
  descricao?: string | null;
  valor: string | number;
  dataEmissao?: string | null;
  pdfFilename?: string | null;
  pdfOriginalName?: string | null;
  pdfUrl?: string | null;
  xmlFilename?: string | null;
  xmlOriginalName?: string | null;
  xmlUrl?: string | null;
  observacoes?: string | null;
  faturaId?: number | null;
  clientId?: number | null;
  leadId?: number | null;
  fatura?: FaturaResumo | null;
  client?: FaturaResumo["client"];
  lead?: FaturaResumo["lead"];
  createdAt?: string;
};

interface Props {
  open: boolean;
  onClose: () => void;
  nota?: NotaFiscalRecord | null;
  fatura?: FaturaResumo | null;
  emissorUrl?: string;
  onSaved: (nota: NotaFiscalRecord, created: boolean) => void;
}

const todayIso = () => new Date().toISOString().substring(0, 10);

const tomadorFromFatura = (fatura?: FaturaResumo | null) =>
  fatura?.client?.name || fatura?.client?.companyName || fatura?.lead?.name || "";

const emptyForm = {
  numero: "",
  chaveAcesso: "",
  tomador: "",
  tomadorDocumento: "",
  descricao: "",
  valor: "",
  dataEmissao: todayIso(),
  observacoes: ""
};

export const NotaFiscalFormModal = ({ open, onClose, nota, fatura, emissorUrl, onSaved }: Props) => {
  const { toast } = useToast();
  const [form, setForm] = useState({ ...emptyForm });
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [xmlFile, setXmlFile] = useState<File | null>(null);
  const [removePdf, setRemovePdf] = useState(false);
  const [removeXml, setRemoveXml] = useState(false);
  const [saving, setSaving] = useState(false);
  const pdfInput = useRef<HTMLInputElement | null>(null);
  const xmlInput = useRef<HTMLInputElement | null>(null);

  const isEdit = Boolean(nota?.id);
  const linkedFatura = nota?.fatura || fatura || null;

  useEffect(() => {
    if (!open) return;
    setPdfFile(null);
    setXmlFile(null);
    setRemovePdf(false);
    setRemoveXml(false);
    if (nota) {
      setForm({
        numero: nota.numero || "",
        chaveAcesso: nota.chaveAcesso || "",
        tomador: nota.tomador || "",
        tomadorDocumento: nota.tomadorDocumento || "",
        descricao: nota.descricao || "",
        valor: nota.valor !== undefined && nota.valor !== null ? String(Number(nota.valor).toFixed(2)) : "",
        dataEmissao: nota.dataEmissao ? String(nota.dataEmissao).substring(0, 10) : todayIso(),
        observacoes: nota.observacoes || ""
      });
    } else {
      setForm({
        ...emptyForm,
        dataEmissao: todayIso(),
        tomador: tomadorFromFatura(fatura),
        tomadorDocumento: fatura?.client?.document || "",
        descricao: fatura?.descricao || "",
        valor: fatura?.valor !== undefined && fatura?.valor !== null ? String(Number(fatura.valor).toFixed(2)) : ""
      });
    }
  }, [open, nota, fatura]);

  const set = (key: keyof typeof emptyForm, value: string) => setForm(prev => ({ ...prev, [key]: value }));

  const handleSubmit = async () => {
    if (!form.numero.trim()) {
      toast({ title: "Informe o número da nota", variant: "destructive" });
      return;
    }
    if (!isEdit && !pdfFile && !xmlFile) {
      toast({ title: "Anexe o PDF da nota (ou o XML)", description: "A nota emitida no site do emissor precisa ficar guardada aqui.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const data = new FormData();
      data.append("numero", form.numero.trim());
      data.append("chaveAcesso", form.chaveAcesso.trim());
      data.append("tomador", form.tomador.trim());
      data.append("tomadorDocumento", form.tomadorDocumento.trim());
      data.append("descricao", form.descricao.trim());
      data.append("valor", form.valor.trim());
      data.append("dataEmissao", form.dataEmissao || "");
      data.append("observacoes", form.observacoes.trim());
      if (!isEdit) {
        if (fatura?.id) data.append("faturaId", String(fatura.id));
        if (fatura?.clientId || fatura?.client?.id) data.append("clientId", String(fatura.clientId || fatura.client?.id));
        if (fatura?.leadId || fatura?.lead?.id) data.append("leadId", String(fatura.leadId || fatura.lead?.id));
      }
      if (pdfFile) data.append("pdf", pdfFile);
      if (xmlFile) data.append("xml", xmlFile);
      if (isEdit && removePdf && !pdfFile) data.append("removePdf", "true");
      if (isEdit && removeXml && !xmlFile) data.append("removeXml", "true");

      const response: any = await gestorFinancasApiUpload(
        isEdit ? `/financeiro/notas-fiscais/${nota!.id}` : "/financeiro/notas-fiscais",
        data,
        isEdit ? "PUT" : "POST"
      );
      if (response?.error) throw response.error;
      toast({ title: isEdit ? `Nota ${response.numero} atualizada` : `Nota ${response.numero} anexada` });
      onSaved(response, !isEdit);
      onClose();
    } catch (err: any) {
      const message = String(err?.message || "");
      toast({
        title: "Não foi possível salvar a nota",
        description: message.includes("ALREADY_HAS_NOTA") ? "Esta fatura já tem uma nota anexada." : message || "Tente novamente.",
        variant: "destructive"
      });
    } finally {
      setSaving(false);
    }
  };

  const fileRow = (
    label: string,
    icon: JSX.Element,
    accept: string,
    file: File | null,
    setFile: (f: File | null) => void,
    inputRef: React.MutableRefObject<HTMLInputElement | null>,
    existingName?: string | null,
    existingUrl?: string | null,
    removed?: boolean,
    setRemoved?: (v: boolean) => void
  ) => (
    <div className="rounded-lg border border-dashed border-gray-300 p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-gray-800">
          {icon}
          {label}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={e => {
            const next = e.target.files?.[0] || null;
            setFile(next);
            if (next && setRemoved) setRemoved(false);
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
          <Upload className="w-4 h-4 mr-1" /> {file || (existingName && !removed) ? "Trocar" : "Escolher"}
        </Button>
      </div>
      {file ? (
        <div className="flex items-center justify-between text-xs text-gray-600">
          <span className="truncate">{file.name} · {(file.size / 1024).toFixed(0)} KB</span>
          <button type="button" className="text-red-600 hover:text-red-700" onClick={() => setFile(null)} title="Remover seleção">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ) : existingName && !removed ? (
        <div className="flex items-center justify-between text-xs text-gray-600">
          {existingUrl ? (
            <a href={existingUrl} target="_blank" rel="noopener noreferrer" className="truncate text-blue-600 hover:underline inline-flex items-center gap-1">
              {existingName} <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <span className="truncate">{existingName}</span>
          )}
          {setRemoved && (
            <button type="button" className="text-red-600 hover:text-red-700" onClick={() => setRemoved(true)} title="Remover arquivo">
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        <span className="text-xs text-gray-400">{removed ? "Arquivo será removido ao salvar." : "Nenhum arquivo selecionado."}</span>
      )}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Nota fiscal ${nota?.numero}` : "Anexar nota fiscal emitida"}</DialogTitle>
          <DialogDescription>
            {linkedFatura
              ? `Fatura #${linkedFatura.id} · ${linkedFatura.descricao || ""} · ${Number(linkedFatura.valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`
              : "Registre aqui a NFS-e emitida no site do emissor e guarde o PDF/XML junto da fatura."}
          </DialogDescription>
        </DialogHeader>

        {!isEdit && emissorUrl && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span>Ainda não emitiu? Abra o emissor, gere a nota e volte aqui para anexar o arquivo.</span>
            <Button type="button" size="sm" variant="outline" className="border-emerald-300" onClick={() => window.open(emissorUrl, "_blank", "noopener")}>
              <ExternalLink className="w-4 h-4 mr-1" /> Abrir emissor de NFS-e
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1">
            <Label htmlFor="nf-numero">Número da NFS-e *</Label>
            <Input id="nf-numero" value={form.numero} onChange={e => set("numero", e.target.value)} placeholder="Ex.: 2026000123" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="nf-emissao">Data de emissão</Label>
            <Input id="nf-emissao" type="date" value={form.dataEmissao} onChange={e => set("dataEmissao", e.target.value)} />
          </div>
          <div className="space-y-1 md:col-span-2">
            <Label htmlFor="nf-chave">Chave de acesso (opcional)</Label>
            <Input id="nf-chave" value={form.chaveAcesso} onChange={e => set("chaveAcesso", e.target.value)} placeholder="Código de verificação / chave de acesso da nota" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="nf-tomador">Tomador (cliente)</Label>
            <Input id="nf-tomador" value={form.tomador} onChange={e => set("tomador", e.target.value)} placeholder="Nome ou razão social" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="nf-doc">CPF/CNPJ do tomador</Label>
            <Input id="nf-doc" value={form.tomadorDocumento} onChange={e => set("tomadorDocumento", e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="nf-valor">Valor (R$)</Label>
            <Input id="nf-valor" inputMode="decimal" value={form.valor} onChange={e => set("valor", e.target.value)} placeholder="0,00" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="nf-desc">Descrição do serviço</Label>
            <Input id="nf-desc" value={form.descricao} onChange={e => set("descricao", e.target.value)} />
          </div>

          <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3">
            {fileRow("PDF da nota", <FileText className="w-4 h-4 text-red-600" />, ".pdf,application/pdf,.png,.jpg,.jpeg", pdfFile, setPdfFile, pdfInput, nota?.pdfOriginalName, nota?.pdfUrl, removePdf, setRemovePdf)}
            {fileRow("XML da nota (opcional)", <FileCode2 className="w-4 h-4 text-blue-600" />, ".xml,text/xml,application/xml", xmlFile, setXmlFile, xmlInput, nota?.xmlOriginalName, nota?.xmlUrl, removeXml, setRemoveXml)}
          </div>

          <div className="space-y-1 md:col-span-2">
            <Label htmlFor="nf-obs">Observações</Label>
            <Textarea id="nf-obs" rows={2} value={form.observacoes} onChange={e => set("observacoes", e.target.value)} />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button className="bg-green-600 hover:bg-green-700" onClick={handleSubmit} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
            {isEdit ? "Salvar alterações" : "Anexar nota"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default NotaFiscalFormModal;
