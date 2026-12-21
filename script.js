// ===== CONFIGURAÇÃO =====
const CFG = {
  cidade: 'Araruna, PR',
  lat: -23.93167, lon: -52.49639,
  logoBloqueio: 'https://cdn.discordapp.com/attachments/1223007935525949532/1584555601646850088/Gemini_Generated_Image_d8cb8e4274918057.png?ex=6b2a73e7&is=6b292267&hm=d60691f7d854534e08b1d62469186c8ef141e7a103ad6aa32b32a81e26c36e46&', // <--- cole o link da sua logo aqui
feeds: [
  {nome:'G1 Paraná',           url:'https://g1.globo.com/rss/g1/pr/parana/'},
  {nome:'G1',                  url:'https://g1.globo.com/rss/g1/'},
  {nome:'Tribuna do Interior', url:'https://www.tribunadointerior.com.br/feed/'},
  {nome:'Tribuna do Paraná',   url:'https://www.tribunapr.com.br/feed/'},
  {nome:'Gazeta do Povo',      url:'https://www.gazetadopovo.com.br/feed/rss/ultimas-noticias.xml'},
  {nome:'Agência Brasil',      url:'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml'},
  {nome:'UOL Notícias',        url:'https://rss.uol.com.br/feed/noticias.xml'}
],
  maxPorFeed: 12,
  climaMin: 15,    // minutos entre atualizações do clima
  noticiasMin: 5  // minutos entre atualizações das notícias
};

const WMO = {0:['☀️','Céu limpo'],1:['🌤️','Poucas nuvens'],2:['⛅','Parcialmente nublado'],3:['☁️','Nublado'],
  45:['🌫️','Neblina'],48:['🌫️','Neblina'],51:['🌦️','Garoa fraca'],53:['🌦️','Garoa'],55:['🌧️','Garoa forte'],
  56:['🌧️','Garoa congelante'],57:['🌧️','Garoa congelante'],61:['🌧️','Chuva fraca'],63:['🌧️','Chuva'],65:['🌧️','Chuva forte'],80:['🌦️','Pancadas de chuva'],81:['🌧️','Pancadas de chuva'],
  66:['🌧️','Chuva congelante'],67:['🌧️','Chuva congelante'],82:['⛈️','Pancadas fortes'],95:['⛈️','Trovoadas'],96:['⛈️','Trovoada com granizo'],99:['⛈️','Trovoada com granizo']};
const wmo = c => WMO[c] || WMO[Object.keys(WMO).map(Number).filter(k=>k<=c).pop()] || ['❓','—'];
const $ = id => document.getElementById(id);
try{
  localStorage.removeItem('painel.gemini.api-key.v1');
}catch(error){
  console.warn('Não foi possível remover a antiga chave local do Gemini.',error);
}
let servidorConectado = false;
function atualizarEstadoServidor(){
  $('ponto').classList.toggle('on', servidorConectado);
  $('ponto').title = servidorConectado ? 'Servidor conectado' : 'Servidor desconectado';
}
window.estadoServidor = on => { servidorConectado = on; atualizarEstadoServidor(); };

// ===== ANOTAÇÕES LOCAIS =====
const CHAVE_ANOTACOES = 'painel.anotacoes.v1';
const campoAnotacoes = $('textoAnotacoes');
const estadoAnotacoes = $('estadoAnotacoes');
try{
  const anotacoesSalvas = localStorage.getItem(CHAVE_ANOTACOES);
  if(anotacoesSalvas !== null) campoAnotacoes.value = anotacoesSalvas;
}catch(error){
  estadoAnotacoes.textContent = 'Armazenamento local indisponível';
}
campoAnotacoes.addEventListener('input',()=>{
  try{
    localStorage.setItem(CHAVE_ANOTACOES,campoAnotacoes.value);
    estadoAnotacoes.textContent = 'Salvo neste aparelho';
  }catch(error){
    estadoAnotacoes.textContent = 'Não foi possível salvar neste aparelho';
  }
});

// ===== RELÓGIO =====
function relogio(){
  const d = new Date();
  $('hora').textContent = d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  $('data').textContent = d.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
}
setInterval(relogio,1000); relogio();

// ===== CLIMA (Open-Meteo, sem chave) =====
let qualidadeArCarregando = false;
async function clima(){
  try{
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${CFG.lat}&longitude=${CFG.lon}`+
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,uv_index`+
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset`+
      `&timezone=auto&forecast_days=5`;
    const r = await buscar(u, 'json');
    const c = r.current, [ic,ds] = wmo(c.weather_code);
    $('icone').textContent = ic;
    $('temp').textContent = Math.round(c.temperature_2m)+'°';
    $('desc').textContent = ds;
    $('local').textContent = CFG.cidade;
    $('detalhes').innerHTML =
      `<span>Sensação <b>${Math.round(c.apparent_temperature)}°</b></span>`+
      `<span>Umidade <b>${c.relative_humidity_2m}%</b></span>`+
      `<span>Vento <b>${Math.round(c.wind_speed_10m)} km/h</b></span>`;
    $('uvAgora').textContent = Number.isFinite(c.uv_index)
      ? Number(c.uv_index).toLocaleString('pt-BR',{maximumFractionDigits:1}) : '--';
    $('uvMaximo').textContent = Number.isFinite(r.daily.uv_index_max[0])
      ? Number(r.daily.uv_index_max[0]).toLocaleString('pt-BR',{maximumFractionDigits:1}) : '--';
    $('nascerSol').textContent = typeof r.daily.sunrise[0]==='string' ? r.daily.sunrise[0].slice(11,16) : '--:--';
    $('porSol').textContent = typeof r.daily.sunset[0]==='string' ? r.daily.sunset[0].slice(11,16) : '--:--';
    $('dias').innerHTML = r.daily.time.map((t,i)=>{
      const nome = i===0 ? 'hoje' : new Date(t+'T12:00').toLocaleDateString('pt-BR',{weekday:'short'}).replace('.','');
      return `<div class="dia"><div class="nome">${nome}</div><div class="ic">${wmo(r.daily.weather_code[i])[0]}</div>`+
        `<div class="max">${Math.round(r.daily.temperature_2m_max[i])}°</div>`+
        `<div class="min">${Math.round(r.daily.temperature_2m_min[i])}°</div>`+
        `<div class="chuva">${r.daily.precipitation_probability_max[i]}%</div></div>`;
    }).join('');
    $('atualizado').textContent = 'Clima atualizado às '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
    carregarQualidadeAr();
  }catch(e){
    $('desc').textContent = 'Sem conexão com o clima';
  }
}

async function carregarQualidadeAr(){
  if(qualidadeArCarregando) return;
  qualidadeArCarregando = true;
  const elemento = $('qualidadeAr');
  elemento.textContent = 'Ar: carregando…';
  try{
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${CFG.lat}`+
      `&longitude=${CFG.lon}&current=european_aqi&timezone=auto`;
    const dados = await buscar(url,'json');
    const indice = dados.current && dados.current.european_aqi;
    if(typeof indice !== 'number' || !Number.isFinite(indice)){
      throw new Error('Índice de qualidade do ar indisponível.');
    }
    const faixa = indice<=20 ? ['Boa','boa'] : indice<=40 ? ['Razoável','razoavel'] :
      indice<=60 ? ['Moderada','moderada'] : indice<=80 ? ['Ruim','ruim'] :
      indice<=100 ? ['Muito ruim','muito-ruim'] : ['Extremamente ruim','muito-ruim'];
    elemento.innerHTML = `Ar <b>${Math.round(indice)} · ${faixa[0]}</b>`;
    elemento.dataset.nivel = faixa[1];
    elemento.title = 'Índice europeu de qualidade do ar';
  }catch(e){
    elemento.textContent = 'Ar indisponível';
    elemento.dataset.nivel = 'indisponivel';
    elemento.title = 'Não foi possível consultar a qualidade do ar';
  }finally{
    qualidadeArCarregando = false;
  }
}

