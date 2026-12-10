// ================================================
// core/simulacao.js
// Motor de simulação de mercado — PURO e portável.
//
// Este módulo não importa nada que dependa de navegador (sem audio.js, sem
// `document`/`window`). É por isso que ele pode ser usado tanto pelo jogo
// single-player (via market.js, que reexporta tudo daqui) quanto pelo
// servidor multiplayer (server/sala.js, que roda em Node e importa este
// arquivo diretamente). Extrair essa lógica pra cá é o que evita reescrever
// o motor de preços do zero quando o multiplayer local (Fase 1) virar
// multiplayer via nuvem (Fase 2): a Fase 2 troca só o transporte de rede,
// não a simulação.
//
// Convenção: toda função que precisa do estado do jogo recebe `estado` como
// argumento explícito, com `= getEstado()` como valor padrão. Isso mantém
// 100% de compatibilidade com as chamadas existentes no jogo single-player
// (que não passam esse argumento e continuam pegando o estado singleton do
// navegador), enquanto permite que o servidor passe o estado de uma sala
// específica sem tocar em `state.js` (que é, de propósito, um singleton —
// bom pra 1 jogador, ruim pra N salas simultâneas).
// ================================================
import { t, padroesMercado, noticiasPositivas, noticiasNegativas, ESTADOS_MERCADO, TABELAS_ESTADO, CONFIANCA_YUMI_INICIAL } from './data.js';
import { getEstado } from './state.js';
import { emit } from './events.js';
import { calcularPatrimonio, getSomaModificador } from './selectors.js';

export function sortearPonderado(pares) {
  const total = pares.reduce((soma, [, peso]) => soma + peso, 0);
  let roll = Math.random() * total;

  for (const [estadoMercado, peso] of pares) {
    roll -= peso;
    if (roll <= 0) return estadoMercado;
  }

  return pares[pares.length - 1][0]; // Fallback
}

export function ajustarPesosPorLastro(pares, acao) {
  const ratio = acao.preco / acao.precoBase;
  const pesos = Object.fromEntries(pares);

  if (ratio > 1.5) {
    pesos.correcao = (pesos.correcao || 0) + 20;
    pesos.panico = (pesos.panico || 0) + 8;
    pesos.hype = Math.max(0, (pesos.hype || 0) - 10);
  }

  if (ratio > 2.0) {
    pesos.correcao = (pesos.correcao || 0) + 35;
    pesos.panico = (pesos.panico || 0) + 15;
  }

  if (ratio < 0.75) {
    pesos.recuperacao = (pesos.recuperacao || 0) + 20;
    pesos.micro_bull = (pesos.micro_bull || 0) + 10;
    pesos.panico = Math.max(0, (pesos.panico || 0) - 10);
  }

  if (ratio < 0.50) {
    pesos.recuperacao = (pesos.recuperacao || 0) + 35;
  }

  return Object.entries(pesos);
}

