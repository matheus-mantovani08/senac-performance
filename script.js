// =====================================================================
// CONFIGURAÇÃO DO SUPABASE — É SÓ AQUI QUE VOCÊ PRECISA MEXER
// =====================================================================
// 1. Acesse https://supabase.com, crie um projeto (grátis, sem cartão).
// 2. No SQL Editor, rode o script das tabelas (alunos e desafios).
// 3. Em Authentication > Sign In / Providers > Email, desative "Confirm email".
// 4. Em Project Settings > API, copie a "Project URL" e a chave "anon public"
//    e cole nas duas constantes abaixo.
// 5. Salve e abra de novo: o banner amarelo de "modo demonstração" some.
// =====================================================================
const SUPABASE_URL = "https://mrmmyljzafonblcqsqzn.supabase.co";
const SUPABASE_KEY = "sb_publishable_TC5h0d7CeH8hwyppvCwkkA_Su7ta4Ud";

let sb = null;
let useFirebase = false; // só o nome ficou; significa "banco conectado"

try {
  if (!SUPABASE_URL.startsWith("COLE_AQUI")) {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    sb = createClient(SUPABASE_URL, SUPABASE_KEY);
    useFirebase = true;
  }
} catch (e) {
  console.warn("Não deu para conectar ao Supabase, seguindo em modo demonstração:", e);
  useFirebase = false;
}

// converte uma linha da tabela "alunos" no formato usado pelo app
function linhaParaAluno(d){
  return {
    turma: d.turma || "", escola: d.escola || "EMED Senac Campinas",
    color: d.color || "#0E8C4B",
    corrida: d.corrida || 0, musculacao: d.musculacao || 0, outros: d.outros || 0,
    pontos: d.pontos || 0, atividades: d.atividades || [],
    email: d.email || "", nascimento: d.nascimento || "",
  };
}

// transforma "Ana N." em "ana_n" (usado só no modo demonstração)
function slug(nome){
  return nome.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_");
}

// ---------- estado ----------
const CATS = { geral:"Geral", corrida:"Corrida", musculacao:"Musculação", outros:"Esportes" };
let activeTab = "geral";
// ME é definido dinamicamente após o login (pelo ID do usuário no Supabase Auth).
let ME = null;
let meDocId = null; // id da linha do aluno logado na tabela "alunos" (= id do Supabase Auth)

// usado somente se o banco não puder ser conectado: guarda contas criadas
// nesta sessão em memória (nunca em localStorage), só para o app continuar funcionando
const contasDemo = {};

// dados usados só se NÃO houver banco conectado (modo demonstração)
const seedStudents = {
  "Ana N.":     { turma:"3º Ano TI",  corrida:1900, musculacao:400,  outros:600,  color:"#F0A93A" },
  "Lucas M.":   { turma:"2º Ano TI",  corrida:1100, musculacao:900,  outros:1200, color:"#AEB8B2" },
  "Gabriel S.": { turma:"2º Ano ADM", corrida:1600, musculacao:700,  outros:500,  color:"#D98A5C" },
  "Mariana C.": { turma:"3º Ano TI",  corrida:900,  musculacao:600,  outros:680,  color:"#3B82F6" },
  "Rafael F.":  { turma:"2º Ano ADM", corrida:640,  musculacao:500,  outros:500,  color:"#E0503A" },
  "Julia S.":   { turma:"1º Ano TI",  corrida:520,  musculacao:520,  outros:480,  color:"#9B59B6" },
  "Thiago K.":  { turma:"3º Ano ADM", corrida:490,  musculacao:400,  outros:500,  color:"#0E8C4B" },
  "Diego A.":   { turma:"EMED",       corrida:440,  musculacao:400,  outros:400,  color:"#0E8C4B" },
  "Carla M.":   { turma:"2º Ano TI",  corrida:400,  musculacao:350,  outros:350,  color:"#F5871F" },
  "Bruno R.":   { turma:"1º Ano ADM", corrida:330,  musculacao:330,  outros:320,  color:"#3B82F6" },
};

let students = {};
// Nível, sequência e desafios NÃO ficam mais guardados como números soltos:
// são calculados a partir das atividades de cada aluno (students[ME].atividades),
// então cada pessoa vê o seu próprio progresso.
let marathonKm = 0;
const marathonGoal = 30;
let forceCount = 0;
const forceGoal = 8;
let soccerCount = 0;
const soccerGoal = 3;

let selectedActivity = "corrida";
let duration = 45;
let enviandoAtividade = false; // evita duplo clique durante o upload da foto
let cronoEstado = "parado";    // "parado" | "rodando" | "finalizado"
let cronoInicio = 0, cronoFim = 0, cronoTimer = null;

