// ================================================
// core/migrations.js
// Garante a compatibilidade de saves antigos.
// ================================================
import { CONFIANCA_YUMI_INICIAL } from './data.js';

export function migrarEstado(raw) {
  // structuredClone cria uma cópia profunda para evitar mutar o objeto original.
  const estado = structuredClone(raw);

  estado.version ??= 1;
  estado.precoMedio ??= {};
  estado.volumeTraders ??= {};
  estado.calorJogador ??= {};
  estado.contagemSinergias ??= {};
  estado.bonusSinergias ??= {};
  estado.desempenhoUltimoCiclo ??= 0;
  // Âncora da próxima Meta (ver CURVA_META em data.js). Saves de antes da
  // curva ancorada no patrimônio não têm o campo; avancarQuinzena cobre com
  // `?? calcularPatrimonio(estado)`, mas deixar explícito aqui mantém a
  // regra do arquivo: todo campo novo nasce definido, não indefinido.
  estado.patrimonioJulgamento ??= null;
  estado.rankUltimoCiclo ??= null;
  estado.melhorRankRun ??= null;
  estado.historicoRanksRun ??= [];
  estado.crimesContratadosRun ??= 0;
  estado.operacoesRealizadasRun ??= 0;
  estado.maiorSequenciaQuedaRun ??= 0;
  estado.saldoMinimoRun ??= estado.saldo ?? 250;
  estado.suplicasFeitasRun ??= 0;
  estado.sofreuAuditoriaRun ??= false;
  estado.ciclosSemSuspensaoSeguidos ??= 0;
  estado.missaoBambuQuebrada ??= false;
  estado.ciclosCrescimentoBambu ??= 0;
  estado.bambuCrescimentoBloqueado ??= false;
  estado.historicoPatrimonio ??= [];
  // Confiança da Yumi + Pedidos da Run (ver data.js) — saves de antes dessa
  // feature não têm nenhum dos dois; sem backfill, interagirComYumi/
  // avancarQuinzena quebrariam lendo `pedido.snapshot` de um `pedidoYumi`
  // inexistente. Um save antigo simplesmente nasce com Confiança neutra e
  // sem pedido pendente (o próximo avancarQuinzena já sorteia um).
  estado.confiancaYumi ??= CONFIANCA_YUMI_INICIAL;
  estado.pedidoYumi ??= null;
  estado.saldoMinimoCiclo ??= estado.saldo ?? 250;
  estado.ultimoHumorForcado ??= null;
  // Empréstimo/Veto (uma vez por ciclo) e quirk pessoal — mesma lógica: sem
  // backfill, verificarEmprestimoYumi/interagirComYumi acessam esses campos
  // e quebram num save de antes dessa feature.
  estado.emprestimoYumiUsadoCiclo ??= false;
  estado.emprestimoYumiRecusadoCiclo ??= false;
  estado.vetoYumiDisponivelCiclo ??= true;
  estado.quirkYumi ??= null;
  estado.yumiMauHumorDias ??= 0;
  // Sistemas adicionados depois que saves antigos já existiam por aí — sem
  // backfill aqui, o motor acessa esses campos sem `?.` (ex.:
  // `estado.tradersAtivos.forEach`, `estado.bonusDrift.xxx`,
  // `estado.embargos[ticker]`) e o jogo trava com TypeError logo no
  // primeiro avanço de dia depois de carregar um save assim.
  estado.dividendosAcum ??= 0;
  estado.noticiasDiaAtual ??= [];
  estado.tradersAtivos ??= [];
  estado.tradersFila ??= [];
  estado.rendimentosTraders ??= [];
  estado.tradersEmJulgamento ??= [];
  estado.usouSeloLucro ??= false;
  estado.usouRitualExtra ??= false;
  estado.usouMilagreGarantido ??= false;
  estado.usouNoveVidas ??= false;
  estado.usouRonronarQuinzena ??= false;
  estado.driftAtivoId ??= null;
  estado.bonusDrift ??= {
    crimeGratisPombo: false, ronronarExtraGato: false, descontoPactoPeixe: false,
    crimeSuspeitaReduzidaMosca: true, oracaoBonusMosca: false, memoriaElefantePeixe: false,
    sorteDobradaLeprechaun: false, trapacaLeprechaunAtiva: false, cebolaRoxa: false,
    protecaoAncestralForte: false, poderBrutoSabugueiro: false, crescimentoDobradoBambu: false,
  };
  estado.penalidadeDrift ??= {
    olharFrioCapivara: false, alvoDoAbismoMosca: false, atencaoIndesejadaMosca: false,
    memoriaTraicoeiraPeixe: false, visaoTunelPeixe: false, penasSujasPombo: false,
    asasCortadasPombo: false, carapacaMoleBarata: false, carapacaRachadaBarata: false,
    azarConcentradoGato: false, bolaDePelosGato: false, azarLeprechaun: false,
    semProtecaoSabugueiro: false, brotoMurchoBambu: false,
  };
  estado.sinergiasDesbloqueadasHoje ??= [];
  estado.diasQuedaPat ??= 0;
  estado.patOntem ??= estado.saldo ?? 250;
  estado.patrimonioOntem ??= estado.saldo ?? 250;
  estado.suspeita ??= 0;
  estado.crimeCometidoHoje ??= false;
  estado.primeiraVezSindicato ??= true;
  estado.protecoesVIP ??= [];
  estado.embargos ??= {};
  estado.chuvaMana ??= 0;
  estado.secaMana ??= 0;
  estado.quirkRollCustoPct ??= 0.05;
  estado.crashesAnotados ??= 0;
  estado.diasQueda ??= 0;
  estado.cheatsAtivos ??= { dinheiro: false, energia: false, tudo: false, runCorrompida: false };
  estado.tutorialInicial ??= {
    ativo: false,
    etapa: 0,
    diasSemCompra: 0,
    concluidas: {
      comprouPrimeiraEntidade: false,
      avancouPrimeiraRotacao: false,
      chegouPertoDaMeta: false,
      viuFerramentasAvancadas: false,
    }
  };
  // Saves antigos já têm `tutorialInicial.concluidas`, mas sem esta flag nova
  // (o ??= acima só age se `tutorialInicial` inteiro estiver ausente).
  estado.tutorialInicial.concluidas.viuFerramentasAvancadas ??= false;

  estado.acoes ??= [];
  estado.acoes.forEach(a => {
    a.estadoInstancia ??= 0;
    a.teseMercado ??= {
      direcao: null,
      movimentosRestantes: 0,
      usada: false,
      chance: 0.25,
      origem: null,
    };
    a.historico ??= [a.precoBase ?? a.preco ?? 1];
    a.preco ??= a.precoBase ?? 1;
    a.qtdDesejada ??= 1;
  });

  return estado;
}