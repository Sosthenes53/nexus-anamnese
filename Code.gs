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


// ═══════════════════════════════════════════════════════
// FUNÇÃO 0 — _registrarTudo(dados, pacienteId, emailRemetente, statusEmail, resumo)
// ═══════════════════════════════════════════════════════

function registrarNaPlanilha(dados, pacienteId, emailRemetente, statusEmail, resumo) {
  try {
    var ss   = SpreadsheetApp.openById(SHEET_ID);
    var aba  = ss.getSheets()[0];
    var agora = new Date();

    var linha = [
      Utilities.formatDate(agora, 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm:ss'),
      dados.nome        || '',
      dados.cpf         || '',
      dados.email       || '',
      dados.whatsapp    || _celular(dados) || '',
      dados.sexo        || '',
      dados.data_nascimento || '',
      dados.cidade      || '',
      dados.estado      || '',
      pacienteId        || '',
      pacienteId && pacienteId !== 'NAO_CADASTRADO' && pacienteId !== 'FEEGOW_ERRO' ? 'OK' : 'ERRO',
      emailRemetente    || EMAIL_CLINICA,
      statusEmail       || '',
      (resumo           || '').substring(0, 500),
      ''
    ];

    aba.appendRow(linha);
    Logger.log('📋 Registrado na planilha: ' + dados.nome);
  } catch (errSheet) {
    Logger.log('⚠️ Erro ao registrar na planilha: ' + errSheet.message);
  }
}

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
function cadastrarNoFeegow(dados) {
  Logger.log('=== FEEGOW: Iniciando cadastro para: ' + dados.nome);

  // ETAPA A: Buscar paciente existente por CPF
  try {
    var cpfLimpo = (dados.cpf || '').replace(/\D/g, '');
    if (cpfLimpo) {
      Logger.log('[A] Buscando por CPF: ' + cpfLimpo);
      var searchUrl = 'https://api.feegow.com/v1/api/patient/list?cpf=' + cpfLimpo + '&limit=5';
      var searchResp = _fetchLog(searchUrl, {
        method: 'GET',
        headers: { 'x-access-token': FEEGOW_TOKEN },
        muteHttpExceptions: true,
        timeout: 15000
      });
      var searchStatus = searchResp.getResponseCode();
      var searchBody   = searchResp.getContentText();
      Logger.log('[A] Status ' + searchStatus + ': ' + searchBody.substring(0, 300));
      var searchData = {};
      try { searchData = JSON.parse(searchBody); } catch(e) { searchData = {}; }
      if (searchStatus === 200 && searchData.success && searchData.content && searchData.content.length > 0) {
        var pacienteId = searchData.content[0].patient_id || searchData.content[0].paciente_id;
        Logger.log('[A] Paciente ja existe. patient_id: ' + pacienteId);
        _vincularAnamnese(pacienteId, dados);
        return pacienteId;
      }
      Logger.log('[A] Nao encontrado. Criando.');
    } else {
      Logger.log('[A] Sem CPF, indo para criacao.');
    }
  } catch(eA) {
    Logger.log('[A] Erro na busca: ' + eA.message);
  }

  // ETAPA B: Criar paciente
  try {
    var celularLimpo = ((dados.whatsapp || _celular(dados) || '')).replace(/\D/g, '');
    var cepLimpo     = (dados.cep || '').replace(/\D/g, '');
    var dataNasc = dados.data_nascimento || '';
    if (dataNasc && dataNasc.indexOf('/') !== -1) {
      var partes = dataNasc.split('/');
      if (partes.length === 3) dataNasc = partes[2] + '-' + partes[1] + '-' + partes[0];
    }
var estadoFinal = (dados.estado || '').toString().trim().toUpperCase().substring(0,2);
    if (!estadoFinal) estadoFinal = 'PB';
            var payload = {
      nome_completo:            dados.nome,
      data_nascimento:      dataNasc,
      genero:             dados.sexo === 'Masculino' ? 'M' : 'F',
      celular1:          celularLimpo,
      email1:             dados.email,
      cep:             cepLimpo,
      endereco:        dados.endereco,
      cidade:          dados.cidade,
      origem_id: 12,   // Anamnese digital
      estado:             estadoFinal,      sem_cpf:         true
    };
    var cpfNum = (dados.cpf || '').replace(/\D/g, '');
    if (cpfNum) { payload.cpf = cpfNum; payload.sem_cpf = false; }
    Logger.log('[B] Criando paciente. Payload: ' + JSON.stringify(payload));
    var createResp = _fetchLog('https://api.feegow.com/v1/api/patient/create', {
      method: 'POST',
      headers: { 'x-access-token': FEEGOW_TOKEN, 'Content-Type': 'application/json' },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
      timeout: 15000
    });
    var createStatus = createResp.getResponseCode();
    var createBody   = createResp.getContentText();
    Logger.log('[B] Criacao status ' + createStatus + ': ' + createBody.substring(0, 500));
    var createData = {};
    try { createData = JSON.parse(createBody); } catch(e) { createData = {}; }
    if ((createStatus === 200 || createStatus === 201) && createData.success) {
      var novoId = (createData.content && createData.content.paciente_id)
                   || (createData.content && createData.content.patient_id)
                   || createData.paciente_id;
      Logger.log('[B] Paciente CRIADO. patient_id: ' + novoId);
      _vincularAnamnese(novoId, dados);
      return novoId;
    }
    Logger.log('[B] Criacao falhou. Status: ' + createStatus);
    return 'FEEGOW_ERRO';
  } catch(eB) {
    Logger.log('[B] Excecao: ' + eB.message);
    return 'FEEGOW_ERRO';
  }
}

function _alertarFalhaFeegow(dados, motivo) {
    try {
        var corpo = 'Um cadastro de anamnese NAO foi registrado no Feegow.\n\n' +
              'Paciente: ' + (dados.nome || '(sem nome)') + '\n' +
                    'CPF: ' + (dados.cpf || '(sem cpf)') + '\n' +
                          'Email: ' + (dados.email || '(sem email)') + '\n' +
                                'WhatsApp: ' + (dados.whatsapp || _celular(dados) || '(sem numero)') + '\n\n' +
                                      'Motivo: ' + motivo + '\n\n' +
                                            'Acao necessaria: cadastrar manualmente este paciente no Feegow.';
                                                _enviarEmail({
                                                      to: EMAIL_CLINICA,
                                                            subject: 'ALERTA: Falha no cadastro Feegow - ' + (dados.nome || 'paciente sem nome'),
                                                                  body: corpo
                                                                      });
                                                                          Logger.log('[ALERTA] Email de falha Feegow enviado.');
                                                                            } catch(errAlerta) {
                                                                                Logger.log('[ALERTA] Falha ao enviar email de alerta: ' + errAlerta.message);
                                                                                  }
                                                                                  }
                                                                                  
                                                                                  function _vincularAnamnese(pacienteId, dados) {
  // Desativado em 08/12/2026 a pedido do Sosthenes.
  // O Feegow recebe apenas o cadastro social do paciente.
  // Os dados clinicos da anamnese seguem por e-mail para a equipe
  // e na devolutiva do paciente, e nao sao gravados no Feegow.
  Logger.log("[C] Vinculacao de anamnese ao Feegow desativada. Paciente " + pacienteId);
  return null;

  
}


// ═══════════════════════════════════════════════════════
// FUNÇÃO 3 — _resumoComLog(dados)
// ═══════════════════════════════════════════════════════

function gerarResumoClaude(dados) {
  var FALLBACK = 'Olá! Estamos muito felizes em receber você na NEXUS CLIN. ' +
    'Seu protocolo personalizado será construído com cuidado e dedicação para você.';

  _ULTIMA_NOTA_CLINICA = '';
  _ULTIMOS_PONTOS = [];

  try {
    var primeiroNome = String(dados.nome || '').trim().split(' ')[0] || 'Paciente';
    var der = _derivados(dados);
    var plano = _planoDeExames(dados);

    var apiBody = {
      model: 'claude-sonnet-5-5',
      max_tokens: 2500,
      system: _systemNexus(),
      messages: [{ role: 'user', content: _promptNexus(dados, der, plano) }]
    };

    var options = {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json'
      },
      payload: JSON.stringify(apiBody),
      muteHttpExceptions: true,
      timeout: 60
    };

    var response = _fetchLog('https://api.anthropic.com/v1/messages', options);
    var statusCode = response.getResponseCode();
    var bodyText = response.getContentText();
    Logger.log('Claude RESPONSE [' + statusCode + ']: ' + bodyText.substring(0, 400));

    if (statusCode !== 200) {
      _diag('RESUMO_FALHOU', dados, 'HTTP ' + statusCode);
      return FALLBACK;
    }

    var j = _extrairJson(bodyText);
    if (!j || !j.texto_paciente) {
      _diag('RESUMO_SEM_JSON', dados, 'a resposta nao veio no formato pedido');
      return FALLBACK;
    }

    _ULTIMA_NOTA_CLINICA = String(j.nota_clinica || '');
    _ULTIMOS_PONTOS = (j.pontos_para_consulta && j.pontos_para_consulta.length)
      ? j.pontos_para_consulta.slice(0, 6) : [];

    var conferido = _conferirTextoPaciente(j.texto_paciente, primeiroNome);
    if (!conferido.ok) {
      _diag('RESUMO_BLOQUEADO', dados,
        conferido.motivo + ' | inicio: ' + String(j.texto_paciente).substring(0, 120));
      return FALLBACK;
    }

    _diag('RESUMO_OK', dados,
      'tamanho=' + conferido.texto.length +
      ' | gatilhos=' + plano.gatilhos.length +
      ' | exames=' + plano.totalEssenciais +
      ' | prompt=' + _PROMPT_VERSAO +
      ' | inicio=' + conferido.texto.substring(0, 150));

    return conferido.texto;

  } catch (e) {
    try { _diag('RESUMO_ERRO', dados, e && e.message ? e.message : String(e)); } catch (e2) {}
    return FALLBACK;
  }
}

function gerarPDFRequisicao(dados) {
  var primeiroNome = dados.nome.split(' ')[0];
  var docId        = null;
  var pdfBlob      = null;

  // A lista deixa de ser fixa. Quem decide e o motor de regras, que parte do
  // painel base e acrescenta blocos conforme os gatilhos achados na anamnese.
  var plano = _planoDeExames(dados);

  var hoje = Utilities.formatDate(new Date(), 'America/Recife', 'dd/MM/yyyy');
  var doc  = DocumentApp.create('nexus_req_temp_' + Date.now());
  docId    = doc.getId();
  var body = doc.getBody();

  body.setMarginTop(56);
  body.setMarginBottom(56);
  body.setMarginLeft(72);
  body.setMarginRight(72);

  // CABEÇALHO
  var t1 = body.appendParagraph(CLINICA);
  t1.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  t1.getChild(0).asText().setFontSize(18).setBold(true).setForegroundColor('#0B1F3A');

  var t2 = body.appendParagraph('Centro de Performance Metabólica & Longevidade');
  t2.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  t2.getChild(0).asText().setFontSize(11).setBold(false);

  var t5 = body.appendParagraph(TELEFONE + ' | ' + EMAIL_CLINICA);
  t5.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  t5.getChild(0).asText().setFontSize(10);

  body.appendHorizontalRule();

  // DADOS DO PACIENTE
  var pn = body.appendParagraph('Paciente: ' + dados.nome);
  pn.setAlignment(DocumentApp.HorizontalAlignment.LEFT);
  pn.getChild(0).asText().setFontSize(11);

  var pd = body.appendParagraph('Data de Emissão: ' + hoje);
  pd.setAlignment(DocumentApp.HorizontalAlignment.LEFT);
  pd.getChild(0).asText().setFontSize(11);

  body.appendHorizontalRule();

  // TÍTULO DA REQUISIÇÃO
  var tr = body.appendParagraph('Painel Metabólico NEXUS');
  tr.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  tr.getChild(0).asText().setFontSize(13).setBold(true).setForegroundColor('#0B1F3A');

  body.appendParagraph('');

  // LISTA DE EXAMES
  var _nEx = 0;
  plano.essenciais.forEach(function (ex) {
    _nEx++;
    var item = body.appendParagraph(_nEx + '. ' + ex.exame);
    item.setAlignment(DocumentApp.HorizontalAlignment.LEFT);
    item.getChild(0).asText().setFontSize(11);
  });

  // Os complementares NAO entram no papel do paciente. Lista grande desanima e
  // infla orcamento. Eles aparecem so na nota interna, para o profissional
  // promover um a um se achar que vale.

  body.appendParagraph('');

  // JUSTIFICATIVA CLÍNICA
  var just =
    'Solicitação de mapeamento metabólico direcionado à identificação de resistência insulínica, ' +
    'disfunção tireoidiana, hipovitaminoses, sobrecarga hepática e desequilíbrio hormonal.'+
    'Os achados nortearão a construção de um protocolo ' +
    'individualizado, podendo envolver condutas hormonais, nutricionais, farmacológicas ou ' +
    'ortomoleculares, com objetivo de personalizar a intervenção, antecipar riscos e garantir ' +
    'segurança no uso de estratégias metabólicas.';

  var pj = body.appendParagraph(just);
  pj.setAlignment(DocumentApp.HorizontalAlignment.JUSTIFY);
  pj.getChild(0).asText().setFontSize(10);;

  var pc = body.appendParagraph(' ');   // CID removido: varia por paciente
  pc.setAlignment(DocumentApp.HorizontalAlignment.LEFT);
  pc.getChild(0).asText().setFontSize(10).setItalic(true);

  body.appendHorizontalRule();

  // ASSINATURA
  body.appendHorizontalRule();

  // Espaço antes da assinatura
  body.appendParagraph('');

  // Inserir imagem da assinatura/carimbo do Drive
  try {
    var imgBlob = DriveApp.getFileById(ASSINATURA_FILE_ID).getBlob();
    var para = body.appendParagraph('');
    para.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
    var img = para.appendInlineImage(imgBlob);
    img.setWidth(160);
    img.setHeight(80);
    Logger.log('✓ Imagem de assinatura inserida');
  } catch (imgErr) {
    Logger.log('Aviso: não foi possível inserir imagem de assinatura: ' + imgErr.message);
  }

  var pp = body.appendParagraph(PROFISSIONAL);
  pp.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  pp.getChild(0).asText().setFontSize(11).setBold(true);

  var pk = body.appendParagraph(COREN + ' | ' + CARGO);
  pk.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  pk.getChild(0).asText().setFontSize(11);

  var pl = body.appendParagraph(CIDADE + ' | ' + hoje);
  pl.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  pl.getChild(0).asText().setFontSize(11);
  doc.saveAndClose();

  try {
    var exportUrl = 'https://docs.google.com/document/d/' + docId + '/export?format=pdf';
    var pdfResp = _fetchLog(exportUrl, {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });
    pdfBlob = pdfResp.getBlob().setName('Painel_Metabolico_NEXUS_' + primeiroNome + '.pdf');
  } finally {
    if (docId) {
      try {
        DriveApp.getFileById(docId).setTrashed(true);
        Logger.log('🗑️ Documento temporário removido: ' + docId);
      } catch (delErr) {
        Logger.log('⚠️ Não foi possível remover doc temporário: ' + delErr.message);
      }
    }
  }

  return pdfBlob;
}


