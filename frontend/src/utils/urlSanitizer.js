/**
 * Utilitário de validação e sanitização de URLs para prevenir href injection
 * 
 * Problema: URLs injetadas diretamente em href="..." podem quebrar o atributo
 * se contiverem aspas, espaços, ou caracteres especiais.
 * Ex: http://evil.com" onclick="alert(1)" -> <a href="http://evil.com" onclick="alert(1)">...</a>
 */

/**
 * Valida e sanitiza uma URL para uso seguro em atributo href
 * @param {string} url - URL bruta
 * @returns {string|null} - URL sanitizada ou null se inválida
 */
export function sanitizeUrl(url) {
  if (!url || typeof url !== 'string') return null;
  
  const trimmed = url.trim();
  if (!trimmed) return null;
  
  try {
    // Normalizar URL - adicionar protocolo se necessário
    let normalized = trimmed;
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = 'https://' + normalized;
    }
    
    const parsed = new URL(normalized);
    
    // Apenas permitir protocolos http/https
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return null;
    }
    
    // Bloquear URLs perigosas
    const hostname = parsed.hostname.toLowerCase();
    
    // Blocklist de hosts perigosos
    const blockedHosts = [
      'localhost',
      '127.0.0.1',
      '0.0.0.0',
      '::1',
      'metadata',
      'metadata.google.internal',
      '169.254.169.254', // AWS/GCP/Azure metadata
    ];
    
    if (blockedHosts.includes(hostname)) {
      return null;
    }
    
    // Block IPs privados (RFC 1918)
    const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
    if (ipv4Regex.test(hostname)) {
      const parts = hostname.split('.').map(Number);
      // 10.0.0.0/8
      if (parts[0] === 10) return null;
      // 172.16.0.0/12
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return null;
      // 192.168.0.0/16
      if (parts[0] === 192 && parts[1] === 168) return null;
      // 127.0.0.0/8 (loopback)
      if (parts[0] === 127) return null;
      // 169.254.0.0/16 (link-local)
      if (parts[0] === 169 && parts[1] === 254) return null;
      // 0.0.0.0/8
      if (parts[0] === 0) return null;
    }
    
    // Reconstruir URL segura (remove fragment, normaliza)
    const safeUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname}${parsed.search}`;
    
    // Limitar tamanho
    if (safeUrl.length > 2048) return null;
    
    return safeUrl;
  } catch {
    return null;
  }
}

/**
 * Sanitiza email para uso seguro em href mailto
 * @param {string} email 
 * @returns {string|null}
 */
export function sanitizeEmail(email) {
  if (!email || typeof email !== 'string') return null;
  
  const trimmed = email.trim();
  if (!trimmed) return null;
  
  // Validação básica de email
  const emailRegex = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  if (!emailRegex.test(trimmed)) return null;
  
  // Limitar tamanho
  if (trimmed.length > 254) return null;
  
  return trimmed;
}

/**
 * Escapa string para uso seguro em atributo HTML
 * @param {string} str 
 * @returns {string}
 */
export function escapeHtmlAttr(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}