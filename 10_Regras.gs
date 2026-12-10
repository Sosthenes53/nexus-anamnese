// NEXUS CLIN - Regras clinicas vindas da planilha
// As condicoes que disparam cada gatilho continuam no codigo (5_Motor.gs).
// A planilha decide apenas QUAIS exames cada gatilho acrescenta, com que
// prioridade, e qual o teto de acrescimos. Se qualquer coisa estiver fora do
// esperado, o motor usa as regras do codigo e avisa por e-mail.

var ABA_REGRAS = 'Regras de Exames';
var ABA_AJUSTES = 'Ajustes do Motor';

// Toda chave que o codigo conhece. Se faltar alguma na planilha, a planilha e
// ignorada por inteiro: um gatilho sem linha perderia os exames dele em silencio.
var _CHAVES_REGRAS = [
  'PAINEL_BASE', 'BARIATRICA', 'BARIATRICA_2', 'VESICULA', 'VESICULA_2',
  'TIREOIDE_RETIRADA', 'MENOPAUSA_OVARIO', 'HORMONAL_FEM', 'HORMONAL_MASC', 'PSA',
  'VEGETARIANA', 'VEGETARIANA_2', 'TIREOIDE_FAMILIA', 'CARDIO_FAMILIA',
  'CARDIO_FAMILIA_2', 'GLP1', 'ALCOOL', 'CAR_ANEMIA', 'CAR_FERRO', 'CAR_B12',
  'CAR_VITD', 'CAR_FOLICO', 'CAR_CALCIO', 'CAR_MAGNESIO', 'CAR_ZINCO'
];

// De qual chave veio cada motivo escrito pelo motor. O texto do motivo continua
// no codigo porque alguns sao montados na hora (PSA, carencia, menopausa).
var _MOTIVO_PARA_CHAVE = {
  'cirurgia bariátrica ou intestinal': 'BARIATRICA',
  'bariátrica, segunda linha': 'BARIATRICA_2',
  'retirada da vesícula': 'VESICULA',
  'vesícula, segunda linha': 'VESICULA_2',
  'tireoide retirada': 'TIREOIDE_RETIRADA',
  'retirada de ovário': 'MENOPAUSA_OVARIO',
  'menopausa': 'MENOPAUSA_OVARIO',
  'avaliação do eixo hormonal feminino': 'HORMONAL_FEM',
  'avaliação do eixo hormonal masculino': 'HORMONAL_MASC',
  'alimentação vegetariana ou vegana': 'VEGETARIANA',
  'vegetariana ou vegana, segunda linha': 'VEGETARIANA_2',
  'histórico familiar de tireoide ou autoimune': 'TIREOIDE_FAMILIA',
  'infarto ou AVC na família antes dos 60 anos': 'CARDIO_FAMILIA',
  'infarto na família, segunda linha': 'CARDIO_FAMILIA_2',
  'uso prévio de GLP-1 ou GIP': 'GLP1',
  'consumo de álcool frequente': 'ALCOOL'
};

var _CARENCIA_PARA_CHAVE = {
  'anemia': 'CAR_ANEMIA',
  'ferro ou ferritina baixa': 'CAR_FERRO',
  'vitamina b12 baixa': 'CAR_B12',
  'vitamina d baixa': 'CAR_VITD',
  'ácido fólico baixo': 'CAR_FOLICO',
  'cálcio baixo': 'CAR_CALCIO',
  'magnésio baixo': 'CAR_MAGNESIO',
  'zinco baixo': 'CAR_ZINCO'
};

var _REGRAS_CACHE = null;           // vale so dentro de uma execucao
var _REGRAS_AVISADO = false;        // um aviso por execucao, nao um por paciente
var _REGRAS_FORCAR_CODIGO = false;  // so os testes mexem nisso

function _chaveDoMotivo(motivo) {
  var m = String(motivo || '');
  if (_MOTIVO_PARA_CHAVE[m]) { return _MOTIVO_PARA_CHAVE[m]; }
  var pre = 'carência prévia de ';
  if (m.indexOf(pre) === 0) { return _CARENCIA_PARA_CHAVE[m.slice(pre.length)] || ''; }
  if (m.indexOf('idade a partir de 50') === 0
    || m.indexOf('uso de testosterona a partir') === 0
    || m.indexOf('câncer de próstata em parente') === 0) { return 'PSA'; }
  return '';
}