// ═══════════════════════════════════════════════════════
// FUNÇÃO 5 — enviarEmails(dados, resumo, pdfBlob)
// ═══════════════════════════════════════════════════════

function enviarEmails(dados, resumo, pdfBlob) {
  var primeiroNome = dados.nome.split(' ')[0];

  // ── E-MAIL 1: PACIENTE ───────────────────────────────
  var htmlPaciente =
    '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
    '<style>' +
    'body{font-family:Arial,sans-serif;background:#f5f5f5;margin:0}' +
    '.wrap{max-width:600px;margin:0 auto;background:#fff}' +
    '.hdr{background:#0B1F3A;padding:32px 24px;text-align:center}' +
    '.hdr h1{color:#fff;font-size:26px;margin:0;letter-spacing:3px}' +
    '.hdr p{color:#C9A84C;margin:6px 0 0;font-size:12px}' +
    '.bod{padding:32px 24px}' +
    '.ola{font-size:20px;color:#0B1F3A;font-weight:bold;margin-bottom:16px}' +
    '.resumo{border-left:4px solid #C9A84C;background:#FAF7F2;padding:16px 20px;margin:24px 0;border-radius:0 8px 8px 0}' +
    '.resumo h3{color:#0B1F3A;margin:0 0 10px;font-size:13px;text-transform:uppercase;letter-spacing:1px}' +
    '.resumo p{color:#333;line-height:1.7;margin:0;font-size:15px}' +
    '.anexo{background:#e8f4f0;border-radius:8px;padding:16px 20px;margin:20px 0;color:#0F6E56;font-size:14px}' +
    '.ass{margin-top:32px;border-top:1px solid #eee;padding-top:20px;color:#555;font-size:13px;line-height:1.8}' +
    '.ftr{background:#0B1F3A;padding:16px 24px;text-align:center;color:#888;font-size:11px}' +
    '.ftr span{color:#C9A84C}' +
    '</style></head>' +
    '<body><div class="wrap">' +
    '<div class="hdr"><h1>NEXUS CLIN</h1>' +
    '<p>Centro de Performance Metab&oacute;lica &amp; Longevidade</p></div>' +
    '<div class="bod">' +
    '<p class="ola">Ol&aacute;, ' + primeiroNome + '! 👋</p>' +
    '<p style="color:#444;font-size:15px;line-height:1.7">É com muito prazer que recebemos você na ' +
    '<strong>NEXUS CLIN</strong>. Nossa missão é oferecer um cuidado personalizado, baseado em evidências, ' +
    'focado no seu equilíbrio metabólico e qualidade de vida a longo prazo.</p>' +
    '<div class="resumo"><h3>Seu panorama inicial</h3><p>' + resumo + '</p></div>' +
    '<div class="anexo">📎 <strong>Sua solicitação de exames está em anexo.</strong><br>' +
    'Realize a coleta o quanto antes para que possamos iniciar seu protocolo personalizado com precisão.</div>' +
    '<p style="color:#555;font-size:14px;line-height:1.7">Em caso de dúvidas, entre em contato pelo WhatsApp ' +
    'ou aguarde nosso retorno após análise dos seus exames. Estamos com você em cada etapa dessa jornada. 💚</p>' +
    '<div class="ass"><strong>Sosthenes dos Santos Alves</strong><br>' +
    'COREN-PB 568176 | Enfermeiro de Prática Avançada<br>' +
    'NEXUS CLIN — Livramento-PB<br>📱 (83) 9 9858-5691<br>✉️ nexusclinpb@gmail.com</div>' +
    '</div>' +
    '<div class="ftr"><span>NEXUS CLIN</span> — Livramento-PB<br>' +
    'Este e-mail contém informações confidenciais de saúde. Caso não seja o destinatário, por favor desconsidere.</div>' +
    '</div></body></html>';

  try {
    var emailOptions = {
      name: 'NEXUS CLIN',
      htmlBody: htmlPaciente
    };
    if (pdfBlob) {
      emailOptions.attachments = [pdfBlob];
    } else {
      Logger.log('⚠️ PDF não gerado — enviando e-mail sem anexo');
    }
    _enviarEmail(
      dados.email,
      'Bem-vindo(a) a NEXUS CLIN - Sua jornada comeca agora',
      'Olá ' + primeiroNome + '! Sua anamnese foi recebida. Visualize em HTML para melhor experiência.',
      emailOptions
    );
    Logger.log('✓ E-mail paciente enviado para ' + dados.email);
  } catch (e) {
    Logger.log('✗ ERRO e-mail paciente: ' + e.message);
    throw e;
  }

  // ── E-MAIL 2: PROFISSIONAL (alerta interno) ──────────
  var dataHora = Utilities.formatDate(new Date(), 'America/Recife', "dd/MM/yyyy 'às' HH:mm");

  var nascFormatado = dados.data_nascimento || '';
  if (nascFormatado.indexOf('-') !== -1) {
    var partes = nascFormatado.split('-');
    if (partes.length === 3) nascFormatado = partes[2] + '/' + partes[1] + '/' + partes[0];
  }

  // FIX: gera linhas com TODAS as respostas da anamnese
  var linhasRespostas = '';
  var camposIgnorar = ['timestamp', 'sexo', 'nome', 'cpf', 'data_nascimento',
    'celular', 'email', 'cep', 'endereco', 'cidade', 'estado'];
  Object.keys(dados).forEach(function(campo) {
    if (camposIgnorar.indexOf(campo) === -1) {
      var valor = dados[campo];
      if (valor && String(valor).trim() !== '') {
        linhasRespostas += '<tr>' +
          '<td style="padding:8px 12px;border-bottom:1px solid #eee;font-weight:bold;color:#555;width:40%">' +
          campo.replace(/_/g, ' ') + '</td>' +
          '<td style="padding:8px 12px;border-bottom:1px solid #eee;color:#333">' + valor + '</td>' +
          '</tr>';
      }
    }
  });

  var htmlInterno =
    '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
    '<style>' +
    'body{font-family:Arial,sans-serif;background:#f0f0f0;margin:0}' +
    '.wrap{max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden}' +
    '.hdr{background:#0B1F3A;padding:20px 24px}' +
    '.hdr h2{color:#C9A84C;margin:0;font-size:16px}' +
    '.hdr p{color:#aaa;margin:4px 0 0;font-size:12px}' +
    '.bod{padding:24px}' +
    'table{width:100%;border-collapse:collapse;font-size:14px}' +
    'tr:nth-child(even){background:#fafafa}' +
    'td{padding:10px 12px;border-bottom:1px solid #eee;color:#333}' +
    'td:first-child{font-weight:bold;color:#0B1F3A;width:38%}' +
    '.btn{display:block;width:fit-content;margin:24px auto 0;background:#0B1F3A;color:#fff;' +
         'padding:12px 28px;border-radius:6px;text-decoration:none;font-size:14px;font-weight:bold}' +
    '.ftr{background:#f5f5f5;padding:12px 24px;text-align:center;color:#999;font-size:11px;margin-top:24px}' +
    '</style></head>' +
    '<body><div class="wrap">' +
    '<div class="hdr"><h2>🔔 Novo paciente aguardando atendimento</h2>' +
    '<p>Recebido em ' + dataHora + '</p></div>' +
    '<div class="bod"><table>' +
    '<tr><td>Nome completo</td><td>' + dados.nome + '</td></tr>' +
    '<tr><td>Data de nascimento</td><td>' + nascFormatado + '</td></tr>' +
    '<tr><td>Celular</td><td>' + _celular(dados) + '</td></tr>' +
    '<tr><td>E-mail</td><td>' + dados.email + '</td></tr>' +
    '<tr><td>Sexo</td><td>' + dados.sexo + '</td></tr>' +
    '<tr><td>Cidade / UF</td><td>' + dados.cidade + ' / ' + dados.estado + '</td></tr>' +
    '<tr><td>CEP</td><td>' + dados.cep + '</td></tr>' +
    '<tr><td>Objetivo principal</td><td>' + (dados.objetivo || 'Não informado') + '</td></tr>' +
    '<tr><td>Sintomas relatados</td><td>' + (dados.sint_gerais || 'Não informado') + '</td></tr>' +
    '<h3 style="color:#0B1F3A;margin:24px 0 12px;font-size:14px">Respostas completas da anamnese</h3>' +
    '<table style="width:100%;border-collapse:collapse;font-size:13px">' +
    linhasRespostas +
    '</table>' +
    '<a class="btn" href="https://app.feegow.com/main/?P=pacientes">Abrir paciente no Feegow →</a>' +
    '</div>' +
    '<div class="ftr">Mensagem automática — Sistema de Anamnese NEXUS CLIN<br>Não responda este e-mail.</div>' +
    '</div></body></html>';

  htmlInterno = _comNotaClinica(htmlInterno, dados);

  try {
    _enviarEmail(
      EMAIL_PROFISSIONAL,
      '[NOVO PACIENTE] ' + dados.nome,
      'Novo paciente cadastrado. Veja o e-mail HTML para detalhes completos.',
      { name: 'NEXUS CLIN Sistema', htmlBody: htmlInterno, cc: 'nutri.juliaquiteria@gmail.com' }
    );
    Logger.log('✓ Alerta interno enviado para ' + EMAIL_PROFISSIONAL);
  } catch (e) {
    Logger.log('✗ ERRO alerta interno: ' + e.message);
    // não propaga — falha silenciosa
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

// ═══════════════════════════════════════════════════════
// DIAGNÓSTICO — testarVariacoesFeegow
// ═══════════════════════════════════════════════════════
function testarVariacoesFeegow() {

  var urlBase    = 'https://api.feegow.com/v1/api';
  var headers = {
    'x-access-token': FEEGOW_TOKEN,
    'Content-Type': 'application/json'
  };

  function testar(label, method, path, payload) {
    try {
      var opts = {
        method: method,
        headers: headers,
        muteHttpExceptions: true
      };
      if (payload) opts.payload = JSON.stringify(payload);
      var resp = _fetchLog(urlBase + path, opts);
      var code = resp.getResponseCode();
      var body = resp.getContentText().substring(0, 500);
      var respHeaders = resp.getHeaders();
      Logger.log(label + ' [' + code + ']: ' + body);
      // Log headers relevantes se houver erro
      if (code !== 200 && code !== 201) {
        var headerStr = JSON.stringify(respHeaders).substring(0, 300);
        Logger.log(label + ' HEADERS: ' + headerStr);
      }
    } catch(e) {
      Logger.log(label + ' EXCEPTION: ' + e.message);
    }
  }

  // T1 — GET lista de pacientes (valida token)
  testar('T1 GET /pacientes', 'GET', '/pacientes', null);

  // T2 — GET endpoint alternativo
  testar('T2 GET /paciente', 'GET', '/paciente', null);

  // T3 — POST com URL plural (endpoint padrão)
  testar('T3 POST /pacientes/novo-paciente minimo', 'POST', '/pacientes/novo-paciente', {
    nome: 'Teste API Nexus', email: 'nexusclinpb@gmail.com', sexo: 'M'
  });

  // T4 — POST com URL singular (endpoint alternativo)
  testar('T4 POST /paciente/novo-paciente minimo', 'POST', '/paciente/novo-paciente', {
    nome: 'Teste API Nexus', email: 'nexusclinpb@gmail.com', sexo: 'M'
  });

  // T5 — POST com campo 'celular' vazio (pode ser obrigatorio)
  testar('T5 POST sem celular/nascimento', 'POST', '/pacientes/novo-paciente', {
    nome: 'Teste API Nexus',
    email: 'nexusclinpb@gmail.com',
    sexo: 'M',
    cpf: '12345678900'
  });

  // T6 — POST com campos no formato documentado Feegow
  // Usando nomes alternativos: 'dt_nascimento', 'telefone'
  testar('T6 POST campos alternativos (dt_nascimento/telefone)', 'POST', '/pacientes/novo-paciente', {
    nome:           'Teste API Nexus',
    email:          'nexusclinpb@gmail.com',
    sexo:           'M',
    dt_nascimento:  '20/01/1969',
    telefone:       '83996292997',
    cpf:            '00775960489'
  });

  Logger.log('=== DIAGNOSTICO 3 CONCLUIDO ===');
}

// ============================================================
// FUNÇÃO AUXILIAR — uploadAssinatura
// Execute UMA VEZ para fazer upload da imagem de assinatura ao Drive
// Copie o FILE ID do log e atualize ASSINATURA_FILE_ID no código
// ============================================================
function uploadAssinatura() {
  // Imagem da assinatura em base64 (PNG)
  // Substitua pelo base64 real da imagem de assinatura
  var base64Img = 'COLE_AQUI_O_BASE64_DA_IMAGEM';
  
  var blob = Utilities.newBlob(
    Utilities.base64Decode(base64Img),
    'image/png',
    'assinatura_nexus.png'
  );
  
  var folder = DriveApp.getRootFolder();
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  
  var fileId = file.getId();
  Logger.log('FILE ID da assinatura: ' + fileId);
  Logger.log('URL publica: https://drive.google.com/uc?export=download&id=' + fileId);
  
  return fileId;
}

function testarCadastroFeegow() {
  // Testar /patient/create agora que permissoes foram habilitadas
  Logger.log('[TEST /patient/create] Iniciando...');
  var payload1 = {
    nome_completo: 'Paciente Teste Claude',
    data_nascimento: '1990-06-15',
    genero: 'F',
    celular1: '11999998888',
    email1: 'teste.claude@nexusclin.com',
    cep: '01310100',
    endereco: 'Avenida Paulista, 1000',
    cidade: 'Sao Paulo',
    estado: 'SP',
    sem_cpf: true
  };
  Logger.log('[TEST /patient/create] Payload: ' + JSON.stringify(payload1));
  var resp1 = _fetchLog('https://api.feegow.com/v1/api/patient/create', {
    method: 'POST',
    headers: { 'x-access-token': FEEGOW_TOKEN, 'Content-Type': 'application/json' },
    payload: JSON.stringify(payload1),
    muteHttpExceptions: true,
    timeout: 15000
  });
  Logger.log('[TEST /patient/create] Status ' + resp1.getResponseCode() + ': ' + resp1.getContentText().substring(0, 500));
  
  // Testar /pacientes/novo-paciente tambem
  Logger.log('[TEST /pacientes/novo-paciente] Iniciando...');
  var payload2 = {
    nome: 'Paciente Teste Claude 2',
    nascimento: '1990-06-15',
    sexo: 'F',
    celular: '11999998888',
    email: 'teste.claude@nexusclin.com',
    sem_cpf: true
  };
  var resp2 = _fetchLog('https://api.feegow.com/v1/api/pacientes/novo-paciente', {
    method: 'POST',
    headers: { 'x-access-token': FEEGOW_TOKEN, 'Content-Type': 'application/json' },
    payload: JSON.stringify(payload2),
    muteHttpExceptions: true,
    timeout: 15000
  });
  Logger.log('[TEST /pacientes/novo-paciente] Status ' + resp2.getResponseCode() + ': ' + resp2.getContentText().substring(0, 500));
}

// === TESTE FEEGOW ===
function testarFeegow() {
  var dadosTeste = {
    nome: 'Teste NEXUS',
      cpf: '222.333.444-55',
            data_nascimento: '1990-01-15',    celular: '(83) 9 9999-9999',
    email: 'teste@nexusclin.com',
    sexo: 'Masculino',
    cep: '58000-000',
    endereco: 'Rua Teste',
    cidade: 'Livramento',
      estado: ''  };
  Logger.log('Dados de teste: ' + JSON.stringify(dadosTeste));
  var resultado = _cadastrarComCacheLocal(dadosTeste);
  Logger.log('Resultado: ' + resultado);
}

function testarConexaoFeegow() {
  var url = 'https://api.feegow.com/v1/api/patient/list?limit=1';
    var resp = _fetchLog(url, {
        method: 'GET',
            headers: { 'x-access-token': FEEGOW_TOKEN },
                muteHttpExceptions: true
                  });
                    Logger.log('STATUS_TESTE: ' + resp.getResponseCode());
                      Logger.log('BODY_TESTE: ' + resp.getContentText().substring(0, 300));
                      }


function testarBuscaCPF() {
  var resp = _fetchLog('https://api.feegow.com/v1/api/patient/list?cpf=11144477735', {
      method: 'GET',
          headers: { 'x-access-token': FEEGOW_TOKEN },
              muteHttpExceptions: true
                });
                  Logger.log('STATUS_BUSCA: ' + resp.getResponseCode());
                    Logger.log('BODY_BUSCA: ' + resp.getContentText().substring(0, 800));
                    }

                    function testarDeploySimulado() {
                      var d = {
                          nome: 'Teste Deploy V21',
                              cpf: '',
                                  data_nascimento: '1990-01-01',
                                      celular: '83988880000',
                                          email: 'teste.deployv21@nexusclin.com',
                                              sexo: 'Feminino',
                                                  cep: '58000-000',
                                                      endereco: 'Rua Deploy Teste',
                                                          cidade: 'Livramento',
                                                              estado: ''
                                                                };
                                                                  var resp = _fetchLog('https://script.google.com/macros/s/AKfycbwN2SfhOmPbMap5kYUqG9YcT9cLtdxB6IxnJ68-sLw2pbHdyTJpwaR3_lKfwofZS7Ax/exec', {
                                                                      method: 'post',
                                                                          contentType: 'application/json',
                                                                              payload: JSON.stringify(d),
                                                                                  muteHttpExceptions: true
                                                                                    });
                                                                                      Logger.log('STATUS_DEPLOY: ' + resp.getResponseCode());
                                                                                        Logger.log('BODY_DEPLOY: ' + resp.getContentText().substring(0, 500));
                                                                                        }

// ==========================================================
//  CORRECOES NEXUS - 08/12/2026
//  Bloco acrescentado sem alterar as funcoes originais.
// ==========================================================

const SHEET_DIAG_ID = "1Kii8MGkc9q_6qlxqziW7SROxrZvpQnaeGJ9aT0EZPRE";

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

// Grava diagnostico na aba Diagnostico. Nunca grava token nem cabecalhos.
function _diag(etapa, dados, detalhe) {
  try {
    var ss = SpreadsheetApp.openById(SHEET_DIAG_ID);
    var sh = ss.getSheetByName("Diagnostico");
    if (!sh) {
      sh = ss.insertSheet("Diagnostico");
      sh.appendRow(["Data/Hora", "Etapa", "Paciente", "Detalhe"]);
      sh.setFrozenRows(1);
      sh.setColumnWidth(4, 700);
    }
    sh.appendRow([
      Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm:ss"),
      String(etapa).slice(0, 40),
      dados && dados.nome ? String(dados.nome).slice(0, 80) : "",
      String(detalhe == null ? "" : detalhe).slice(0, 900)
    ]);
  } catch (e) {}
}

// Envolve UrlFetchApp.fetch para registrar erro real de API (sem expor credencial).
function _fetchLog(url, params) {
  // A documentacao do Feegow diz que sem_cpf ignora o cpf do payload.
  // Entao, havendo CPF valido, o campo sem_cpf nao e enviado, e o CPF vai
  // como string de 11 digitos, preservando zero a esquerda.
  try {
    if (params && params.payload && String(url).indexOf("patient/create") !== -1
        && typeof params.payload === "string" && params.payload.charAt(0) === "{") {
      var cj = JSON.parse(params.payload);
      var cpfOk = String(cj.cpf == null ? "" : cj.cpf).replace(/\D/g, "");
      if (cpfOk.length === 11) {
        cj.cpf = cpfOk;
        delete cj.sem_cpf;
        var pC = {};
        Object.keys(params).forEach(function (k) { pC[k] = params[k]; });
        pC.payload = JSON.stringify(cj);
        params = pC;
        Logger.log("[FEEGOW] CPF " + cpfOk + " enviado como string, sem_cpf omitido.");
      }
    }
  } catch (e) {}

  // O cadastro no Feegow nao levava numero, bairro e complemento.
  // Esses campos existem na API e sao preenchidos aqui a partir da anamnese.
  try {
    if (params && params.payload && String(url).indexOf("patient/create") !== -1
        && typeof params.payload === "string" && params.payload.charAt(0) === "{"
        && _ULTIMO_DADOS) {
      var cc = JSON.parse(params.payload);
      var dd = _ULTIMO_DADOS;
      if (!cc.numero && dd.numero_endereco) cc.numero = String(dd.numero_endereco);
      if (!cc.bairro && dd.bairro) cc.bairro = String(dd.bairro);
      if (!cc.complemento && dd.complemento) cc.complemento = String(dd.complemento);

      // Ano de nascimento impossivel nao vai para o Feegow.
      if (cc.data_nascimento) {
        var an = parseInt(String(cc.data_nascimento).slice(0, 4), 10);
        var anoAtual = new Date().getFullYear();
        if (!(an >= 1900 && an <= anoAtual)) {
          _diag("DATA_NASCIMENTO_INVALIDA", dd,
            "Nascimento informado: " + (dd.data_nascimento || cc.data_nascimento)
            + ". Ano fora de 1900 a " + anoAtual + ". Nao foi enviado ao Feegow."
            + " Confirme com o paciente e corrija a ficha.");
          delete cc.data_nascimento;
        }
      }
      var pA = {};
      Object.keys(params).forEach(function (k) { pA[k] = params[k]; });
      pA.payload = JSON.stringify(cc);
      Logger.log("[FEEGOW] endereco completado: numero=" + (cc.numero || "-")
        + " bairro=" + (cc.bairro || "-") + " complemento=" + (cc.complemento || "-"));
      params = pA;
    }
  } catch (e) {}

  // O Feegow recusa campo vazio (erro 422). Remove vazios antes de enviar.
  try {
    if (params && params.payload && String(url).indexOf("feegow") !== -1
        && typeof params.payload === "string" && params.payload.charAt(0) === "{") {
      var corpo = JSON.parse(params.payload);
      var limpo = {}, removidos = [];
      Object.keys(corpo).forEach(function (k) {
        var v = corpo[k];
        if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) {
          removidos.push(k);
        } else {
          limpo[k] = v;
        }
      });
      if (removidos.length) {
        var novo = {};
        Object.keys(params).forEach(function (k) { novo[k] = params[k]; });
        novo.payload = JSON.stringify(limpo);
        params = novo;
        Logger.log("[FEEGOW] campos vazios removidos do envio: " + removidos.join(", "));
      }
    }
  } catch (e) {}

  // A IA estava gastando o limite de tokens com bloco de raciocinio e
  // devolvendo o resumo cortado. Aqui o raciocinio e desligado e o limite garantido.
  try {
    if (params && params.payload && String(url).indexOf("api.anthropic.com") !== -1
        && typeof params.payload === "string" && params.payload.charAt(0) === "{") {
      var corpoIA = JSON.parse(params.payload);
      var mudou = false;
      if (!corpoIA.thinking || corpoIA.thinking.type !== "between_tools") {
        corpoIA.thinking = { type: "between_tools" };
        mudou = true;
      }
      if (!corpoIA.max_tokens || corpoIA.max_tokens < 1200) {
        corpoIA.max_tokens = 1200;
        mudou = true;
      }
      if (mudou) {
        var p2 = {};
        Object.keys(params).forEach(function (k) { p2[k] = params[k]; });
        p2.payload = JSON.stringify(corpoIA);
        params = p2;
      }
    }
  } catch (e) {}

  var r;
  try {
    r = (params === undefined) ? UrlFetchApp.fetch(url) : UrlFetchApp.fetch(url, params);
  } catch (err) {
    _diag("HTTP_EXCECAO", null, _urlLimpa(url) + " :: " + (err && err.message ? err.message : err));
    throw err;
  }
  try {
    var cod = r.getResponseCode();
    if (cod >= 300) {
      _diag("HTTP_" + cod, null, _urlLimpa(url) + " :: " + String(r.getContentText()).slice(0, 600));
    }
  } catch (e) {}
  return r;
}

function _logFalhaFeegow(dados, motivo) {
  _diag("FEEGOW_FALHA", dados, motivo);
  return _alertarFalhaFeegow(dados, motivo);
}

// Chama a funcao original e guarda todas as respostas na aba Respostas Completas.
function _registrarTudo(dados, pacienteId, emailRemetente, statusEmail, resumo) {
  var r = registrarNaPlanilha(dados, pacienteId, emailRemetente, statusEmail, resumo);
  try {
    var ss = SpreadsheetApp.openById(SHEET_DIAG_ID);
    var sh = ss.getSheetByName("Respostas Completas");
    var chaves = Object.keys(dados || {}).sort();
    if (!sh) {
      sh = ss.insertSheet("Respostas Completas");
      sh.appendRow(["Data/Hora", "Feegow_ID"].concat(chaves));
      sh.setFrozenRows(1);
    }
    var cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var novas = chaves.filter(function (k) { return cab.indexOf(k) === -1; });
    if (novas.length) {
      sh.getRange(1, cab.length + 1, 1, novas.length).setValues([novas]);
      cab = cab.concat(novas);
    }
    sh.appendRow(cab.map(function (c) {
      if (c === "Data/Hora") return Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm:ss");
      if (c === "Feegow_ID") return pacienteId || "";
      return (dados && dados[c] != null) ? dados[c] : "";
    }));
  } catch (e) {
    _diag("PLANILHA_COMPLETA", dados, e && e.message);
  }
  return r;
}

// Teste isolado da IA. Nao envia e-mail nem grava na planilha de cadastros.
function _testarIA() {
  var fake = {
    nome: "Paciente Teste", sexo: "Feminino", data_nascimento: "01/01/1990",
    objetivo: "Emagrecimento", disposicao: "4", estresse: "8",
    horas_sono: "5", queixas_sono: "Acordo varias vezes durante a noite",
    sonolencia: "Com frequencia",
    sint_gerais: "Falta de energia / indisposicao", sint_emocionais: "Ansiedade"
  };
  var r = _resumoComLog(fake);
  Logger.log("TAMANHO_RESUMO: " + String(r).length);
  Logger.log("INICIO_RESUMO: " + String(r).slice(0, 300));
}

// ==========================================================
//  REPROCESSAMENTO DOS CADASTROS QUE FALHARAM NO FEEGOW
//  Nao envia nenhum e-mail. So tenta o cadastro e anota o ID.
// ==========================================================

function _dataBR(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "America/Sao_Paulo", "dd/MM/yyyy");
  return String(v == null ? "" : v).trim();
}

