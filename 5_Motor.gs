// ═══════════════════════════════════════════════════════
// NEXUS CLIN — Motor
// ═══════════════════════════════════════════════════════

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
  // A data de nascimento chega como texto dd/mm/aaaa quando vem do formulario,
  // mas como objeto Date quando vem relida da planilha. Sem isso, a idade sai vazia
  // e entra em branco no PDF sem dar erro nenhum.
  if (dados && dados.data_nascimento instanceof Date) {
    var _copia = {};
    for (var _k in dados) { _copia[_k] = dados[_k]; }
    _copia.data_nascimento = Utilities.formatDate(dados.data_nascimento, 'America/Sao_Paulo', 'dd/MM/yyyy');
    dados = _copia;
  }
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

  // Regras da planilha: trocam os exames de cada gatilho que disparou.
  // Se a planilha estiver com erro ou fora do ar, _regrasAtivas devolve null,
  // avisa por e-mail e o plano segue com as regras do codigo.
  var _reg = (typeof _regrasAtivas === 'function') ? _regrasAtivas() : null;
  if (_reg) {
    extras = _aplicarRegras(extras, _reg, _resp(d.sexo));
    var _b = (_resp(d.sexo) === 'Masculino') ? _reg.base.Masculino : _reg.base.Feminino;
    if (_b && _b.length) { base = _b; }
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

  var _teto = (_reg && _reg.teto) ? _reg.teto : _MAX_ACRESCIMOS;
  var vagas = _teto;   // teto real: gatilho que nao couber desce para complementar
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
    acrescimos: dentro.length, tetoAcrescimos: _teto
  };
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