export function escolherEstadoPonderado(acao) {
  const ratio = acao.preco / acao.precoBase;
  let resultado;

  if (ratio > 2.2) {
    resultado = sortearPonderado([['correcao', 45], ['micro_bear', 25], ['lateral', 20], ['panico', 10]]);
  } else if (ratio < 0.55) {
    resultado = sortearPonderado([['recuperacao', 45], ['micro_bull', 25], ['lateral', 20], ['micro_bear', 10]]);
  } else {
    let pesos;
    switch (acao.estadoMercado) {
      case ESTADOS_MERCADO.HYPE:
        pesos = [['correcao', 40], ['lateral', 25], ['micro_bull', 20], ['panico', 15]];
        break;
      case ESTADOS_MERCADO.PANICO:
        pesos = [['recuperacao', 45], ['lateral', 25], ['micro_bear', 20], ['correcao', 10]];
        break;
      case ESTADOS_MERCADO.MICRO_BULL:
        pesos = [['hype', 25], ['micro_bull', 30], ['lateral', 25], ['correcao', 20]];
        break;
      case ESTADOS_MERCADO.MICRO_BEAR:
        pesos = [['panico', 20], ['micro_bear', 30], ['lateral', 25], ['recuperacao', 25]];
        break;
      case ESTADOS_MERCADO.LATERAL:
        pesos = [['micro_bull', 30], ['micro_bear', 30], ['lateral', 25], ['hype', 10], ['panico', 5]];
        break;
      default:
        // Fallback para o sistema antigo se o estado for desconhecido — já
        // aplica as proteções de quirk sozinho (ver escolherEstado abaixo),
        // então não precisa passar pelo filtro final desta função de novo.
        return escolherEstado(acao);
    }

    const pesosAjustados = ajustarPesosPorLastro(pesos, acao);
    resultado = sortearPonderado(pesosAjustados);
  }

  // Proteções de quirk que o sorteio ponderado, por si só, não conhecia —
  // ANTES, essas proteções só existiam em escolherEstado() (a função
  // antiga), que na prática quase nunca é chamada durante o jogo normal
  // (só no precompute inicial e neste fallback acima). Resultado: 'Segura'
  // não protegia nada de verdade contra Pânico, e 'Imortal'/'Pontual' não
  // protegiam contra nada abaixo de $5 / contra o Falso Milagre. Aplicar
  // aqui, no caminho que realmente roda todo dia, é o que corrige isso.
  if (acao.quirk === 'segura' && (resultado === ESTADOS_MERCADO.PANICO || resultado === ESTADOS_MERCADO.MEGA_DUMP)) {
    resultado = ESTADOS_MERCADO.CORRECAO;
  }
  if (acao.quirk === 'imortal' && acao.preco < 5) {
    resultado = ESTADOS_MERCADO.RECUPERACAO;
  }
  if (acao.quirk === 'pontual' && resultado === ESTADOS_MERCADO.GALINHA) {
    resultado = ESTADOS_MERCADO.LATERAL;
  }

  return resultado;
}

export function escolherEstado(acao, estado = getEstado()) {
  const ratio = acao.preco / acao.precoBase;
  if (ratio > 2.8) return ESTADOS_MERCADO.CORRECAO;
  if (ratio < 0.35) return ESTADOS_MERCADO.RECUPERACAO;

  if (acao.quirk === 'imortal' && acao.preco < 5) return ESTADOS_MERCADO.RECUPERACAO;

  let possiveis = TABELAS_ESTADO[acao.tipo] || TABELAS_ESTADO.media;

  if (acao.quirk === 'segura') {
    possiveis = possiveis.map(e => (e === ESTADOS_MERCADO.PANICO || e === ESTADOS_MERCADO.MEGA_DUMP) ? ESTADOS_MERCADO.CORRECAO : e);
  }
  if (acao.quirk === 'pontual') {
    possiveis = possiveis.map(e => e === ESTADOS_MERCADO.GALINHA ? ESTADOS_MERCADO.LATERAL : e);
  }

  // Proteção de novato: Sem Mega Pump ou Mega Dump nos 3 primeiros dias da Q1
  // (estado pode ainda não existir aqui: reiniciarJogo() pré-computa o proximoEstado
  // do pool ANTES de criar o estado global, e um jogo novo sempre começa na Q1/dia 1)
  if (!estado || (estado.quinzena === 1 && estado.dia <= 3)) {
    possiveis = possiveis.filter(e => e !== ESTADOS_MERCADO.MEGA_PUMP && e !== ESTADOS_MERCADO.MEGA_DUMP);
    if (!estado || estado.tutorialInicial?.ativo) {
        possiveis = possiveis.filter(e => e !== ESTADOS_MERCADO.PANICO);
    }
  }

  return possiveis[Math.floor(Math.random() * possiveis.length)];
}

export function registrarTeseDeMercado(acao, valorOperacao, estado = getEstado()) {
  const patrimonio = calcularPatrimonio(estado);
  const valorMinimo = Math.max(30, patrimonio * 0.05);

  if (valorOperacao < valorMinimo) return;

  acao.teseMercado = {
    direcao: 'alta',
    movimentosRestantes: 1,
    usada: false,
    // Convicta (Bola de Cristal Rachada): defende a Tese de Alta com bem
    // mais frequência do que o padrão.
    chance: acao.quirk === 'convicta' ? 0.40 : 0.25,
    origem: 'compra'
  };

  emit('news:add', {
    tag: t('TESE', 'THESIS', 'TESIS', '论点'),
    msg: t(`Você firmou uma Tese de Alta em ${acao.ticker}. Se o mercado cair contra você no próximo movimento, há 25% de chance de defesa.`, `You've established a Bull Thesis on ${acao.ticker}. If the market turns against you on the next move, there's a 25% chance of defense.`, `Estableciste una Tesis Alcista en ${acao.ticker}. Si el mercado se mueve en tu contra en el próximo movimiento, hay 25% de probabilidad de defensa.`, `你在${acao.ticker}建立了看涨论点。如果下次市场走势对你不利，有25%的概率能被防御。`),
    corClass: 'tag-cyan'
  });
}

