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
    mostrarTexto: true,           // false = mostra só "Nova mensagem" (mais privacidade)
    avisoSeg: 8                   // tempo do balão na tela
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
async function clima(){
  try{
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${CFG.lat}&longitude=${CFG.lon}`+
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m`+
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max`+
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
    $('dias').innerHTML = r.daily.time.map((t,i)=>{
      const nome = i===0 ? 'hoje' : new Date(t+'T12:00').toLocaleDateString('pt-BR',{weekday:'short'}).replace('.','');
      return `<div class="dia"><div class="nome">${nome}</div><div class="ic">${wmo(r.daily.weather_code[i])[0]}</div>`+
        `<div class="max">${Math.round(r.daily.temperature_2m_max[i])}°</div>`+
        `<div class="min">${Math.round(r.daily.temperature_2m_min[i])}°</div>`+
        `<div class="chuva">${r.daily.precipitation_probability_max[i]}%</div></div>`;
    }).join('');
    $('atualizado').textContent = 'Clima atualizado às '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  }catch(e){
    $('desc').textContent = 'Sem conexão com o clima';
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

// ===== NAVEGAÇÃO ENTRE PAINEL E QUADROS =====
$('dica').onclick = () => $('quadros').scrollIntoView({behavior:'smooth'});
$('topo').onclick = () => scrollTo({top:0,behavior:'smooth'});
$('configuracao').onclick = () => { location.href = 'painel://configuracao'; };
addEventListener('scroll', () => $('topo').classList.toggle('on', scrollY > innerHeight/2), {passive:true});

// ===== ALERTAS DO WHATSAPP (MQTT) =====
const fila = []; let mostrando = false, naoLidas = 0;
function contador(){
  $('zap').hidden = !naoLidas;
  $('zap').textContent = '💬 ' + naoLidas;
}
$('zap').onclick = () => { naoLidas = 0; contador(); };
function mostrarAviso(){
  if(mostrando || !fila.length) return;
  mostrando = true;
  const m = fila.shift(), el = $('aviso');
  el.innerHTML = `<b>${esc(m.de)}</b><span>${esc(m.texto)}</span>`;
  el.classList.add('on');
  setTimeout(() => {
    el.classList.remove('on');
    setTimeout(() => { mostrando = false; mostrarAviso(); }, 400);
  }, CFG.mqtt.avisoSeg * 1000);
}
function receber(payload){
  let d;
  try{ d = JSON.parse(payload); if(typeof d !== 'object' || !d) throw 0; }
  catch(e){                                   // formato simples: "Nome|texto"
    const i = payload.indexOf('|');
    d = i < 0 ? {texto:payload} : {de:payload.slice(0,i), texto:payload.slice(i+1)};
  }
  fila.push({
    de: String(d.de || 'WhatsApp').slice(0,60),
    texto: CFG.mqtt.mostrarTexto ? String(d.texto || '').slice(0,200) : 'Nova mensagem'
  });
  naoLidas++; contador(); mostrarAviso();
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