// ==============================================
// GERENCIADOR DE ÁUDIO
// ==============================================
// Trilha de fundo não é mais uma faixa só: agora existem 4 (menu, gameplay,
// tensão e a fanfarra de vitória), e o jogo troca entre elas conforme a
// tela/estado — sempre através de `trocarFaixa()`, que é o único lugar que
// mexe em qual `Audio` está "ativo" no momento (evita duas faixas tocando
// juntas por engano).

// `preload = 'none'` nas faixas longas é o que impede o jogo de baixar ~16 MB
// de música ANTES da primeira tela aparecer. Sem isso o navegador trata todo
// `new Audio(src)` como preload='auto' e começa a puxar as quatro faixas no
// carregamento do módulo — o jogador encarava a tela parada esperando um som
// que talvez nem fosse tocar (o áudio só liga depois do primeiro gesto dele,
// ver iniciarAudioSeNecessario abaixo). Agora cada faixa só é buscada quando
// realmente vai tocar, e o navegador transmite enquanto toca.
// Os SFX curtos (~25-48 KB) ficam de fora dessa regra de propósito: são
// disparados em resposta a clique e precisam soar na hora, sem espera de rede.
const bgmMenu = new Audio('Musicas/closing_bell_for_the_damned.mp3');
bgmMenu.loop = true;
bgmMenu.preload = 'none';

const bgmGameplay = new Audio('Musicas/closing_bell_triage.mp3');
bgmGameplay.loop = true;
bgmGameplay.preload = 'none';

const bgmTensao = new Audio('Musicas/margin_call_at_midnight.mp3');
bgmTensao.loop = true;
bgmTensao.preload = 'none';

// Estes três são curtos (25-48 KB) e disparam em resposta a clique, então
// ficam de fora do preload='none' das faixas longas acima — precisam soar na
// hora, sem ida à rede no meio da ação.
// (Antes os arquivos carregavam o nome cru do gerador, com "#" no meio, que
// precisava virar "%23" na URL: numa URL o "#" abre um fragmento e o
// navegador corta tudo depois dele, pedindo ao servidor um nome truncado.
// Renomeados, o problema deixou de existir.)
export const sfxClick = new Audio('Musicas/sfx_click.mp3');
export const sfxLucro = new Audio('Musicas/sfx_lucro.mp3');
export const sfxTerror = new Audio('Musicas/sfx_terror.mp3');
// Fanfarra de vitória — tocada uma vez via `tocar()`, não é uma "faixa" de
// fundo (não entra em loop, não passa por `trocarFaixa()`).
export const sfxVitoria = new Audio('Musicas/golden_parachute.mp3');
sfxVitoria.preload = 'none'; // 4 MB tocados uma vez por run — não justifica baixar no load

let faixaAtual = bgmMenu;
let audioAtivo = false;
let volumeMestre = 0.3;

function aplicarVolumeNaFaixaAtual() {
  faixaAtual.volume = volumeMestre;
}

// Único ponto que troca qual faixa de fundo está tocando: pausa a antiga,
// aplica o volume atual na nova e só dá play se o áudio estiver ligado —
// evita duas trilhas sobrepostas por engano em algum outro ponto do código.
function trocarFaixa(novaFaixa) {
  if (novaFaixa === faixaAtual) {
    if (audioAtivo) faixaAtual.play().catch(() => {});
    return;
  }
  faixaAtual.pause();
  faixaAtual = novaFaixa;
  aplicarVolumeNaFaixaAtual();
  if (audioAtivo) faixaAtual.play().catch(() => {});
}

export function tocarMusicaMenu() { trocarFaixa(bgmMenu); }
export function tocarMusicaGameplay() { trocarFaixa(bgmGameplay); }
export function tocarMusicaTensao() { trocarFaixa(bgmTensao); }

// Liga o áudio a partir do primeiro gesto real do jogador no menu (navegador
// bloqueia play() de som sem interação) — não faz nada se o áudio já
// estiver ligado, pra não reiniciar a faixa do zero à toa (ex.: se o
// jogador clicar direto em "CARREGAR JOGO", que já troca pra faixa de
// gameplay em seguida).
export function iniciarAudioSeNecessario() {
  if (audioAtivo) return;
  audioAtivo = true;
  trocarFaixa(bgmMenu);
}

export function atualizarVolume(val) {
  volumeMestre = val / 100;
  aplicarVolumeNaFaixaAtual();
  if (volumeMestre > 0) {
    audioAtivo = true;
    playBGM();
  } else {
    audioAtivo = false;
    pauseBGM();
  }
}

export function tocar(sfx, volRelativo = 0.8) {
  if (!audioAtivo || volumeMestre === 0) return;
  sfx.currentTime = 0;
  sfx.volume = Math.min(1, volRelativo * (volumeMestre / 0.3));
  sfx.play().catch(() => {});
}

export function getAudioState() {
    return { audioAtivo, volumeMestre };
}

export function setAudioAtivo(ativo) {
    audioAtivo = ativo;
}

export function pauseBGM() {
    faixaAtual.pause();
}

export function playBGM() {
    if (audioAtivo) {
        faixaAtual.play().catch(()=>{});
    }
}