// Le as duas abas e valida tudo antes de devolver qualquer coisa.
function _regrasDaPlanilha() {
  if (_REGRAS_CACHE) { return _REGRAS_CACHE; }
  var r = {
    ok: false, motivo: '', desligado: false, teto: 0,
    base: { Feminino: [], Masculino: [] }, porChave: {}
  };
  function sai(motivo) { r.motivo = motivo; _REGRAS_CACHE = r; return r; }
  try {
    var ss = SpreadsheetApp.openById(SHEET_ID);
    var sh = ss.getSheetByName(ABA_REGRAS);
    var sa = ss.getSheetByName(ABA_AJUSTES);
    if (!sh) { return sai('aba "' + ABA_REGRAS + '" nao encontrada'); }
    if (!sa) { return sai('aba "' + ABA_AJUSTES + '" nao encontrada'); }

    var aj = {}, va = sa.getDataRange().getValues();
    for (var i = 1; i < va.length; i++) {
      var cha = String(va[i][0] == null ? '' : va[i][0]).trim();
      if (!cha) { continue; }
      aj[cha] = String(va[i][2] == null ? '' : va[i][2]).trim();
    }
    if (String(aj.USAR_PLANILHA || '').toUpperCase() !== 'SIM') {
      r.desligado = true;
      return sai('USAR_PLANILHA esta como ' + (aj.USAR_PLANILHA || 'vazio'));
    }
    var teto = parseInt(aj.MAX_ACRESCIMOS, 10);
    if (!(teto >= 1 && teto <= 10)) { return sai('MAX_ACRESCIMOS precisa ser um numero de 1 a 10'); }
    r.teto = teto;

    var v = sh.getDataRange().getValues();
    if (v.length < 2) { return sai('aba "' + ABA_REGRAS + '" esta vazia'); }
    var vistas = {}, jaBase = { Feminino: {}, Masculino: {} };
    for (var j = 1; j < v.length; j++) {
      var chave = String(v[j][0] == null ? '' : v[j][0]).trim();
      var sexo = String(v[j][2] == null ? '' : v[j][2]).trim();
      var exame = String(v[j][3] == null ? '' : v[j][3]).trim();
      var prio = String(v[j][4] == null ? '' : v[j][4]).trim();
      var ativo = String(v[j][5] == null ? '' : v[j][5]).trim().toUpperCase();
      if (!chave && !exame) { continue; }
      var onde = 'linha ' + (j + 1);
      if (_CHAVES_REGRAS.indexOf(chave) === -1) { return sai(onde + ': chave desconhecida "' + chave + '"'); }
      if (!exame) { return sai(onde + ': exame em branco'); }
      if (exame.length > 60 || exame.indexOf('<') > -1 || exame.indexOf('>') > -1) {
        return sai(onde + ': nome de exame invalido "' + exame.slice(0, 40) + '"');
      }
      if (['Ambos', 'Feminino', 'Masculino'].indexOf(sexo) === -1) { return sai(onde + ': sexo "' + sexo + '" invalido'); }
      if (['SIM', 'NAO'].indexOf(ativo) === -1) { return sai(onde + ': coluna Ativo precisa ser SIM ou NAO'); }
      vistas[chave] = true;
      if (ativo !== 'SIM') { continue; }
      if (chave === 'PAINEL_BASE') {
        if (sexo !== 'Masculino' && !jaBase.Feminino[exame]) { jaBase.Feminino[exame] = true; r.base.Feminino.push(exame); }
        if (sexo !== 'Feminino' && !jaBase.Masculino[exame]) { jaBase.Masculino[exame] = true; r.base.Masculino.push(exame); }
        continue;
      }
      var p = parseInt(prio, 10);
      if (!(p >= 1 && p <= 10)) { return sai(onde + ': prioridade precisa ser um numero de 1 a 10'); }
      if (!r.porChave[chave]) { r.porChave[chave] = []; }
      r.porChave[chave].push({ exame: exame, peso: p, sexo: sexo });
    }
    for (var k = 0; k < _CHAVES_REGRAS.length; k++) {
      if (!vistas[_CHAVES_REGRAS[k]]) { return sai('faltou linha para a chave "' + _CHAVES_REGRAS[k] + '"'); }
    }
    if (r.base.Feminino.length < 6 || r.base.Masculino.length < 6) {
      return sai('painel base com menos de 6 exames ativos');
    }
    r.ok = true;
  } catch (e) {
    r.ok = false;
    return sai('erro ao ler a planilha: ' + e);
  }
  _REGRAS_CACHE = r;
  return r;
}