function _reprocessarFeegow(limite) {
  var ss = SpreadsheetApp.openById(SHEET_DIAG_ID);
  var aba = ss.getSheets()[0];
  var tabela = aba.getDataRange().getValues();
  var feitos = 0, ok = 0, falhas = 0;

  for (var i = 1; i < tabela.length; i++) {
    if (feitos >= limite) break;
    var L = tabela[i];
    if (String(L[9]).trim() !== "FEEGOW_ERRO") continue;
    if (/^teste/i.test(String(L[1]).trim())) continue;

    var d = {
      nome: String(L[1] || "").trim(),
      cpf: String(L[2] || "").trim(),
      email: String(L[3] || "").trim(),
      whatsapp: String(L[4] || "").trim(),
      sexo: String(L[5] || "").trim(),
      data_nascimento: _dataBR(L[6]),
      cidade: String(L[7] || "").trim(),
      estado: String(L[8] || "").trim()
    };

    feitos++;
    var id;
    try {
      id = _cadastrarComCacheLocal(d);
    } catch (e) {
      id = "FEEGOW_ERRO";
      _diag("REPROC_EXCECAO", d, e && e.message ? e.message : e);
    }

    var sucesso = id && String(id) !== "FEEGOW_ERRO" && String(id) !== "NAO_CADASTRADO";
    if (sucesso) { ok++; } else { falhas++; }

    aba.getRange(i + 1, 10).setValue(id);
    aba.getRange(i + 1, 11).setValue(sucesso ? "OK" : "ERRO");
    aba.getRange(i + 1, 15).setValue("Reprocessado em "
      + Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm")
      + " sem reenvio de e-mail");

    Logger.log("linha " + (i + 1) + " | " + d.nome + " | celular " + _celular(d) + " | resultado: " + id);
    Utilities.sleep(1200);
  }

  Logger.log("TOTAL processados=" + feitos + " ok=" + ok + " falhas=" + falhas);
}

