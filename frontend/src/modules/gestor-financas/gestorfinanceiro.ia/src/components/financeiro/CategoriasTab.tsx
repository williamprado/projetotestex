import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Trash2, Plus } from "lucide-react";
import { useCategorias } from "@/hooks/useCategorias";
import { useToast } from "@/hooks/use-toast";

// Aba "Categorias" do núcleo Financeiro: criação rápida (nome + entrada ou
// saída) e listas de categorias de entrada e de saída com exclusão.

const CORES_ENTRADA = ["#16a34a", "#0ea5e9", "#22c55e", "#14b8a6", "#84cc16"];
const CORES_SAIDA = ["#ef4444", "#f97316", "#dc2626", "#e11d48", "#f59e0b"];

export const CategoriasTab = () => {
  const { categoriasReceita, categoriasDespesa, createCategoria, deleteCategoria, loading } = useCategorias();
  const { toast } = useToast();
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<"receita" | "despesa">("despesa");
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    const name = nome.trim();
    if (!name) {
      toast({ title: "Informe o nome da categoria", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const paleta = tipo === "receita" ? CORES_ENTRADA : CORES_SAIDA;
      const count = tipo === "receita" ? categoriasReceita.length : categoriasDespesa.length;
      await createCategoria({
        nome: name,
        tipo,
        cor: paleta[count % paleta.length],
        icone: tipo === "receita" ? "trending-up" : "trending-down",
      } as any);
      setNome("");
    } finally {
      setSaving(false);
    }
  };

  const renderList = (titulo: string, cor: string, itens: { id: string; nome: string; cor?: string }[]) => (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cor }} />
        <h3 className="font-semibold text-gray-900">{titulo}</h3>
        <span className="text-xs text-gray-500">({itens.length})</span>
      </div>
      {itens.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhuma categoria ainda.</p>
      ) : (
        <ul className="space-y-2">
          {itens.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2"
            >
              <span className="flex items-center gap-2 text-sm text-gray-800">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.cor || cor }} />
                {c.nome}
              </span>
              <button
                type="button"
                className="text-gray-400 hover:text-red-600"
                title="Excluir categoria"
                onClick={() => deleteCategoria(c.id)}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h3 className="font-semibold text-gray-900 mb-3">Nova categoria</h3>
        <div className="flex flex-col md:flex-row gap-2">
          <Input
            placeholder="Nome da categoria"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAdd();
            }}
          />
          <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden shrink-0">
            <button
              type="button"
              className={`px-4 py-2 text-sm ${tipo === "receita" ? "bg-green-600 text-white" : "bg-white text-gray-700"}`}
              onClick={() => setTipo("receita")}
            >
              Entrada
            </button>
            <button
              type="button"
              className={`px-4 py-2 text-sm ${tipo === "despesa" ? "bg-red-600 text-white" : "bg-white text-gray-700"}`}
              onClick={() => setTipo("despesa")}
            >
              Saída
            </button>
          </div>
          <Button onClick={handleAdd} disabled={saving || loading} className="bg-wa-green hover:bg-wa-green-dark shrink-0">
            <Plus className="w-4 h-4 mr-2" />
            Adicionar
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {renderList("Categorias de entrada", "#16a34a", categoriasReceita)}
        {renderList("Categorias de saída", "#ef4444", categoriasDespesa)}
      </div>
    </div>
  );
};

export default CategoriasTab;
