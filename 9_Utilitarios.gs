// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Utilitarios
// ═══════════════════════════════════════════════════════

// Converte o WhatsApp informado pelo paciente em celular (somente digitos).
function _celular(d) {
  d = d || {};
  if (d && d.cpf) _ULTIMO_DADOS = d;   // usado para completar o endereco no envio ao Feegow
  var n = String(d.whatsapp || d.celular || "").replace(/\D/g, "");
  if (!n) return "";
  if (n.length > 11 && n.indexOf("55") === 0) n = n.slice(2);
  if (n.length === 10 || n.length === 11) return n;
  return n;
}

// O formulario nao tem escala 0 a 10 de sono. Monta o quadro a partir do que existe.
function _qualidadeSono(d) {
  d = d || {};
  var p = [];
  if (d.horas_sono) p.push(d.horas_sono + "h por noite");
  if (d.queixas_sono) p.push(String(d.queixas_sono).replace(/\s*\|\s*/g, "; "));
  if (d.sonolencia) p.push("sono diurno: " + d.sonolencia);
  return p.length ? p.join("; ") : "nao informado";
}

// Endereco completo, incluindo numero, bairro e complemento.
function _enderecoCompleto(d) {
  d = d || {};
  var p = [];
  if (d.endereco) p.push(d.endereco);
  if (d.numero_endereco) p.push(d.numero_endereco);
  if (d.complemento) p.push(d.complemento);
  if (d.bairro) p.push(d.bairro);
  return p.join(", ");
}

function _urlLimpa(u) {
  return String(u).split("?")[0].slice(0, 160);
}

// ==========================================================
//  REPROCESSAMENTO DOS CADASTROS QUE FALHARAM NO FEEGOW
//  Nao envia nenhum e-mail. So tenta o cadastro e anota o ID.
// ==========================================================

function _dataBR(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "America/Sao_Paulo", "dd/MM/yyyy");
  return String(v == null ? "" : v).trim();
}

function _dataHoraDoTexto(s) {
  if (s instanceof Date) return s;
  var m = String(s).match(/(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]);
}

function _dataDaLinha(valor) {
  if (valor instanceof Date && !isNaN(valor.getTime())) return valor;
  var s = String(valor || '').trim();
  var m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  var d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return isNaN(d.getTime()) ? null : d;
}

function _diaBR(d) {
  return Utilities.formatDate(d, 'America/Fortaleza', 'dd/MM/yyyy');
}

function _escapar(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
