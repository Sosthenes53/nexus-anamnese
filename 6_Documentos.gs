// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Documentos
// ═══════════════════════════════════════════════════════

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
// DIAGNÓSTICO — testarVariacoesFeegow
// ═══════════════════════════════════════════════════════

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