const ACTS = [
  { key:"corrida", label:"Corrida", cat:"corrida", icon:'<circle cx="13" cy="4" r="2"/><path d="M10.5 21l2-6 2 2 3 6M9 21l2-9-3-3-3 3M4 12l4-3 3 2 4-1"/>' },
  { key:"caminhada", label:"Caminhada", cat:"outros", icon:'<circle cx="13" cy="4" r="2"/><path d="M12 22l1-7-3-3 1-5M8 12l3-4 4 2 2 4M15 15l2 7"/>' },
  { key:"musculacao", label:"Musculação", cat:"musculacao", icon:'<rect x="2" y="9" width="3" height="6" rx="1"/><rect x="19" y="9" width="3" height="6" rx="1"/><rect x="5" y="10" width="2" height="4"/><rect x="17" y="10" width="2" height="4"/><line x1="7" y1="12" x2="17" y2="12"/>' },
  { key:"luta", label:"Luta", cat:"outros", icon:'<path d="M7 11V7a2 2 0 014 0v3M11 10V5a2 2 0 014 0v5M15 10V7a2 2 0 014 0v7a7 7 0 01-7 7h-1a6 6 0 01-5-3l-2-4a2 2 0 013-2l2 2"/>' },
  { key:"futebol", label:"Futebol", cat:"outros", icon:'<circle cx="12" cy="12" r="9"/><path d="M12 7l3 2-1 4h-4l-1-4z"/><path d="M12 3v4M6 6l3 3M18 6l-3 3"/>' },
  { key:"ciclismo", label:"Ciclismo", cat:"outros", icon:'<circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 100-2 1 1 0 000 2zM12 17.5V14l-3-3 4-3 2 3h3"/>' },
  { key:"volei", label:"Vôlei", cat:"outros", icon:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 016 15M12 3a9 9 0 00-6 15M3 12h18"/>' },
  { key:"natacao", label:"Natação", cat:"outros", icon:'<circle cx="16" cy="5" r="2"/><path d="M4 12l5-3 4 2 3-2M2 17c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M2 21c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5"/>' },
  { key:"outros", label:"Outros", cat:"outros", icon:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>' },
];

function initials(nome){ return nome.split(" ").map(w=>w[0]).slice(0,2).join("").toUpperCase(); }
function totalPts(s){ return (s.corrida||0) + (s.musculacao||0) + (s.outros||0); }

// ---------- carregar os dados do Supabase ----------
async function carregarAlunos(){
  if(!useFirebase){
    const meuRegistroAtual = ME ? students[ME] : null;
    students = JSON.parse(JSON.stringify(seedStudents));
    if(ME && meuRegistroAtual) students[ME] = meuRegistroAtual;
    return;
  }
  const { data, error } = await sb.from('alunos').select('*');
  if(error) throw error;
  students = {};
  (data || []).forEach(d => { if(d.nome) students[d.nome] = linhaParaAluno(d); });
}

// busca (na tabela "alunos") a linha do usuário autenticado, usando o id do
// Supabase Auth — é assim que o sistema sabe quem é o aluno logado.
async function carregarPerfilLogado(user){
  let { data } = await sb.from('alunos').select('*').eq('id', user.id).maybeSingle();
  if(!data){
    // primeiro login: cria o perfil com os dados guardados no cadastro
    const m = user.user_metadata || {};
    const novo = {
      id: user.id, nome: m.nome || user.email, email: user.email,
      nascimento: m.nascimento || null, escola: m.escola || "EMED Senac Campinas",
      turma: m.turma || "", color: "#0E8C4B",
      corrida: 0, musculacao: 0, outros: 0, pontos: 0, atividades: []
    };
    const r = await sb.from('alunos').insert(novo).select().single();
    data = r.data;
    if(!data){ console.error(r.error); return; }
  }
  ME = data.nome;
  meDocId = user.id;
  students[ME] = linhaParaAluno(data);
}

// ---------- progresso pessoal: nível, sequência e desafios ----------
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

// Nível pelos pontos: o nível 1 vai de 0 a 99 pts, o 2 precisa de +150, o 3 de +200... (cada nível custa 50 pts a mais)
function calcNivel(pts){
  let nivel = 1, inicio = 0, custo = 100;
  while(pts >= inicio + custo){ inicio += custo; custo += 50; nivel++; }
  return { nivel, noNivel: pts - inicio, custo, faltam: inicio + custo - pts };
}

// desafios do mês atual, contados só com as atividades do próprio aluno
function progressoDesafios(ats){
  const agora = new Date();
  let km = 0, treinos = 0, peladas = 0;
  ats.forEach(r=>{
    if(!r.data) return;
    const d = new Date(r.data);
    if(d.getMonth() !== agora.getMonth() || d.getFullYear() !== agora.getFullYear()) return;
    if(r.tipo === 'corrida' || r.tipo === 'ciclismo') km += (r.duracao || 0) / 10; // 10 min = 1 km
    if(r.tipo === 'musculacao') treinos++;
    if(r.tipo === 'futebol') peladas++;
  });
  return { km: +km.toFixed(1), treinos, peladas };
}

function pintaDesafio(id, valor, meta, texto){
  const ok = valor >= meta;
  const frac = document.getElementById(id + 'Frac');
  frac.textContent = ok ? 'Concluído ✓' : texto;
  frac.style.color = ok ? 'var(--green)' : '';
  document.getElementById(id + 'Bar').style.width = Math.min(100, valor / meta * 100) + '%';
}

function pintarDesafiosNaTela(){
  const aluno = students[ME];
  const ats = (aluno && aluno.atividades) || [];

  // nível e barra de progresso
  const nv = calcNivel(aluno ? totalPts(aluno) : 0);
  document.getElementById('levelLabel').textContent = 'Atleta Nível ' + nv.nivel;
  document.getElementById('perfilLevel').textContent = 'Atleta Nível ' + nv.nivel;
  document.getElementById('levelBar').style.width = (nv.noNivel / nv.custo * 100) + '%';
  document.getElementById('nextLevel').textContent = 'Faltam ' + nv.faltam + ' pontos para o nível ' + (nv.nivel + 1);

  // desafios do mês
  const p = progressoDesafios(ats);
  marathonKm = p.km; forceCount = p.treinos; soccerCount = p.peladas;
  const mes = MESES[new Date().getMonth()];
  document.getElementById('marathonTitle').textContent = 'Maratona de ' + mes.charAt(0).toUpperCase() + mes.slice(1);
  pintaDesafio('marathon', marathonKm, marathonGoal, marathonKm.toString().replace('.', ',') + ' / ' + marathonGoal + ' km');
  pintaDesafio('force', forceCount, forceGoal, forceCount + '/' + forceGoal);
  pintaDesafio('soccer', soccerCount, soccerGoal, soccerCount + '/' + soccerGoal);
}

// ---------- navegação ----------
function goScreen(id){
  document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
  document.getElementById('screen-'+id).classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('active', b.dataset.s===id));
  // a barra inferior não deve aparecer nas telas de login/cadastro (aluno ainda não identificado)
  document.querySelector('.bottom-nav').style.display = (id==='login' || id==='cadastro' || id==='termos') ? 'none' : 'flex';
  if(id==='ranking') renderRanking();
  if(id==='feed') carregarFeed(true);
  if(id==='historico') renderHistorico();
  if(id==='conquistas') renderConquistas();
}

// ---------- feed de fotos ----------
// Lê da tabela "publicacoes" (veja feed_supabase.sql). Se ela ainda não existir, monta o feed
// a partir das atividades salvas na tabela "alunos", então as fotos antigas aparecem de qualquer forma.
const FEED_POR_PAGINA = 12;
let feedPagina = 0, feedFim = false, feedCarregando = false, feedGer = 0;
let feedTabela = null, feedFallback = null, feedObs = null;

function escFeed(t){
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function listaDeFotos(alunos){
  const out = [];
  alunos.forEach(a => (a.atividades || []).forEach(r => {
    if(r.foto_url) out.push({ aluno_nome:a.nome, atividade:r.label || '', imagem_url:r.foto_url, criado_em:r.data });
  }));
  return out.sort((x, y) => new Date(y.criado_em) - new Date(x.criado_em));
}

async function buscarPublicacoes(de, ate){
  if(useFirebase && feedTabela !== false){
    const { data, error } = await sb.from('publicacoes')
      .select('id, aluno_nome, atividade, imagem_url, criado_em')
      .order('criado_em', { ascending:false }).range(de, ate);
    if(!error){ feedTabela = true; return data || []; }
    console.warn('Tabela "publicacoes" indisponível, usando as atividades dos alunos:', error.message);
    feedTabela = false;
  }
  if(!feedFallback){
    if(useFirebase){
      const { data, error } = await sb.from('alunos').select('nome, atividades');
      if(error) throw error;
      feedFallback = listaDeFotos(data || []);
    } else {
      feedFallback = listaDeFotos(Object.entries(students).map(([nome, s]) => ({ nome, atividades:s.atividades })));
    }
  }
  return feedFallback.slice(de, ate + 1);
}

function cartaoFeed(p){
  if(!/^(https?:|blob:)/.test(p.imagem_url || '')) return '';
  const d = p.criado_em ? new Date(p.criado_em).toLocaleDateString('pt-BR') : '';
  const info = (p.atividade ? p.atividade + ' • ' : '') + d;
  return `<button class="feed-item" data-url="${escFeed(p.imagem_url)}" data-nome="${escFeed(p.aluno_nome)}" data-info="${escFeed(info)}">
    <img src="${escFeed(p.imagem_url)}" loading="lazy" alt="Foto de ${escFeed(p.aluno_nome)}">
    <div class="feed-cap"><b>${escFeed(p.aluno_nome)}</b><span>${escFeed(d)}</span></div>
  </button>`;
}

async function carregarFeed(reiniciar){
  if(feedCarregando && !reiniciar) return;
  const grade = document.getElementById('feedGrid'), msg = document.getElementById('feedMsg');
  if(reiniciar){ feedGer++; feedPagina = 0; feedFim = false; feedFallback = null; grade.innerHTML = ''; msg.textContent = 'Carregando fotos...'; }
  if(feedFim) return;
  const ger = feedGer;
  feedCarregando = true;
  try{
    const de = feedPagina * FEED_POR_PAGINA;
    const lote = await buscarPublicacoes(de, de + FEED_POR_PAGINA - 1);
    if(ger !== feedGer) return; // o usuário reabriu o feed enquanto carregava
    grade.insertAdjacentHTML('beforeend', lote.map(cartaoFeed).join(''));
    feedPagina++;
    if(lote.length < FEED_POR_PAGINA) feedFim = true;
    msg.textContent = !grade.children.length ? 'Ainda não há fotos publicadas.' : (feedFim ? '' : 'Carregando mais...');
  }catch(e){
    if(ger !== feedGer) return;
    console.error('ERRO FEED:', e);
    msg.textContent = 'Não foi possível carregar o feed.';
    feedFim = true;
  }finally{
    if(ger === feedGer){
      feedCarregando = false;
      // se o fim da lista ainda está visível, o observador precisa disparar de novo
      const sentinela = document.getElementById('feedSentinel');
      if(feedObs && !feedFim){ feedObs.unobserve(sentinela); feedObs.observe(sentinela); }
    }
  }
}

function fecharFoto(){ document.getElementById('lightbox').classList.remove('show'); }

function iniciarFeed(){
  const grade = document.getElementById('feedGrid');
  grade.addEventListener('click', e => {
    const item = e.target.closest('.feed-item');
    if(!item) return;
    document.getElementById('lbImg').src = item.dataset.url;
    document.getElementById('lbNome').textContent = item.dataset.nome;
    document.getElementById('lbInfo').textContent = item.dataset.info;
    document.getElementById('lightbox').classList.add('show');
  });
  // foto que não carrega (apagada do Storage, por exemplo) some do mural
  grade.addEventListener('error', e => {
    if(e.target.tagName === 'IMG'){ const it = e.target.closest('.feed-item'); if(it) it.remove(); }
  }, true);
  // carrega mais fotos conforme a pessoa rola
  feedObs = new IntersectionObserver(es => {
    if(es.some(x => x.isIntersecting) && !feedFim) carregarFeed(false);
  }, { root:document.getElementById('feedScroll'), rootMargin:'200px' });
  feedObs.observe(document.getElementById('feedSentinel'));
}

// ---------- ranking ----------
function renderTabs(){
  document.getElementById('tabs').innerHTML = Object.keys(CATS).map(k=>
    `<button class="tab ${k===activeTab?'active':''}" onclick="setTab('${k}')">${CATS[k]}</button>`
  ).join('');
}
function setTab(k){ activeTab = k; renderTabs(); renderRanking(); }

function medalColor(pos){ return pos===1?'var(--gold)': pos===2?'var(--silver)': 'var(--bronze)'; }

function renderRanking(){
  const entries = Object.entries(students).map(([name,s])=>({
    name, turma:s.turma, color:s.color,
    pts: activeTab==='geral' ? totalPts(s) : s[activeTab]
  })).sort((a,b)=>b.pts-a.pts);

  const top3 = entries.slice(0,3);
  const order = [1,0,2]; // 2nd, 1st, 3rd visual order
  const podium = document.getElementById('podium');
  podium.innerHTML = order.filter(i=>top3[i]).map(i=>{
    const e = top3[i]; const pos = i+1;
    return `
      <div class="podium-item ${pos===1?'first':''}">
        <div class="podium-avatar" style="background:${e.color}">
          ${initials(e.name)}
          <div class="rank-badge" style="background:${medalColor(pos)}">${pos}</div>
        </div>
        <div class="nm">${e.name}</div>
        <div class="cl">${e.turma}</div>
        <div class="pt">${e.pts} pts</div>
      </div>`;
  }).join('');

  const rest = entries.slice(3);
  document.getElementById('rankList').innerHTML = rest.map((e,idx)=>`
    <div class="rank-row ${e.name===ME?'me':''}">
      <div class="rank-pos">${idx+4}</div>
      <div class="rank-avatar" style="background:${e.color}">${initials(e.name)}</div>
      <div class="rank-info">
        <div class="nm">${e.name}${e.name===ME?' (você)':''}</div>
        <div class="cl">${e.turma}</div>
      </div>
      <div class="rank-pts">${e.pts} pts</div>
    </div>
  `).join('');

  const pos = entries.findIndex(e=>e.name===ME)+1;
  document.getElementById('rankNum').textContent = '#'+pos;
}

// ---------- registrar ----------
function renderActivityGrid(){
  document.getElementById('activityGrid').innerHTML = ACTS.map(a=>`
    <div class="activity-opt ${a.key===selectedActivity?'sel':''}" onclick="selectActivity('${a.key}')">
      <svg class="icon" viewBox="0 0 24 24" style="margin:0 auto 8px;">${a.icon}</svg>
      <div class="lbl">${a.label}</div>
    </div>
  `).join('');
}
function selectActivity(key){
  if(cronoEstado !== "parado") return; // não troca a atividade com o cronômetro em uso
  selectedActivity = key; renderActivityGrid();
}
function changeDuration(delta){
  duration = Math.max(5, duration + delta);
  document.getElementById('durationVal').textContent = duration + ' minutos';
}

// ---------- cronômetro ----------
function pad2(n){ return String(n).padStart(2,'0'); }
function formataCrono(seg){
  return pad2(Math.floor(seg/3600)) + ':' + pad2(Math.floor((seg%3600)/60)) + ':' + pad2(seg%60);
}
function hhmm(ts){ const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }

function mostrarEstadoCrono(){
  const mostra = (id, v) => { document.getElementById(id).style.display = v ? '' : 'none'; };
  mostra('timerCard', cronoEstado !== 'parado');
  mostra('iniciarBtn', cronoEstado === 'parado');
  mostra('finalizarBtn', cronoEstado === 'rodando');
  mostra('comprovarBtn', cronoEstado === 'finalizado');
  mostra('descartarBtn', cronoEstado === 'finalizado');
  document.getElementById('locSelect').disabled = (cronoEstado !== 'parado');
}

// ---- persistência do cronômetro ----
// O que vale é o timestamp de início (Date.now()). O tempo mostrado é sempre
// Date.now() - cronoInicio; o setInterval só redesenha a tela. O início fica salvo
// em localStorage, então sobrevive a tela bloqueada, aba descartada ou recarregada.
const CRONO_KEY = 'senac_crono_v1';
function salvarCrono(){
  try{
    localStorage.setItem(CRONO_KEY, JSON.stringify({
      uid: meDocId, estado: cronoEstado, inicio: cronoInicio, fim: cronoFim,
      atividade: selectedActivity, local: document.getElementById('locSelect').value
    }));
  }catch(e){}
}
function limparCrono(){ try{ localStorage.removeItem(CRONO_KEY); }catch(e){} }

function tickCrono(){
  if(cronoEstado !== 'rodando') return;
  const seg = Math.max(0, Math.floor((Date.now() - cronoInicio) / 1000));
  document.getElementById('timerVal').textContent = formataCrono(seg);
}
function ligarTickCrono(){
  clearInterval(cronoTimer);
  cronoTimer = setInterval(tickCrono, 250);
  tickCrono();
}

function iniciarCronometro(){
  cronoEstado = 'rodando';
  // já pede a permissão de localização agora, para a foto não travar depois
  if(navigator.geolocation) navigator.geolocation.getCurrentPosition(()=>{}, ()=>{}, { timeout:10000 });
  cronoInicio = Date.now();
  cronoFim = 0;
  document.getElementById('timerSub').textContent = 'Cronômetro em andamento';
  salvarCrono();
  ligarTickCrono();
  mostrarEstadoCrono();
}

function mostrarFinalizado(){
  const act = ACTS.find(a=>a.key===selectedActivity);
  document.getElementById('timerVal').textContent = duration + ' min';
  document.getElementById('timerSub').textContent = hhmm(cronoInicio) + ' → ' + hhmm(cronoFim) + ' • ' + act.label;
}

function finalizarCronometro(){
  clearInterval(cronoTimer);
  cronoFim = Date.now();
  cronoEstado = 'finalizado';
  const seg = Math.floor((cronoFim - cronoInicio)/1000);
  duration = Math.max(1, Math.round(seg/60)); // minutos usados na pontuação
  mostrarFinalizado();
  salvarCrono();
  mostrarEstadoCrono();
}

function resetarCronometro(){
  clearInterval(cronoTimer);
  cronoEstado = 'parado';
  cronoInicio = 0; cronoFim = 0;
  duration = 45;
  document.getElementById('durationVal').textContent = duration + ' minutos';
  limparCrono();
  mostrarEstadoCrono();
}

// restaura o cronômetro salvo (chamado depois do login, quando já se sabe quem é o aluno)
function restaurarCrono(){
  let d = null;
  try{ d = JSON.parse(localStorage.getItem(CRONO_KEY) || 'null'); }catch(e){}
  if(!d || d.uid !== meDocId || !d.inicio || !ACTS.some(a=>a.key===d.atividade)) return;
  if(d.estado !== 'rodando' && d.estado !== 'finalizado') return;
  selectedActivity = d.atividade;
  renderActivityGrid();
  const sel = document.getElementById('locSelect');
  if([...sel.options].some(o=>o.value===d.local)) sel.value = d.local;
  cronoInicio = d.inicio;
  if(d.estado === 'rodando'){
    cronoEstado = 'rodando';
    document.getElementById('timerSub').textContent = 'Cronômetro em andamento';
    ligarTickCrono();
  } else {
    cronoEstado = 'finalizado';
    cronoFim = d.fim || Date.now();
    duration = Math.max(1, Math.round((cronoFim - cronoInicio)/60000));
    mostrarFinalizado();
  }
  mostrarEstadoCrono();
}

// ao voltar para a aba / destravar a tela, recalcula na hora a partir do timestamp
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) tickCrono(); });
window.addEventListener('pageshow', tickCrono);
window.addEventListener('focus', tickCrono);