export function tentarDefesaDaTese(acao, precoAnterior, novoPreco) {
  const tese = acao.teseMercado;
  if (!tese) return novoPreco;

  const teseValida =
    tese.direcao === 'alta' &&
    !tese.usada &&
    tese.movimentosRestantes > 0;

  if (!teseValida) return novoPreco;

  const caiuContraTese = novoPreco < precoAnterior;
  tese.movimentosRestantes--;

  if (!caiuContraTese) return novoPreco;

  if (Math.random() < tese.chance) {
    tese.usada = true;
    const altaLeve = 0.01 + Math.random() * 0.03; // +1% a +4%
    const precoDefendido = precoAnterior * (1 + altaLeve);

    emit('news:add', { tag: t('TESE', 'THESIS', 'TESIS', '论点'), msg: t(`Sua Tese de Alta defendeu ${acao.ticker}. A queda foi convertida em uma alta leve.`, `Your Bull Thesis defended ${acao.ticker}. The drop was converted into a slight rise.`, `Tu Tesis Alcista defendió ${acao.ticker}. La caída se convirtió en una leve subida.`, `你的看涨论点保护了${acao.ticker}。跌势转化为小幅上涨。`), corClass: 'tag-up' });
    emit('yumi:react', { tag: t('TESE', 'THESIS', 'TESIS', '论点'), msg: t(`Sua convicção segurou ${acao.ticker}. Não se acostume.`, `Your conviction held ${acao.ticker}. Don't get used to it.`, `Tu convicción sostuvo ${acao.ticker}. No te acostumbres.`, `你的信念稳住了${acao.ticker}。别太习惯这种事。`), corClass: 'tag-cyan' });

    return +precoDefendido.toFixed(2);
  }

  emit('news:add', { tag: t('TESE', 'THESIS', 'TESIS', '论点'), msg: t(`Sua Tese de Alta em ${acao.ticker} falhou. O mercado ignorou sua convicção.`, `Your Bull Thesis on ${acao.ticker} failed. The market ignored your conviction.`, `Tu Tesis Alcista en ${acao.ticker} falló. El mercado ignoró tu convicción.`, `你在${acao.ticker}的看涨论点失败了。市场无视了你的信念。`), corClass: 'tag-down' });
  return novoPreco;
}

export function atualizarHistorico(acao, precoAnterior) {
  acao.historico.push(acao.preco);
  if (acao.historico.length > 15) acao.historico.shift();

  const delta = acao.preco - precoAnterior;
  const deltaPct = precoAnterior > 0 ? (delta / precoAnterior) * 100 : 0;
  if (Math.abs(deltaPct) >= 5) {
    const banco = delta > 0 ? noticiasPositivas : noticiasNegativas;
    // Fallback pra quem ainda não tem lista própria em noticiasPositivas/
    // noticiasNegativas (ex.: as 8 entidades novas) — sem isso a mensagem
    // ficava hardcoded em português mesmo com o idioma trocado.
    const lista = banco[acao.ticker] || [t('O caos reina.', 'Chaos reigns.', 'El caos reina.', '混乱当道。')];
    const msg = lista[Math.floor(Math.random() * lista.length)];
    emit('news:add', { tag: acao.ticker, msg: `${msg} (${delta > 0 ? '+' : ''}${deltaPct.toFixed(1)}%)`, corClass: delta > 0 ? 'tag-up' : 'tag-down' });
  }
}