function _reprocessarUm() { _reprocessarFeegow(1); }

function _reprocessarTodos() { _reprocessarFeegow(50); }

// Reproduz a IA com os dados reais do ultimo envio do formulario.
function _testarIAUltimaResposta() {
  var sh = SpreadsheetApp.openById(SHEET_DIAG_ID).getSheetByName("Respostas Completas");
  var nCol = sh.getLastColumn();
  var cab = sh.getRange(1, 1, 1, nCol).getValues()[0];
  var linha = sh.getRange(sh.getLastRow(), 1, 1, nCol).getValues()[0];
  var d = {};
  cab.forEach(function (c, i) {
    if (c && c !== "Data/Hora" && c !== "Feegow_ID") d[c] = linha[i];
  });
  Logger.log("CAMPOS RECEBIDOS: " + Object.keys(d).length + " | nome: " + d.nome);
  var r = _resumoComLog(d);
  Logger.log("TAMANHO_RESUMO: " + String(r).length);
  Logger.log("INICIO_RESUMO: " + String(r).slice(0, 250));
}

// Registra o que o fluxo real recebeu da IA, para enxergar o fallback.
function _resumoComLog(dados) {
  var r;
  try {
    r = gerarResumoClaude(dados);
  } catch (e) {
    _diag("RESUMO_EXCECAO", dados, e && e.message ? e.message : e);
    throw e;
  }
  var s = String(r == null ? "" : r);
  var generico = (s.length < 250 && s.indexOf("Estamos muito felizes em receber") !== -1);
  _diag(generico ? "RESUMO_GENERICO" : "RESUMO_OK", dados,
    "tamanho=" + s.length + " | campos=" + Object.keys(dados || {}).length
    + " | inicio=" + s.slice(0, 150));
  return r;
}

// Faz campo ausente virar string vazia, como se o formulario tivesse enviado.
function _comPadrao(d) {
  return new Proxy(d || {}, {
    get: function (alvo, chave) {
      if (chave in alvo) return alvo[chave];
      if (typeof chave !== "string") return undefined;
      if (chave in Object.prototype) return Object.prototype[chave];
      return "";
    }
  });
}

// Reproduz o formato exato que o formulario envia: sem as chaves vazias.
function _testarIAComoFormulario() {
  var sh = SpreadsheetApp.openById(SHEET_DIAG_ID).getSheetByName("Respostas Completas");
  var nCol = sh.getLastColumn();
  var cab = sh.getRange(1, 1, 1, nCol).getValues()[0];
  var linha = sh.getRange(sh.getLastRow(), 1, 1, nCol).getValues()[0];
  var d = {};
  cab.forEach(function (c, i) {
    if (!c || c === "Data/Hora" || c === "Feegow_ID") return;
    var v = linha[i];
    if (v === "" || v === null) return;
    d[c] = v;
  });
  Logger.log("CAMPOS ENVIADOS: " + Object.keys(d).length + " de " + (nCol - 2));

  var r1 = String(gerarResumoClaude(d));
  Logger.log("SEM_PADRAO: tamanho=" + r1.length + " generico=" + (r1.indexOf("Estamos muito felizes") !== -1));

  var r2 = String(gerarResumoClaude(_comPadrao(d)));
  Logger.log("COM_PADRAO: tamanho=" + r2.length + " generico=" + (r2.indexOf("Estamos muito felizes") !== -1));
}

// ==========================================================
//  MODO DE TESTE: quando ligado, nenhum e-mail sai.
//  Em operacao normal fica desligado e tudo segue igual.
// ==========================================================
var _MODO_TESTE = false;

function _enviarEmail(para, assunto, corpo, opcoes) {
  // Decisao 2.1, opcao C, autorizada em 09/12/2026.
  // A requisicao de exames nao segue direto para o paciente.
  // Ele recebe o acolhimento na hora; a requisicao vai para revisao do enfermeiro.
  if (_REQUISICAO_SOB_REVISAO && opcoes && opcoes.attachments && opcoes.attachments.length
      && para !== EMAIL_CLINICA && para !== EMAIL_PROFISSIONAL) {
    var anexos = opcoes.attachments;
    var semAnexo = {};
    Object.keys(opcoes).forEach(function (k) { semAnexo[k] = opcoes[k]; });
    delete semAnexo.attachments;
    if (semAnexo.htmlBody) semAnexo.htmlBody = _trocarAvisoAnexo(semAnexo.htmlBody);
    opcoes = semAnexo;
    corpo = _trocarAvisoAnexo(corpo);
    _enviarParaRevisao(para, anexos);
  }

  if (_MODO_TESTE) {
    Logger.log("[MODO TESTE] e-mail NAO enviado | para=" + para
      + " | assunto=" + assunto
      + " | cc=" + (opcoes && opcoes.cc ? opcoes.cc : "nenhum")
      + " | anexos=" + (opcoes && opcoes.attachments ? opcoes.attachments.length : 0));
    return null;
  }
  return (opcoes === undefined)
    ? GmailApp.sendEmail(para, assunto, corpo)
    : GmailApp.sendEmail(para, assunto, corpo, opcoes);
}

// Roda o fluxo real do formulario com os dados do ultimo envio, sem mandar e-mail.
function _rodarTesteDoPost() {
  var ss = SpreadsheetApp.openById(SHEET_DIAG_ID);
  var sh = ss.getSheetByName("Respostas Completas");
  var nCol = sh.getLastColumn();
  var cab = sh.getRange(1, 1, 1, nCol).getValues()[0];
  var linha = sh.getRange(sh.getLastRow(), 1, 1, nCol).getValues()[0];

  var d = {};
  cab.forEach(function (c, i) {
    if (!c || c === "Data/Hora" || c === "Feegow_ID") return;
    var v = linha[i];
    if (v === "" || v === null || v === undefined) return;
    if (v instanceof Date) v = Utilities.formatDate(v, "America/Sao_Paulo", "dd/MM/yyyy");
    d[c] = String(v);
  });
  d.timestamp = Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm:ss");

  Logger.log("PAYLOAD: " + Object.keys(d).length + " campos | nome=" + d.nome + " | sexo=" + d.sexo);

  var linhasAntes = ss.getSheets()[0].getLastRow();
  var e = { postData: { contents: JSON.stringify(d), type: "text/plain" }, parameter: {} };

  _MODO_TESTE = true;
  var saida;
  try {
    saida = doPost(e);
  } catch (err) {
    Logger.log("DOPOST EXCECAO: " + (err && err.stack ? err.stack : err));
  } finally {
    _MODO_TESTE = false;
  }

  if (saida && saida.getContent) Logger.log("RETORNO: " + saida.getContent().slice(0, 300));
  Logger.log("LINHA CRIADA NA PLANILHA: " + (ss.getSheets()[0].getLastRow() !== linhasAntes));
  Logger.log("MODO_TESTE ao final: " + _MODO_TESTE);
}

// A API devolve blocos; o de raciocinio pode vir antes do texto.
// Esta funcao garante que o script leia o bloco de texto, e nao o primeiro bloco.
function _soTexto(bloco) {
  return bloco && bloco.type === "text" && bloco.text;
}

// Diagnostico somente leitura: compara caminhos de busca no Feegow.
function _diagBuscaFeegow() {
  var base = "https://api.feegow.com/v1/api/";
  var op = { method: "get", muteHttpExceptions: true,
             headers: { "x-access-token": FEEGOW_TOKEN, "Accept": "application/json" } };

  function g(rotulo, caminho) {
    try {
      var r = UrlFetchApp.fetch(base + caminho, op);
      Logger.log(rotulo + " [" + r.getResponseCode() + "] " + String(r.getContentText()).slice(0, 500));
    } catch (e) {
      Logger.log(rotulo + " EXCECAO: " + (e && e.message ? e.message : e));
    }
    Utilities.sleep(600);
  }

  var cpfLimpo = "16492413482";
  var cpfPont = "164.924.134-82";

  g("1 ficha-133      ", "patient/search?paciente_id=133");
  g("2 list-cpf-limpo ", "patient/list?cpf=" + cpfLimpo);
  g("3 list-cpf-cache ", "patient/list?cpf=" + cpfLimpo + "&cache=NONE");
  g("4 search-pac-cpf ", "patient/search?paciente_cpf=" + cpfLimpo + "&cache=NONE");
  g("5 list-pontuado  ", "patient/list?cpf=" + encodeURIComponent(cpfPont));
  g("6 controle-joao  ", "patient/list?cpf=10497287420");
  g("7 origens        ", "patient/list-sources");
}

// ==========================================================
//  AJUSTES 09/12/2026
// ==========================================================

var _ULTIMO_DADOS = null;

// A busca por CPF no Feegow falha quando a ficha nao tem CPF gravado.
// A planilha ja sabe qual CPF tem qual Patient_ID, entao ela e consultada primeiro.
function _cadastrarComCacheLocal(dados) {
  // Guarda os dados logo na entrada. Antes so era guardado quando havia criacao
  // de ficha, entao paciente ja existente no Feegow ficava sem nome no rascunho.
  if (dados && dados.nome) _ULTIMO_DADOS = dados;

  try {
    var cpf = String((dados && dados.cpf) || "").replace(/\D/g, "");
    if (cpf.length === 11) {
      var aba = SpreadsheetApp.openById(SHEET_DIAG_ID).getSheets()[0];
      var tabela = aba.getDataRange().getValues();
      for (var i = tabela.length - 1; i >= 1; i--) {
        var c = String(tabela[i][2] || "").replace(/\D/g, "");
        var id = String(tabela[i][9] || "").trim();
        if (c === cpf && /^\d+$/.test(id)) {
          Logger.log("[CACHE LOCAL] CPF ja conhecido. Patient_ID " + id + ". Feegow nao foi chamado.");
          return id;
        }
      }
    }
  } catch (e) {
    _diag("CACHE_LOCAL", dados, e && e.message ? e.message : e);
  }
  var novoId = cadastrarNoFeegow(dados);
  _conferirCpfGravado(novoId, dados);
  return novoId;
}

function _dataHoraDoTexto(s) {
  if (s instanceof Date) return s;
  var m = String(s).match(/(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]);
}

// Le a data de validade do token do Feegow. Nao expoe o token.
function _avisoTokenFeegow() {
  try {
    var p = String(FEEGOW_TOKEN).split(".")[1];
    if (!p) return "";
    var exp = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p)).getDataAsString()).exp;
    if (!exp) return "";
    var dias = Math.floor((exp * 1000 - new Date().getTime()) / 86400000);
    var data = Utilities.formatDate(new Date(exp * 1000), "America/Sao_Paulo", "dd/MM/yyyy");
    if (dias < 0) return "TOKEN DO FEEGOW VENCIDO em " + data + ". O cadastro de pacientes esta parado.";
    if (dias <= 30) return "Token do Feegow vence em " + dias + " dias, em " + data + ". Gere um novo no painel do Feegow.";
    return "";
  } catch (e) { return ""; }
}