function descartarAtividade(){
  if(enviandoAtividade) return;
  resetarCronometro();
}

// ---------- câmera com carimbo (modalidade, horário, duração e localização) ----------
let camStream = null, camWatch = null, camPos = null, fotoBlob = null, fotoMeta = null;

function camMsg(txt, erro){
  const el = document.getElementById('camMsg');
  el.textContent = txt || '';
  el.classList.toggle('erro', !!erro);
}
function camGps(txt, estado){
  const el = document.getElementById('camGps');
  el.textContent = txt;
  el.classList.toggle('ok', estado === 'ok');
  el.classList.toggle('erro', estado === 'erro');
}
function camEstado(modo){
  const live = modo === 'live';
  document.getElementById('camVideo').style.display = live ? '' : 'none';
  document.getElementById('camPreview').style.display = live ? 'none' : '';
  document.getElementById('camBarLive').style.display = live ? '' : 'none';
  document.getElementById('camBarPreview').style.display = live ? 'none' : '';
}
// erros de comprovação aparecem na câmera quando ela está aberta; senão, no toast
function aviso(msg, erro){
  if(document.getElementById('cameraModal').classList.contains('show')) camMsg(msg, erro);
  else mostrarToast(msg, erro);
}
function erroGps(e){
  if(e && e.code === 1) return 'Localização bloqueada. Permita o acesso à localização para comprovar.';
  if(e && e.code === 3) return 'Demorou para obter a localização. Vá para um local aberto e aguarde.';
  return 'Não foi possível obter a localização.';
}