// Motor de preços do jogo SINGLE-PLAYER (usa karma, quirks, sinergias,
// upgrades do jogador — tudo isso é conceito de 1 jogador só). Idêntico ao
// que já existia em market.js antes da extração; só mudou de arquivo.
export function atualizarPrecos(estado = getEstado()) {
  estado.acoes.forEach(acao => {
    const precoAnterior = acao.preco;
    if (acao.galinhaTurno) {
      acao.preco = Math.max(1, +(acao.preco * 0.90).toFixed(2));
      acao.galinhaTurno = false;
      acao.estadoMercado = 'lateral';
      acao.diasNoEstado = 0;
      acao.estadoInstancia++;
      atualizarHistorico(acao, precoAnterior);
      return;
    }

    acao.diasNoEstado++;
    let duracao = padroesMercado[acao.estadoMercado]?.duracaoMax ?? 3;

    if (acao.quirk === 'instavel') duracao = Math.max(1, Math.floor(duracao / 2));
    if (acao.quirk === 'paralisia' && acao.estadoMercado === ESTADOS_MERCADO.LATERAL) duracao *= 2;

    if (estado.personagem === 'peixe' && [ESTADOS_MERCADO.PANICO, ESTADOS_MERCADO.MEGA_DUMP].includes(acao.estadoMercado)) duracao = 1;

    if (acao.quirk === 'explosiva' && Math.random() < 0.05 && acao.estadoMercado !== ESTADOS_MERCADO.MEGA_PUMP) {
       acao.estadoMercado = ESTADOS_MERCADO.MEGA_PUMP;
       acao.proximoEstado = escolherEstadoPonderado(acao);
       acao.diasNoEstado = 0;
       acao.pulsoHype = true;
       emit('news:add', { tag: t('EXPLOSIVA', 'EXPLOSIVE', 'EXPLOSIVA', '爆发性'), msg: t(`${acao.ticker} sofreu uma combustão espontânea e entrou em Mega Pump!`, `${acao.ticker} suffered a spontaneous combustion and entered Mega Pump!`, `¡${acao.ticker} sufrió una combustión espontánea y entró en Mega Pump!`, `${acao.ticker}发生了自燃，进入了超级暴涨！`), corClass: 'tag-warn' });
    }

    if (acao.diasNoEstado >= duracao) {
        acao.estadoMercado = acao.proximoEstado;
        acao.proximoEstado = escolherEstadoPonderado(acao);
        acao.estadoInstancia++;

        // Veto da Yumi: em Confiança muito alta (≥85), ela pode suavizar UM
        // desastre por ciclo numa entidade que você possui — vira Correção em
        // vez de Pânico/Mega Dump. Não é garantido (50%) nem grátis (consome
        // o veto do ciclo inteiro) — só existe aqui no single-player, nunca em
        // atualizarPrecosSala (multiplayer não tem Confiança/Yumi).
        if (estado.vetoYumiDisponivelCiclo && [ESTADOS_MERCADO.PANICO, ESTADOS_MERCADO.MEGA_DUMP].includes(acao.estadoMercado) &&
            (estado.carteira?.[acao.ticker] || 0) > 0 && (estado.confiancaYumi ?? CONFIANCA_YUMI_INICIAL) >= 85 && Math.random() < 0.5) {
          estado.vetoYumiDisponivelCiclo = false;
          acao.estadoMercado = ESTADOS_MERCADO.CORRECAO;
          emit('news:add', { tag: t('YUMI', 'YUMI', 'YUMI', 'YUMI'), msg: t(`Ela puxou sua manga a tempo: o colapso de ${acao.ticker} virou só uma Correção.`, `She pulled you back just in time: ${acao.ticker}'s collapse became just a Correction.`, `Te jaló de la manga justo a tiempo: el colapso de ${acao.ticker} se convirtió en solo una Corrección.`, `她及时拉住了你：${acao.ticker}的崩盘只变成了一次修正。`), corClass: 'tag-mint' });
          emit('yumi:react', { tag: t('SALVA', 'SAVE', 'SALVADA', '搭救'), msg: t('Dessa vez eu segurei. Não conte com isso de novo tão cedo.', "This time I held it back. Don't count on that again anytime soon.", 'Esta vez lo contuve. No cuentes con esto de nuevo tan pronto.', '这次是我扛住了。别指望这种事很快再发生。'), corClass: 'tag-mint' });
        }

        if ([ESTADOS_MERCADO.PANICO, ESTADOS_MERCADO.MEGA_DUMP].includes(acao.estadoMercado)) {
          let sinergiaPoetica = estado.contagemSinergias?.['poetica_ruina'] || 0;
          if (sinergiaPoetica >= 6) {
            estado.saldo += 20;
            estado.dividendosAcum += 20;
            emit('news:add', { tag: t('TRAGÉDIA', 'TRAGEDY', 'TRAGEDIA', '悲剧'), msg: t(`Tragédia Lucrativa: O desespero de ${acao.ticker} rendeu +$20 de lucro passivo.`, `Profitable Tragedy: The despair of ${acao.ticker} yielded +$20 passive profit.`, `Tragedia Lucrativa: La desesperación de ${acao.ticker} generó +$20 de ganancia pasiva.`, `获利的悲剧：${acao.ticker}的绝望带来了+$20被动收益。`), corClass: 'tag-lavender' });
          }
          if (estado.upgrades.includes('caderno_manual')) {
            estado.crashesAnotados++;
            if (estado.crashesAnotados % 3 === 0) {
              estado.opsBase++; //NOSONAR
              emit('news:add', { tag: t('POÉTICA', 'POETICS', 'POÉTICA', '诗意'), msg: t('3 Crashes documentados! +1 Ritual Máximo Permanente.', '3 Crashes documented! +1 Permanent Max Ritual.', '¡3 Crashes documentados! +1 Ritual Máximo Permanente.', '已记录3次崩盘！永久+1最大仪式数。'), corClass: 'tag-up' });
            }
          }
          // Apólice (Caixão Reembolsável): paga uma indenização na hora pra
          // quem possui a entidade, calculada sobre o preço de ontem (ainda
          // não atualizado nesta rodada) — amortece parte do tombo, sem
          // zerá-lo, mesmo espírito de um seguro de verdade.
          if (acao.quirk === 'apolice') {
            const qtdSegurada = estado.carteira[acao.ticker] || 0;
            if (qtdSegurada > 0) {
              const indenizacao = +(qtdSegurada * acao.preco * 0.10).toFixed(2);
              estado.saldo = +(estado.saldo + indenizacao).toFixed(2);
              estado.dividendosAcum = +(estado.dividendosAcum + indenizacao).toFixed(2);
              emit('news:add', { tag: t('APÓLICE', 'POLICY', 'PÓLIZA', '保单'), msg: t(`Seguro de ${acao.ticker} pagou $${indenizacao.toFixed(2)} de indenização pelo colapso.`, `${acao.ticker}'s insurance paid out $${indenizacao.toFixed(2)} for the collapse.`, `El seguro de ${acao.ticker} pagó $${indenizacao.toFixed(2)} de indemnización por el colapso.`, `${acao.ticker}的保险为此次崩盘支付了$${indenizacao.toFixed(2)}赔偿金。`), corClass: 'tag-mint' });
            }
          }
        }
        acao.diasNoEstado = 0;
        if ([ESTADOS_MERCADO.HYPE, ESTADOS_MERCADO.MEGA_PUMP].includes(acao.estadoMercado)) acao.pulsoHype = true;
    }

    const padrao = padroesMercado[acao.estadoMercado];

    let fatorCaos = estado.karma < 0 ? Math.abs(estado.karma) / 100 : 0;
    if (acao.quirk === 'julgadora') fatorCaos *= 2;

    let minEfetivo = padrao.min - (Math.abs(padrao.min) * fatorCaos * 0.5);
    let maxEfetivo = padrao.max + (Math.abs(padrao.max) * fatorCaos * 0.5);

    // Abençoada (Hóstia Reciclada): contraparte direta da Julgadora, mas pro
    // lado bom do Karma — em vez de amplificar o caos quando o Karma está
    // negativo, empurra a faixa de variação pra cima quando está positivo.
    if (acao.quirk === 'abencoada' && estado.karma > 0) {
      const fatorSorte = estado.karma / 100;
      minEfetivo += Math.abs(padrao.min || 0.01) * fatorSorte * 0.5;
      maxEfetivo += Math.abs(padrao.max || 0.01) * fatorSorte * 0.5;
    }

    // Tier 1 (req 3) de poetica_ruina, "Prosa do Caos": documentar o caos o
    // potencializa. Aprofunda ainda mais a queda em Pânico/Mega Dump.
    let sinergiaPoeticaCrash = estado.contagemSinergias?.['poetica_ruina'] || 0;
    if (sinergiaPoeticaCrash >= 3 && [ESTADOS_MERCADO.PANICO, ESTADOS_MERCADO.MEGA_DUMP].includes(acao.estadoMercado)) {
      minEfetivo *= 1.20;
    }

    let varBase = minEfetivo + Math.random() * (maxEfetivo - minEfetivo);

    if (acao.quirk === 'estagiaria' && Math.random() < 0.10) {
      varBase += 0.03; // Bônus de micro_bull
    }

    // Calor dos traders NPC. Antes disso era somado ao calor do jogador e só
    // DEPOIS clampado num teto único (±25%) — na prática, se o jogador estivesse
    // ativo, ele "roubava" quase todo o teto e o volume dos bots virava ruído
    // irrelevante no preço. Agora cada fonte tem seu próprio teto, e a soma final
    // ganha um teto um pouco mais largo pra não anular uma fonte pela outra.
    let volumeLiqAcoes = estado.volumeTraders ? (estado.volumeTraders[acao.ticker] || 0) : 0;
    let calorTraders = volumeLiqAcoes / acao.supplyTotal;
    calorTraders = Math.max(-0.20, Math.min(0.20, calorTraders));

    // Adiciona o calor gerado pelo jogador
    let calorJogador = estado.calorJogador?.[acao.ticker] || 0;
    // Manipulável (Boneco Vodu de Estagiário): teto quase o dobro do normal
    // — sua própria compra/venda pesa muito mais nesta entidade.
    const limiteCalorJogador = acao.quirk === 'manipulavel' ? 0.22 : 0.12;
    calorJogador = Math.max(-limiteCalorJogador, Math.min(limiteCalorJogador, calorJogador)); // Clampa o impacto do jogador

    let bonusCalor = Math.max(-0.30, Math.min(0.30, calorTraders + calorJogador));

    if (estado.upgrades.includes('sobrecarga_eter') && estado.opsRestantes === 0) {
      bonusCalor *= 2;
    }

    if (estado.volumeTraders && !estado.manterCalor) estado.volumeTraders[acao.ticker] = 0;

    let correcaoMola = (acao.preco - acao.precoBase > 0) ? -((acao.preco - acao.precoBase) * 0.03) : (Math.abs(acao.preco - acao.precoBase) * 0.04);
    if (acao.quirk === 'depressiva') correcaoMola *= 0.5;
    // Elástica (Bumerangue Amaldiçoado): a mola que puxa o preço de volta ao
    // lastro original é o dobro da força normal — contraparte direta da
    // Depressiva.
    if (acao.quirk === 'elastica') correcaoMola *= 2;
    if ([ESTADOS_MERCADO.MEGA_PUMP, ESTADOS_MERCADO.MEGA_DUMP, ESTADOS_MERCADO.HYPE, ESTADOS_MERCADO.PANICO].includes(acao.estadoMercado)) correcaoMola = 0;

    // --- MUDANÇA 1: Ruído Percentual ---
    let ruidoPct = 0.006; // 0.6% base
    if (acao.tipo === 'baixa') ruidoPct = 0.008;
    if (acao.tipo === 'media') ruidoPct = 0.010;
    if (acao.tipo === 'alta')  ruidoPct = 0.012;

    ruidoPct *= (1 + fatorCaos * 0.5);

    if (acao.quirk === 'volatil') {
      ruidoPct *= 2; // "ruído dobrado" — era 1.75, não batia com a própria descrição
    }
    // Serena (Chupeta Adulta Certificada): contraparte direta da Volátil.
    if (acao.quirk === 'serena') {
      ruidoPct *= 0.5;
    }
    const ruidoFinal = acao.preco * ((Math.random() - 0.5) * 2 * ruidoPct);
    // --- FIM DA MUDANÇA 1 ---

    let novoPreco = acao.preco * (1 + varBase + bonusCalor) + correcaoMola + ruidoFinal;

    novoPreco = tentarDefesaDaTese(acao, precoAnterior, novoPreco);
    novoPreco = Math.max(1, +novoPreco.toFixed(2));

    if (acao.ticker === 'DMP' && estado.upgrades.includes('hype')) novoPreco = Math.max(35, novoPreco); //NOSONAR
    if (acao.estadoMercado === ESTADOS_MERCADO.GALINHA) acao.galinhaTurno = true;

    acao.preco = novoPreco;
    atualizarHistorico(acao, precoAnterior); //NOSONAR
    if (acao.estadoMercado === 'lateral' && acao.diasNoEstado >= 4 && estado.upgrades.includes('nome_rosa') && (estado.carteira[acao.ticker] || 0) > 0) { const divEstagnado = +((estado.carteira[acao.ticker] * acao.preco) * 0.015).toFixed(2); estado.saldo += divEstagnado; estado.dividendosAcum += divEstagnado; emit('news:add', { tag: t('SABEDORIA', 'WISDOM', 'SABIDURÍA', '智慧'), msg: t('Páginas da Rosa Negra geraram $'+divEstagnado, 'Pages of the Black Rose generated $'+divEstagnado, 'Las Páginas de la Rosa Negra generaron $'+divEstagnado, '黑玫瑰之页产出了$'+divEstagnado), corClass: 'tag-lavender' }); }
  });

  // Decaimento do calor do jogador (APÓS o cálculo do preço)
  if (estado.calorJogador) {
    for (const ticker in estado.calorJogador) {
      // Grudenta (Goma de Mascar que Nunca Perde o Sabor): o impacto da sua
      // compra/venda quase não esfria — 10%/dia em vez dos 35%/dia normais.
      const acaoDoCalor = estado.acoes.find(a => a.ticker === ticker);
      const retencaoCalor = acaoDoCalor?.quirk === 'grudenta' ? 0.90 : 0.65;
      estado.calorJogador[ticker] *= retencaoCalor;
    }
  }

  const aplicarModificadoresDiv = (div) => {
    if (estado.upgrades.includes('dividendos_plus')) div *= 2;
    if (estado.chuvaMana > 0) div *= 2;
    if (estado.secaMana > 0) div = 0;
    return +div.toFixed(2);
  };

  estado.acoes.forEach(acao => {
    if (acao.suspensa) acao.diasSuspensa++;
    const qtd = estado.carteira[acao.ticker] || 0;
    if (qtd <= 0) return;

    if (acao.suspensa && acao.dividendoPct > 0) {
      let div = +(qtd * acao.preco * acao.dividendoPct).toFixed(2); // A taxa base já foi triplicada no engine.js
      let sinergiaCulto = estado.contagemSinergias?.['culto_mortos'] || 0;
      if (sinergiaCulto >= 3 && acao.diasSuspensa > 5) div *= 1.5;
      if (acao.quirk === 'carnivora') div *= 1.5;
      div *= (1 + getSomaModificador(estado, 'dizimo_suspensa_bonus'));
      div = aplicarModificadoresDiv(div);
      estado.saldo = +(estado.saldo + div).toFixed(2);
      estado.dividendosAcum = +(estado.dividendosAcum + div).toFixed(2);
      if (!estado.dividendosTurno) estado.dividendosTurno = [];
      estado.dividendosTurno.push({ ticker: acao.ticker, valor: div });
      emit('news:add', { tag: t('DÍZIMO', 'TITHE', 'DIEZMO', '什一税'), msg: t(`${acao.ticker}: Drenou $${div.toFixed(2)} essência (${qtd} vínculos)`, `${acao.ticker}: Drained $${div.toFixed(2)} essence (${qtd} bonds)`, `${acao.ticker}: Drenó $${div.toFixed(2)} de esencia (${qtd} vínculos)`, `${acao.ticker}：吸取了$${div.toFixed(2)}精华（${qtd}份契约）`), corClass: 'tag-warn' });
    } else if (!acao.ativa && !acao.suspensa) {
      let taxaInativa = estado.upgrades.includes('necro_port') ? 0.024 : 0.012; // Triplicado para facilitar
      if (acao.quirk === 'insone') taxaInativa *= 2;
      let div = +(qtd * acao.preco * taxaInativa).toFixed(2);
      div *= (1 + getSomaModificador(estado, 'dizimo_inativa_bonus'));
      div = aplicarModificadoresDiv(div);
      estado.saldo = +(estado.saldo + div).toFixed(2);
      estado.dividendosAcum = +(estado.dividendosAcum + div).toFixed(2);
      if (!estado.dividendosTurno) estado.dividendosTurno = [];
      estado.dividendosTurno.push({ ticker: acao.ticker, valor: div });
      if (div >= 0.50) emit('news:add', { tag: t('LIMBO', 'LIMBO', 'LIMBO', '灵薄狱'), msg: t(`${acao.ticker} adormecida: essência passiva $${div.toFixed(2)} pinga nas rachaduras.`, `${acao.ticker} asleep: passive essence $${div.toFixed(2)} drips through the cracks.`, `${acao.ticker} dormida: esencia pasiva $${div.toFixed(2)} gotea por las grietas.`, `${acao.ticker}沉睡中：被动精华$${div.toFixed(2)}正从裂缝中渗出。`), corClass: 'tag-warn' });
    } else if (acao.ativa && !acao.suspensa && acao.quirk === 'viciante') {
      let taxaPassiva = 0.006; // Triplicado para facilitar
      let div = +(qtd * acao.preco * taxaPassiva).toFixed(2);
      if (div > 0) {
        div *= (1 + getSomaModificador(estado, 'dizimo_viciante_bonus'));
        div = aplicarModificadoresDiv(div);
        estado.saldo = +(estado.saldo + div).toFixed(2);
        estado.dividendosAcum = +(estado.dividendosAcum + div).toFixed(2);
        if (!estado.dividendosTurno) estado.dividendosTurno = [];
        estado.dividendosTurno.push({ ticker: acao.ticker, valor: div });
      }
    }
  });
}