// Resumo diario de falhas, por e-mail. Evita que erro fique invisivel na planilha.
function _digestDiario() {
  var sh = SpreadsheetApp.openById(SHEET_DIAG_ID).getSheetByName("Diagnostico");
  var falhas = [];
  if (sh && sh.getLastRow() > 1) {
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
    var limite = new Date(new Date().getTime() - 24 * 3600 * 1000);
    v.forEach(function (l) {
      var d = _dataHoraDoTexto(l[0]);
      if (!d || d < limite) return;
      if (String(l[1]) === "RESUMO_OK") return;
      if (String(l[1]) === "REQUISICAO_RETIDA") return;
      falhas.push(l);
    });
  }
  var aviso = _avisoTokenFeegow();
  if (!_verificarAssinatura()) {
    aviso += (aviso ? " | " : "")
      + "A imagem da assinatura esta inacessivel no Drive. As requisicoes estao saindo sem assinatura.";
  }
  if (!falhas.length && !aviso) return;

  var corpo = "NEXUS CLIN - resumo automatico das ultimas 24 horas\n\n";
  if (aviso) corpo += "ATENCAO: " + aviso + "\n\n";
  corpo += falhas.length ? ("Falhas registradas: " + falhas.length + "\n\n") : "Nenhuma falha registrada.\n\n";
  falhas.forEach(function (l) {
    corpo += l[0] + " | " + l[1] + " | " + (l[2] || "sem paciente") + "\n" + String(l[3]).slice(0, 300) + "\n\n";
  });
  corpo += "Aba Diagnostico da planilha NEXUS CLIN - Cadastros.";

  var assunto = "[NEXUS AUTOMACAO] " + (aviso ? "Avisos e " : "") + falhas.length + " falha(s) em 24h";
  _enviarEmail(EMAIL_PROFISSIONAL, assunto, corpo);
}


// A requisicao vinha saindo sem assinatura e so avisava no log, que ninguem le.
function _verificarAssinatura() {
  try {
    var f = DriveApp.getFileById(ASSINATURA_FILE_ID);
    var n = f.getName();
    return !!n;
  } catch (e) {
    return false;
  }
}

// Testa o digest sem enviar e-mail.
function _testarDigest() {
  Logger.log("Assinatura acessivel: " + _verificarAssinatura());
  Logger.log("Aviso de token: " + (_avisoTokenFeegow() || "(nenhum, token com mais de 30 dias)"));
  _MODO_TESTE = true;
  try { _digestDiario(); } finally { _MODO_TESTE = false; }
  Logger.log("MODO_TESTE ao final: " + _MODO_TESTE);
}

// Mostra a validade do token em dias, sem expor o token.
function _validadeToken() {
  var p = String(FEEGOW_TOKEN).split(".")[1];
  var j = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p)).getDataAsString());
  Logger.log("emitido: " + Utilities.formatDate(new Date(j.iat * 1000), "America/Sao_Paulo", "dd/MM/yyyy"));
  Logger.log("expira : " + Utilities.formatDate(new Date(j.exp * 1000), "America/Sao_Paulo", "dd/MM/yyyy"));
  Logger.log("faltam : " + Math.floor((j.exp * 1000 - Date.now()) / 86400000) + " dias");
}

// Somente leitura: mostra o campo documentos (onde mora o CPF) de fichas especificas.
function _diagDocumentos() {
  var base = "https://api.feegow.com/v1/api/";
  var op = { method: "get", muteHttpExceptions: true,
             headers: { "x-access-token": FEEGOW_TOKEN, "Accept": "application/json" } };
  [131, 133, 138, 141, 145, 166, 170, 172].forEach(function (id) {
    try {
      var r = UrlFetchApp.fetch(base + "patient/search?paciente_id=" + id, op);
      var j = JSON.parse(r.getContentText());
      var c = j.content || {};
      Logger.log("ficha " + id + " | nome=" + String(c.nome).slice(0, 28)
        + " | documento=" + JSON.stringify(c.documento)
        + " | documentos=" + JSON.stringify(c.documentos));
    } catch (e) {
      Logger.log("ficha " + id + " ERRO: " + (e && e.message ? e.message : e));
    }
    Utilities.sleep(500);
  });
}

// Grava o CPF em ficha que ficou sem ele. Le a ficha de volta para conferir.
function _backfillCpfFeegow(pacienteId, cpf) {
  var base = "https://api.feegow.com/v1/api/";
  var limpo = String(cpf).replace(/\D/g, "");
  if (limpo.length !== 11) { Logger.log("CPF invalido: " + limpo); return; }

  var r = UrlFetchApp.fetch(base + "patient/edit", {
    method: "post", contentType: "application/json",
    payload: JSON.stringify({ paciente_id: pacienteId, cpf: limpo, sem_cpf: false }),
    muteHttpExceptions: true,
    headers: { "x-access-token": FEEGOW_TOKEN }
  });
  Logger.log("EDIT " + pacienteId + " [" + r.getResponseCode() + "] " + String(r.getContentText()).slice(0, 300));

  Utilities.sleep(2000);
  var v = UrlFetchApp.fetch(base + "patient/search?paciente_id=" + pacienteId, {
    method: "get", muteHttpExceptions: true,
    headers: { "x-access-token": FEEGOW_TOKEN, "Accept": "application/json" }
  });
  var c = (JSON.parse(v.getContentText()) || {}).content || {};
  Logger.log("CONFERE " + pacienteId + " | nome=" + String(c.nome).slice(0, 30)
    + " | documentos=" + JSON.stringify(c.documentos));
}

function _backfill172() { _backfillCpfFeegow(172, "03542620416"); }

function _backfill133() { _backfillCpfFeegow(133, "16492413482"); }

// Resposta 200 do Feegow nao prova que o dado foi gravado.
// Toda criacao de ficha e conferida lendo a ficha de volta.
function _conferirCpfGravado(pacienteId, dados) {
  try {
    var id = String(pacienteId || "");
    if (!/^\d+$/.test(id)) return;
    var esperado = String((dados && dados.cpf) || "").replace(/\D/g, "");
    if (esperado.length !== 11) return;

    Utilities.sleep(1500);
    var r = UrlFetchApp.fetch("https://api.feegow.com/v1/api/patient/search?paciente_id=" + id, {
      method: "get", muteHttpExceptions: true,
      headers: { "x-access-token": FEEGOW_TOKEN, "Accept": "application/json" }
    });
    var c = (JSON.parse(r.getContentText()) || {}).content || {};
    var d = c.documentos || {};
    var gravado = String(d.cpf || "").replace(/\D/g, "");

    if (gravado !== esperado || d.sem_cpf === true) {
      _diag("CPF_NAO_GRAVADO", dados,
        "ficha " + id + " ficou com cpf=" + (gravado || "vazio") + " e sem_cpf=" + d.sem_cpf
        + ". Esperado " + esperado + ". Corrigir rodando _backfillCpfFeegow(" + id + ", " + esperado + ")");
    } else {
      Logger.log("[FEEGOW] CPF conferido na ficha " + id + ": gravado corretamente.");
    }
  } catch (e) {}
}

// Verifica se os segredos ja estao nas Propriedades do Script. Nunca mostra o valor.
function _verificarPropriedades() {
  var p = PropertiesService.getScriptProperties();
  ["FEEGOW_TOKEN", "ANTHROPIC_KEY"].forEach(function (k) {
    var v = p.getProperty(k);
    Logger.log(k + ": " + (v ? ("presente, " + v.length + " caracteres") : "AUSENTE"));
  });
}

// ==========================================================
//  DECISAO 2.1, OPCAO C
//  Para voltar ao envio automatico, trocar para false.
// ==========================================================
var _REQUISICAO_SOB_REVISAO = true;

function _trocarAvisoAnexo(texto) {
  var s = String(texto == null ? "" : texto);
  var novo = '<div class="anexo"><strong>Sua lista de exames est\u00e1 sendo preparada.</strong><br>'
    + 'O enfermeiro Sosthenes vai revisar suas respostas e enviar a solicita\u00e7\u00e3o de exames '
    + 'para este mesmo e-mail em seguida. Assim a lista sai do jeito certo para o seu caso.</div>';
  var r = s.replace(/<div class="anexo">[\s\S]*?<\/div>/, novo);
  if (r !== s) return r;
  return s.replace(/Sua solicita[çc][ãa]o de exames est[áa] em anexo\.?/g,
    "Sua lista de exames est\u00e1 sendo preparada e chega em seguida, neste mesmo e-mail.");
}

function _enviarParaRevisao(emailPaciente, anexos) {
  try {
    var d = _ULTIMO_DADOS || {};
    var nome = d.nome || emailPaciente;
    var primeiro = String(nome).trim().split(" ")[0];

    var assuntoPaciente = "NEXUS CLIN - Sua solicitacao de exames";
    var corpoPaciente = _corpoRequisicaoPaciente(primeiro);

    var aviso = "A requisicao de " + nome + " NAO foi enviada ao paciente.\n\n"
      + "Deixei um RASCUNHO pronto no seu Gmail, com o PDF anexado e o texto ja escrito"
      + " para o paciente. Confira o anexo e clique em Enviar.\n\n"
      + "Destinatario do rascunho: " + emailPaciente + "\n"
      + "WhatsApp do paciente: " + (_celular(d) || "nao informado") + "\n\n"
      + "Se a lista precisar mudar, descarte o rascunho e refaca a requisicao.\n"
      + "O paciente ja recebeu o acolhimento e o resumo, sem a requisicao.";

    if (_MODO_TESTE) {
      Logger.log("[MODO TESTE] rascunho NAO criado | paciente=" + nome + " | anexos=" + anexos.length);
      Logger.log("[MODO TESTE] aviso de revisao NAO enviado para " + EMAIL_PROFISSIONAL);
    } else {
      GmailApp.createDraft(emailPaciente, assuntoPaciente, corpoPaciente, {
        attachments: anexos, name: CLINICA
      });
      GmailApp.sendEmail(EMAIL_PROFISSIONAL, "[REVISAR] Requisicao de exames - " + nome, aviso, {
        name: "NEXUS CLIN Sistema"
      });
    }
    _diag("REQUISICAO_RETIDA", d, "Rascunho criado para " + emailPaciente + ", aguardando revisao.");
  } catch (e) {
    _diag("REQUISICAO_RETIDA_ERRO", _ULTIMO_DADOS, e && e.message ? e.message : e);
  }
}

// Texto que o paciente le ao receber a requisicao ja revisada.
function _corpoRequisicaoPaciente(primeiro) {
  var p = String(primeiro || "").trim();
  var saudacao = (!p || p.indexOf("@") !== -1) ? "Ol\u00e1." : ("Ol\u00e1, " + p + ".");
  return saudacao
    + "\n\nSegue em anexo a sua solicita\u00e7\u00e3o de exames, revisada para o seu caso."
    + "\n\nVoc\u00ea pode fazer a coleta no laborat\u00f3rio da sua prefer\u00eancia."
    + " Leve o documento impresso ou salvo no celular."
    + "\n\nQuando os resultados sa\u00edrem, envie para a gente pelo WhatsApp ou traga na"
    + " consulta, que seguimos com a sua avalia\u00e7\u00e3o."
    + "\n\nQualquer d\u00favida, \u00e9 s\u00f3 chamar."
    + "\n\n" + PROFISSIONAL
    + "\n" + COREN + " | " + CARGO
    + "\n" + CLINICA + ", " + CIDADE
    + "\n" + TELEFONE;
}

// Testa a criacao do rascunho no Gmail. Nao envia e-mail para ninguem.
// O rascunho vai endereçado ao proprio Sosthenes.
function _testarRascunho() {
  var sh = SpreadsheetApp.openById(SHEET_DIAG_ID).getSheetByName("Respostas Completas");
  var n = sh.getLastColumn();
  var cab = sh.getRange(1, 1, 1, n).getValues()[0];
  var linha = sh.getRange(sh.getLastRow(), 1, 1, n).getValues()[0];
  var d = {};
  cab.forEach(function (c, i) {
    if (!c || c === "Data/Hora" || c === "Feegow_ID") return;
    var v = linha[i];
    if (v === "" || v === null) return;
    if (v instanceof Date) v = Utilities.formatDate(v, "America/Sao_Paulo", "dd/MM/yyyy");
    d[c] = String(v);
  });

  var pdf = gerarPDFRequisicao(d);
  Logger.log("PDF gerado: " + (pdf ? (pdf.getName() + ", " + pdf.getBytes().length + " bytes") : "FALHOU"));
  if (!pdf) return;

  var rascunho = GmailApp.createDraft(
    EMAIL_PROFISSIONAL,
    "[TESTE RASCUNHO] NEXUS CLIN - Sua solicitacao de exames",
    _corpoRequisicaoPaciente("Maria"),
    { attachments: [pdf], name: CLINICA }
  );
  var msg = rascunho.getMessage();
  Logger.log("RASCUNHO CRIADO | id=" + rascunho.getId()
    + " | para=" + msg.getTo()
    + " | anexos=" + msg.getAttachments().length
    + " | tamanho do anexo=" + (msg.getAttachments()[0] ? msg.getAttachments()[0].getBytes().length : 0));
  Logger.log("Apague esse rascunho depois de conferir.");
}