async function abrirCamera(){
  if(enviandoAtividade) return;
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
    mostrarToast('Este navegador não permite usar a câmera (o site precisa estar em HTTPS).', true); return;
  }
  if(!navigator.geolocation){
    mostrarToast('Este navegador não permite obter a localização.', true); return;
  }
  fotoBlob = null; fotoMeta = null; camPos = null;
  document.getElementById('cameraModal').classList.add('show');
  camEstado('live'); camMsg('');
  camGps('Obtendo localização...', '');
  camWatch = navigator.geolocation.watchPosition(
    p => { camPos = p; camGps('Localização ok (±' + Math.round(p.coords.accuracy) + ' m)', 'ok'); },
    e => { camPos = null; camGps(erroGps(e), 'erro'); },
    { enableHighAccuracy:true, maximumAge:5000, timeout:20000 }
  );
  try{
    camStream = await navigator.mediaDevices.getUserMedia({ video:{ facingMode:{ ideal:'environment' }, width:{ ideal:1280 } }, audio:false });
    const v = document.getElementById('camVideo');
    v.srcObject = camStream;
    await v.play();
  }catch(e){
    console.error('ERRO CÂMERA:', e);
    fecharCamera();
    mostrarToast('Não foi possível abrir a câmera. Permita o acesso e tente de novo.', true);
  }
}