// ===== NOTÍCIAS (RSS via rss2json, com plano B) =====
const esc = s => String(s||'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
async function buscar(url, tipo){
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
  try{
    const r = await fetch(url, {signal: ctl.signal});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return tipo === 'json' ? await r.json() : await r.text();
  } finally { clearTimeout(t); }
}
const okImg = u => okUrl(u).replace(/^http:\/\//i, 'https://');
const okUrl = u => /^https?:\/\//i.test(u||'') ? u : '';
const imgDe = h => { const m = /<img[^>]+src=["']([^"']+)["']/i.exec(h||''); return m ? m[1] : ''; };
const quando = d => {
  if(!d || isNaN(d)) return '';
  const m = Math.round((Date.now()-d)/60000);
  if(m<1) return 'agora'; if(m<60) return 'há '+m+' min';
  const h = Math.round(m/60); if(h<24) return 'há '+h+' h';
  return 'há '+Math.round(h/24)+' d';
};
async function lerFeed(f){
  try{
    const r = await buscar('https://api.rss2json.com/v1/api.json?rss_url='+encodeURIComponent(f.url), 'json');
    if(r.status==='ok') return r.items.slice(0,CFG.maxPorFeed).map(i=>({
      fonte:f.nome, titulo:i.title, link:okUrl(i.link),
      data:new Date((i.pubDate||'').replace(' ','T')+'Z'),
      img:okImg(i.thumbnail || (i.enclosure&&i.enclosure.link) || imgDe(i.content) || imgDe(i.description))
    }));
  }catch(e){}
  try{
    const t = await buscar('https://api.allorigins.win/raw?url='+encodeURIComponent(f.url), 'text');
    const x = new DOMParser().parseFromString(t,'text/xml');
    return [...x.querySelectorAll('item')].slice(0,CFG.maxPorFeed).map(i=>{
      const g = n => (i.querySelector(n)||{}).textContent;
      const mc = i.getElementsByTagName('media:content')[0] || i.querySelector('enclosure');
      return {fonte:f.nome, titulo:g('title'), link:okUrl(g('link')), data:new Date(g('pubDate')),
        img:okImg((mc&&mc.getAttribute('url')) || imgDe(g('description')))};
    });
  }catch(e){ return []; }
}
async function noticias(){
  const grupos = await Promise.all(CFG.feeds.map(lerFeed));
  const vistos = new Set(), lista = [];
  for(let i=0;i<CFG.maxPorFeed;i++) grupos.forEach(g=>{
    const n=g[i]; if(n && n.titulo && !vistos.has(n.titulo)){vistos.add(n.titulo);lista.push(n);}
  });
  if(!lista.length){
    if(!$('grade').querySelector('.card')){
      $('trilho').innerHTML = '<span>Sem notícias no momento</span>';
      $('grade').innerHTML = '<p>Sem notícias no momento. Nova tentativa em alguns minutos.</p>';
    }
    return;
  }
  const tr = $('trilho');
  tr.innerHTML = lista.map(n=>`<span><i>${esc(n.fonte)}</i>${esc(n.titulo)}</span><s>◆</s>`).join('');
  tr.style.setProperty('--dur', Math.max(40, tr.scrollWidth/70)+'s');
  $('grade').innerHTML = lista.map((n,i)=>
    `<a class="card${i===0?' destaque':''}"${n.link?` href="${esc(n.link)}" target="_blank" rel="noopener"`:''}>`+
    `<div class="foto">${n.img?`<img src="${esc(n.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:''}</div>`+
    `<div class="txt"><div class="meta">${esc(n.fonte)} ${quando(n.data)}</div><h3>${esc(n.titulo)}</h3></div></a>`).join('');
}

// ===== COTAÇÕES =====
const MOEDAS = {
  USD:'Dólar americano', EUR:'Euro', GBP:'Libra esterlina', JPY:'Iene japonês',
  CAD:'Dólar canadense', AUD:'Dólar australiano', CHF:'Franco suíço', CNY:'Yuan chinês'
};
const CHAVE_MOEDA = 'painel.moeda.v2';
const CHAVE_MOEDAS_ANTERIOR = 'painel.moedas.v1';
let moedaSelecionada = 'USD';
let ultimaCotacao = 0;
let requisicaoCotacao = 0;

try{
  const guardada = localStorage.getItem(CHAVE_MOEDA);
  if(guardada !== null){
    if(!Object.prototype.hasOwnProperty.call(MOEDAS,guardada)) throw new Error('Preferência de moeda inválida.');
    moedaSelecionada = guardada;
  }else{
    const anteriores = localStorage.getItem(CHAVE_MOEDAS_ANTERIOR);
    if(anteriores !== null){
      const valores = JSON.parse(anteriores);
      if(!Array.isArray(valores)) throw new Error('Preferências de moedas inválidas.');
      moedaSelecionada = valores.find(c=>Object.prototype.hasOwnProperty.call(MOEDAS,c)) || moedaSelecionada;
      localStorage.setItem(CHAVE_MOEDA,moedaSelecionada);
      localStorage.removeItem(CHAVE_MOEDAS_ANTERIOR);
    }
  }
}catch(e){
  $('statusCotacoes').textContent = 'Não foi possível ler a moeda salva; usando USD.';
}

function renderizarOpcoesMoedas(){
  const lista = $('opcoesMoedas');
  lista.replaceChildren();
  Object.entries(MOEDAS).forEach(([codigo,nome])=>{
    const label = document.createElement('label');
    label.className = 'opcao-moeda';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'moeda';
    input.value = codigo;
    input.checked = moedaSelecionada === codigo;
    input.addEventListener('change',()=>{
      if(!input.checked) return;
      moedaSelecionada = codigo;
      try{
        localStorage.setItem(CHAVE_MOEDA,moedaSelecionada);
      }catch(e){
        $('statusCotacoes').textContent = 'Não foi possível salvar a moeda neste dispositivo.';
      }
      atualizarCotacoes();
    });
    const texto = document.createElement('span');
    texto.innerHTML = `<b>${codigo}</b> · ${nome}`;
    label.append(input,texto);
    lista.append(label);
  });
}

function renderizarGraficoCotacoes(pontos,codigo){
  const ns = 'http://www.w3.org/2000/svg';
  const caixa = $('graficoCotacoes').getBoundingClientRect();
  const larguraSvg = Math.max(Math.round(caixa.width),320);
  const alturaSvg = Math.max(Math.round(caixa.height),120);
  const svg = document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox',`0 0 ${larguraSvg} ${alturaSvg}`);
  svg.setAttribute('preserveAspectRatio','none');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label',`Variação de 1 ${codigo} em reais nos últimos 30 dias`);
  const criar = (tag,atributos,texto)=>{
    const elemento = document.createElementNS(ns,tag);
    Object.entries(atributos).forEach(([chave,valor])=>elemento.setAttribute(chave,valor));
    if(texto !== undefined) elemento.textContent = texto;
    return elemento;
  };
  const margem = {esquerda:68,direita:10,topo:10,baixo:26};
  const largura = larguraSvg-margem.esquerda-margem.direita;
  const altura = alturaSvg-margem.topo-margem.baixo;
  const valores = pontos.map(ponto=>ponto.valor);
  const menor = Math.min(...valores);
  const maior = Math.max(...valores);
  const folga = (maior-menor)*0.12 || Math.max(maior*0.01,0.01);
  const minimo = menor-folga;
  const maximo = maior+folga;
  const coordenadas = pontos.map((ponto,i)=>({
    ...ponto,
    x:margem.esquerda+(pontos.length===1 ? 0.5 : i/(pontos.length-1))*largura,
    y:margem.topo+(maximo-ponto.valor)/(maximo-minimo)*altura
  }));
  const formatarValor = valor=>new Intl.NumberFormat('pt-BR',{
    style:'currency',currency:'BRL',maximumFractionDigits:2
  }).format(valor);

  for(let i=0;i<=3;i++){
    const valor = minimo+(maximo-minimo)*i/3;
    const y = margem.topo+altura-i/3*altura;
    svg.append(
      criar('line',{x1:margem.esquerda,y1:y,x2:larguraSvg-margem.direita,y2:y,class:'grafico-grade'}),
      criar('text',{x:margem.esquerda-9,y:y+4,'text-anchor':'end',class:'grafico-eixo'},formatarValor(valor))
    );
  }

  const area = `M ${coordenadas[0].x} ${margem.topo+altura} `+
    coordenadas.map(p=>`L ${p.x} ${p.y}`).join(' ')+
    ` L ${coordenadas[coordenadas.length-1].x} ${margem.topo+altura} Z`;
  const linha = coordenadas.map((p,i)=>`${i?'L':'M'} ${p.x} ${p.y}`).join(' ');
  svg.append(
    criar('path',{d:area,class:'grafico-area'}),
    criar('path',{d:linha,class:'grafico-linha'})
  );
  coordenadas.forEach(p=>{
    const ponto = criar('circle',{cx:p.x,cy:p.y,r:2.5,class:'grafico-ponto'});
    ponto.append(criar('title',{},`${new Date(p.data+'T12:00:00').toLocaleDateString('pt-BR')}: ${formatarValor(p.valor)}`));
    svg.append(ponto);
  });
  const indices = [...new Set([0,Math.floor((pontos.length-1)/2),pontos.length-1])];
  indices.forEach((indice,posicao)=>{
    const p = coordenadas[indice];
    svg.append(criar('text',{
      x:p.x,y:alturaSvg-5,
      'text-anchor':posicao===0?'start':posicao===indices.length-1?'end':'middle',
      class:'grafico-eixo'
    },new Date(p.data+'T12:00:00').toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})));
  });
  $('graficoCotacoes').replaceChildren(svg);
}

