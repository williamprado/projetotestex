import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Printer } from "lucide-react";

// Pré-visualização do contrato: o HTML gerado no servidor é renderizado em
// um iframe isolado (sandbox, sem scripts) para não misturar estilos nem
// executar nada dentro do módulo.

interface Props {
  open: boolean;
  title?: string;
  html: string | null;
  loading?: boolean;
  onClose: () => void;
}

export const ContratoPreviewDialog = ({ open, title, html, loading, onClose }: Props) => {
  const [frameKey, setFrameKey] = useState(0);

  useEffect(() => {
    if (open) setFrameKey(k => k + 1);
  }, [open, html]);

  const handlePrint = () => {
    if (!html) return;
    const win = window.open("", "_blank", "noopener,width=900,height=1000");
    if (!win) return;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 300);
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-w-5xl max-h-[92vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{title || "Pré-visualização do contrato"}</DialogTitle>
          <DialogDescription>É assim que o documento chega para os signatários no Autentique.</DialogDescription>
        </DialogHeader>
        <div className="flex-1 min-h-[60vh] rounded-lg border bg-gray-100 overflow-hidden">
          {loading || !html ? (
            <div className="h-full min-h-[60vh] flex items-center justify-center text-gray-500">
              <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Gerando pré-visualização...
            </div>
          ) : (
            <iframe key={frameKey} title="Contrato" sandbox="" srcDoc={html} className="w-full h-[70vh] bg-white" />
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={handlePrint} disabled={!html}>
            <Printer className="w-4 h-4 mr-2" /> Imprimir / salvar PDF
          </Button>
          <Button onClick={onClose}>Fechar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ContratoPreviewDialog;