function fecharCamera(){
  if(enviandoAtividade) return;
  if(camWatch !== null){ navigator.geolocation.clearWatch(camWatch); camWatch = null; }
  if(camStream){ camStream.getTracks().forEach(t=>t.stop()); camStream = null; }
  document.getElementById('camVideo').srcObject = null;
  const img = document.getElementById('camPreview');
  if(img.src && img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
  img.removeAttribute('src');
  document.getElementById('cameraModal').classList.remove('show');
  fotoBlob = null; fotoMeta = null; camPos = null;
}

function refazerFoto(){
  if(enviandoAtividade) return;
  fotoBlob = null; fotoMeta = null;
  camMsg('');
  camEstado('live');
}

// desenha o carimbo na parte de baixo da foto (fica gravado na própria imagem)
function carimbar(ctx, w, h, linhas){
  const fs = Math.max(14, Math.round(Math.min(w, h) / 26));
  const pad = Math.round(fs * 0.8), lh = Math.round(fs * 1.4);
  const bh = pad * 2 + lh * linhas.length;
  const grad = ctx.createLinearGradient(0, h - bh - fs, 0, h);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.25, 'rgba(0,0,0,.65)');
  grad.addColorStop(1, 'rgba(0,0,0,.85)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - bh - fs, w, bh + fs);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'top';
  linhas.forEach((t, i) => {
    let tam = i === 0 ? Math.round(fs * 1.2) : fs;
    const peso = i === 0 ? '800 ' : '600 ';
    ctx.font = peso + tam + 'px Inter, Arial, sans-serif';
    while(ctx.measureText(t).width > w - pad * 2 && tam > 9){
      tam -= 1; ctx.font = peso + tam + 'px Inter, Arial, sans-serif';
    }
    ctx.fillText(t, pad, h - bh + pad + i * lh);
  });
}

function dataBR(ts){ const d = new Date(ts); return pad2(d.getDate()) + '/' + pad2(d.getMonth()+1) + '/' + d.getFullYear(); }

function tirarFoto(){
  const v = document.getElementById('camVideo');
  if(!v.videoWidth){ camMsg('A câmera ainda está iniciando.', true); return; }
  if(!camPos || Date.now() - camPos.timestamp > 60000){
    camMsg('Aguarde a localização ser obtida para tirar a foto.', true); return;
  }
  const esc = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
  const w = Math.round(v.videoWidth * esc), h = Math.round(v.videoHeight * esc);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(v, 0, 0, w, h);

  const act = ACTS.find(a => a.key === selectedActivity);
  const agora = new Date();
  const lat = camPos.coords.latitude, lon = camPos.coords.longitude, prec = Math.round(camPos.coords.accuracy);
  const local = document.getElementById('locSelect').value;
  const hs = pad2(agora.getHours()) + ':' + pad2(agora.getMinutes()) + ':' + pad2(agora.getSeconds());
  carimbar(ctx, w, h, [
    act.label.toUpperCase() + ' • ' + duration + ' min',
    dataBR(cronoInicio) + ' • ' + hhmm(cronoInicio) + ' → ' + hhmm(cronoFim),
    'Local: ' + local,
    'Lat ' + lat.toFixed(5) + '  Lon ' + lon.toFixed(5) + '  (±' + prec + ' m)',
    (ME || 'Aluno') + ' • foto às ' + hs
  ]);
  fotoMeta = { lat:+lat.toFixed(6), lon:+lon.toFixed(6), precisao:prec, foto_em:agora.toISOString(), inicio:new Date(cronoInicio).toISOString(), fim:new Date(cronoFim).toISOString() };

  c.toBlob(b => {
    if(!b){ camMsg('Falha ao gerar a foto. Tente de novo.', true); fotoMeta = null; return; }
    fotoBlob = b;
    const img = document.getElementById('camPreview');
    if(img.src && img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(b);
    camMsg('Confira a foto e envie.', false);
    camEstado('preview');
  }, 'image/jpeg', 0.85);
}

// mostra uma mensagem rápida (toast); erro=true deixa o aviso vermelho
function mostrarToast(msg, erro){
  const toast = document.getElementById('flashToast');
  toast.textContent = msg;
  toast.classList.toggle('erro', !!erro);
  toast.classList.add('show');
  clearTimeout(window._t);
  window._t = setTimeout(()=>toast.classList.remove('show'), erro ? 4000 : 2600);
}

// envia a foto de comprovação para o bucket "comprovacoes" e devolve a URL pública
async function enviarFotoComprovacao(arquivo){
  if(!useFirebase){
    // sem banco conectado: não há Storage, usa uma URL temporária só para a demonstração
    return URL.createObjectURL(arquivo);
  }
  let ext = (arquivo.name && arquivo.name.includes('.')) ? arquivo.name.split('.').pop().toLowerCase() : '';
  if(!ext || ext.length > 5){
    ext = ((arquivo.type || '').split('/')[1] || 'jpg').toLowerCase();
  }
  if(ext === 'jpeg') ext = 'jpg';
  const nomeArquivo = meDocId + '_' + Date.now() + '.' + ext;
  const { error: erroUpload } = await sb.storage.from('comprovacoes').upload(nomeArquivo, arquivo, {
    contentType: arquivo.type || 'image/jpeg',
    upsert: false
  });
  if(erroUpload) throw erroUpload;
  const { data } = sb.storage.from('comprovacoes').getPublicUrl(nomeArquivo);
  if(!data || !data.publicUrl) throw new Error('Não foi possível obter a URL da foto.');
  return data.publicUrl;
}

async function registerActivity(){
  if(enviandoAtividade) return;

  const act = ACTS.find(a=>a.key===selectedActivity);
  const pts = duration * 2; // 1 minuto = 2 pontos, para qualquer atividade
  const local = document.getElementById('locSelect').value;

  // exige a foto tirada na câmera (com o carimbo)
  const arquivo = fotoBlob;
  if(!arquivo || !fotoMeta){
    aviso('Tire a foto para comprovar a atividade.', true);
    return;
  }

  enviandoAtividade = true;
  const btnEnviar = document.getElementById('camEnviar');
  btnEnviar.disabled = true;
  btnEnviar.textContent = 'Enviando...';

  try{
    // 1. envia a foto para o bucket "comprovacoes" do Supabase e pega a URL pública
    let fotoUrl = '';
    try{
      fotoUrl = await enviarFotoComprovacao(arquivo);
    }catch(e){
      console.error("ERRO UPLOAD FOTO:", e);
      const detalhe = (e && e.message) ? ' (' + e.message + ')' : '';
      aviso('Falha ao enviar a foto' + detalhe + '. Tente novamente.', true);
      return;
    }

    // 2. atualiza os pontos do aluno (na memória e, se houver, no banco)
    const antes = new Set(conquistasFeitas(students[ME].atividades || []));
    const nivelAntes = calcNivel(totalPts(students[ME])).nivel;
    const registro = {
      tipo:act.key, label:act.label, cat:act.cat, duracao:duration, pontos:pts, local,
      data:new Date().toISOString(), foto_url:fotoUrl,
      lat:fotoMeta.lat, lon:fotoMeta.lon, precisao:fotoMeta.precisao,
      inicio:fotoMeta.inicio, fim:fotoMeta.fim, foto_em:fotoMeta.foto_em
    };
    students[ME][act.cat] += pts;
    students[ME].pontos = totalPts(students[ME]);
    students[ME].atividades = students[ME].atividades || [];
    students[ME].atividades.push(registro);
    if(useFirebase){
      const { error } = await sb.from('alunos').update({
        corrida: students[ME].corrida,
        musculacao: students[ME].musculacao,
        outros: students[ME].outros,
        pontos: students[ME].pontos,
        atividades: students[ME].atividades,
      }).eq('id', meDocId);
      if(error){
        console.error(error);
        // desfaz a alteração local para não ficar diferente do banco
        students[ME].atividades.pop();
        students[ME][act.cat] -= pts;
        students[ME].pontos = totalPts(students[ME]);
        aviso('Erro ao salvar a atividade: ' + (error.message || 'tente novamente.'), true);
        return;
      }
    }
    // registra a publicação no feed (se a tabela ainda não existir, o feed usa as atividades dos alunos)
    if(useFirebase){
      const { error: erroPub } = await sb.from('publicacoes').insert({
        user_id: meDocId, aluno_nome: ME, atividade: act.label, imagem_url: fotoUrl
      });
      if(erroPub) console.warn('Não foi possível registrar no feed:', erroPub.message);
    }
    document.getElementById('activitiesNum').textContent = students[ME].atividades.length;

    // 3. nível, sequência e desafios são recalculados a partir das atividades deste aluno
    pintarDesafiosNaTela();

    // 4. atualiza a posição no ranking mostrada na home
    const pos = Object.entries(students).sort((a,b)=>totalPts(b[1])-totalPts(a[1])).map(e=>e[0]).indexOf(ME)+1;
    document.getElementById('rankNum').textContent = '#'+pos;

    // 5. fecha a câmera, zera o cronômetro e avisa (incluindo conquistas novas)
    enviandoAtividade = false;
    fecharCamera();
    resetarCronometro();
    const novas = CONQUISTAS.filter(c => conquistasFeitas(students[ME].atividades).includes(c.id) && !antes.has(c.id));
    let msg = `+${pts} pontos em ${act.label}!`;
    const nivelDepois = calcNivel(totalPts(students[ME])).nivel;
    if(nivelDepois > nivelAntes) msg += ' Você subiu para o nível ' + nivelDepois + '!';
    if(novas.length) msg += ' Conquista: ' + novas.map(c=>c.titulo).join(', ');
    mostrarToast(msg, false);
  }catch(e){
    console.error("ERRO AO REGISTRAR:", e);
    aviso('Erro ao registrar a atividade: ' + ((e && e.message) || 'tente novamente.'), true);
  }finally{
    enviandoAtividade = false;
    btnEnviar.disabled = false;
    btnEnviar.textContent = 'Enviar comprovação';
  }
}

// ---------- conquistas ----------
const KM_POR_MIN = 0.1; // mesma estimativa dos desafios: 10 min de corrida = 1 km
const ICO = {
  corrida: ACTS.find(a=>a.key==='corrida').icon,
  futebol: ACTS.find(a=>a.key==='futebol').icon,
  musculacao: ACTS.find(a=>a.key==='musculacao').icon,
  ciclismo: ACTS.find(a=>a.key==='ciclismo').icon,
  volei: ACTS.find(a=>a.key==='volei').icon,
  trofeu: '<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 01-10 0V4z"/><path d="M5 4H3v2a4 4 0 004 4M19 4h2v2a4 4 0 01-4 4"/>',
  estrela: '<polygon points="12 2 15 9 22 9.5 17 14.5 18.5 22 12 18 5.5 22 7 14.5 2 9.5 9 9"/>',
  fogo: '<path d="M12 2s5 4 5 9a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
};

function estatConq(ats){
  const minTipo = {}, qtdTipo = {};
  let maior = 0, pontos = 0;
  const dias = new Set();
  ats.forEach(r=>{
    minTipo[r.tipo] = (minTipo[r.tipo]||0) + (r.duracao||0);
    qtdTipo[r.tipo] = (qtdTipo[r.tipo]||0) + 1;
    maior = Math.max(maior, r.duracao||0);
    pontos += r.pontos||0;
    if(r.data){ const d = new Date(r.data); dias.add(Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())/86400000)); }
  });
  const ord = [...dias].sort((a,b)=>a-b);
  let seq = 0, melhor = 0;
  ord.forEach((d,i)=>{ seq = (i>0 && d===ord[i-1]+1) ? seq+1 : 1; melhor = Math.max(melhor, seq); });
  return {
    total: ats.length, minTipo, qtdTipo, maior, pontos, melhorSeq: melhor,
    km: (minTipo.corrida||0) * KM_POR_MIN,
    modalidades: Object.keys(qtdTipo).length,
  };
}

