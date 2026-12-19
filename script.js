// ===== CONFIGURAÇÃO =====
const CFG = {
  cidade: 'Pontal do Paraná',
  lat: -25.6725, lon: -48.5111,
  feeds: [
    {nome:'G1 Paraná', url:'https://g1.globo.com/rss/g1/pr/parana/'},
    {nome:'G1',        url:'https://g1.globo.com/rss/g1/'}
  ],
  maxPorFeed: 12,
  climaMin: 15,    // minutos entre atualizações do clima
  noticiasMin: 5,  // minutos entre atualizações das notícias
  mqtt: {
    url: '',                      // ex.: 'ws://192.168.0.10:8083/mqtt' ou 'wss://seu-emqx:8084/mqtt'
    usuario: '', senha: '',
    topico: 'painel/whatsapp',
    mostrarTexto: true            // false = mostra só "Nova mensagem" (mais privacidade)
  }
};

const WMO = {0:['☀️','Céu limpo'],1:['🌤️','Poucas nuvens'],2:['⛅','Parcialmente nublado'],3:['☁️','Nublado'],
  45:['🌫️','Neblina'],48:['🌫️','Neblina'],51:['🌦️','Garoa fraca'],53:['🌦️','Garoa'],55:['🌧️','Garoa forte'],
  56:['🌧️','Garoa congelante'],57:['🌧️','Garoa congelante'],61:['🌧️','Chuva fraca'],63:['🌧️','Chuva'],65:['🌧️','Chuva forte'],80:['🌦️','Pancadas de chuva'],81:['🌧️','Pancadas de chuva'],
  66:['🌧️','Chuva congelante'],67:['🌧️','Chuva congelante'],82:['⛈️','Pancadas fortes'],95:['⛈️','Trovoadas'],96:['⛈️','Trovoada com granizo'],99:['⛈️','Trovoada com granizo']};
const wmo = c => WMO[c] || WMO[Object.keys(WMO).map(Number).filter(k=>k<=c).pop()] || ['❓','—'];
const $ = id => document.getElementById(id);
let servidorConectado = false, mqttConectado = false;
function atualizarEstadoAlertas(){
  const on = servidorConectado || mqttConectado;
  $('ponto').classList.toggle('on', on);
  $('ponto').title = mqttConectado ? 'Alertas MQTT conectados' :
    servidorConectado ? 'Servidor conectado' : 'Alertas desconectados';
}
window.estadoServidor = on => { servidorConectado = on; atualizarEstadoAlertas(); };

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
const okImg = u => okUrl(u).replace(/^http:\/\//i, 'https://');   // http dentro do app seria bloqueado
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
      typeof e.data==='string' && typeof e.hora==='string');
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
    const quantidade = eventos.filter(evento=>evento.data===data).length;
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
  const doDia = eventos.filter(evento=>evento.data===dataSelecionada)
    .sort((a,b)=>(a.hora || '23:59').localeCompare(b.hora || '23:59'));
  if(!doDia.length){
    $('estadoEventos').textContent = 'Nenhum evento nesta data.';
    return;
  }

  $('estadoEventos').textContent = '';
  doDia.forEach(evento=>{
    const card = document.createElement('article');
    card.className = 'evento';
    if(new Date(`${evento.data}T${evento.hora || '23:59'}`) < new Date()){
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
  if(!titulo || !data){
    $('erroEvento').textContent = 'Preencha o nome e a data do evento.';
    return;
  }
  const novo = {id:`${Date.now()}-${Math.random().toString(16).slice(2)}`,titulo,data,hora};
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

// ===== ALERTAS DO WHATSAPP (MQTT) =====
let naoLidas = 0;
function contador(){
  $('zap').hidden = !naoLidas;
  $('zap').textContent = '💬 ' + naoLidas;
}
$('zap').onclick = () => { naoLidas = 0; contador(); };
function mostrarAviso(m){
  $('mensagemDe').textContent = m.de;
  $('mensagemTexto').textContent = m.texto;
  $('mensagens').hidden = false;
}
function receber(payload){
  let d;
  try{ d = JSON.parse(payload); if(typeof d !== 'object' || !d) throw 0; }
  catch(e){                                   // formato simples: "Nome|texto"
    const i = payload.indexOf('|');
    d = i < 0 ? {texto:payload} : {de:payload.slice(0,i), texto:payload.slice(i+1)};
  }
  const m = {
    de: String(d.de || 'WhatsApp').slice(0,60),
    texto: CFG.mqtt.mostrarTexto ? String(d.texto || '').slice(0,200) : 'Nova mensagem'
  };
  naoLidas++; contador(); mostrarAviso(m);
}
window.receber = receber;   // o app Android chama window.receber(...)
function conectarMqtt(){
  const c = CFG.mqtt;
  if(!c.url || typeof mqtt === 'undefined') return;
  const cli = mqtt.connect(c.url, {
    username: c.usuario || undefined, password: c.senha || undefined,
    clientId: 'painel-' + Math.random().toString(16).slice(2,8), reconnectPeriod: 5000
  });
  const estado = on => { mqttConectado = on; atualizarEstadoAlertas(); };
  cli.on('connect', () => { cli.subscribe(c.topico); estado(true); });
  cli.on('close', () => estado(false));
  cli.on('error', () => estado(false));
  cli.on('message', (t, m) => receber(m.toString()));
}

// ===== TELA SEMPRE LIGADA =====
async function manterTela(){ try{ await navigator.wakeLock.request('screen'); }catch(e){} }
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) manterTela(); });

clima(); noticias(); manterTela(); conectarMqtt();
setInterval(clima, CFG.climaMin*60000);
setInterval(noticias, CFG.noticiasMin*60000);