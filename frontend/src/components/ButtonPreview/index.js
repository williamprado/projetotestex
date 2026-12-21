import React, { useState } from 'react';
import { Snackbar, Paper, Typography, Divider } from "@material-ui/core";
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faReply, faPhone, faExternalLink } from '@fortawesome/free-solid-svg-icons';
import { faCopy } from '@fortawesome/free-regular-svg-icons';
import api from "../../services/api";
import copy from 'clipboard-copy'; // Biblioteca para copiar para área de transferência

const ButtonPreview = ({ titulo, descricao, textoBotao, secoes = [], botoes = [], rodape, ticketId, imagem }) => {
    const [openToast, setOpenToast] = useState(false);
    const [toastMessage, setToastMessage] = useState('');

    const effectiveSections = secoes && secoes.length > 0
        ? secoes
        : (botoes && botoes.length > 0 ? [{ titulo: "Botões", linhas: botoes }] : []);

    const handleButtonClick = async (tipo, valor, conteudo) => {
        switch (tipo) {
            case 'quick_reply':
                const message = {
                    read: 1,
                    fromMe: true,
                    mediaUrl: "",
                    body: valor,
                };
                try {
                    await api.post(`/messages/${ticketId}`, message);
                    setToastMessage(`Resposta enviada: "${valor}"`);
                    setOpenToast(true);
                } catch (err) {
                    console.error(err);
                }
                break;

            case 'cta_copy':
                if (conteudo) {
                    copy(conteudo);
                    setToastMessage("Código copiado!");
                } else {
                    setToastMessage("Nenhum conteúdo para copiar.");
                }
                setOpenToast(true);
                break;

            case 'cta_url':
                if (conteudo) {
                    window.open(conteudo, '_blank');
                } else {
                    setToastMessage("Nenhum link disponível.");
                    setOpenToast(true);
                }
                break;

            case 'cta_call':
                setToastMessage("Não é possível realizar chamadas pelo sistema, tente pelo celular.");
                setOpenToast(true);
                break;

            default:
                break;
        }
    };

    const handleCloseToast = () => {
        setOpenToast(false);
    };

    const getIcon = (tipo) => {
        switch (tipo) {
            case 'quick_reply':
                return <FontAwesomeIcon icon={faReply} style={{ fontSize: '13px', color: '#0084ff' }} />;
            case 'cta_copy':
                return <FontAwesomeIcon icon={faCopy} style={{ fontSize: '13px', color: '#0084ff' }} />;
            case 'cta_call':
                return <FontAwesomeIcon icon={faPhone} style={{ fontSize: '13px', color: '#0084ff' }} />;
            case 'cta_url':
                return <FontAwesomeIcon icon={faExternalLink} style={{ fontSize: '13px', color: '#0084ff' }} />;
            default:
                return null;
        }
    };

    const imageSrc = imagem
        ? (typeof imagem === 'string' && (imagem.startsWith('http://') || imagem.startsWith('https://') || imagem.startsWith('data:'))
            ? imagem
            : `data:image/jpeg;base64,${imagem}`)
        : null;

    return (
        <div style={{ width: '100%', maxWidth: '340px', minWidth: '240px' }}>
            {imageSrc && (
                <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                    <img
                        src={imageSrc}
                        alt="Preview"
                        style={{ width: '100%', height: 'auto', maxHeight: '220px', objectFit: 'cover', borderRadius: '10px' }}
                    />
                </div>
            )}
    
            {(titulo || descricao) && (
                <div style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(0, 0, 0, 0.02)',
                    marginBottom: '8px'
                }}>
                    {titulo && (
                        <Typography variant="subtitle2" style={{ fontWeight: 600, fontSize: 14, color: '#111b21', lineHeight: 1.4 }}>
                            {titulo}
                        </Typography>
                    )}
                    {descricao && (
                        <Typography variant="body2" style={{ fontSize: 13, color: '#667781', marginTop: '4px', lineHeight: 1.3 }}>
                            {descricao}
                        </Typography>
                    )}
                    {rodape && (
                        <span style={{ fontSize: '11px', color: '#8696a0', marginTop: '4px', display: 'block' }}>
                            {/(https?:\/\/|www\.)/.test(rodape) ? (
                                <a href={rodape} target="_blank" rel="noopener noreferrer" style={{ color: '#0084ff' }}>
                                    {rodape}
                                </a>
                            ) : (
                                rodape
                            )}
                        </span>
                    )}
                </div>
            )}
    
            {effectiveSections.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {effectiveSections.map((secao, index) => (
                        <React.Fragment key={index}>
                            {secao.linhas && secao.linhas.length > 0 ? (
                                secao.linhas.map((linha, idx) => (
                                    <Paper 
                                        key={idx} 
                                        elevation={0}
                                        style={{ 
                                            padding: '10px 14px',
                                            cursor: 'pointer', 
                                            width: '100%',
                                            borderRadius: '20px',
                                            border: '1.5px solid #0084ff',
                                            backgroundColor: '#ffffff',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: '8px',
                                            transition: 'all 0.2s ease',
                                            boxSizing: 'border-box'
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.backgroundColor = '#f0f7ff';
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.backgroundColor = '#ffffff';
                                        }}
                                        onClick={() => handleButtonClick(linha.tipo, linha.texto, linha.conteudo)}
                                    >
                                        {getIcon(linha.tipo)}
                                        <span style={{ fontWeight: 600, fontSize: 13, color: '#0084ff', textAlign: 'center' }}>
                                            {linha.texto}
                                        </span>
                                    </Paper>
                                ))
                            ) : null}
                        </React.Fragment>
                    ))}
                </div>
            )}
    
            <Snackbar
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                open={openToast}
                autoHideDuration={2000}
                onClose={handleCloseToast}
                message={toastMessage}
            />
        </div>
    );
    
};

export default ButtonPreview;