async function atualizarCotacoes(){
  const requisicao = ++requisicaoCotacao;
  const codigo = moedaSelecionada;
  const resultado = $('listaCotacoes');
  resultado.replaceChildren();
  $('graficoCotacoes').replaceChildren();

  $('statusCotacoes').textContent = 'Buscando cotação e histórico…';
  try{
    const fim = new Date();
    const inicio = new Date(fim);
    inicio.setUTCDate(inicio.getUTCDate()-30);
    const dataFim = fim.toISOString().slice(0,10);
    const dataInicio = inicio.toISOString().slice(0,10);
    const data = await buscar(
      `https://api.frankfurter.dev/v1/${dataInicio}..${dataFim}?base=BRL&symbols=${encodeURIComponent(codigo)}`,
      'json');
    if(requisicao !== requisicaoCotacao) return;
    const datas = Object.keys(data.rates || {}).sort();
    if(!datas.length) throw new Error('A API não retornou histórico de cotações.');
    const pontos = datas.map(dia=>{
      const taxa = data.rates[dia][codigo];
      if(typeof taxa !== 'number' || !Number.isFinite(taxa) || taxa <= 0){
        throw new Error(`Cotação indisponível para ${codigo} em ${dia}.`);
      }
      return {data:dia,valor:1/taxa};
    });
    const atual = pontos[pontos.length-1];
    const card = document.createElement('article');
    card.className = 'cartao-cotacao';
    const nome = document.createElement('div');
    nome.className = 'nome-moeda';
    nome.textContent = `${codigo} · ${MOEDAS[codigo]}`;
    const valor = document.createElement('strong');
    valor.textContent = `1 ${codigo} = ${new Intl.NumberFormat('pt-BR',{
      style:'currency',currency:'BRL'
    }).format(atual.valor)}`;
    card.append(nome,valor);
    resultado.replaceChildren(card);
    renderizarGraficoCotacoes(pontos,codigo);
    $('statusCotacoes').textContent = `Taxa atualizada em ${
      new Date(atual.data+'T12:00:00').toLocaleDateString('pt-BR')}.`;
    ultimaCotacao = Date.now();
  }catch(e){
    if(requisicao === requisicaoCotacao){
      $('statusCotacoes').textContent = 'Não foi possível carregar as cotações. Confira a conexão e tente novamente.';
    }
  }
}

renderizarOpcoesMoedas();
$('atualizarCotacoes').onclick = atualizarCotacoes;

// ===== CALENDÁRIO LOCAL =====
const CHAVE_EVENTOS = 'painel.eventos.v1';
let eventos = [];
let erroLeituraEventos = '';

try{
  const guardados = localStorage.getItem(CHAVE_EVENTOS);
  if(guardados !== null){
    const valores = JSON.parse(guardados);
    if(!Array.isArray(valores)) throw new Error('Os dados salvos do calendário não são uma lista.');
    eventos = valores.filter(e=>e && typeof e.id==='string' && typeof e.titulo==='string' &&
      typeof e.data==='string' && typeof e.hora==='string').map(e=>({
        id:e.id,titulo:e.titulo,data:e.data,hora:e.hora,
        recorrencia:['mensal','anual'].includes(e.recorrencia) ? e.recorrencia : 'nenhuma'
      }));
  }
}catch(e){
  erroLeituraEventos = 'Não foi possível ler os eventos salvos neste dispositivo.';
}

function salvarEventos(proximos){
  try{
    localStorage.setItem(CHAVE_EVENTOS, JSON.stringify(proximos));
    eventos = proximos;
    return true;
  }catch(e){
    $('estadoEventos').textContent = 'Não foi possível salvar o evento neste dispositivo.';
    return false;
  }
}

function dataLocalISO(){
  const agora = new Date();
  agora.setMinutes(agora.getMinutes()-agora.getTimezoneOffset());
  return agora.toISOString().slice(0,10);
}

function dataParaISO(data){
  return `${data.getFullYear()}-${String(data.getMonth()+1).padStart(2,'0')}-${String(data.getDate()).padStart(2,'0')}`;
}