// valor(st) = progresso atual; meta = valor para concluir; un = unidade mostrada
const CONQUISTAS = [
  { id:'primeiro',  titulo:'Primeiro passo',     desc:'Registre sua primeira atividade',       icon:ICO.estrela,    cor:'#0E8C4B', meta:1,    un:'',    valor:s=>s.total },
  { id:'km5',       titulo:'Corra 5 km',         desc:'Acumule 5 km de corrida',               icon:ICO.corrida,    cor:'#0E8C4B', meta:5,    un:'km',  valor:s=>s.km },
  { id:'km10',      titulo:'Corra 10 km',        desc:'Acumule 10 km de corrida',              icon:ICO.corrida,    cor:'#0E8C4B', meta:10,   un:'km',  valor:s=>s.km },
  { id:'km21',      titulo:'Meia maratona',      desc:'Acumule 21 km de corrida',              icon:ICO.corrida,    cor:'#0E8C4B', meta:21,   un:'km',  valor:s=>s.km },
  { id:'km42',      titulo:'Maratonista',        desc:'Acumule 42 km de corrida',              icon:ICO.trofeu,     cor:'#F0A93A', meta:42,   un:'km',  valor:s=>s.km },
  { id:'fut30',     titulo:'Boleiro',            desc:'Jogue futebol por 30 minutos',          icon:ICO.futebol,    cor:'#F5871F', meta:30,   un:'min', valor:s=>s.minTipo.futebol||0 },
  { id:'fut120',    titulo:'Craque de campo',    desc:'Jogue futebol por 120 minutos',         icon:ICO.futebol,    cor:'#F5871F', meta:120,  un:'min', valor:s=>s.minTipo.futebol||0 },
  { id:'musc5',     titulo:'Rato de academia',   desc:'Faça 5 treinos de musculação',          icon:ICO.musculacao, cor:'#3B82F6', meta:5,    un:'',    valor:s=>s.qtdTipo.musculacao||0 },
  { id:'musc20',    titulo:'Monstro da força',   desc:'Faça 20 treinos de musculação',         icon:ICO.musculacao, cor:'#3B82F6', meta:20,   un:'',    valor:s=>s.qtdTipo.musculacao||0 },
  { id:'bike60',    titulo:'Pedal firme',        desc:'Pedale por 60 minutos no total',        icon:ICO.ciclismo,   cor:'#9B59B6', meta:60,   un:'min', valor:s=>s.minTipo.ciclismo||0 },
  { id:'volei30',   titulo:'Jogador de vôlei',   desc:'Jogue vôlei por 30 minutos',            icon:ICO.volei,      cor:'#E0503A', meta:30,   un:'min', valor:s=>s.minTipo.volei||0 },
  { id:'multi',     titulo:'Multiesportista',    desc:'Pratique 4 modalidades diferentes',     icon:ICO.estrela,    cor:'#0E8C4B', meta:4,    un:'',    valor:s=>s.modalidades },
  { id:'folego',    titulo:'Fôlego de ferro',    desc:'Faça uma atividade de 60 minutos',      icon:ICO.relogio,    cor:'#0E8C4B', meta:60,   un:'min', valor:s=>s.maior },
  { id:'seq3',      titulo:'Pegando o ritmo',    desc:'Treine 3 dias seguidos',                icon:ICO.fogo,       cor:'#F5871F', meta:3,    un:'dias',valor:s=>s.melhorSeq },
  { id:'seq7',      titulo:'Semana de fogo',     desc:'Treine 7 dias seguidos',                icon:ICO.fogo,       cor:'#E0503A', meta:7,    un:'dias',valor:s=>s.melhorSeq },
  { id:'pts500',    titulo:'500 pontos',         desc:'Alcance 500 pontos',                    icon:ICO.trofeu,     cor:'#AEB8B2', meta:500,  un:'pts', valor:s=>s.pontos },
  { id:'pts1000',   titulo:'1000 pontos',        desc:'Alcance 1000 pontos',                   icon:ICO.trofeu,     cor:'#F0A93A', meta:1000, un:'pts', valor:s=>s.pontos },
];