// Corrige a data de nascimento de uma ficha e confere lendo de volta.
function _corrigirNascimento(pacienteId, dataBR) {
  var base = "https://api.feegow.com/v1/api/";
  var p = String(dataBR).split("/");
  if (p.length !== 3) { Logger.log("Data invalida: " + dataBR); return; }
  var iso = p[2] + "-" + p[1] + "-" + p[0];

  var r = UrlFetchApp.fetch(base + "patient/edit", {
    method: "post", contentType: "application/json",
    payload: JSON.stringify({ paciente_id: pacienteId, data_nascimento: iso }),
    muteHttpExceptions: true,
    headers: { "x-access-token": FEEGOW_TOKEN }
  });
  Logger.log("EDIT " + pacienteId + " [" + r.getResponseCode() + "] " + String(r.getContentText()).slice(0, 200));

  Utilities.sleep(2000);
  var v = UrlFetchApp.fetch(base + "patient/search?paciente_id=" + pacienteId, {
    method: "get", muteHttpExceptions: true,
    headers: { "x-access-token": FEEGOW_TOKEN, "Accept": "application/json" }
  });
  var c = (JSON.parse(v.getContentText()) || {}).content || {};
  Logger.log("CONFERE " + pacienteId + " | nome=" + String(c.nome).slice(0, 30)
    + " | nascimento=" + c.nascimento);
}

function _corrigirNascimento163() { _corrigirNascimento(163, "03/11/1999"); }





// Lista as origens cadastradas no Feegow (somente leitura).
function _listarOrigensFeegow() {
  var resp = UrlFetchApp.fetch('https://api.feegow.com/v1/api/patient/list-sources', {
    method: 'get',
    headers: { 'x-access-token': FEEGOW_TOKEN },
    muteHttpExceptions: true
  });
  var txt = resp.getContentText();
  Logger.log('HTTP ' + resp.getResponseCode());
  Logger.log(txt.slice(0, 4000));
  return txt.slice(0, 4000);
}


// Somente leitura: mostra os NOMES dos campos que o Feegow devolve de um paciente.
function _verCamposDoPaciente() {
  var resp = UrlFetchApp.fetch('https://api.feegow.com/v1/api/patient/search?paciente_id=163', {
    method: 'get',
    headers: { 'x-access-token': FEEGOW_TOKEN },
    muteHttpExceptions: true
  });
  var j = {};
  try { j = JSON.parse(resp.getContentText()); } catch (e) {}
  var c = j && j.content ? (Array.isArray(j.content) ? j.content[0] : j.content) : {};
  var campos = Object.keys(c || {});
  var comOrigem = campos.filter(function(k){ return /origem|origin|source/i.test(k); });
  var r = 'HTTP ' + resp.getResponseCode() + ' | campos: ' + campos.join(', ') +          ' || relacionados a origem: ' + (comOrigem.join(', ') || 'NENHUM');
  Logger.log(r);
  return r;
}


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

function _retencao(simular) {
  var simula = (simular !== false);   // padrao seguro: simula
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var hoje = new Date();
  var relatorio = [];

  RETENCAO.forEach(function (regra) {
    var aba = ss.getSheetByName(regra.aba);
    if (!aba && regra.primeiraAba) aba = ss.getSheets()[0];
    if (!aba) { relatorio.push(regra.aba + ': aba nao encontrada'); return; }

    var limite = new Date(hoje.getTime() - regra.dias * 24 * 60 * 60 * 1000);
    var ultima = aba.getLastRow();
    if (ultima < 2) { relatorio.push(aba.getName() + ': sem linhas de dados'); return; }

    var valores = aba.getRange(2, 1, ultima - 1, 1).getValues();
    var vencidas = [], semData = 0, maisAntiga = null;
    for (var i = 0; i < valores.length; i++) {
      var d = _dataDaLinha(valores[i][0]);
      if (!d) { semData++; continue; }
      if (!maisAntiga || d < maisAntiga) maisAntiga = d;
      if (d < limite) vencidas.push(i + 2);
    }

    var txt = aba.getName() + ': ' + valores.length + ' linhas, ' + vencidas.length +
              ' vencida(s) [corte ' + regra.dias + ' dias, anterior a ' + _diaBR(limite) + ']';
    if (semData) txt += ', ' + semData + ' sem data legivel (preservadas)';
    if (maisAntiga) txt += ', mais antiga ' + _diaBR(maisAntiga);

    if (vencidas.length) {
      if (simula) {
        txt += ' => SIMULACAO, nada apagado';
      } else {
        for (var k = vencidas.length - 1; k >= 0; k--) aba.deleteRow(vencidas[k]);
        txt += ' => APAGADAS';
      }
    }
    relatorio.push(txt);
  });

  var r = (simula ? '[SIMULACAO] ' : '[EXECUCAO REAL] ') + relatorio.join('  ||  ');
  Logger.log(r);
  return r;
}

function _retencaoSimular()  { return _retencao(true);  }
function _retencaoExecutar() { return _retencao(false); }


// Somente leitura: mostra a origem gravada em cada ficha.
function _verOrigemDosPacientes() {
  var ids = [173, 163, 133];
  var saida = [];
  ids.forEach(function (id) {
    var resp = UrlFetchApp.fetch('https://api.feegow.com/v1/api/patient/search?paciente_id=' + id, {
      method: 'get',
      headers: { 'x-access-token': FEEGOW_TOKEN },
      muteHttpExceptions: true
    });
    var j = {};
    try { j = JSON.parse(resp.getContentText()); } catch (e) {}
    var c = j && j.content ? (Array.isArray(j.content) ? j.content[0] : j.content) : {};
    saida.push(id + ': ' + (c.nome || '?') + ' | origem_id=' + (c.origem_id === undefined ? 'ausente' : c.origem_id));
  });
  var r = saida.join('  ||  ');
  Logger.log(r);
  return r;
}


// Diagnostico: mostra o resultado da checagem da assinatura.
function _diagAssinatura() {
  var r;
  try { r = _verificarAssinatura(); } catch (e) { r = 'ERRO: ' + e.message; }
  var tipo = Object.prototype.toString.call(r);
  var txt = 'retorno=' + tipo + ' | valor=' + (r && r.getBytes ? ('blob ' + r.getBytes().length + ' bytes, ' + r.getContentType()) : String(r));
  Logger.log(txt);
  return txt;
}


// Diagnostico: por que a assinatura nao abre.
function _diagAssinaturaDetalhe() {
  var r = [];
  r.push('ASSINATURA_FILE_ID definido: ' + (typeof ASSINATURA_FILE_ID !== 'undefined' && !!ASSINATURA_FILE_ID));
  r.push('tamanho do id: ' + (typeof ASSINATURA_FILE_ID !== 'undefined' && ASSINATURA_FILE_ID ? String(ASSINATURA_FILE_ID).length : 0));
  try {
    var f = DriveApp.getFileById(ASSINATURA_FILE_ID);
    r.push('abriu: SIM | nome=' + f.getName() + ' | tipo=' + f.getMimeType() + ' | lixeira=' + f.isTrashed() + ' | bytes=' + f.getSize());
    try { var b = f.getBlob(); r.push('blob: ' + b.getBytes().length + ' bytes'); }
    catch (e2) { r.push('blob FALHOU: ' + e2.message); }
  } catch (e) {
    r.push('abriu: NAO | erro=' + e.message);
  }
  var txt = r.join('  ||  ');
  Logger.log(txt);
  return txt;
}


// Diagnostico: gera a requisicao em memoria e confere se a imagem entrou.
function _diagPDFAssinatura() {
  var dados = {
    nome: 'Paciente Teste Interno',
    email: 'teste.interno@exemplo.invalid',
    sexo: 'Feminino',
    data_nascimento: '01/01/1990'
  };
  var r;
  try {
    var pdf = gerarPDFRequisicao(dados);
    var bytes = (pdf && pdf.getBytes) ? pdf.getBytes().length : -1;
    var txt = (pdf && pdf.getDataAsString) ? pdf.getDataAsString('ISO-8859-1') : '';
    var imagens = (txt.match(/\/Subtype\s*\/Image/g) || []).length;
    r = 'pdf bytes=' + bytes + ' | imagens embutidas=' + imagens;
  } catch (e) {
    r = 'ERRO: ' + e.message;
  }
  Logger.log(r);
  return r;
}


// ══════════════════════════════════════════════════════════════════
// MOTOR CLÍNICO — derivados, regras de exames e proteções de texto
// Escrito e testado fora do Apps Script antes de entrar aqui.
// ══════════════════════════════════════════════════════════════════

var _MAX_ACRESCIMOS = 3;   // quantos exames os gatilhos podem somar ao painel base

function _resp(v) {
  return String(v === undefined || v === null ? '' : v).trim();
}
function _marcadas(v) {
  return _resp(v).split('|').map(function (s) { return s.trim(); }).filter(Boolean);
}
function _temAlguma(v, alvos) {
  var m = _marcadas(v);
  return alvos.some(function (a) {
    return m.some(function (x) { return x.toLowerCase().indexOf(a.toLowerCase()) > -1; });
  });
}
function _numero(v) {
  var s = _resp(v).replace(',', '.').replace(/[^0-9.]/g, '');
  var n = parseFloat(s);
  return isNaN(n) ? null : n;
}

function _derivados(dados) {
  var d = dados || {};
  var out = {};

  var nasc = _resp(d.data_nascimento);
  var mm = nasc.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) || nasc.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (mm) {
    var dia, mes, ano;
    if (mm[1].length === 4) { ano = +mm[1]; mes = +mm[2]; dia = +mm[3]; }
    else { dia = +mm[1]; mes = +mm[2]; ano = +mm[3]; }
    var hoje = new Date();
    var idade = hoje.getFullYear() - ano;
    var aniv = (hoje.getMonth() + 1) * 100 + hoje.getDate();
    if (aniv < mes * 100 + dia) idade--;
    if (idade >= 0 && idade < 120) out.idade = idade;
  }

  var peso = _numero(d.peso_atual);
  var alt = _numero(d.altura);
  if (alt && alt > 3) alt = alt / 100;
  if (peso && alt && alt > 1 && alt < 2.6) {
    var imc = peso / (alt * alt);
    out.imc = Math.round(imc * 10) / 10;
    out.imcClasse =
      imc < 18.5 ? 'abaixo do peso' :
      imc < 25   ? 'peso adequado' :
      imc < 30   ? 'sobrepeso' :
      imc < 35   ? 'obesidade grau 1' :
      imc < 40   ? 'obesidade grau 2' : 'obesidade grau 3';
  }

  var maior = _numero(d.maior_peso);
  var menor = _numero(d.menor_peso);
  if (maior && menor && maior > menor) out.amplitudePeso = Math.round((maior - menor) * 10) / 10;
  if (maior && peso && maior > peso) out.abaixoDoMaior = Math.round((maior - peso) * 10) / 10;

  ['estresse', 'disposicao', 'saude_mental'].forEach(function (k) {
    var n = _numero(d[k]);
    if (n !== null && n >= 0 && n <= 10) out[k] = n;
  });

  var sono = _resp(d.horas_sono);
  if (sono) out.sono = sono;
  out.sonoRuim = _temAlguma(d.queixas_sono, ['acordo', 'demoro', 'interrompido', 'cansad', 'ronco', 'apneia', 'insônia', 'insonia']);

  return out;
}

function _painelBase(sexo) {
  var base = [
    'Glicemia de Jejum', 'Insulina de Jejum', 'HbA1c', 'TSH + T4 Livre',
    'Hemograma Completo', 'Ferritina', 'Vitamina D (25-OH)', 'Vitamina B12',
    'Cortisol Matinal', 'Perfil Lipídico Completo', 'TGO + TGP'
  ];
  if (String(sexo) === 'Masculino') return base.concat(['Testosterona Total + SHBG']);
  return base.concat(['Testosterona Total + SHBG']);
}