function eventoOcorreNaData(evento,data){
  if(data < evento.data) return false;
  if(data === evento.data) return true;
  if(evento.recorrencia !== 'mensal' && evento.recorrencia !== 'anual') return false;
  const [ano,mes,dia] = data.split('-').map(Number);
  const [,mesOriginal,diaOriginal] = evento.data.split('-').map(Number);
  const diaOcorrencia = Math.min(diaOriginal,new Date(ano,mes,0).getDate());
  return evento.recorrencia === 'mensal'
    ? dia === diaOcorrencia
    : mes === mesOriginal && dia === diaOcorrencia;
}

let dataSelecionada = dataLocalISO();
let mesExibido = new Date(`${dataSelecionada}T12:00:00`);
mesExibido.setDate(1);

function renderizarMes(){
  const ano = mesExibido.getFullYear();
  const mes = mesExibido.getMonth();
  $('mesAtual').textContent = mesExibido.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  const grade = $('gradeCalendario');
  grade.replaceChildren();
  const primeiroDia = new Date(ano,mes,1).getDay();
  const totalDias = new Date(ano,mes+1,0).getDate();
  for(let vazio=0;vazio<primeiroDia;vazio++){
    const celula = document.createElement('span');
    celula.className = 'dia-vazio';
    celula.setAttribute('aria-hidden','true');
    grade.append(celula);
  }
  for(let dia=1;dia<=totalDias;dia++){
    const data = dataParaISO(new Date(ano,mes,dia));
    const quantidade = eventos.filter(evento=>eventoOcorreNaData(evento,data)).length;
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'dia-calendario';
    botao.textContent = String(dia);
    botao.setAttribute('aria-pressed',String(data===dataSelecionada));
    botao.setAttribute('aria-label',`${dia} de ${mesExibido.toLocaleDateString('pt-BR',{month:'long'})}${quantidade ? `, ${quantidade} evento(s)` : ''}`);
    if(data===dataSelecionada) botao.classList.add('selecionado');
    if(quantidade) botao.classList.add('tem-evento');
    botao.addEventListener('click',()=>{
      dataSelecionada = data;
      renderizarCalendario();
    });
    grade.append(botao);
  }
}

function renderizarEventos(){
  const lista = $('listaEventos');
  lista.replaceChildren();
  const dataFormatada = new Date(`${dataSelecionada}T12:00:00`).toLocaleDateString('pt-BR',{
    day:'numeric',month:'long',year:'numeric'
  });
  $('dataSelecionada').textContent = `Eventos de ${dataFormatada}`;
  if(erroLeituraEventos){
    $('estadoEventos').textContent = erroLeituraEventos;
    return;
  }
  const doDia = eventos.filter(evento=>eventoOcorreNaData(evento,dataSelecionada))
    .sort((a,b)=>(a.hora || '23:59').localeCompare(b.hora || '23:59'));
  if(!doDia.length){
    $('estadoEventos').textContent = 'Nenhum evento nesta data.';
    return;
  }

  $('estadoEventos').textContent = '';
  doDia.forEach(evento=>{
    const card = document.createElement('article');
    card.className = 'evento';
    if(new Date(`${dataSelecionada}T${evento.hora || '23:59'}`) < new Date()){
      card.classList.add('passado');
    }

    const info = document.createElement('div');
    info.className = 'evento-info';
    const titulo = document.createElement('div');
    titulo.className = 'evento-titulo';
    titulo.textContent = evento.titulo;
    info.append(titulo);
    if(evento.hora){
      const hora = document.createElement('div');
      hora.className = 'evento-hora';
      hora.textContent = evento.hora;
      info.append(hora);
    }
    if(evento.recorrencia && evento.recorrencia !== 'nenhuma'){
      const repeticao = document.createElement('div');
      repeticao.className = 'evento-repeticao';
      repeticao.textContent = evento.recorrencia === 'mensal' ? 'Repete todo mês' : 'Repete todo ano';
      info.append(repeticao);
    }
    const remover = document.createElement('button');
    remover.className = 'remover-evento';
    remover.type = 'button';
    remover.textContent = 'Remover';
    remover.setAttribute('aria-label',`Remover evento ${evento.titulo}`);
    remover.addEventListener('click',()=>{
      if(salvarEventos(eventos.filter(item=>item.id!==evento.id))) renderizarCalendario();
    });
    card.append(info,remover);
    lista.append(card);
  });
}

function renderizarCalendario(){
  renderizarMes();
  renderizarEventos();
}

const formularioEvento = $('formularioEvento');
$('adicionarEvento').onclick = ()=>{
  formularioEvento.hidden = false;
  $('eventoData').value = dataSelecionada;
  $('eventoRecorrencia').value = 'nenhuma';
  $('erroEvento').textContent = '';
  $('eventoTitulo').focus();
};
$('cancelarEvento').onclick = ()=>{
  formularioEvento.reset();
  formularioEvento.hidden = true;
  $('erroEvento').textContent = '';
  $('eventoData').value = dataSelecionada;
};
$('mesAnterior').onclick = ()=>{
  mesExibido.setMonth(mesExibido.getMonth()-1);
  renderizarCalendario();
};
$('mesSeguinte').onclick = ()=>{
  mesExibido.setMonth(mesExibido.getMonth()+1);
  renderizarCalendario();
};
formularioEvento.addEventListener('submit',e=>{
  e.preventDefault();
  const titulo = $('eventoTitulo').value.trim();
  const data = $('eventoData').value;
  const hora = $('eventoHora').value;
  const recorrencia = $('eventoRecorrencia').value;
  if(!titulo || !data){
    $('erroEvento').textContent = 'Preencha o nome e a data do evento.';
    return;
  }
  const novo = {id:`${Date.now()}-${Math.random().toString(16).slice(2)}`,titulo,data,hora,recorrencia};
  if(!salvarEventos([...eventos,novo])) return;
  dataSelecionada = data;
  mesExibido = new Date(`${data}T12:00:00`);
  mesExibido.setDate(1);
  formularioEvento.reset();
  formularioEvento.hidden = true;
  $('erroEvento').textContent = '';
  renderizarCalendario();
});
renderizarCalendario();

// ===== CRONÔMETRO LOCAL =====
const CHAVE_CRONOMETRO = 'painel.cronometro.v1';
let cronometro = {acumulado:0,iniciadoEm:0,rodando:false,voltas:[],proximaVolta:1};
let erroPersistenciaCronometro = '';
try{
  const salvo = localStorage.getItem(CHAVE_CRONOMETRO);
  if(salvo !== null){
    const valor = JSON.parse(salvo);
    if(!valor || !Number.isFinite(valor.acumulado) || valor.acumulado<0) {
      throw new Error('Estado do cronômetro inválido.');
    }
    cronometro = {
      acumulado:valor.acumulado,
      iniciadoEm:Number.isFinite(valor.iniciadoEm) && valor.iniciadoEm>0 ? valor.iniciadoEm : 0,
      rodando:valor.rodando===true && Number.isFinite(valor.iniciadoEm) && valor.iniciadoEm>0,
      voltas:Array.isArray(valor.voltas) ? valor.voltas.filter(v=>
        v && Number.isInteger(v.numero) && Number.isFinite(v.total) && Number.isFinite(v.intervalo)) : [],
      proximaVolta:Number.isInteger(valor.proximaVolta) && valor.proximaVolta>0
        ? valor.proximaVolta : 1
    };
  }
}catch(e){
  erroPersistenciaCronometro = 'Não foi possível restaurar o cronômetro salvo.';
}

