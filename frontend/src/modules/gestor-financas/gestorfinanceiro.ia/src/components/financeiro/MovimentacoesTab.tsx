import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus, TrendingUp, TrendingDown } from "lucide-react";
import type { Transacao } from "@/hooks/useTransacoes";
import { isCurrentMonth } from "@/lib/timezone";

// Aba "Recebimentos" (receitas) ou "Despesas" do núcleo Financeiro: lista as
// movimentações do tipo, com alternância entre mês atual e todo o período.

interface Props {
  tipo: "receita" | "despesa";
  transacoes: Transacao[];
  loading?: boolean;
  timezone: string;
  monthLabel: string;
  onAdd: () => void;
}

const formatBRL = (value: number) =>
  (value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatDate = (value: string) => {
  if (!value) return "";
  const [y, m, d] = String(value).split("T")[0].split("-");
  return `${d}/${m}/${y}`;
};

export const MovimentacoesTab = ({ tipo, transacoes, loading, timezone, monthLabel, onAdd }: Props) => {
  const [scope, setScope] = useState<"mes" | "todos">("mes");
  const isReceita = tipo === "receita";

  const itens = useMemo(() => {
    const doTipo = transacoes.filter((t) => t.tipo === tipo);
    const filtrados = scope === "mes" ? doTipo.filter((t) => isCurrentMonth(t.data, timezone)) : doTipo;
    return filtrados.sort((a, b) => String(b.data).localeCompare(String(a.data)));
  }, [transacoes, tipo, scope, timezone]);

  const total = itens.reduce((acc, t) => acc + Number(t.valor || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg md:text-xl font-bold text-gray-900">
            {isReceita ? "Recebimentos" : "Despesas"}
            {scope === "mes" ? ` de ${monthLabel}` : " de todo o período"}
          </h2>
          <p className="text-sm text-gray-600">
            {itens.length} lançamento(s) somando{" "}
            <span className={isReceita ? "text-green-700 font-semibold" : "text-red-600 font-semibold"}>
              {formatBRL(total)}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden">
            <button
              type="button"
              className={`px-3 py-1.5 text-sm ${scope === "mes" ? "bg-wa-green text-white" : "bg-white text-gray-700"}`}
              onClick={() => setScope("mes")}
            >
              Mês atual
            </button>
            <button
              type="button"
              className={`px-3 py-1.5 text-sm ${scope === "todos" ? "bg-wa-green text-white" : "bg-white text-gray-700"}`}
              onClick={() => setScope("todos")}
            >
              Todo o período
            </button>
          </div>
          <Button
            onClick={onAdd}
            className={isReceita ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"}
          >
            <Plus className="w-4 h-4 mr-2" />
            {isReceita ? "Nova receita" : "Nova despesa"}
          </Button>
        </div>
      </div>

      <Card className="overflow-x-auto">
        {loading ? (
          <div className="p-6 text-sm text-gray-500 text-center">Carregando...</div>
        ) : itens.length === 0 ? (
          <div className="p-8 text-sm text-gray-500 text-center">
            Nenhum lançamento {scope === "mes" ? "neste mês" : "registrado"}.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-600 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Descrição</th>
                <th className="text-left px-4 py-3">Categoria</th>
                <th className="text-left px-4 py-3">Data</th>
                <th className="text-right px-4 py-3">Valor</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((t) => (
                <tr key={`${t.tipo}-${t.id}`} className="border-t border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900 flex items-center gap-2">
                    {isReceita ? (
                      <TrendingUp className="w-4 h-4 text-green-600" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-red-600" />
                    )}
                    {t.descricao}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{t.categorias?.nome || "Sem categoria"}</td>
                  <td className="px-4 py-3 text-gray-600">{formatDate(t.data)}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${isReceita ? "text-green-700" : "text-red-600"}`}>
                    {isReceita ? "+ " : "- "}
                    {formatBRL(Number(t.valor || 0))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
};

export default MovimentacoesTab;
