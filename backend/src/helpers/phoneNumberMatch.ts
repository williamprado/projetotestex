// Comparação de telefone brasileiro tolerante ao nono dígito e ao código do
// país. O mesmo celular chega escrito de formas diferentes conforme a origem:
// o gestor digita 55 77 9 8827-2902, o WhatsApp entrega 55 77 8827-2902.
// O nono dígito entra DEPOIS do DDD, no meio do número — comparar o final não
// alcança essa diferença, e comparar só os últimos dígitos ainda confunde
// DDDs distintos que terminam igual.

export const onlyDigits = (value?: string | null): string =>
  String(value || "").replace(/\D/g, "");

// Todas as formas equivalentes do mesmo número: com e sem DDI, com e sem o
// nono dígito. Números fora do formato de celular brasileiro (curtos, de
// outros países) ficam como vieram.
export const phoneVariants = (value?: string | null): Set<string> => {
  const digits = onlyDigits(value);
  const variants = new Set<string>();
  if (!digits) return variants;

  variants.add(digits);

  const national = digits.startsWith("55") ? digits.slice(2) : digits;

  if (national.length === 10 || national.length === 11) {
    const ddd = national.slice(0, 2);
    const rest = national.slice(2);

    const semNove =
      rest.length === 9 && rest.startsWith("9") ? rest.slice(1) : rest;
    const comNove = rest.length === 8 ? `9${rest}` : rest;

    [semNove, comNove].forEach(numero => {
      variants.add(`${ddd}${numero}`);
      variants.add(`55${ddd}${numero}`);
    });
  }

  return variants;
};

export const phoneNumberMatches = (
  allowed?: string | null,
  incoming?: string | null
): boolean => {
  const a = phoneVariants(allowed);
  const b = phoneVariants(incoming);
  if (!a.size || !b.size) return false;

  for (const variant of Array.from(a)) {
    if (b.has(variant)) return true;
  }

  return false;
};

export default phoneNumberMatches;