function tempoCronometro(){
  return Math.max(0,cronometro.acumulado+
    (cronometro.rodando ? Date.now()-cronometro.iniciadoEm : 0));
}

function formatarTempoCronometro(milissegundos){
  const centesimos = Math.floor(milissegundos%1000/10);
  const segundos = Math.floor(milissegundos/1000)%60;
  const minutos = Math.floor(milissegundos/60000)%60;
  const horas = Math.floor(milissegundos/3600000);
  return `${String(horas).padStart(2,'0')}:${String(minutos).padStart(2,'0')}:`+
    `${String(segundos).padStart(2,'0')}.${String(centesimos).padStart(2,'0')}`;
}

function salvarCronometro(){
  try{
    localStorage.setItem(CHAVE_CRONOMETRO,JSON.stringify(cronometro));
    erroPersistenciaCronometro = '';
    return true;
  }catch(e){
    erroPersistenciaCronometro = 'Não foi possível salvar o cronômetro neste aparelho.';
    return false;
  }
}

function renderizarVoltas(){
  const lista = $('listaVoltas');
  lista.replaceChildren();
  [...cronometro.voltas].reverse().forEach(volta=>{
    const item = document.createElement('li');
    const numero = document.createElement('span');
    numero.textContent = `Volta ${volta.numero}`;
    const tempos = document.createElement('span');
    const intervalo = document.createElement('b');
    intervalo.textContent = formatarTempoCronometro(volta.intervalo);
    tempos.append(intervalo,document.createTextNode(` · ${formatarTempoCronometro(volta.total)}`));
    item.append(numero,tempos);
    lista.append(item);
  });
}

function renderizarCronometro(){
  $('mostradorCronometro').textContent = formatarTempoCronometro(tempoCronometro());
  $('iniciarCronometro').disabled = cronometro.rodando;
  $('iniciarCronometro').textContent = cronometro.acumulado || cronometro.voltas.length
    ? 'Continuar' : 'Iniciar';
  $('pausarCronometro').disabled = !cronometro.rodando;
  $('marcarVolta').disabled = !cronometro.rodando;
  if(erroPersistenciaCronometro){
    $('estadoCronometro').textContent = erroPersistenciaCronometro;
  }else{
    $('estadoCronometro').textContent = cronometro.rodando ? 'Em andamento' :
      cronometro.acumulado || cronometro.voltas.length ? 'Pausado' : 'Pronto para iniciar';
  }
  renderizarVoltas();
}

$('iniciarCronometro').onclick = ()=>{
  if(cronometro.rodando) return;
  cronometro.iniciadoEm = Date.now();
  cronometro.rodando = true;
  salvarCronometro();
  renderizarCronometro();
};
$('pausarCronometro').onclick = ()=>{
  if(!cronometro.rodando) return;
  cronometro.acumulado = tempoCronometro();
  cronometro.iniciadoEm = 0;
  cronometro.rodando = false;
  salvarCronometro();
  renderizarCronometro();
};
$('marcarVolta').onclick = ()=>{
  if(!cronometro.rodando) return;
  const total = tempoCronometro();
  const anterior = cronometro.voltas.length
    ? cronometro.voltas[cronometro.voltas.length-1].total : 0;
  cronometro.voltas.push({
    numero:cronometro.proximaVolta++,
    total,
    intervalo:total-anterior
  });
  if(cronometro.voltas.length>50) cronometro.voltas.shift();
  salvarCronometro();
  renderizarCronometro();
};
$('zerarCronometro').onclick = ()=>{
  cronometro = {acumulado:0,iniciadoEm:0,rodando:false,voltas:[],proximaVolta:1};
  salvarCronometro();
  renderizarCronometro();
};
renderizarCronometro();
setInterval(renderizarCronometro,100);

// ===== PLAYER DO YOUTUBE =====
const CHAVE_YOUTUBE = 'painel.youtube.v1';
let youtubeSalvo = '';
let youtubeCarregado = false;
try{
  youtubeSalvo = localStorage.getItem(CHAVE_YOUTUBE) || '';
  $('urlYoutube').value = youtubeSalvo;
}catch(e){
  $('estadoYoutube').textContent = 'Não foi possível ler o link salvo.';
}

function urlIncorporacaoYoutube(entrada){
  const valor = entrada.trim();
  let videoId = '';
  let playlistId = '';
  if(/^[A-Za-z0-9_-]{11}$/.test(valor)){
    videoId = valor;
  }else{
    const url = new URL(valor);
    if(url.protocol!=='http:' && url.protocol!=='https:'){
      throw new Error('Use um link HTTP ou HTTPS do YouTube.');
    }
    const host = url.hostname.toLowerCase().replace(/^www\./,'');
    const hostsPermitidos = ['youtube.com','m.youtube.com','music.youtube.com',
      'youtu.be','youtube-nocookie.com'];
    if(!hostsPermitidos.includes(host)) throw new Error('O endereço precisa ser do YouTube.');
    playlistId = url.searchParams.get('list') || '';
    if(host==='youtu.be'){
      videoId = url.pathname.split('/').filter(Boolean)[0] || '';
    }else if(url.pathname==='/watch'){
      videoId = url.searchParams.get('v') || '';
    }else{
      const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
      if(match) videoId = match[1];
    }
  }
  if(videoId && !/^[A-Za-z0-9_-]{11}$/.test(videoId)){
    throw new Error('O link não contém um ID de vídeo válido.');
  }
  if(playlistId && !/^[A-Za-z0-9_-]{10,100}$/.test(playlistId)){
    throw new Error('O link não contém um ID de playlist válido.');
  }
  if(!videoId && !playlistId){
    throw new Error('Cole um link de vídeo ou playlist do YouTube.');
  }
  return videoId
    ? `https://www.youtube-nocookie.com/embed/${videoId}${playlistId ? `?list=${encodeURIComponent(playlistId)}` : ''}`
    : `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(playlistId)}`;
}

function carregarYoutube(entrada,guardar){
  let src;
  try{
    src = urlIncorporacaoYoutube(entrada);
  }catch(e){
    $('estadoYoutube').textContent = e.message;
    return false;
  }
  if(guardar){
    try{
      localStorage.setItem(CHAVE_YOUTUBE,entrada.trim());
      youtubeSalvo = entrada.trim();
    }catch(e){
      $('estadoYoutube').textContent = 'Não foi possível salvar o link neste aparelho.';
      return false;
    }
  }
  const iframe = document.createElement('iframe');
  iframe.src = src;
  iframe.title = 'Player de vídeo ou música do YouTube';
  iframe.loading = 'lazy';
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
  iframe.allowFullscreen = true;
  $('playerYoutube').replaceChildren(iframe);
  $('estadoYoutube').textContent = 'Player carregado. Toque no vídeo para iniciar.';
  youtubeCarregado = true;
  return true;
}

function ativarYoutube(){
  if(!youtubeCarregado && youtubeSalvo) carregarYoutube(youtubeSalvo,false);
}

