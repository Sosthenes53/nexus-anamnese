// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Planilha
// ═══════════════════════════════════════════════════════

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