// ================================================
// MOTOR DE PREÇOS MULTIPLAYER (Fase 1 — v1 simplificado)
//
// Reaproveita as MESMAS transições de estado (escolherEstado/Ponderado) do
// single-player, mas com uma fórmula de variação de preço mais simples —
// sem karma, quirks ou sinergias de um jogador só, já que esses conceitos
// não fazem sentido pra um mercado compartilhado por várias pessoas. O
// "calor" agora é a soma do impacto de compra/venda de TODOS os jogadores
// da sala. Isso é um ponto de extensão deliberado: dá pra evoluir essa
// fórmula depois (ex.: karma médio da sala, quirks reativados) sem tocar
// no motor single-player nem no transporte de rede.
// ================================================
export function criarAcoesSala(acoesData) {
  return acoesData.map(a => ({
    ticker: a.ticker,
    nome: a.nome,
    cor: a.cor,
    tipo: a.tipo,
    desc: a.desc,
    quirk: a.quirk,
    precoBase: a.precoBase,
    preco: a.precoBase,
    historico: [a.precoBase],
    estadoMercado: 'lateral',
    proximoEstado: escolherEstado(a, null),
    diasNoEstado: 0,
    estadoInstancia: 0,
    supplyTotal: Math.floor(10 * (500 / a.precoBase)),
    disponivel: Math.floor(10 * (500 / a.precoBase)),
    galinhaTurno: false,
    calorSala: 0, // Soma do impacto (compra/venda) de todos os jogadores no dia atual
    embargoDias: 0, // Sindicato: Embargo Logístico (sindicato.js) força alta enquanto > 0
  }));
}