function _planoDeExames(dados) {
  var d = dados || {};
  var base = _painelBase(_resp(d.sexo));
  var extras = [], gatilhos = [], alertas = [];

  function acrescentar(lista, motivo, peso) {
    lista.forEach(function (e) { extras.push({ exame: e, motivo: motivo, peso: peso }); });
  }
  function registrar(t) { if (gatilhos.indexOf(t) === -1) gatilhos.push(t); }

  if (_temAlguma(d.cirurgias, ['bariátrica', 'bariatrica', 'Cirurgia no intestino'])) {
    acrescentar(['Zinco Sérico', 'PTH', 'Ácido Fólico'], 'cirurgia bariátrica ou intestinal', 10);
    acrescentar(['Saturação de Transferrina', 'Cálcio Iônico', 'Albumina', 'Magnésio Sérico'], 'bariátrica, segunda linha', 2);
    registrar('Cirurgia bariátrica ou intestinal relatada: risco de má absorção permanente de ferro, B12, D, zinco, cobre e cálcio. Painel carencial completo acrescentado.');
    alertas.push('Paciente com cirurgia bariátrica ou intestinal. Reposição costuma ser vitalícia e a conduta é compartilhada com a Dra. Karen.');
  }

  if (_temAlguma(d.cirurgias, ['Retirada da vesícula', 'Retirada da vesicula'])) {
    acrescentar(['Tempo de Protrombina (TAP/INR)'], 'retirada da vesícula', 7);
    acrescentar(['Vitamina A', 'Vitamina E'], 'vesícula, segunda linha', 1);
    registrar('Vesícula retirada: absorção de gordura e de vitaminas lipossolúveis fica comprometida.');
  }

  if (_temAlguma(d.cirurgias, ['Retirada da tireoide'])) {
    acrescentar(['T3 Livre', 'Anti-TPO'], 'tireoide retirada', 9);
    registrar('Tireoide retirada: o TSH deixa de ser rastreio e passa a ser controle de dose de reposição. Ajuste é da Dra. Karen.');
    alertas.push('Tireoidectomia relatada. Confirmar reposição em uso e dose antes da consulta.');
  }

  var menoCir = _temAlguma(d.cirurgias, ['Retirada de ovário', 'Retirada de ovario']);
  var menoNat = _resp(d.ciclo).indexOf('menopausa') > -1 || _marcadas(d.sint_menopausa).length > 0;
  if (menoCir || menoNat) {
    acrescentar(['Estradiol'], menoCir ? 'retirada de ovário' : 'menopausa', 8);
    registrar(menoCir
      ? 'Ooforectomia relatada: menopausa cirúrgica, o eixo hormonal muda por completo.'
      : 'Quadro compatível com menopausa: eixo hormonal avaliado junto do metabólico.');
  }
  // 4b. Eixo hormonal feminino: so quando ha queixa ou sinal que justifique
  var queixaHormonal =
    _temAlguma(d.objetivo, ['Equilibrar hormônios', 'Equilibrar hormonios', 'Melhorar o desempenho sexual']) ||
    _resp(d.ciclo).indexOf('Irregular') > -1 ||
    _temAlguma(d.diag_gineco, ['SOP', 'ovários policísticos', 'ovarios policisticos', 'Endometriose', 'Cistos ovarianos']) ||
    _temAlguma(d.sint_derm, ['Queda de cabelo', 'Acne']) ||
    _temAlguma(d.libido, ['Baixa', 'Ausente']) ||
    _resp(d.trh_f) === 'Sim';
  if (_resp(d.sexo) === 'Feminino' && (queixaHormonal || menoCir || menoNat)) {
    acrescentar(['FSH'], 'avaliação do eixo hormonal feminino', 9);
    acrescentar(['LH'], 'avaliação do eixo hormonal feminino', 8);
    acrescentar(['DHEA-S'], 'avaliação do eixo hormonal feminino', 7);
    registrar('Queixa ou sinal hormonal relatado: eixo feminino avaliado além da testosterona.');
  }
  // 4c. Eixo hormonal masculino: so quando ha queixa ou sinal que justifique
  var queixaHormonalM =
    _temAlguma(d.objetivo, ['Equilibrar hormônios', 'Equilibrar hormonios', 'Melhorar o desempenho sexual']) ||
    _temAlguma(d.libido_m, ['Baixa', 'Ausente']) ||
    _temAlguma(d.erecao, ['Fracas ou insuficientes', 'Não consigo ter ereção', 'Nao consigo ter erecao', 'Razoáveis, mas não como antes', 'Razoaveis, mas nao como antes']) ||
    _temAlguma(d.erecao_matinal, ['Raramente ou nunca']) ||
    _temAlguma(d.sint_andropausa, ['Queda no desejo sexual', 'Ereções menos firmes', 'Ereçoes menos firmes', 'Perda de força ou massa muscular', 'Perda de forca ou massa muscular']) ||
    _resp(d.uso_testo) === 'Sim' ||
    _temAlguma(d.fertilidade_m, ['Sim, agora', 'Sim, no futuro']);
  if (_resp(d.sexo) === 'Masculino' && queixaHormonalM) {
    acrescentar(['Estradiol'], 'avaliação do eixo hormonal masculino', 9);
    acrescentar(['LH'], 'avaliação do eixo hormonal masculino', 8);
    acrescentar(['FSH'], 'avaliação do eixo hormonal masculino', 7);
    registrar('Queixa ou sinal hormonal masculino: eixo avaliado além da testosterona total.');
    if (_resp(d.uso_testo) === 'Sim' && _temAlguma(d.fertilidade_m, ['Sim, agora', 'Sim, no futuro'])) {
      alertas.push('Uso atual ou prévio de testosterona em paciente que deseja ter filhos. A supressão do eixo afeta a espermatogênese; conduta e titulação são da Dra. Karen.');
    }
  }
  // 4d. PSA por idade e risco, so para homem
  if (_resp(d.sexo) === 'Masculino') {
    var idadeM = parseInt(String((_derivados(d) || {}).idade).replace(/\D/g, ''), 10) || 0;
    var cancerNaFamilia = _temAlguma(d.historico_familiar, ['Câncer', 'Cancer']);
    var usouTesto = _resp(d.uso_testo) === 'Sim';
    var prostataNaFamilia = _resp(d.cancer_prostata_familia) === 'Sim';
    var motivoPSA = '';
    if (idadeM >= 50) { motivoPSA = 'idade a partir de 50 anos'; }
    else if (idadeM >= 40 && usouTesto) { motivoPSA = 'uso de testosterona a partir dos 40 anos'; }
    else if (idadeM >= 45 && prostataNaFamilia) { motivoPSA = 'câncer de próstata em parente de primeiro grau, a partir dos 45 anos'; }
    if (motivoPSA) {
      acrescentar(['PSA Total'], motivoPSA, 10);
      registrar('PSA incluído por ' + motivoPSA + '. Rastreio de próstata: leitura e conduta com a Dra. Karen.');
      if (usouTesto) {
        alertas.push('PSA basal antes de qualquer ajuste de testosterona. A reposição pode elevar o PSA e a decisão é da Dra. Karen.');
      }
    }
    if (!motivoPSA && idadeM >= 45 && idadeM < 50 && cancerNaFamilia && _resp(d.cancer_prostata_familia) !== 'Não') {
      alertas.push('Paciente de ' + idadeM + ' anos com câncer no histórico familiar e sem confirmar se houve câncer de próstata em pai, irmão ou filho. Confirmar na consulta; se houve, acrescentar PSA Total à requisição.');
    }
  }




  if (_temAlguma(d.restricao_alimentar, ['Vegana', 'Vegetariana'])) {
    acrescentar(['Homocisteína'], 'alimentação vegetariana ou vegana', 8);
    acrescentar(['Zinco Sérico'], 'vegetariana ou vegana, segunda linha', 2);
    registrar('Alimentação vegetariana ou vegana: risco aumentado de B12, ferro heme, zinco e ômega-3 baixos.');
  }

  var mapaCar = {
    'Anemia': ['Ferro Sérico', 'Reticulócitos'],
    'Ferro ou ferritina baixa': ['Ferro Sérico'],
    'Vitamina B12 baixa': ['Ácido Metilmalônico'],
    'Vitamina D baixa': ['PTH'],
    'Ácido fólico baixo': ['Ácido Fólico'],
    'Cálcio baixo': ['Cálcio Iônico'],
    'Magnésio baixo': ['Magnésio Sérico'],
    'Zinco baixo': ['Zinco Sérico']
  };
  var carMarcadas = _marcadas(d.carencias).filter(function (c) { return mapaCar[c]; });
  if (carMarcadas.length) {
    carMarcadas.forEach(function (c) { acrescentar(mapaCar[c], 'carência prévia de ' + c.toLowerCase(), 9); });
    registrar('Carência já documentada antes (' + carMarcadas.join(', ') + '). Situação do tratamento: ' + (_resp(d.carencias_tratou) || 'não informado') + '.');
  }

  if (_temAlguma(d.historico_familiar, ['Problema de tireoide', 'Doença autoimune'])) {
    acrescentar(['Anti-TPO'], 'histórico familiar de tireoide ou autoimune', 6);
    registrar('Histórico familiar de tireoide ou doença autoimune.');
  }

  if (_temAlguma(d.historico_familiar, ['Infarto ou AVC antes dos 60'])) {
    acrescentar(['Lipoproteína(a)', 'Apolipoproteína B'], 'infarto ou AVC na família antes dos 60 anos', 8);
    acrescentar(['PCR Ultrassensível'], 'infarto na família, segunda linha', 2);
    registrar('Evento cardiovascular precoce na família: risco lipídico avaliado além do perfil básico.');
  }

  if (_temAlguma(d.medicamentos_emagrec, ['Liraglutida', 'Semaglutida', 'Tirzepatida'])) {
    acrescentar(['Lipase'], 'uso prévio de GLP-1 ou GIP', 7);
    registrar('Já usou agonista de GLP-1 ou GIP. Função pancreática incluída.');
  }

  if (_temAlguma(d.alcool, ['3 a 4x por semana', 'Todos os dias'])) {
    acrescentar(['Gama GT'], 'consumo de álcool frequente', 6);
    registrar('Consumo de álcool três vezes por semana ou mais.');
  }

  var vistos = {};
  base.forEach(function (e) { vistos[e.toLowerCase()] = true; });
  var unicos = [];
  extras.forEach(function (x) {
    var ch = x.exame.toLowerCase();
    if (vistos[ch]) return;
    vistos[ch] = true;
    unicos.push(x);
  });

  var grupos = [], porMotivo = {};
  unicos.forEach(function (x) {
    if (!porMotivo[x.motivo]) { porMotivo[x.motivo] = { motivo: x.motivo, peso: x.peso, itens: [] }; grupos.push(porMotivo[x.motivo]); }
    porMotivo[x.motivo].peso = Math.max(porMotivo[x.motivo].peso, x.peso);
    porMotivo[x.motivo].itens.push(x);
  });
  grupos.sort(function (a, b) { return b.peso - a.peso; });

  var vagas = _MAX_ACRESCIMOS;   // teto real: gatilho que nao couber desce para complementar
  var dentro = [], rodada = 0;
  while (dentro.length < vagas) {
    var colocou = false;
    for (var g = 0; g < grupos.length && dentro.length < vagas; g++) {
      var it = grupos[g].itens[rodada];
      if (it) { dentro.push(it); colocou = true; }
    }
    if (!colocou) break;
    rodada++;
  }
  var fora = unicos.filter(function (x) { return dentro.indexOf(x) === -1; });

  var essenciais = base.map(function (e) { return { exame: e, motivo: 'painel base' }; })
    .concat(dentro.map(function (x) { return { exame: x.exame, motivo: x.motivo }; }));
  var complementares = fora.map(function (x) { return { exame: x.exame, motivo: x.motivo }; });

  return {
    essenciais: essenciais, complementares: complementares,
    gatilhos: gatilhos, alertas: alertas,
    totalEssenciais: essenciais.length, totalComplementares: complementares.length,
    acrescimos: dentro.length, tetoAcrescimos: _MAX_ACRESCIMOS
  };
}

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

// Casamento por palavra inteira. Substring simples dava falso positivo:
// "cura" aparecia dentro de "procura" e derrubava texto legítimo.
function _termoProibido(texto) {
  var t = String(texto || '');
  for (var i = 0; i < _TERMOS_PROIBIDOS.length; i++) {
    var achado = t.match(_TERMOS_PROIBIDOS[i]);
    if (achado) return achado[0];
  }
  return null;
}

function _formaValida(texto, primeiroNome) {
  var t = String(texto || '').trim();
  if (t.length < 300) return 'curto demais (' + t.length + ' caracteres)';
  if (t.length > 1400) return 'longo demais (' + t.length + ' caracteres)';
  if (primeiroNome && t.toLowerCase().indexOf(String(primeiroNome).toLowerCase()) !== 0) {
    return 'não começa pelo primeiro nome';
  }
  return null;
}

function _conferirTextoPaciente(texto, primeiroNome) {
  var t = String(texto || '').trim();
  var proibido = _termoProibido(t);
  if (proibido) return { ok: false, motivo: 'termo proibido: "' + proibido + '"' };
  var forma = _formaValida(t, primeiroNome);
  if (forma) return { ok: false, motivo: 'forma invalida: ' + forma };
  return { ok: true, texto: t };
}

function _extrairJson(bodyText) {
  var texto = '';
  try {
    var j = JSON.parse(bodyText);
    var blocos = (j && j.content) || [];
    for (var i = 0; i < blocos.length; i++) {
      if (blocos[i] && blocos[i].type === 'text' && blocos[i].text) { texto = blocos[i].text; break; }
    }
  } catch (e) { return null; }
  if (!texto) return null;
  var bruto = texto.trim();
  if (bruto.indexOf('```') > -1) bruto = bruto.replace(/```json/gi, '').replace(/```/g, '').trim();
  var ini = bruto.indexOf('{');
  var fim = bruto.lastIndexOf('}');
  if (ini < 0 || fim <= ini) return null;
  try { return JSON.parse(bruto.slice(ini, fim + 1)); } catch (e) { return null; }
}

// ── Prompt ───────────────────────────────────────────────────────
var _PROMPT_VERSAO = 'p2-2026-12-10';

function _linhaSeTiver(rotulo, valor) {
  var v = _resp(valor);
  return v ? (rotulo + ': ' + v + '\n') : '';
}

function _systemNexus() {
  return [
    'Você escreve para a NEXUS CLIN, Centro de Performance Metabólica e Longevidade,',
    'em Livramento-PB. Quem assina é Sosthenes dos Santos Alves, enfermeiro de prática',
    'avançada, COREN-PB 568176. A equipe tem a Dra. Karen Bianca, médica, e a Julia',
    'Quitéria, nutricionista.',
    '',
    'A clínica trabalha com otimização funcional: paciente sintomático merece',
    'investigação mesmo com exame dentro da faixa de referência populacional.',
    '',
    'Limites que você respeita sempre:',
    '- Você não dá diagnóstico. Fala de sinais e de hipóteses a investigar, nunca de doença confirmada.',
    '- Você não cita, sugere nem ajusta medicamento. Prescrição e titulação são escopo da Dra. Karen.',
    '- Você não promete resultado, prazo nem quantidade de peso.',
    '- Você não inventa dado que não está na anamnese.',
    '',
    'Responda SEMPRE em JSON válido, sem texto antes nem depois, neste formato:',
    '{"texto_paciente": "...", "nota_clinica": "...", "pontos_para_consulta": ["...", "..."]}',
    '',
    'texto_paciente: português brasileiro, tom acolhedor, sem jargão, 5 a 7 frases,',
    'começando pelo primeiro nome do paciente. Conecta as queixas dele entre si e',
    'termina encorajando o início do acompanhamento. Não cita nome de exame.',
    '',
    'nota_clinica: escrita para o Sosthenes e para a Julia lerem, não para o paciente.',
    'Direta, técnica, 4 a 6 frases. Cruza os achados, aponta o que merece atenção na',
    'consulta e o que pode estar conectado. Pode citar exames do plano.',
    '',
    'pontos_para_consulta: 3 a 5 perguntas objetivas que o Sosthenes deve fazer na',
    'consulta para fechar o que a anamnese deixou em aberto.'
  ].join('\n');
}

