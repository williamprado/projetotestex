import { toast } from "react-toastify";
import { downloadMedia } from "./utils/mediaUrl";

// Compatibilidade com o botão antigo de download do MessagesList/VideoPreview.
// Todo download passa pelo mesmo caminho (proxy autenticado), que salva o
// arquivo direto no computador em vez de abrir outra aba.
async function downloadResource(url, filename) {
    try {
        await downloadMedia(url, filename);
    } catch (e) {
        console.error("Erro ao baixar arquivo:", e);
        toast.error("Não foi possível baixar o arquivo.");
    }
}

const insertNineDigitBrazilianPhoneNumber = (number) => {
    if (number.length === 12) {
        return number.slice(0, 4) + '9' + number.slice(4);
    }
    return number;
}


export { downloadResource, insertNineDigitBrazilianPhoneNumber }