$('formularioYoutube').addEventListener('submit',e=>{
  e.preventDefault();
  carregarYoutube($('urlYoutube').value,true);
});

function receberLinkYoutube(texto){
  const resultado = String(texto || '').match(
    /https?:\/\/(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\/[^\s<>"']+/i
  );
  if(!resultado){
    $('estadoYoutube').textContent = 'Não encontrei um link do YouTube no conteúdo recebido.';
    return false;
  }
  const link = resultado[0].replace(/[),.;!?]+$/,'');
  $('urlYoutube').value = link;
  if(!carregarYoutube(link,true)) return false;
  $('carrosselTelas').scrollTo({
    left:4*$('carrosselTelas').clientWidth,
    behavior:'smooth'
  });
  return true;
}
window.receberLinkYoutube = receberLinkYoutube;

// ===== TESTE DE INTERNET E QR CODE DO WI-FI =====
const URL_TESTE_INTERNET = 'https://speed.cloudflare.com';
let testeInternetEmAndamento = false;

async function medirRequisicao(url,opcoes){
  const controlador = new AbortController();
  const temporizador = setTimeout(()=>controlador.abort(),30000);
  const inicio = performance.now();
  try{
    const resposta = await fetch(url,{
      ...opcoes,
      signal:controlador.signal,
      cache:'no-store',
      credentials:'omit'
    });
    if(!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    const corpo = opcoes.method === 'POST' ? await resposta.text() : await resposta.arrayBuffer();
    return {
      milissegundos:performance.now()-inicio,
      bytes:opcoes.method === 'POST' ? opcoes.body.size : corpo.byteLength
    };
  }finally{
    clearTimeout(temporizador);
  }
}

function formatarMbps(bytes,milissegundos){
  const mbps = bytes*8/(milissegundos/1000)/1000000;
  return `${mbps.toLocaleString('pt-BR',{maximumFractionDigits:1})} Mbps`;
}

async function testarInternet(){
  if(testeInternetEmAndamento) return;
  testeInternetEmAndamento = true;
  $('iniciarTesteInternet').disabled = true;
  $('resultadoPing').textContent = '…';
  $('resultadoDownload').textContent = '—';
  $('resultadoUpload').textContent = '—';
  try{
    $('estadoTesteInternet').textContent = 'Medindo latência HTTP…';
    const temposPing = [];
    for(let i=0;i<4;i++){
      const resultado = await medirRequisicao(
        `${URL_TESTE_INTERNET}/__down?bytes=100&nocache=${Date.now()}-${i}`,
        {method:'GET'}
      );
      temposPing.push(resultado.milissegundos);
    }
    const mediaPing = temposPing.reduce((total,tempo)=>total+tempo,0)/temposPing.length;
    $('resultadoPing').textContent = `${Math.round(mediaPing)} ms`;

    $('estadoTesteInternet').textContent = 'Medindo download…';
    const download = await medirRequisicao(
      `${URL_TESTE_INTERNET}/__down?bytes=3999600&nocache=${Date.now()}`,
      {method:'GET'}
    );
    $('resultadoDownload').textContent = formatarMbps(download.bytes,download.milissegundos);

    $('estadoTesteInternet').textContent = 'Medindo upload…';
    const dadosUpload = new Uint8Array(3000000);
    for(let inicio=0;inicio<dadosUpload.length;inicio+=65536){
      crypto.getRandomValues(dadosUpload.subarray(inicio,Math.min(inicio+65536,dadosUpload.length)));
    }
    const arquivoUpload = new Blob([dadosUpload],{type:'text/plain'});
    const upload = await medirRequisicao(
      `${URL_TESTE_INTERNET}/__up?nocache=${Date.now()}`,
      {method:'POST',headers:{'Content-Type':'text/plain'},body:arquivoUpload}
    );
    $('resultadoUpload').textContent = formatarMbps(upload.bytes,upload.milissegundos);
    $('estadoTesteInternet').textContent = 'Teste concluído.';
  }catch(erro){
    $('estadoTesteInternet').textContent =
      `Não foi possível concluir o teste: ${erro.name === 'AbortError' ? 'tempo limite excedido.' : erro.message}`;
  }finally{
    testeInternetEmAndamento = false;
    $('iniciarTesteInternet').disabled = false;
  }
}

$('iniciarTesteInternet').addEventListener('click',testarInternet);

const wifiNoAndroid = location.protocol === 'https:' &&
  location.hostname === 'appassets.androidplatform.net';
let solicitacaoQrWifiIniciada = false;
let credenciaisWifiAtuais = null;
if(!wifiNoAndroid){
  $('estadoWifi').textContent = 'A configuração protegida do Wi-Fi está disponível no app Android.';
  $('configurarWifi').hidden = true;
}

function renderizarQrWifi(){
  if(!credenciaisWifiAtuais) return;
  const {ssid,senha,seguranca} = credenciaisWifiAtuais;
  if(typeof QRCode === 'undefined'){
    $('estadoWifi').textContent = 'O gerador de QR Code não carregou. Verifique a conexão e tente novamente.';
    return;
  }
  const dadosWifi = seguranca==='nopass'
    ? `WIFI:T:nopass;S:${escaparWifi(ssid)};;`
    : `WIFI:T:${seguranca};S:${escaparWifi(ssid)};P:${escaparWifi(senha)};;`;
  const tamanho = Math.round(Math.min(300,innerWidth*.72,innerHeight*.42));
  $('qrWifi').replaceChildren();
  new QRCode($('qrWifi'),{
    text:dadosWifi,width:tamanho,height:tamanho,colorDark:'#000000',colorLight:'#ffffff',
    correctLevel:QRCode.CorrectLevel.M
  });
  $('estadoWifi').textContent = 'QR Code pronto. A senha fica criptografada neste aparelho.';
}

window.receberCredenciaisWifi = (ssid,senha,seguranca,erro)=>{
  if(erro){
    credenciaisWifiAtuais = null;
    $('wifiRedeNome').textContent = '';
    $('qrWifi').replaceChildren();
    $('estadoWifi').textContent = erro;
    return;
  }
  credenciaisWifiAtuais = {ssid,senha,seguranca};
  $('wifiRedeNome').textContent = ssid;
  renderizarQrWifi();
};

function carregarQrWifi(){
  if(!wifiNoAndroid || solicitacaoQrWifiIniciada) return;
  solicitacaoQrWifiIniciada = true;
  $('estadoWifi').textContent = 'Carregando configuração segura do Wi-Fi…';
  location.href = 'painel://wifi';
}

function configurarWifi(){
  if(!wifiNoAndroid){
    $('estadoWifi').textContent = 'Configure o Wi-Fi pelo app Android.';
    return;
  }
  $('estadoWifi').textContent = 'Abrindo configuração protegida…';
  location.href = 'painel://wifi-configurar';
}

$('configurarWifi').addEventListener('click',configurarWifi);
addEventListener('resize',renderizarQrWifi);

function escaparWifi(valor){
  return String(valor).replace(/[\;,:"]/g,caractere=>`\${caractere}`);
}

// ===== NAVEGAÇÃO ENTRE TELAS E NOTÍCIAS =====
$('dica').onclick = () => $('quadros').scrollIntoView({behavior:'smooth'});
$('topo').onclick = () => scrollTo({top:0,behavior:'smooth'});
$('configuracao').onclick = () => { location.href = 'painel://configuracao'; };
addEventListener('scroll', () => $('topo').classList.toggle('on', scrollY > innerHeight/2), {passive:true});

const carrosselTelas = $('carrosselTelas');
let telaAtual = 0;
function atualizarIndicadorTela(){
  const telaAnterior = telaAtual;
  telaAtual = Math.round(carrosselTelas.scrollLeft/carrosselTelas.clientWidth);
  document.querySelectorAll('.indicador-tela').forEach(botao=>{
    const ativo = Number(botao.dataset.tela) === telaAtual;
    botao.classList.toggle('ativo',ativo);
    if(ativo) botao.setAttribute('aria-current','page');
    else botao.removeAttribute('aria-current');
  });
  if(telaAnterior !== telaAtual && telaAtual === 1 && Date.now()-ultimaCotacao > 15*60000) atualizarCotacoes();
  if(telaAnterior !== telaAtual && telaAtual === 4) ativarYoutube();
  if(telaAnterior !== telaAtual && telaAtual === 5) carregarQrWifi();
}
carrosselTelas.addEventListener('scroll',()=>requestAnimationFrame(atualizarIndicadorTela),{passive:true});
addEventListener('resize',atualizarIndicadorTela);
document.querySelectorAll('.indicador-tela').forEach(botao=>{
  botao.onclick = ()=>{
    carrosselTelas.scrollTo({
      left:Number(botao.dataset.tela)*carrosselTelas.clientWidth,
      behavior:'smooth'
    });
  };
});

// ===== TELA SEMPRE LIGADA =====
async function manterTela(){ try{ await navigator.wakeLock.request('screen'); }catch(e){} }
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) manterTela(); });

clima(); noticias(); manterTela();
setInterval(clima, CFG.climaMin*60000);
setInterval(noticias, CFG.noticiasMin*60000);

// ===== CARROSSEL DE IMAGENS FULL SCREEN =====
let listaImagensCarrossel = [];
let indiceImagemAtual = 0;
let carrosselPausado = false;
let timerCarrossel = null;

function atualizarExibicaoImagem(){
  const img = $('imagemAtual');
  const placeholder = $('placeholderImagens');
  const contador = $('contadorImagens');
  const btnAnt = $('btnImgAnterior');
  const btnProx = $('btnImgProxima');

  if(!listaImagensCarrossel.length){
    img.hidden = true;
    placeholder.hidden = false;
    contador.hidden = true;
    btnAnt.hidden = true;
    btnProx.hidden = true;
    return;
  }

  indiceImagemAtual = (indiceImagemAtual + listaImagensCarrossel.length) % listaImagensCarrossel.length;
  img.src = listaImagensCarrossel[indiceImagemAtual];
  img.hidden = false;
  placeholder.hidden = true;
  contador.textContent = `${indiceImagemAtual + 1} / ${listaImagensCarrossel.length}`;
  contador.hidden = false;
  const temVarias = listaImagensCarrossel.length > 1;
  btnAnt.hidden = !temVarias;
  btnProx.hidden = !temVarias;
}

function reiniciarTimerCarrossel(){
  if(timerCarrossel) clearInterval(timerCarrossel);
  if(carrosselPausado || listaImagensCarrossel.length < 2) return;
  const intervalo = Number($('tempoSlide').value) || 10000;
  timerCarrossel = setInterval(()=>{
    indiceImagemAtual++;
    atualizarExibicaoImagem();
  }, intervalo);
}

// Permite ao app Android ou script injetar a lista de imagens da pasta img-carrossel/
window.receberListaImagens = urls => {
  if(!Array.isArray(urls)) return;
  listaImagensCarrossel = urls.filter(u => typeof u === 'string' && u.trim());
  indiceImagemAtual = 0;
  atualizarExibicaoImagem();
  reiniciarTimerCarrossel();
  $('estadoImagens').textContent = `${listaImagensCarrossel.length} imagem(ns) carregada(s).`;
};

$('btnImgAnterior').onclick = ()=>{
  indiceImagemAtual--;
  atualizarExibicaoImagem();
  reiniciarTimerCarrossel();
};
$('btnImgProxima').onclick = ()=>{
  indiceImagemAtual++;
  atualizarExibicaoImagem();
  reiniciarTimerCarrossel();
};
$('btnPausarCarrossel').onclick = ()=>{
  carrosselPausado = !carrosselPausado;
  $('btnPausarCarrossel').textContent = carrosselPausado ? 'Retomar' : 'Pausar';
  reiniciarTimerCarrossel();
};
$('tempoSlide').addEventListener('change', reiniciarTimerCarrossel);

// Seleção manual de imagens pelo dispositivo
$('inputFotosLocais').addEventListener('change', e=>{
  const arquivos = [...(e.target.files || [])];
  if(!arquivos.length) return;
  const novasUrls = arquivos.map(arq => URL.createObjectURL(arq));
  listaImagensCarrossel = novasUrls;
  indiceImagemAtual = 0;
  atualizarExibicaoImagem();
  reiniciarTimerCarrossel();
  $('estadoImagens').textContent = `${novasUrls.length} foto(s) selecionada(s) localmente.`;
});

// Tela cheia (com fallback CSS caso a WebView bloqueie Fullscreen API)
$('ativarFullscreenImagens').onclick = async ()=>{
  const visor = $('visorCarrossel');
  try{
    if(!document.fullscreenElement && visor.requestFullscreen){
      await visor.requestFullscreen();
    }else if(document.fullscreenElement){
      await document.exitFullscreen();
    }else{
      visor.classList.toggle('tela-cheia-fallback');
    }
  }catch(e){
    visor.classList.toggle('tela-cheia-fallback');
  }
};
$('visorCarrossel').addEventListener('click', e=>{
  if(e.target === $('imagemAtual') && $('visorCarrossel').classList.contains('tela-cheia-fallback')){
    $('visorCarrossel').classList.remove('tela-cheia-fallback');
  }
});

// ===== TELA DE BLOQUEIO (RELÓGIO ANALÓGICO + SLIDER) =====
(function iniciarTelaBloqueio(){
  const tela = $('telaBloqueio');
  const logo = $('bloqueioLogo');
  const marcadores = $('marcadoresRelogio');
  const ponteiroHora = $('ponteiroHora');
  const ponteiroMin = $('ponteiroMinuto');
  const ponteiroSeg = $('ponteiroSegundo');
  const dataBloqueio = $('bloqueioData');
  const slider = $('sliderDesbloquear');
  const botao = $('sliderBotao');
  const progresso = $('sliderProgresso');
  const btnBloquear = $('btnBloquear');

  if(!tela || !slider || !botao) return;

  // Define a logo pelo link configurado em CFG.logoBloqueio
  if(CFG.logoBloqueio && /^https?:\/\//i.test(CFG.logoBloqueio)){
    logo.src = CFG.logoBloqueio;
    logo.hidden = false;
    logo.onerror = () => { logo.hidden = true; };
  }

  // Cria os 12 marcadores do relógio analógico
  for(let i = 0; i < 12; i++){
    const m = document.createElement('div');
    m.className = 'marcador-hora' + (i % 3 === 0 ? ' principal' : '');
    m.style.setProperty('--rot', `${i * 30}deg`);
    marcadores.append(m);
  }

  // Atualiza os ponteiros e a data
  function atualizarRelogioAnalogico(){
    const agora = new Date();
    const s = agora.getSeconds();
    const m = agora.getMinutes();
    const h = agora.getHours() % 12;

    const angSeg = s * 6;
    const angMin = m * 6 + s * 0.1;
    const angHora = h * 30 + m * 0.5;

    ponteiroSeg.style.transform = `translateX(-50%) rotate(${angSeg}deg)`;
    ponteiroMin.style.transform = `translateX(-50%) rotate(${angMin}deg)`;
    ponteiroHora.style.transform = `translateX(-50%) rotate(${angHora}deg)`;
    dataBloqueio.textContent = agora.toLocaleDateString('pt-BR', {
      weekday: 'long', day: 'numeric', month: 'long'
    });
  }
  atualizarRelogioAnalogico();
  setInterval(atualizarRelogioAnalogico, 1000);

  // Lógica de arrastar para desbloquear (funciona com toque e mouse)
  let arrastando = false;
  let inicioX = 0;
  let deslocamento = 0;

  function maxDeslocamento(){
    return Math.max(0, slider.clientWidth - botao.offsetWidth - 8);
  }

  function resetarSlider(animar = true){
    deslocamento = 0;
    slider.classList.toggle('voltando', animar);
    botao.style.transform = 'translateX(0px)';
    progresso.style.width = '0px';
  }

  function desbloquear(){
    tela.classList.add('desbloqueada');
    setTimeout(() => resetarSlider(false), 450);
  }

  function bloquear(){
    resetarSlider(false);
    tela.classList.remove('desbloqueada');
  }

  botao.addEventListener('pointerdown', e => {
    arrastando = true;
    inicioX = e.clientX - deslocamento;
    slider.classList.remove('voltando');
    botao.setPointerCapture(e.pointerId);
  });

  botao.addEventListener('pointermove', e => {
    if(!arrastando) return;
    const limite = maxDeslocamento();
    deslocamento = Math.min(Math.max(0, e.clientX - inicioX), limite);
    botao.style.transform = `translateX(${deslocamento}px)`;
    progresso.style.width = `${deslocamento + botao.offsetWidth / 2}px`;
  });

  function finalizarArraste(){
    if(!arrastando) return;
    arrastando = false;
    if(deslocamento >= maxDeslocamento() * 0.78){
      desbloquear();
    }else{
      resetarSlider(true);
    }
  }

  botao.addEventListener('pointerup', finalizarArraste);
  botao.addEventListener('pointercancel', finalizarArraste);

  // Acessibilidade: permite desbloquear com Enter/Espaço quando focado
  botao.addEventListener('keydown', e => {
    if(e.key === 'Enter' || e.key === ' ') desbloquear();
  });

  if(btnBloquear) btnBloquear.addEventListener('click', bloquear);
})();

// ===== DESPERTADOR =====
(function iniciarDespertador(){
  const CHAVE = 'painel.despertador.v1';
  const DIAS = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  let alarmes = [], soneca = 0, contexto = null, toque = null, limite = null;
  try{
    const v = JSON.parse(localStorage.getItem(CHAVE) || '[]');
    if(Array.isArray(v)) alarmes = v.filter(a => a && /^\d\d:\d\d$/.test(a.hora) && Array.isArray(a.dias));
  }catch(e){ $('estadoAlarme').textContent = 'Não foi possível ler os alarmes salvos.'; }

  function salvar(){
    try{ localStorage.setItem(CHAVE, JSON.stringify(alarmes)); }
    catch(e){ $('estadoAlarme').textContent = 'Não foi possível salvar neste aparelho.'; }
  }
  function prepararSom(){
    contexto = contexto || new (window.AudioContext || window.webkitAudioContext)();
    if(contexto.state === 'suspended') contexto.resume();
  }
  addEventListener('pointerdown', prepararSom);
  function bipes(){
    [0, .25, .5, .75].forEach(t => {
      const o = contexto.createOscillator(), g = contexto.createGain();
      o.type = 'square'; o.frequency.value = 880;
      g.gain.value = .5; o.connect(g); g.connect(contexto.destination);
      o.start(contexto.currentTime + t); o.stop(contexto.currentTime + t + .15);
    });
  }
  function parar(){
    clearInterval(toque); clearTimeout(limite); toque = null;
    $('alarmeTocando').hidden = true;
  }
  function tocar(rotulo){
    parar(); prepararSom();
    $('alarmeAgora').textContent = rotulo;
    $('alarmeTocando').hidden = false;
    bipes(); toque = setInterval(bipes, 1500);
    limite = setTimeout(parar, 5 * 60000);
  }
  function renderizar(){
    const lista = $('listaAlarmes');
    lista.replaceChildren();
    alarmes.forEach((a, i) => {
      const li = document.createElement('li'), rotulo = document.createElement('label');
      const ativo = document.createElement('input'), texto = document.createElement('span');
      const remover = document.createElement('button');
      ativo.type = 'checkbox'; ativo.checked = a.ativo;
      ativo.onchange = () => { a.ativo = ativo.checked; soneca = 0; salvar(); };
      texto.textContent = a.hora + ' · ' + (a.dias.length ? a.dias.map(d => DIAS[d]).join(', ') : 'uma vez');
      remover.type = 'button'; remover.className = 'remover-evento'; remover.textContent = 'Remover';
      remover.onclick = () => { alarmes.splice(i, 1); soneca = 0; salvar(); renderizar(); };
      rotulo.append(ativo, texto); li.append(rotulo, remover); lista.append(li);
    });
  }
  DIAS.forEach((nome, i) => {
    const l = document.createElement('label'), c = document.createElement('input');
    c.type = 'checkbox'; c.value = i; l.append(c, nome); $('alarmeDias').append(l);
  });
  $('formularioAlarme').onsubmit = e => {
    e.preventDefault();
    const hora = $('alarmeHora').value;
    if(!hora) return;
    const dias = [...$('alarmeDias').querySelectorAll('input:checked')].map(c => Number(c.value));
    alarmes.push({hora, dias, ativo:true, ultimo:''});
    alarmes.sort((a, b) => a.hora.localeCompare(b.hora));
    salvar(); renderizar(); e.target.reset();
    $('estadoAlarme').textContent = 'Alarme salvo para ' + hora + '.';
  };
  $('testarAlarme').onclick = () => tocar('Teste');
  $('pararAlarme').onclick = () => { soneca = 0; parar(); };
  $('sonecaAlarme').onclick = () => { soneca = Date.now() + 9 * 60000; parar(); };

  setInterval(() => {
    const d = new Date();
    const hora = d.toTimeString().slice(0, 5);
    const marca = d.toDateString() + ' ' + hora;
    if(soneca && Date.now() >= soneca){ soneca = 0; tocar(hora); }
    alarmes.forEach(a => {
      if(!a.ativo || a.hora !== hora || a.ultimo === marca) return;
      if(a.dias.length && !a.dias.includes(d.getDay())) return;
      a.ultimo = marca;
      if(!a.dias.length) a.ativo = false;
      salvar(); renderizar(); tocar(hora);
    });
  }, 1000);
  renderizar();
})();
