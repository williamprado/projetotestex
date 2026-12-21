// Os contatos que chegam pelo hub de canais são gravados com o identificador
// no formato "<provedor>:<plataforma>:<id>" (ex.: "zernio:instagram:123456").
// O prefixo do provedor é detalhe de infraestrutura e não deve aparecer para o
// usuário do sistema — a plataforma e o id já bastam para identificar a conta.
//
// A máscara é SÓ de exibição: o identificador continua íntegro no banco e em
// todas as buscas, então o vínculo dos contatos já existentes não muda.

const HIDDEN_PROVIDER_PREFIXES = ["zernio"];

const maskChannelIdentifier = (identifier) => {
  const value = String(identifier ?? "");
  if (!value) return value;

  const [prefix, ...rest] = value.split(":");
  if (!rest.length) return value;

  return HIDDEN_PROVIDER_PREFIXES.includes(prefix.trim().toLowerCase())
    ? rest.join(":")
    : value;
};

export default maskChannelIdentifier;
