// ================================================
// preloader.js
// Tela de carregamento (o markup fica inline no index.html, pra pintar antes
// de qualquer módulo chegar — ver o comentário lá).
//
// Por que existe: o jogo é servido como arquivos estáticos (itch/qualquer
// host), sem build e sem bundler. Antes disso aqui, o jogador clicava "jogar"
// e encarava tela parada enquanto o navegador puxava as imagens — sem barra,
// sem aviso, sem nada. Como não há servidor pra reportar progresso, o
// progresso é contado do único jeito honesto possível no cliente: uma imagem
// de cada vez, marcando quantas já resolveram.
//
// A lista é MONTADA a partir das próprias constantes de data.js, não
// escrita à mão: assim, arte nova entra no preload sozinha e não existe a
// chance de a lista envelhecer em silêncio enquanto o jogo cresce.
// ================================================
import { SPRITES_ENTIDADES, SPRITES_PERSONAGENS, SPRITE_CREDOR, SPRITE_CASA_YUMI_FUNDO, CASA_YUMI_ITENS } from './data.js';

// Emoções e alinhamentos da Yumi (ver processarReacaoWaifu em engine.js).
// 'corrompida' só existe no alinhamento normal — é o Vazio, que por
// definição não tem alinhamento —, então é tratada à parte.
const ALINHAMENTOS_YUMI = ['normal', 'anjo', 'demonio'];
const EMOCOES_YUMI = ['feliz', 'triste', 'brava', 'cansada', 'gananciosa', 'piscadinha'];

function montarListaDeImagens() {
  const lista = new Set();

  lista.add('Imagens/FUNDOS/menu-fundo.jpg');
  ALINHAMENTOS_YUMI.forEach(a => EMOCOES_YUMI.forEach(e => lista.add(`Imagens/YUMI/${a}_${e}.jpg`)));
  lista.add('Imagens/YUMI/normal_corrompida.jpg');

  Object.values(SPRITES_ENTIDADES || {}).forEach(v => v && lista.add(v));
  Object.values(SPRITES_PERSONAGENS || {}).forEach(v => v && lista.add(v));
  if (SPRITE_CREDOR) lista.add(SPRITE_CREDOR);
  if (SPRITE_CASA_YUMI_FUNDO) lista.add(SPRITE_CASA_YUMI_FUNDO);
  (CASA_YUMI_ITENS || []).forEach(i => i.sprite && lista.add(i.sprite));

  return [...lista];
}

// Uma imagem que falha (404, rede caindo, host bloqueando) resolve mesmo
// assim: o preload é uma cortesia, nunca um requisito. O jogo roda igual com
// a imagem faltando — o que ele não pode é ficar preso numa tela de espera
// por causa de um arquivo ausente.
function carregarUma(caminho) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = resolve;
    img.onerror = resolve;
    img.src = caminho;
  });
}

function esconderPreloader() {
  const el = document.getElementById('preloader');
  if (!el || el.dataset.fechado) return;
  el.dataset.fechado = '1'; // idempotente: o timeout e o fim normal podem correr os dois
  el.style.transition = 'opacity .35s ease';
  el.style.opacity = '0';
  setTimeout(() => el.remove(), 400);
}

export function iniciarPreload() {
  const el = document.getElementById('preloader');
  if (!el) return; // HTML antigo/parcial: não é motivo pra quebrar o boot

  const barra = document.getElementById('preloaderBarra');
  const texto = document.getElementById('preloaderTexto');
  const imagens = montarListaDeImagens();
  let prontas = 0;

  const marcar = () => {
    prontas++;
    const pct = Math.round((prontas / imagens.length) * 100);
    if (barra) barra.style.width = `${pct}%`;
    if (texto) texto.textContent = `${pct}%`;
  };

  // Rede ruim não pode virar tela de espera infinita: passados 12s o jogo
  // abre de qualquer jeito e o que faltou continua carregando por baixo,
  // aparecendo quando chegar (é exatamente o comportamento que já existia
  // antes desta tela — aqui ele vira o plano B, não o padrão).
  const destravar = setTimeout(esconderPreloader, 12000);

  Promise.all(imagens.map(c => carregarUma(c).then(marcar))).then(() => {
    clearTimeout(destravar);
    esconderPreloader();
  });
}
