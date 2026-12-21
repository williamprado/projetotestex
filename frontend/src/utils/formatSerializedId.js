import { FormatMask } from './FormatMask';
import maskChannelIdentifier from './maskChannelIdentifier';

const formatSerializedId = (serializedId) => {
  const formatMask = new FormatMask();
  // Contatos do hub de canais chegam como "<provedor>:<plataforma>:<id>":
  // escondemos o provedor e mostramos o identificador como veio, sem tentar
  // aplicar máscara de telefone.
  const masked = maskChannelIdentifier(serializedId);
  if (masked !== serializedId) {
    return masked;
  }

  const number = serializedId?.replace('@c.us', '');

  return formatMask.setPhoneFormatMask(number)?.replace('+55', '🇧🇷');
};

export default formatSerializedId;