export function atualizarPrecosSala(acoesSala) {
  acoesSala.forEach(acao => {
    const precoAnterior = acao.preco;
    if (acao.galinhaTurno) {
      acao.preco = Math.max(1, +(acao.preco * 0.90).toFixed(2));
      acao.galinhaTurno = false;
      acao.estadoMercado = 'lateral';
      acao.diasNoEstado = 0;
      acao.estadoInstancia++;
      atualizarHistorico(acao, precoAnterior);
      return;
    }

    acao.diasNoEstado++;
    const duracao = padroesMercado[acao.estadoMercado]?.duracaoMax ?? 3;

    if (acao.diasNoEstado >= duracao) {
      acao.estadoMercado = acao.proximoEstado;
      acao.proximoEstado = escolherEstadoPonderado(acao);
      acao.estadoInstancia++;
      acao.diasNoEstado = 0;
    }

    const padrao = padroesMercado[acao.estadoMercado];
    let varBase = padrao.min + Math.random() * (padrao.max - padrao.min);

    // Embargo Logístico (Sindicato, sindicato.js): força +15%/dia por 3
    // dias — efeito compartilhado, visível pra sala inteira, não só quem
    // contratou o serviço.
    if (acao.embargoDias > 0) {
      varBase += 0.15;
      acao.embargoDias--;
    }

    const bonusCalor = Math.max(-0.25, Math.min(0.25, acao.calorSala || 0));

    const correcaoMola = (acao.preco - acao.precoBase > 0)
      ? -((acao.preco - acao.precoBase) * 0.03)
      : (Math.abs(acao.preco - acao.precoBase) * 0.04);

    let ruidoPct = acao.tipo === 'baixa' ? 0.008 : acao.tipo === 'media' ? 0.010 : 0.012;
    const ruidoFinal = acao.preco * ((Math.random() - 0.5) * 2 * ruidoPct);

    let novoPreco = acao.preco * (1 + varBase + bonusCalor) + correcaoMola + ruidoFinal;
    novoPreco = Math.max(1, +novoPreco.toFixed(2));

    acao.preco = novoPreco;
    acao.calorSala = 0; // Decai por completo a cada rotação (v1 — sem memória de dias anteriores)
    atualizarHistorico(acao, precoAnterior);
  });
}
