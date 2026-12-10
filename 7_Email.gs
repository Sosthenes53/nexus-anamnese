// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Email
// ═══════════════════════════════════════════════════════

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

// A API devolve blocos; o de raciocinio pode vir antes do texto.
// Esta funcao garante que o script leia o bloco de texto, e nao o primeiro bloco.
function _soTexto(bloco) {
  return bloco && bloco.type === "text" && bloco.text;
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
