// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Config
// ═══════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Automação Clínica
// Google Apps Script v1.0
// Conta de execução: nexusclinpb@gmail.com
// ═══════════════════════════════════════════════════════

// ── CONSTANTES ──────────────────────────────────────────
const FEEGOW_TOKEN         = PropertiesService.getScriptProperties().getProperty('FEEGOW_TOKEN') || '';
const ANTHROPIC_KEY        = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_KEY') || '';
const EMAIL_CLINICA      = 'nexusclinpb@gmail.com';
const EMAIL_PROFISSIONAL = 'sosthenes53@gmail.com';
const CLINICA            = 'NEXUS CLIN';
const PROFISSIONAL       = 'Sosthenes dos Santos Alves';
const COREN              = 'COREN-PB 568176';
const CARGO              = 'Enfermeiro de Prática Avançada';
const CIDADE             = 'Livramento-PB';
const TELEFONE           = '(83) 9 9858-5691';
const SHEET_ID           = '1Kii8MGkc9q_6qlxqziW7SROxrZvpQnaeGJ9aT0EZPRE'; // NEXUS CLIN - Cadastros
var ASSINATURA_FILE_ID = '1GTwicUgpuV7ImBbZoTK8xLV1_L5IgxKQ';

// ==========================================================
//  CORRECOES NEXUS - 08/12/2026
//  Bloco acrescentado sem alterar as funcoes originais.
// ==========================================================

const SHEET_DIAG_ID = "1Kii8MGkc9q_6qlxqziW7SROxrZvpQnaeGJ9aT0EZPRE";

// Reproduz o formato exato que o formulario envia: sem as chaves vazias.

// ==========================================================
//  MODO DE TESTE: quando ligado, nenhum e-mail sai.
//  Em operacao normal fica desligado e tudo segue igual.
// ==========================================================
var _MODO_TESTE = false;

// Diagnostico somente leitura: compara caminhos de busca no Feegow.

// ==========================================================
//  AJUSTES 09/12/2026
// ==========================================================

var _ULTIMO_DADOS = null;

// ==========================================================
//  DECISAO 2.1, OPCAO C
//  Para voltar ao envio automatico, trocar para false.
// ==========================================================
var _REQUISICAO_SOB_REVISAO = true;





// Lista as origens cadastradas no Feegow (somente leitura).


// Somente leitura: mostra os NOMES dos campos que o Feegow devolve de um paciente.


// ══════════════════════════════════════════════════════════
// RETENCAO DE DADOS (LGPD)
// Respostas Completas e cadastro: 24 meses. Diagnostico: 90 dias.
// _retencaoSimular() nao apaga nada, so conta.
// _retencaoExecutar() apaga de verdade. E esta que vai no acionador.
// ══════════════════════════════════════════════════════════
var RETENCAO = [
  { aba: 'Respostas Completas', dias: 730 },
  { aba: 'P\u00e1gina1',           dias: 730, primeiraAba: true },
  { aba: 'Diagnostico',         dias: 90 }
];


// Somente leitura: mostra a origem gravada em cada ficha.


// Diagnostico: mostra o resultado da checagem da assinatura.


// Diagnostico: por que a assinatura nao abre.


// Diagnostico: gera a requisicao em memoria e confere se a imagem entrou.


// ══════════════════════════════════════════════════════════════════
// MOTOR CLÍNICO — derivados, regras de exames e proteções de texto
// Escrito e testado fora do Apps Script antes de entrar aqui.
// ══════════════════════════════════════════════════════════════════

var _MAX_ACRESCIMOS = 3;   // quantos exames os gatilhos podem somar ao painel base

// ── Proteções do texto que vai para o paciente ───────────────────
var _TERMOS_PROIBIDOS = [
  // Diagnóstico declarado como certeza
  /\bdiagn[óo]stico de\b/i,
  /\bvoc[êe] tem (diabetes|hipotireoidismo|hipertireoidismo|s[íi]ndrome|resist[êe]ncia [àa] insulina|anemia)\b/i,
  /\bprovavelmente voc[êe] tem\b/i,
  /\bvoc[êe] (sofre de|est[áa] com)\b/i,
  // Medicamento
  /\bprescrevo\b/i, /\breceito\b/i,
  /\b(comece|come[çc]ar) a tomar\b/i,
  /\bvoc[êe] (deve|precisa|vai) tomar\b/i,
  /\brecomendo (que tome|o uso de)\b/i,
  /\b(ozempic|mounjaro|wegovy|saxenda|tirzepatida|semaglutida|liraglutida|metformina|sibutramina|orlistate|levotiroxina)\b/i,
  // Promessa de resultado
  /\bgaranto\b/i, /\bgarantimos\b/i, /\bgarantido\b/i,
  /\bcom certeza voc[êe] (vai|ir[áa])(?![\wÀ-ÿ])/i,
  /\bvoc[êe] (vai|ir[áa]) (emagrecer|perder|eliminar)\b/i,
  /\bperder[áa](?![\wÀ-ÿ])/i,
  /\bcura\b/i, /\bcurar\b/i, /\bcurado\b/i
];

// ── Prompt ───────────────────────────────────────────────────────
var _PROMPT_VERSAO = 'p2-2026-12-10';

// ── Nota clínica no e-mail interno ───────────────────────────────
var _ULTIMA_NOTA_CLINICA = '';
var _ULTIMOS_PONTOS = [];
