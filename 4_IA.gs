// ═══════════════════════════════════════════════════════
// NEXUS CLIN — IA
// ═══════════════════════════════════════════════════════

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

    var pergunta = _promptNexus(dados, der, plano);
    var conferido = null;
    var usadas = 0;

    // Ate duas tentativas. Se a primeira trombar na trava de termo proibido ou
    // na forma do texto, a IA e avisada do motivo e reescreve. So depois disso
    // a paciente recebe o texto generico.
    for (var tentativa = 1; tentativa <= 2; tentativa++) {
      usadas = tentativa;

      var apiBody = {
        model: 'claude-sonnet-5-5',
        max_tokens: 2500,
        system: _systemNexus(),
        messages: [{ role: 'user', content: pergunta }]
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
      Logger.log('Claude RESPONSE [' + statusCode + '] tentativa ' + tentativa + ': ' + bodyText.substring(0, 400));

      if (statusCode !== 200) {
        _diag('RESUMO_FALHOU', dados, 'HTTP ' + statusCode + ' | tentativa ' + tentativa);
        return FALLBACK;
      }

      var j = _extrairJson(bodyText);
      if (!j || !j.texto_paciente) {
        _diag('RESUMO_SEM_JSON', dados, 'a resposta nao veio no formato pedido | tentativa ' + tentativa);
        return FALLBACK;
      }

      _ULTIMA_NOTA_CLINICA = String(j.nota_clinica || '');
      _ULTIMOS_PONTOS = (j.pontos_para_consulta && j.pontos_para_consulta.length)
        ? j.pontos_para_consulta.slice(0, 6) : [];

      conferido = _conferirTextoPaciente(j.texto_paciente, primeiroNome);
      if (conferido.ok) { break; }

      if (tentativa === 1) {
        _diag('RESUMO_RETENTATIVA', dados,
          conferido.motivo + ' | inicio: ' + String(j.texto_paciente).substring(0, 120));
        pergunta = _promptNexus(dados, der, plano)
          + '\n\nATENCAO: a sua resposta anterior foi recusada pela conferencia automatica da clinica.'
          + '\nMotivo: ' + conferido.motivo + '.'
          + '\nReescreva o campo texto_paciente sem essa expressao e sem nenhuma equivalente,'
          + ' mantendo exatamente o mesmo formato JSON e as mesmas regras do pedido acima.';
        continue;
      }

      _diag('RESUMO_BLOQUEADO', dados,
        'duas tentativas | ' + conferido.motivo + ' | inicio: ' + String(j.texto_paciente).substring(0, 120));
      return FALLBACK;
    }

    _diag('RESUMO_OK', dados,
      'tamanho=' + conferido.texto.length +
      ' | gatilhos=' + plano.gatilhos.length +
      ' | exames=' + plano.totalEssenciais +
      ' | prompt=' + _PROMPT_VERSAO +
      ' | tentativas=' + usadas +
      ' | inicio=' + conferido.texto.substring(0, 150));

    return conferido.texto;

  } catch (e) {
    try { _diag('RESUMO_ERRO', dados, e && e.message ? e.message : String(e)); } catch (e2) {}
    return FALLBACK;
  }
}

// Reproduz a IA com os dados reais do ultimo envio do formulario.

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
  // aceita uma saudacao curta antes do nome: 'Ola, Maria...' continua valendo
  var _semSaudacao = t.replace(/^(ol[áa]|oi|bom dia|boa tarde|boa noite)[\s,!.:;-]*/i, '');
  if (primeiroNome && _semSaudacao.toLowerCase().indexOf(String(primeiroNome).toLowerCase()) !== 0) {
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