// Chamada unica usada pelo motor. Devolve as regras ou null, e nunca interrompe
// a anamnese: na duvida, o paciente recebe a requisicao com as regras do codigo.
function _regrasAtivas() {
  if (_REGRAS_FORCAR_CODIGO) { return null; }
  var reg = _regrasDaPlanilha();
  if (reg.ok) { return reg; }
  if (!reg.desligado) { _avisarRegrasIgnoradas(reg.motivo); }
  return null;
}

// Troca os exames de cada gatilho que disparou pelos exames que a planilha define.
// O texto do motivo continua vindo do codigo: e ele que o paciente le na requisicao.
function _aplicarRegras(extras, reg, sexo) {
  var ordem = [], porMotivo = {}, saida = [], semChave = [];
  (extras || []).forEach(function (x) {
    if (!porMotivo[x.motivo]) { porMotivo[x.motivo] = []; ordem.push(x.motivo); }
    porMotivo[x.motivo].push(x);
  });
  ordem.forEach(function (motivo) {
    var chave = _chaveDoMotivo(motivo);
    if (!chave) {
      semChave.push(motivo);
      porMotivo[motivo].forEach(function (x) { saida.push(x); });
      return;
    }
    var linhas = reg.porChave[chave] || [];   // vazio = gatilho desligado na planilha
    linhas.forEach(function (lin) {
      if (lin.sexo !== 'Ambos' && lin.sexo !== String(sexo)) { return; }
      saida.push({ exame: lin.exame, motivo: motivo, peso: lin.peso });
    });
  });
  if (semChave.length) {
    _avisarRegrasIgnoradas('motivo sem chave na planilha: ' + semChave.join(' | '));
  }
  return saida;
}

function _avisarRegrasIgnoradas(motivo) {
  if (_REGRAS_AVISADO) { return; }
  _REGRAS_AVISADO = true;
  try { _diag('REGRAS_IGNORADAS', _ULTIMO_DADOS || {}, motivo); } catch (e) {}
  try {
    _enviarEmail(EMAIL_PROFISSIONAL,
      'NEXUS CLIN: a planilha de regras foi ignorada',
      'A requisicao do paciente foi gerada normalmente, com as regras do codigo.\n\n'
      + 'A aba "' + ABA_REGRAS + '" nao foi usada porque: ' + motivo + '.\n\n'
      + 'Corrija o que esta apontado acima e a proxima anamnese ja volta a usar a planilha.\n',
      {});
  } catch (e) {}
}

