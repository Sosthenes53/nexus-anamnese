// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Web
// ═══════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════
// FUNÇÃO 1 — doPost(e) — WEBHOOK PRINCIPAL
// ═══════════════════════════════════════════════════════

function doPost(e) {

  var resp = {};

  try {

    var dados;

    try {

      dados = JSON.parse(e.postData.contents);

    } catch(jsonErr) {

      var payload = e.parameter.payload ||
                    e.parameters.payload;

      if (payload) {

        dados = JSON.parse(
          Array.isArray(payload) ? payload[0] : payload
        );

      }

    }

    if (!dados || !dados.nome) {

      throw new Error('Payload vazio: ' +
        JSON.stringify(e.postData) +
        ' params: ' + JSON.stringify(e.parameter));

    }

    Logger.log('\uD83D\uDCE5 Dados recebidos: ' +
      JSON.stringify(dados));

    // ETAPA 1 — Feegow (não crítico)
    var pacienteId = 'NAO_CADASTRADO';
    try {
          pacienteId = _cadastrarComCacheLocal(dados);
              Logger.log('OK ETAPA 1: ' + pacienteId);
                  if (pacienteId === 'FEEGOW_ERRO') {
                        _logFalhaFeegow(dados, 'cadastrarNoFeegow retornou FEEGOW_ERRO (ver Execucoes do Apps Script para detalhes do erro).');
                            }
                              } catch(errFeegow) {
                                  Logger.log('AVISO ETAPA 1 falhou mas continua: ' + errFeegow.message);
                                      _logFalhaFeegow(dados, 'Excecao em cadastrarNoFeegow: ' + errFeegow.message);
                                        }
    // ETAPA 2 — Resumo Claude (não crítico)
    var resumo = '';
    try {
      resumo = _resumoComLog(dados);
      Logger.log('✓ ETAPA 2 concluída');
    } catch(errClaude) {
      Logger.log('⚠️ ETAPA 2 falhou mas continua: ' + errClaude.message);
      resumo = 'Olá! Estamos felizes em receber você na NEXUS CLIN.';
    }

    // ETAPA 3 — PDF (crítico para e-mail paciente)
    var pdfBlob = null;
    try {
      pdfBlob = gerarPDFRequisicao(dados);
      Logger.log('✓ ETAPA 3 concluída');
    } catch(errPdf) {
      Logger.log('⚠️ ETAPA 3 falhou: ' + errPdf.message);
    }

    // ETAPA 4 — E-mails (sempre tenta)
    try {
      enviarEmails(dados, resumo, pdfBlob);
      Logger.log('✓ ETAPA 4 concluída');
    } catch(errEmail) {
      Logger.log('✗ ETAPA 4 ERRO: ' + errEmail.message);
      throw errEmail;
    }


    // ETAPA 5 — Registrar na planilha (sempre tenta, nao critico)
    try {
      _registrarTudo(dados, pacienteId, EMAIL_CLINICA, 'enviado', resumo);
    } catch(errPlanilha) {
      Logger.log('⚠️ Erro planilha: ' + errPlanilha.message);
    }

    return ContentService
      .createTextOutput(JSON.stringify({
        success: true,
        paciente_id: pacienteId,
        emails_enviados: true
      }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch(err) {
    Logger.log('ERRO CRITICO em doPost: ' + err.toString() + ' | Stack: ' + err.stack);
    return ContentService
      .createTextOutput(JSON.stringify({success: false, error: err.message}))
      .setMimeType(ContentService.MimeType.JSON);
  }
}


// ═══════════════════════════════════════════════════════
// FUNÇÃO 6 — doGet(e) — TESTE DE STATUS
// ═══════════════════════════════════════════════════════

function doGet(e) {
  var agora = Utilities.formatDate(new Date(), 'America/Recife', 'dd/MM/yyyy HH:mm');
  var html =
    '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
    '<style>' +
    'body{font-family:Arial,sans-serif;background:#0B1F3A;display:flex;' +
         'align-items:center;justify-content:center;min-height:100vh;margin:0}' +
    '.card{background:#fff;border-radius:12px;padding:40px 48px;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,.3)}' +
    'h1{color:#0B1F3A;margin:0 0 8px;font-size:28px}' +
    '.gold{color:#C9A84C;font-weight:bold}' +
    'p{color:#555;margin:8px 0;font-size:14px}' +
    '.ok{font-size:48px;margin-bottom:16px}' +
    '</style></head><body>' +
    '<div class="card">' +
    '<div class="ok">✅</div>' +
    '<h1><span class="gold">NEXUS CLIN</span> — Webhook ativo</h1>' +
    '<p>Versão 1.0 | Livramento-PB</p>' +
    '<p>Data: ' + agora + '</p>' +
    '</div></body></html>';
  return HtmlService.createHtmlOutput(html);
}


// ════════════════════════════════════════════════════
// FUNÇÃO 7 — testeDoPost() — SIMULAÇÃO COMPLETA DO PIPELINE
// ════════════════════════════════════════════════════

function testeDoPost() {

  var dadosTeste = {
    timestamp: '12/05/2026, 05:18:52',
    sexo: 'Feminino',
    nome: 'Maria Aparecida dos Santos',
    email: 'aparecidasanntos@hotmail.com',
    whatsapp: '83996292997',
    cpf: '007.759.604-89',
    data_nascimento: '20/01/1969',
    cep: '58690-000',
    endereco: 'Rua Abel Simplicio de Souza',
    numero_endereco: '64',
    complemento: 'Centro',
    bairro: 'Centro',
    cidade: 'Livramento',
    estado: 'PB',
    profissao: 'Professora',
    carga_horaria: '40',
    filhos_info: '2 - 32 e 22',
    peso_atual: '72',
    altura: '170',
    maior_peso: '78',
    menor_peso: '69',
    horas_sono: '7',
    freq_exercicio: '3',
    duracao_treino: '60',
    num_refeicoes: '4',
    trh_f_info: 'Nandrolona',
    medicamentos: 'Nenhuma',
    suplementos: 'Omega, creatina',
    estado_civil: 'Solteiro(a)',
    filhos: 'Sim',
    deseja_gestar: 'Nao',
    origem: 'Instagram',
    prazo: 'Nao tenho prazo, quero so alcancar',
    disposicao: '9',
    variacao_peso: 'Ficou estavel',
    rotina_trabalho: 'Sedentaria (fico sentado(a) a maior parte do tempo)',
    estresse: '8',
    sonolencia: 'Raramente',
    pratica_exercicio: 'Sim',
    agua: 'Entre 2 e 3 litros',
    alcool: 'Nao bebo',
    tabagismo: 'Nunca fumei',
    freq_evacuatoria: '1x por dia',
    libido: 'Baixa / diminuida',
    ciclo: 'Nao menstruo mais (menopausa)',
    anticoncepcional: 'Nao',
    trh_f: 'Sim',
    saude_mental: '8',
    phq_1: '0 - Nenhum dia',
    gad_1: '0 - Nenhum dia',
    alergia_alimento: 'Nao',
    alergia_med: 'Nao',
    saude_fisica: '8',
    qualidade_vida: '8',
    tem_exames: 'Sim, vou levar na consulta',
    objetivo: 'Emagrecer e reduzir gordura corporal',
    percepcao_corpo: 'Excesso de gordura pelo corpo todo',
    queixas_sono: 'Acordo varias vezes durante a noite',
    tipo_exercicio: 'Musculacao / Treino de forca',
    padrao_alimentar: 'Como de tudo, sem restricao',
    intolerancia: 'Leite e queijo | Alimentos gordurosos',
    sint_menopausa: 'Ondas de calor (fogachos) | Insonia | Irritabilidade',
    sint_gerais: '',
    sint_neuro: 'Dores de cabeca frequentes',
    sint_derm: 'Acne frequente',
    desafios: 'Dificuldade em manter disciplina'
  };

  // ETAPA 1 — Feegow (nao critico)
  var pacienteId = 'NAO_CADASTRADO';
  try {
    pacienteId = _cadastrarComCacheLocal(dadosTeste);
    Logger.log('ETAPA 1 OK: ' + pacienteId);
  } catch(e1) {
    Logger.log('ETAPA 1 falhou mas continua: ' + e1.message);
  }

  // ETAPA 2 — Resumo Claude (nao critico)
  var resumo = '';
  try {
    resumo = _resumoComLog(dadosTeste);
    Logger.log('ETAPA 2 OK: ' + resumo.substring(0, 100));
  } catch(e2) {
    Logger.log('ETAPA 2 falhou mas continua: ' + e2.message);
    resumo = 'Ola! Estamos felizes em receber voce na NEXUS CLIN.';
  }

  // ETAPA 3 — PDF
  var pdfBlob = null;
  try {
    pdfBlob = gerarPDFRequisicao(dadosTeste);
    Logger.log('ETAPA 3 OK: ' + pdfBlob.getName());
  } catch(e3) {
    Logger.log('ETAPA 3 falhou: ' + e3.message);
  }

  // ETAPA 4 — Emails (sempre tenta)
  try {
    enviarEmails(dadosTeste, resumo, pdfBlob);
    Logger.log('ETAPA 4 OK — Emails enviados');
  } catch(e4) {
    Logger.log('ETAPA 4 ERRO: ' + e4.message);
  }

  Logger.log('=== TESTE CONCLUIDO ===');
}