function conquistasFeitas(ats){
  const st = estatConq(ats);
  return CONQUISTAS.filter(c => c.valor(st) >= c.meta).map(c => c.id);
}

function fmtNum(n){ return (Math.round(n*10)/10).toString().replace('.', ','); }

function renderConquistas(){
  const ats = (students[ME] && students[ME].atividades) || [];
  const st = estatConq(ats);
  const feitas = CONQUISTAS.filter(c => c.valor(st) >= c.meta).length;
  document.getElementById('conqResumo').innerHTML = `
    <h3>${feitas} de ${CONQUISTAS.length} conquistas</h3>
    <div class="school">Continue treinando para desbloquear todas</div>
    <div class="bar-track"><div class="bar-fill" style="width:${feitas/CONQUISTAS.length*100}%"></div></div>`;
  document.getElementById('conqLista').innerHTML = CONQUISTAS.map(c=>{
    const v = c.valor(st), ok = v >= c.meta;
    const pct = Math.min(100, v/c.meta*100);
    const un = c.un ? ' ' + c.un : '';
    const frac = ok ? '' : `<div class="challenge-frac">${fmtNum(v)}/${c.meta}${un}</div>`;
    const check = ok ? '<div class="conq-check"><svg class="icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg></div>' : '';
    return `
    <div class="challenge-card conq-card ${ok?'':'bloq'}" style="margin-top:10px;">
      <div class="challenge-icon" style="background:${c.cor};">
        <svg class="icon" viewBox="0 0 24 24" style="stroke:#fff;">${c.icon}</svg>
      </div>
      <div class="challenge-body">
        <div class="t">${c.titulo}</div>
        <div class="s">${c.desc}</div>
        <div class="mini-bar-track"><div class="mini-bar-fill" style="width:${pct}%; background:${c.cor};"></div></div>
      </div>
      ${frac}${check}
    </div>`;
  }).join('');
}

// ---------- histórico ----------
function renderHistorico(){
  const lista = (students[ME] && students[ME].atividades) ? [...students[ME].atividades].reverse() : [];
  const el = document.getElementById('historicoList');
  if(!lista.length){
    el.innerHTML = '<div class="hist-empty">Nenhuma atividade registrada ainda.</div>';
    return;
  }
  el.innerHTML = lista.map(r=>{
    const dataFmt = r.data ? new Date(r.data).toLocaleDateString('pt-BR') : '';
    const act = ACTS.find(a=>a.key===r.tipo);
    const fotoBtn = r.foto_url
      ? `<a class="btn-foto" href="${String(r.foto_url).replace(/"/g,'&quot;')}" target="_blank" rel="noopener noreferrer">Ver foto</a>`
      : '';
    const localBtn = (typeof r.lat === 'number' && typeof r.lon === 'number')
      ? ` <a class="btn-foto" href="https://www.google.com/maps?q=${r.lat},${r.lon}" target="_blank" rel="noopener noreferrer">Ver local</a>`
      : '';
    return `
    <div class="challenge-card">
      <div class="challenge-icon" style="background:var(--green);">
        <svg class="icon" viewBox="0 0 24 24" style="stroke:#fff;">${act ? act.icon : ''}</svg>
      </div>
      <div class="challenge-body">
        <div class="t">${r.label}</div>
        <div class="s">${r.duracao} min${dataFmt ? ' • '+dataFmt : ''}</div>
        ${fotoBtn}${localBtn}
      </div>
      <div class="challenge-frac">+${r.pontos} pts</div>
    </div>`;
  }).join('');
}

// ---------- identidade do aluno logado na tela ----------
function atualizarIdentidadeNaTela(){
  const nome = ME || "Aluno";
  const ini = initials(nome);
  document.querySelectorAll('.avatar, .big-avatar').forEach(el=>{ el.textContent = ini; });
  const greet = document.getElementById('greetName');
  if(greet) greet.textContent = 'Olá, ' + nome.split(' ')[0] + '!';
  const perfilNome = document.getElementById('profileNome');
  if(perfilNome) perfilNome.textContent = nome;
  const perfilEscola = document.getElementById('profileEscola');
  if(perfilEscola && students[ME] && students[ME].escola) perfilEscola.textContent = students[ME].escola;
  if(students[ME]) document.getElementById('activitiesNum').textContent = (students[ME].atividades||[]).length;
}