// ===== Teste: a planilha tem que gerar exatamente o mesmo plano que o codigo =====
function _casosDeRegras() {
  return [
    { t: 'mulher sem gatilho', d: { nome: 'A', sexo: 'Feminino', data_nascimento: '01/05/1995', peso_atual: '62', altura: '1,65' } },
    { t: 'mulher bariatrica + carencias', d: { nome: 'B', sexo: 'Feminino', data_nascimento: '01/05/1990', peso_atual: '92', altura: '1,65', cirurgias: 'Cirurgia bariátrica tipo bypass', carencias: 'Vitamina B12 baixa | Ferro ou ferritina baixa', historico_familiar: 'Diabetes | Problema de tireoide' } },
    { t: 'mulher caso extremo', d: { nome: 'C', sexo: 'Feminino', data_nascimento: '01/05/1980', peso_atual: '92', altura: '1,65', cirurgias: 'Cirurgia bariátrica tipo bypass | Retirada da vesícula | Retirada da tireoide | Retirada de ovário', carencias: 'Anemia | Ferro ou ferritina baixa | Vitamina B12 baixa | Vitamina D baixa | Cálcio baixo | Magnésio baixo | Zinco baixo', historico_familiar: 'Infarto ou AVC antes dos 60 anos | Problema de tireoide | Doença autoimune', restricao_alimentar: 'Vegana', alcool: 'Todos os dias', medicamentos_emagrec: 'Semaglutida (Ozempic / Wegovy)' } },
    { t: 'mulher menopausa', d: { nome: 'D', sexo: 'Feminino', data_nascimento: '01/05/1972', peso_atual: '78', altura: '1,60', ciclo: 'Já entrei na menopausa' } },
    { t: 'mulher SOP + libido baixa', d: { nome: 'E', sexo: 'Feminino', data_nascimento: '01/05/1992', peso_atual: '80', altura: '1,62', diag_gineco: 'SOP (ovários policísticos)', libido: 'Baixa', sint_derm: 'Acne frequente' } },
    { t: 'homem sem queixa', d: { nome: 'F', sexo: 'Masculino', data_nascimento: '01/05/1996', peso_atual: '80', altura: '1,78' } },
    { t: 'homem queixa hormonal', d: { nome: 'G', sexo: 'Masculino', data_nascimento: '01/05/1991', peso_atual: '95', altura: '1,80', libido_m: 'Baixa', erecao: 'Fracas ou insuficientes', erecao_matinal: 'Raramente ou nunca' } },
    { t: 'homem 52 anos', d: { nome: 'H', sexo: 'Masculino', data_nascimento: '01/05/1974', peso_atual: '95', altura: '1,75' } },
    { t: 'homem 42 com testosterona', d: { nome: 'I', sexo: 'Masculino', data_nascimento: '01/05/1984', peso_atual: '88', altura: '1,76', uso_testo: 'Sim', fertilidade_m: 'Sim, no futuro' } },
    { t: 'homem 46 prostata na familia', d: { nome: 'J', sexo: 'Masculino', data_nascimento: '01/05/1980', peso_atual: '88', altura: '1,76', cancer_prostata_familia: 'Sim', historico_familiar: 'Câncer' } },
    { t: 'vegana + alcool + GLP-1', d: { nome: 'K', sexo: 'Feminino', data_nascimento: '01/05/1988', peso_atual: '70', altura: '1,68', restricao_alimentar: 'Vegetariana', alcool: '3 a 4x por semana', medicamentos_emagrec: 'Tirzepatida (Mounjaro)', historico_familiar: 'Doença autoimune | Infarto ou AVC antes dos 60 anos' } }
  ];
}

function _assinaturaDoPlano(p) {
  function lista(a) { return (a || []).map(function (x) { return x.exame + ' <' + x.motivo + '>'; }).join(' ; '); }
  return 'E[' + lista(p.essenciais) + '] C[' + lista(p.complementares) + '] teto=' + p.tetoAcrescimos;
}

// Roda os mesmos casos com a planilha e sem ela, e compara caractere por caractere.
function _testarRegrasPlanilha() {
  var reg = _regrasDaPlanilha();
  var linhas = ['planilha: ' + (reg.ok ? 'OK' : 'IGNORADA (' + reg.motivo + ')')
    + ' | teto=' + reg.teto
    + ' | base F=' + reg.base.Feminino.length + ' M=' + reg.base.Masculino.length
    + ' | gatilhos=' + Object.keys(reg.porChave).length];
  var casos = _casosDeRegras(), certos = 0, errados = 0;

  var comPlanilha = casos.map(function (c) {
    _REGRAS_FORCAR_CODIGO = false;
    return _assinaturaDoPlano(_planoDeExames(c.d));
  });
  _REGRAS_FORCAR_CODIGO = true;
  var soCodigo = casos.map(function (c) { return _assinaturaDoPlano(_planoDeExames(c.d)); });
  _REGRAS_FORCAR_CODIGO = false;

  for (var i = 0; i < casos.length; i++) {
    if (comPlanilha[i] === soCodigo[i]) { certos++; }
    else {
      errados++;
      linhas.push('DIFERENTE em "' + casos[i].t + '"');
      linhas.push('  planilha: ' + comPlanilha[i]);
      linhas.push('  codigo:   ' + soCodigo[i]);
    }
  }
  linhas.unshift('identicos: ' + certos + ' | diferentes: ' + errados);
  var r = linhas.join('\n');
  Logger.log(r);
  return r;
}