function _promptNexus(dados, der, plano) {
  var d = dados || {}, x = der || {};
  var primeiroNome = _resp(d.nome).split(' ')[0] || 'Paciente';

  var t = 'PACIENTE\n';
  t += 'Primeiro nome: ' + primeiroNome + '\n';
  t += _linhaSeTiver('Sexo biológico', d.sexo);
  if (x.idade !== undefined) t += 'Idade: ' + x.idade + ' anos\n';

  t += '\nNÚMEROS CALCULADOS\n';
  if (x.imc !== undefined) t += 'IMC: ' + x.imc + ' (' + x.imcClasse + ')\n';
  if (x.amplitudePeso !== undefined) t += 'Variação de peso na vida adulta: ' + x.amplitudePeso + ' kg\n';
  if (x.abaixoDoMaior !== undefined) t += 'Hoje está ' + x.abaixoDoMaior + ' kg abaixo do maior peso\n';
  if (x.estresse !== undefined) t += 'Estresse autorreferido: ' + x.estresse + ' de 10\n';
  if (x.disposicao !== undefined) t += 'Disposição autorreferida: ' + x.disposicao + ' de 10\n';
  if (x.saude_mental !== undefined) t += 'Saúde mental autorreferida: ' + x.saude_mental + ' de 10\n';
  if (x.sono) t += 'Sono: ' + x.sono + (x.sonoRuim ? ', com queixas de qualidade' : '') + '\n';

  t += '\nO QUE ELE BUSCA\n';
  t += _linhaSeTiver('Objetivo principal', d.objetivo);
  t += _linhaSeTiver('Prazo que tem em mente', d.prazo);

  t += '\nQUEIXAS E SINTOMAS\n';
  t += _linhaSeTiver('Sintomas gerais', d.sint_gerais);
  t += _linhaSeTiver('Sintomas emocionais', d.sint_emocionais);
  t += _linhaSeTiver('Sintomas neurológicos', d.sint_neuro);
  t += _linhaSeTiver('Sintomas digestivos', d.sint_digestivos);
  t += _linhaSeTiver('Sintomas de pele, cabelo e unhas', d.sint_derm);
  t += _linhaSeTiver('Queixas de sono', d.queixas_sono);
  t += _linhaSeTiver('Comportamento alimentar', d.comportamento_alimentar);

  t += '\nHISTÓRICO DE SAÚDE\n';
  t += _linhaSeTiver('Diagnósticos metabólicos', d.diag_metab);
  t += _linhaSeTiver('Diagnósticos cardiovasculares', d.diag_cardio);
  t += _linhaSeTiver('Diagnósticos digestivos', d.diag_digest);
  t += _linhaSeTiver('Doenças autoimunes', d.diag_autoimune);
  t += _linhaSeTiver('Cirurgias', d.cirurgias);
  t += _linhaSeTiver('Ano das cirurgias', d.cirurgias_ano);
  t += _linhaSeTiver('Internação nos últimos 2 anos', d.internacao);
  t += _linhaSeTiver('Histórico familiar', d.historico_familiar);
  t += _linhaSeTiver('Carências já diagnosticadas', d.carencias);
  t += _linhaSeTiver('Situação do tratamento das carências', d.carencias_tratou);
  t += _linhaSeTiver('Já fez reposição injetável ou em soro', d.reposicao_injetavel_info);

  t += '\nROTINA E HÁBITOS\n';
  t += _linhaSeTiver('Tipo de alimentação', d.restricao_alimentar);
  t += _linhaSeTiver('Exposição solar semanal', d.exposicao_sol);
  t += _linhaSeTiver('Atividade física', d.pratica_exercicio);
  t += _linhaSeTiver('Álcool', d.alcool);
  t += _linhaSeTiver('Tabagismo', d.tabagismo);
  t += _linhaSeTiver('Suplementos em uso', d.suplementos);
  t += _linhaSeTiver('Medicamentos em uso', d.medicamentos);
  t += _linhaSeTiver('Já usou remédio para emagrecer', d.medicamentos_emagrec);

  if (plano && plano.gatilhos && plano.gatilhos.length) {
    t += '\nGATILHOS CLÍNICOS DETECTADOS PELO SISTEMA\n';
    plano.gatilhos.forEach(function (g) { t += '- ' + g + '\n'; });
  }
  if (plano && plano.essenciais) {
    t += '\nEXAMES JÁ DEFINIDOS PELAS REGRAS (não altere esta lista)\n';
    t += plano.essenciais.map(function (e) { return e.exame; }).join(', ') + '\n';
  }

  var obs = _resp(d.observacoes_finais);
  if (obs) t += '\nO QUE O PACIENTE QUIS ACRESCENTAR\n' + obs + '\n';

  return t;
}

// ── Nota clínica no e-mail interno ───────────────────────────────
var _ULTIMA_NOTA_CLINICA = '';
var _ULTIMOS_PONTOS = [];

function _escapar(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function _notaClinicaHtml(dados, der, plano, notaIA, pontos) {
  var x = der || {}, p = plano || {};
  var h = '';
  h += '<div style="margin:24px 20px;padding:16px 18px;border-left:4px solid #C9A84C;background:#FAF7F2;border-radius:0 8px 8px 0;font-family:Arial,sans-serif">';
  h += '<h3 style="margin:0 0 10px;color:#0B1F3A;font-size:13px;text-transform:uppercase;letter-spacing:1px">Leitura clínica do sistema</h3>';

  var nums = [];
  if (x.idade !== undefined) nums.push(x.idade + ' anos');
  if (x.imc !== undefined) nums.push('IMC ' + x.imc + ' (' + x.imcClasse + ')');
  if (x.amplitudePeso !== undefined) nums.push('variação de ' + x.amplitudePeso + ' kg na vida adulta');
  if (x.estresse !== undefined) nums.push('estresse ' + x.estresse + '/10');
  if (x.disposicao !== undefined) nums.push('disposição ' + x.disposicao + '/10');
  if (nums.length) h += '<p style="margin:0 0 10px;font-size:13px;color:#333"><strong>Números:</strong> ' + _escapar(nums.join(' · ')) + '</p>';

  if (notaIA) h += '<p style="margin:0 0 10px;font-size:13px;color:#333;line-height:1.6">' + _escapar(notaIA) + '</p>';

  if (p.gatilhos && p.gatilhos.length) {
    h += '<p style="margin:10px 0 4px;font-size:12px;color:#0B1F3A"><strong>Gatilhos que mudaram a requisição (' + p.gatilhos.length + '):</strong></p><ul style="margin:0 0 10px;padding-left:18px;font-size:12px;color:#444;line-height:1.6">';
    p.gatilhos.forEach(function (g) { h += '<li>' + _escapar(g) + '</li>'; });
    h += '</ul>';
  } else {
    h += '<p style="margin:10px 0;font-size:12px;color:#666">Nenhum gatilho clínico disparado. Requisição igual ao painel base.</p>';
  }

  if (p.alertas && p.alertas.length) {
    h += '<p style="margin:10px 0 4px;font-size:12px;color:#B03A2E"><strong>Precisa de olho humano:</strong></p><ul style="margin:0 0 10px;padding-left:18px;font-size:12px;color:#B03A2E;line-height:1.6">';
    p.alertas.forEach(function (a) { h += '<li>' + _escapar(a) + '</li>'; });
    h += '</ul>';
  }

  if (p.totalEssenciais) {
    h += '<p style="margin:10px 0 4px;font-size:12px;color:#0B1F3A"><strong>Requisição: ' + p.totalEssenciais + ' exames</strong>';
    if (p.totalComplementares) {
      h += ', mais ' + p.totalComplementares + ' deixados como complementares: ' + _escapar(p.complementares.map(function (e) { return e.exame; }).join(', '));
    }
    h += '</p>';
  }

  if (pontos && pontos.length) {
    h += '<p style="margin:10px 0 4px;font-size:12px;color:#0B1F3A"><strong>Perguntar na consulta:</strong></p><ul style="margin:0;padding-left:18px;font-size:12px;color:#444;line-height:1.6">';
    pontos.forEach(function (q) { h += '<li>' + _escapar(q) + '</li>'; });
    h += '</ul>';
  }

  h += '<p style="margin:12px 0 0;font-size:10px;color:#999">Gerado pelas regras do sistema, versão ' + _PROMPT_VERSAO + '. Sugestão de apoio, não substitui avaliação.</p>';
  h += '</div>';
  return h;
}

function _comNotaClinica(html, dados) {
  try {
    var bloco = _notaClinicaHtml(dados, _derivados(dados), _planoDeExames(dados), _ULTIMA_NOTA_CLINICA, _ULTIMOS_PONTOS);
    if (String(html).indexOf('</body>') > -1) return String(html).replace('</body>', bloco + '</body>');
    return String(html) + bloco;
  } catch (e) {
    try { _diag('NOTA_CLINICA_ERRO', dados, e && e.message ? e.message : String(e)); } catch (e2) {}
    return html;
  }
}

// Teste do motor, sem enviar nada e sem criar nada.
function _testarMotor() {
  var caso = {
    nome: 'Paciente Teste Interno', sexo: 'Feminino', data_nascimento: '01/05/1990',
    peso_atual: '92', altura: '1,65', maior_peso: '128', menor_peso: '70',
    estresse: '9', disposicao: '3', horas_sono: '8 horas', queixas_sono: 'Acordo cansado(a)',
    objetivo: 'Ganhar massa muscular',
    cirurgias: 'Cirurgia bariátrica tipo bypass', cirurgias_ano: 'bypass em 2019',
    historico_familiar: 'Diabetes | Problema de tireoide',
    carencias: 'Vitamina B12 baixa | Ferro ou ferritina baixa',
    carencias_tratou: 'Estou tratando agora'
  };
  var der = _derivados(caso);
  var plano = _planoDeExames(caso);
  var r = 'IMC ' + der.imc + ' (' + der.imcClasse + '), ' + der.idade + ' anos'
    + ' || gatilhos: ' + plano.gatilhos.length
    + ' || essenciais: ' + plano.totalEssenciais
    + ' || complementares: ' + plano.totalComplementares
    + ' || alertas: ' + plano.alertas.length
    + ' || prompt: ' + _promptNexus(caso, der, plano).length + ' caracteres'
    + ' || lista: ' + plano.essenciais.map(function (e) { return e.exame; }).join(', ');
  _ULTIMA_NOTA_CLINICA = 'Nota de teste do motor.';
  _ULTIMOS_PONTOS = ['Pergunta de teste'];
  var notaHtml = _comNotaClinica('<html><body><div>original</div></body></html>', caso);
  r += ' || nota no e-mail: ' + (notaHtml.indexOf('Leitura clínica do sistema') > -1 ? 'SIM' : 'NAO')
    + ', preservou o original: ' + (notaHtml.indexOf('<div>original</div>') > -1 ? 'SIM' : 'NAO')
    + ', ' + notaHtml.length + ' caracteres';
  Logger.log(r);
  return r;
}

// Gera a requisicao de um caso complexo e salva no Drive para conferencia.
// Nao envia e-mail, nao cria rascunho, nao mexe em paciente real.
function _testarPDFMotor() {
  var caso = {
    nome: 'Teste Motor Complexo', sexo: 'Feminino', data_nascimento: '01/05/1980',
    peso_atual: '92', altura: '1,65',
    cirurgias: 'Cirurgia bariátrica tipo bypass | Retirada da vesícula | Retirada da tireoide | Retirada de ovário',
    carencias: 'Anemia | Ferro ou ferritina baixa | Vitamina B12 baixa | Vitamina D baixa | Cálcio baixo | Magnésio baixo | Zinco baixo',
    carencias_tratou: 'Não cheguei a tratar',
    historico_familiar: 'Infarto ou AVC antes dos 60 anos | Problema de tireoide | Doença autoimune',
    restricao_alimentar: 'Vegana', alcool: 'Todos os dias',
    medicamentos_emagrec: 'Semaglutida (Ozempic / Wegovy)'
  };
  var plano = _planoDeExames(caso);
  var pdf = gerarPDFRequisicao(caso);
  var arq = DriveApp.createFile(pdf.setName('TESTE_MOTOR_' + Date.now() + '.pdf'));
  var r = 'arquivo=' + arq.getId()
    + ' | essenciais=' + plano.totalEssenciais
    + ' | complementares=' + plano.totalComplementares
    + ' | gatilhos=' + plano.gatilhos.length
    + ' | bytes=' + arq.getSize();
  arq.setTrashed(true);   // o teste nao deixa lixo no Drive
  r += ' | arquivo de teste apagado';
  Logger.log(r);
  return r;
}

// Apaga pelo id um arquivo de teste solto no Drive.
function _limparArquivoTeste() {
  var id = '15fLyV-G5Qp0B6y9KYHZPTW3aqvhYD92W';
  try { DriveApp.getFileById(id).setTrashed(true); Logger.log('apagado: ' + id); return 'apagado'; }
  catch (e) { Logger.log('nao apagou: ' + e.message); return 'erro: ' + e.message; }
}
