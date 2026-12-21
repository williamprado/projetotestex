import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

// Trava uma classe de erro que derruba o processo inteiro na subida.
//
// O Node respeita o campo "exports" do package.json: importar um arquivo
// interno de uma dependência ("cheerio/dist/commonjs/slim.js") estoura
// ERR_PACKAGE_PATH_NOT_EXPORTED e o container não sobe. O resolvedor do Jest é
// permissivo e aceita o mesmo caminho, então teste comum passa e o erro só
// aparece em produção — foi exatamente o que aconteceu na v1.9.858.
//
// Aqui a checagem usa o require.resolve do próprio Node, que aplica as mesmas
// regras da produção.

const SRC = path.resolve(__dirname, "..");

// Pacote seguido de caminho: "pacote/sub" ou "@escopo/pacote/sub". Import do
// pacote pelo nome, que é o certo, não casa.
const SUBPATH_IMPORT =
  /(?:require\(|from\s+)["'](@[\w.-]+\/[\w.-]+\/[^"']+|[a-z][\w.-]*\/[^"'@][^"']*)["']/g;

const listFiles = (dir: string): string[] => {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      out.push(...listFiles(full));
    } else if (entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
};

// A resolução TEM de rodar num Node separado. O require.resolve de dentro do
// teste passa pelo resolvedor do Jest, que é justamente o permissivo: com ele,
// o import que derrubou a produção passava no teste sem reclamar.
const resolveComNodeDeVerdade = (
  especificadores: string[]
): Record<string, string> => {
  if (!especificadores.length) return {};

  const script = `
    const lista = ${JSON.stringify(especificadores)};
    const erros = {};
    for (const item of lista) {
      try {
        require.resolve(item, { paths: [process.cwd()] });
      } catch (err) {
        if (err && err.code === "ERR_PACKAGE_PATH_NOT_EXPORTED") {
          erros[item] = "não é exportado pelo pacote";
        }
      }
    }
    process.stdout.write(JSON.stringify(erros));
  `;

  const saida = execFileSync(process.execPath, ["-e", script], {
    cwd: path.resolve(SRC, ".."),
    encoding: "utf-8"
  });
  return JSON.parse(saida || "{}");
};

describe("importes de dependência resolvem pelas regras do Node", () => {
  it("nenhum arquivo aponta para caminho interno recusado pelo pacote", () => {
    const porEspecificador = new Map<string, string[]>();

    for (const file of listFiles(SRC)) {
      const content = fs.readFileSync(file, "utf-8");
      let match: RegExpExecArray | null;
      SUBPATH_IMPORT.lastIndex = 0;

      while ((match = SUBPATH_IMPORT.exec(content)) !== null) {
        const specifier = match[1];
        if (specifier.startsWith(".") || specifier.startsWith("/")) continue;

        const arquivos = porEspecificador.get(specifier) || [];
        arquivos.push(path.relative(SRC, file));
        porEspecificador.set(specifier, arquivos);
      }
    }

    const recusados = resolveComNodeDeVerdade([...porEspecificador.keys()]);

    const problemas = Object.keys(recusados).flatMap(specifier =>
      (porEspecificador.get(specifier) || []).map(
        arquivo => `${arquivo}: "${specifier}" ${recusados[specifier]}`
      )
    );

    expect(problemas).toEqual([]);
  });
});
