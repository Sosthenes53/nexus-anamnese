// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Testes
// ═══════════════════════════════════════════════════════

// === TESTE FEEGOW ===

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

// Testa o digest sem enviar e-mail.
function _testarDigest() {
  Logger.log("Assinatura acessivel: " + _verificarAssinatura());
  Logger.log("Aviso de token: " + (_avisoTokenFeegow() || "(nenhum, token com mais de 30 dias)"));
  _MODO_TESTE = true;
  try { _digestDiario(); } finally { _MODO_TESTE = false; }
  Logger.log("MODO_TESTE ao final: " + _MODO_TESTE);
}

// Verifica se os segredos ja estao nas Propriedades do Script. Nunca mostra o valor.
function _verificarPropriedades() {
  var p = PropertiesService.getScriptProperties();
  ["FEEGOW_TOKEN", "ANTHROPIC_KEY"].forEach(function (k) {
    var v = p.getProperty(k);
    Logger.log(k + ": " + (v ? ("presente, " + v.length + " caracteres") : "AUSENTE"));
  });
}

// Testa a criacao do rascunho no Gmail. Nao envia e-mail para ninguem.
// O rascunho vai endereçado ao proprio Sosthenes.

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

function _testarDataNascimento() {
  var base = { nome: 'Teste', sexo: 'Feminino', peso_atual: '70', altura: '1,65' };
  var linhas = [];
  var ok = 0, erro = 0;
  function conferir(rotulo, dados, idadeEsperada) {
    var der = _derivados(dados);
    var bateu = String(der.idade) === String(idadeEsperada);
    if (bateu) { ok++; } else { erro++; }
    linhas.push((bateu ? 'OK  ' : 'ERRO') + ' | ' + rotulo + ' | idade=' + der.idade + ' | esperado=' + idadeEsperada);
  }
  var d1 = {}; for (var a in base) d1[a] = base[a]; d1.data_nascimento = '01/05/1990';
  conferir('texto dd/mm/aaaa', d1, 36);
  var d2 = {}; for (var b in base) d2[b] = base[b]; d2.data_nascimento = new Date(1990, 4, 1);
  conferir('objeto Date', d2, 36);
  var antes = d2.data_nascimento;
  _derivados(d2);
  linhas.push((d2.data_nascimento === antes ? 'OK  ' : 'ERRO') + ' | nao altera o objeto recebido');
  if (d2.data_nascimento !== antes) erro++; else ok++;
  // paciente real, relida da planilha, sem conversao manual
  try {
    var aba = SpreadsheetApp.openById(SHEET_ID).getSheetByName('Respostas Completas');
    var vals = aba.getDataRange().getValues();
    var cab = vals[0];
    var linha = null;
    for (var i = 1; i < vals.length; i++) { if (vals[i].join('|').toLowerCase().indexOf('luanafigueiredo') > -1) { linha = vals[i]; break; } }
    if (linha) {
      var d3 = {};
      cab.forEach(function (c, k) { if (c) d3[String(c).trim()] = linha[k]; });
      var der3 = _derivados(d3);
      var bom = String(der3.idade) === '36';
      if (bom) ok++; else erro++;
      linhas.push((bom ? 'OK  ' : 'ERRO') + ' | paciente real da planilha | idade=' + der3.idade);
      var p = _planoDeExames(d3);
      linhas.push('      plano: ' + p.essenciais.length + ' essenciais');
    } else {
      linhas.push('--   | paciente nao encontrada na planilha');
    }
  } catch (e) { linhas.push('ERRO | planilha: ' + e.message); erro++; }
  Logger.log('### ' + ok + ' certos, ' + erro + ' errados');
  linhas.forEach(function (l) { Logger.log('### ' + l); });
}