// ---------- autenticação (Supabase Auth) ----------
function traduzErroAuth(e){
  const c = (e && (e.code || e.message)) || '';
  if(/user_already_exists|email_exists|already registered/i.test(c)) return 'Este e-mail já está cadastrado.';
  if(/invalid_credentials|Invalid login/i.test(c)) return 'E-mail ou senha incorretos.';
  if(/weak_password/i.test(c)) return 'Senha muito fraca (mínimo 6 caracteres).';
  if(/email_address_invalid|invalid.*email/i.test(c)) return 'E-mail inválido.';
  return 'Não foi possível concluir. Tente novamente.';
}

async function criarConta(){
  const nome = document.getElementById('cadNome').value.trim();
  const email = document.getElementById('cadEmail').value.trim();
  const nascimento = document.getElementById('cadNascimento').value;
  const escola = document.getElementById('cadEscola').value.trim() || "EMED Senac Campinas";
  const turma = document.getElementById('cadTurma').value.trim();
  const senha = document.getElementById('cadSenha').value;
  const confirmar = document.getElementById('cadConfirmar').value;
  const erroEl = document.getElementById('cadErro');
  erroEl.textContent = '';

  if(!nome || !email || !nascimento || !escola || !turma || !senha || !confirmar){
    erroEl.textContent = 'Preencha todos os campos.'; return;
  }
  if(senha.length < 6){
    erroEl.textContent = 'A senha deve ter pelo menos 6 caracteres.'; return;
  }
  if(senha !== confirmar){
    erroEl.textContent = 'As senhas não coincidem.'; return;
  }
  if(!document.getElementById('cadAceite').checked){
    erroEl.textContent = 'Você precisa aceitar os Termos de Uso para criar a conta.'; return;
  }
  if(!useFirebase){
    // sem banco conectado: cria a conta apenas nesta sessão, para o app continuar navegável
    if(contasDemo[email]){
      erroEl.textContent = 'Este e-mail já está cadastrado.'; return;
    }
    contasDemo[email] = { senha, nome };
    students[nome] = { turma, escola, color:"#0E8C4B", corrida:0, musculacao:0, outros:0, pontos:0, atividades:[] };
    ME = nome; meDocId = slug(nome);
    document.getElementById('loadingOverlay').classList.remove('hide');
    await iniciarApp();
    goScreen(cronoEstado !== 'parado' ? 'registrar' : 'home');
    return;
  }
  document.getElementById('loadingOverlay').classList.remove('hide');
  try{
    const { data, error } = await sb.auth.signUp({
      email, password: senha,
      options: { data: { nome, nascimento, escola, turma } }
    });
    if(error) throw error;
    if(!data.session){
      erroEl.textContent = 'Conta criada! Confirme o e-mail para poder entrar.';
      document.getElementById('loadingOverlay').classList.add('hide');
    }
    // se já houver sessão, o onAuthStateChange (no boot) cria o perfil e vai para a Home
  }catch(e){
    console.error("ERRO SUPABASE:", e);
    erroEl.textContent = traduzErroAuth(e);
    document.getElementById('loadingOverlay').classList.add('hide');
  }
}

async function fazerLogin(){
  const email = document.getElementById('loginEmail').value.trim();
  const senha = document.getElementById('loginSenha').value;
  const erroEl = document.getElementById('loginErro');
  erroEl.textContent = '';
  if(!email || !senha){ erroEl.textContent = 'Informe e-mail e senha.'; return; }
  if(!useFirebase){
    // sem banco conectado: valida contra a conta criada nesta sessão
    const conta = contasDemo[email];
    if(!conta || conta.senha !== senha){
      erroEl.textContent = 'E-mail ou senha incorretos.'; return;
    }
    ME = conta.nome; meDocId = slug(ME);
    document.getElementById('loadingOverlay').classList.remove('hide');
    await iniciarApp();
    goScreen(cronoEstado !== 'parado' ? 'registrar' : 'home');
    return;
  }
  document.getElementById('loadingOverlay').classList.remove('hide');
  try{
    const { error } = await sb.auth.signInWithPassword({ email, password: senha });
    if(error) throw error;
    // o onAuthStateChange (no boot) carrega o perfil e leva para a Home
  }catch(e){
    erroEl.textContent = traduzErroAuth(e);
    document.getElementById('loadingOverlay').classList.add('hide');
  }
}

async function sair(){
  if(useFirebase) await sb.auth.signOut();
  location.reload();
}

// ---------- init ----------
async function iniciarApp(){
  document.getElementById('dbBanner').classList.toggle('show', !useFirebase);
  await carregarAlunos();
  if(!students[ME]){
    students[ME] = { turma:"EMED Senac Campinas", color:"#0E8C4B", corrida:0, musculacao:0, outros:0, pontos:0, atividades:[] };
  }
  renderTabs();
  renderActivityGrid();
  pintarDesafiosNaTela();
  atualizarIdentidadeNaTela();
  const pos = Object.entries(students).sort((a,b)=>totalPts(b[1])-totalPts(a[1])).map(e=>e[0]).indexOf(ME)+1;
  if(pos>0) document.getElementById('rankNum').textContent = '#'+pos;
  restaurarCrono();
  document.getElementById('loadingOverlay').classList.add('hide');
}

async function boot(){
  // a tela de login é sempre a primeira coisa que aparece ao abrir o site
  document.getElementById('loadingOverlay').classList.add('hide');
  goScreen('login');

  if(useFirebase){
    sb.auth.onAuthStateChange((event, session)=>{
      if(!session || !(event === 'INITIAL_SESSION' || event === 'SIGNED_IN')) return;
      if(meDocId === session.user.id) return; // já carregado
      // setTimeout evita travar o Supabase por chamar o banco dentro do listener
      setTimeout(async ()=>{
        document.getElementById('loadingOverlay').classList.remove('hide');
        await carregarPerfilLogado(session.user);
        await iniciarApp();
        goScreen(cronoEstado !== 'parado' ? 'registrar' : 'home');
      }, 0);
    });
  }
}

// funções chamadas pelos onclick do HTML precisam estar no escopo global,
// porque este script é um "module" (import do Supabase exige isso)
window.goScreen = goScreen;
window.setTab = setTab;
window.selectActivity = selectActivity;
window.changeDuration = changeDuration;
window.registerActivity = registerActivity;
window.iniciarCronometro = iniciarCronometro;
window.finalizarCronometro = finalizarCronometro;
window.abrirCamera = abrirCamera;
window.descartarAtividade = descartarAtividade;
window.fecharCamera = fecharCamera;
window.tirarFoto = tirarFoto;
window.refazerFoto = refazerFoto;
window.fazerLogin = fazerLogin;
window.criarConta = criarConta;
window.sair = sair;
window.fecharFoto = fecharFoto;

iniciarFeed();
boot();
