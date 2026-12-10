// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Feegow
// ═══════════════════════════════════════════════════════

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

// Mostra a validade do token em dias, sem expor o token.
function _validadeToken() {
  var p = String(FEEGOW_TOKEN).split(".")[1];
  var j = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p)).getDataAsString());
  Logger.log("emitido: " + Utilities.formatDate(new Date(j.iat * 1000), "America/Sao_Paulo", "dd/MM/yyyy"));
  Logger.log("expira : " + Utilities.formatDate(new Date(j.exp * 1000), "America/Sao_Paulo", "dd/MM/yyyy"));
  Logger.log("faltam : " + Math.floor((j.exp * 1000 - Date.now()) / 86400000) + " dias");
}

// Somente leitura: mostra o campo documentos (onde mora o CPF) de fichas especificas.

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
