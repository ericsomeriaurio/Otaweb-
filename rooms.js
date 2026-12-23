/* OtaWeb · salas para assistir juntos
   O OtaWeb NÃO hospeda nem transmite vídeo: só sincroniza o relógio, o chat e as reações.
   Tipo "relógio": cada pessoa assiste no seu streaming e todos dão play juntos pela contagem.  Tipo "youtube": o anfitrião controla o vídeo e os outros acompanham. */
const RM = { open: false, entering: false, id: null, room: null, host: false, ch: null, player: null, ytReady: false, joined: false, off: 0, timers: [], prof: {}, vcls: '', nm: 'timer', lastSend: 0, lastKey: '', lastRx: 0, lastPos: 0, lastT: 0, lastBtn: '' };
const RM_EMO = ['🔥', '😂', '😭', '😍', '😱', '👏'];
const rmNow = () => Date.now() + RM.off;                       // hora do servidor (acertada na entrada da sala)
const rmFmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, p = n => ('0' + n).slice(-2); return (h ? h + ':' + p(m) : m) + ':' + p(x) };
// posição do relógio da sala agora: se está rodando, avança sozinha a partir do instante gravado pelo servidor
const rmPos = s => { s = s || {}; return s.status === 'running' ? (+s.pos || 0) + (rmNow() - (+s.at || 0)) / 1000 : (+s.pos || 0) };
function ytId(u) {
  u = String(u || '').trim();
  const m = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/|v\/))([A-Za-z0-9_-]{11})/i) || u.match(/^([A-Za-z0-9_-]{11})$/);
  return m ? m[1] : '';
}
async function rmSync() { const t0 = Date.now(); const { data } = await sb.rpc('server_now'); const t1 = Date.now(); if (data) RM.off = Number(data) + (t1 - t0) / 2 - t1 }

/* ---------- lista ---------- */
const rmWhere = r => r.guild_name ? `<span>Guilda</span> ${E(r.guild_name)}` : '<span>Sala pública</span>';
const rmLive = r => { const s = r.state || {}; return s.status === 'running' ? '▶ ' + (rmPos(s) < 0 ? '<span>Começando</span>' : rmFmt(rmPos(s))) : s.status === 'paused' ? '<span>Pausada</span>' : '<span>Aguardando</span>' };
function rmCardH(r) {
  const h = r.host || {};
  return `<div class="card p-3 flex items-center gap-3 cursor-pointer" onclick="openRoom('${r.id}')">${av(h, 44)}<div class="min-w-0 flex-1"><div class="text-sm font-bold truncate">${E(r.title)}</div><div class="text-[11px] text-mut truncate">${E(h.name || '')} · ${rmWhere(r)} · <span>${r.mode === 'youtube' ? 'YouTube' : 'Relógio'}</span></div><div class="text-[11px] text-brand">${rmLive(r)}${r.chatting ? ` · ${r.chatting} <span>mensagens recentes</span>` : ''}</div></div><span class="text-[10px] font-bold rounded-full bg-red-600 text-white px-2 py-0.5 shrink-0">AO VIVO</span></div>`;
}
const rmMissing = e => !!e && /rooms_list|room_create|server_now|does not exist|schema cache/i.test(e.message || '');
async function openRooms() {
  go('other'); window.lastProfile = null; window.reloadOther = () => {}; $('#q').value = '';
  $('#v-feed').classList.add('hidden'); $('#v-other').classList.remove('hidden');
  $('#v-other').innerHTML = backBtn('feed') + '<div class="flex items-center justify-between gap-2"><h2 class="text-lg font-bold">Salas</h2><button class="btn" onclick="roomNew()">+ Criar sala</button></div><p class="text-xs text-mut">Assistam juntos com chat ao vivo. O OtaWeb não hospeda vídeos: use só o que você tem direito de assistir e compartilhar.</p><div id="rm-list" class="space-y-2"><div class="sk h-16"></div></div>';
  const { data, error } = await sb.rpc('rooms_list'), el = document.getElementById('rm-list'); if (!el) return;
  if (error) { el.innerHTML = rmMissing(error) ? '<p class="text-center text-sm text-mut py-8">Falta rodar a migração 21 no Supabase.</p>' : errH(error); return }
  el.innerHTML = (data || []).length ? data.map(rmCardH).join('') : '<p class="text-center text-sm text-mut py-8">Nenhuma sala aberta agora. Crie a primeira!</p>';
}
// aba "Salas" dentro de uma guilda (só membros)
async function gSalas() {
  const g = GD.g, box = $('#gb');
  if (g.my_status !== 'active') { box.innerHTML = '<div class="card p-6 text-center text-sm text-mut">Entre na guilda para ver e criar salas.</div>'; return }
  box.innerHTML = `<button class="btn w-full" onclick="roomNew('${g.id}')">+ Criar sala da guilda</button><div id="rm-list" class="space-y-2"><div class="sk h-16"></div></div>`;
  const { data, error } = await sb.rpc('rooms_list', { p_guild: g.id }), el = document.getElementById('rm-list'); if (!el) return;
  if (error) { el.innerHTML = rmMissing(error) ? '<p class="text-center text-sm text-mut py-6">Falta rodar a migração 21 no Supabase.</p>' : errH(error); return }
  el.innerHTML = (data || []).length ? data.map(rmCardH).join('') : '<p class="text-center text-sm text-mut py-6">Nenhuma sala aberta na guilda agora.</p>';
}

/* ---------- criar sala ---------- */
async function roomNew(guildId) {
  const { data } = await sb.from('guild_members').select('guild_id, g:guilds(id,name)').eq('user_id', P.id).eq('status', 'active');
  RM.nm = 'timer';
  modal(`<div class="space-y-3"><h3 class="font-bold text-lg">Criar sala</h3>
   <input id="rn-title" class="inp" maxlength="60" placeholder="Título (ex.: Episódio 5 de Frieren)">
   <div class="grid grid-cols-2 gap-2"><button id="rn-m-timer" class="btn2 sel" onclick="rmMode('timer')">Relógio</button><button id="rn-m-youtube" class="btn2" onclick="rmMode('youtube')">YouTube</button></div>
   <p id="rn-help" class="text-xs text-mut">Cada pessoa assiste no seu streaming. A sala dá a contagem para todo mundo dar play junto, e vocês conversam ao vivo.</p>
   <input id="rn-yt" class="inp hidden" placeholder="Link do vídeo do YouTube" inputmode="url" autocapitalize="off">
   <select id="rn-where" class="inp"><option value="">Sala pública (qualquer pessoa)</option>${(data || []).filter(x => x.g).map(x => `<option value="${x.g.id}" ${x.g.id === guildId ? 'selected' : ''}>Só a guilda ${E(x.g.name)}</option>`).join('')}</select>
   <p class="text-[11px] text-mut">O OtaWeb não hospeda vídeos. Use só conteúdo que você tem direito de assistir e compartilhar.</p>
   <div class="grid grid-cols-2 gap-2"><button class="btn2" onclick="closeM()">Cancelar</button><button id="rn-go" class="btn" onclick="roomCreate()">Criar sala</button></div></div>`);
}
function rmMode(m) {
  RM.nm = m; ['timer', 'youtube'].forEach(k => { const b = document.getElementById('rn-m-' + k); if (b) b.classList.toggle('sel', k === m) });
  const y = document.getElementById('rn-yt'); if (y) y.classList.toggle('hidden', m !== 'youtube');
  const h = document.getElementById('rn-help'); if (h) h.textContent = trx(m === 'youtube' ? 'Todo mundo vê o mesmo vídeo do YouTube, controlado por você. Funciona com vídeos que permitem ser exibidos em outros sites.' : 'Cada pessoa assiste no seu streaming. A sala dá a contagem para todo mundo dar play junto, e vocês conversam ao vivo.');
}
async function roomCreate() {
  const title = (document.getElementById('rn-title').value || '').trim(), where = document.getElementById('rn-where').value || null, mode = RM.nm;
  if (title.length < 3) return T('Dê um título para a sala (mínimo 3 letras).');
  let yt = null; if (mode === 'youtube') { yt = ytId(document.getElementById('rn-yt').value); if (!yt) return T('Cole um link válido do YouTube.') }
  const btn = document.getElementById('rn-go'); btn.disabled = true;
  const { data, error } = await sb.rpc('room_create', { p_title: title, p_mode: mode, p_yt: yt, p_guild: where });
  btn.disabled = false; if (error) return T(rmMissing(error) ? 'Falta rodar a migração 21 no Supabase.' : error.message);
  closeM(); openRoom(data);
}

/* ---------- entrar na sala ---------- */
async function openRoom(id) {
  RM.entering = true; go('other'); RM.entering = false; roomLeave(true);
  window.lastProfile = null; window.reloadOther = () => {}; $('#q').value = '';
  $('#v-feed').classList.add('hidden'); const v = $('#v-other'); v.classList.remove('hidden');
  if (!RM.open) RM.vcls = v.className;
  v.className = 'max-w-xl mx-auto h-full flex flex-col'; v.innerHTML = '<div class="p-6 text-center text-sm text-mut">Entrando na sala...</div>';
  RM.open = true; RM.id = id; syncFs();
  await rmSync();
  const [{ data: r, error }, { data: ms }] = await Promise.all([
    sb.from('watch_rooms').select('*, hp:profiles!host(id,name,handle,avatar_url)').eq('id', id).maybeSingle(),
    sb.from('room_messages').select('*, au:profiles!author(id,name,handle,avatar_url)').eq('room_id', id).order('created_at', { ascending: false }).limit(60)]);
  if (!RM.open || RM.id !== id) return;
  if (error || !r) { roomLeave(); v.innerHTML = backBtn('feed') + `<p class="text-center text-sm text-mut py-10">${error && rmMissing(error) ? 'Falta rodar a migração 21 no Supabase.' : 'Sala não encontrada, encerrada ou sem acesso.'}</p>`; return }
  RM.room = r; RM.host = r.host === P.id; RM.joined = RM.host; RM.prof[r.host] = r.hp; RM.prof[P.id] = P;
  rmDraw(r, (ms || []).reverse());
  if (r.status === 'ended') rmEnded(); else { rmChannel(id); RM.timers.push(setInterval(rmTick, 250)); }
  if (r.mode === 'youtube') rmYtStart(r);
  rmTick();
}
function roomLeave(keep) {
  RM.timers.forEach(clearInterval); RM.timers = [];
  if (RM.ch) { try { sb.removeChannel(RM.ch) } catch (e) {} RM.ch = null }
  if (RM.player) { try { RM.player.destroy() } catch (e) {} RM.player = null }
  RM.ytReady = false; RM.joined = false; RM.room = null; RM.lastBtn = '';
  if (!keep && RM.open) { RM.open = false; const v = $('#v-other'); if (v && RM.vcls) v.className = RM.vcls; syncFs() }
}
function rmDraw(r, msgs) {
  const yt = r.mode === 'youtube', where = r.guild_id ? '<span>Guilda</span>' : '<span>Sala pública</span>';
  $('#v-other').innerHTML = `<div class="flex items-center gap-2 px-2 py-2 border-b border-line shrink-0"><button class="circ shrink-0" onclick="navBack('feed')" aria-label="Voltar">${ic('back', false, 20)}</button>
   <div class="min-w-0 flex-1"><div class="font-bold truncate">${E(r.title)}</div><div class="text-[11px] text-mut truncate"><span id="rm-count">1</span> <span>assistindo</span> · ${E((r.hp || {}).name || '')} · ${where}</div></div>
   <button class="circ shrink-0" onclick="rmMenu()" aria-label="Mais opções">${ic('more', false, 20)}</button></div>
   <div id="rm-stage" class="relative shrink-0 overflow-hidden ${yt ? 'bg-black' : 'bg-soft'}">${yt
    ? `<div class="relative w-full" style="aspect-ratio:16/9"><div id="rm-yt" class="absolute inset-0"></div>${RM.host ? '' : '<button id="rm-join" class="absolute inset-0 grid place-items-center bg-black/70 text-white font-semibold" onclick="rmJoin()"><span class="px-4 text-center">▶ <span>Toque para entrar na sessão</span></span></button>'}<div id="rm-fail" class="hidden absolute inset-0 grid place-items-center bg-black/85 text-white text-center p-4 text-sm"></div></div>
       <div class="flex items-center gap-2 px-3 py-2 bg-card text-xs">${RM.host ? '<span class="text-mut flex-1"><span>Você controla o vídeo para todos.</span></span>' : `<button class="btn2 !py-1 !px-3" onclick="rmMuteBtn()" id="rm-mute">🔊</button><button class="btn2 !py-1 !px-3" onclick="rmApply(true)"><span>Ressincronizar</span></button><span class="text-mut flex-1 text-right"><span>Controlado pelo anfitrião</span></span>`}</div>`
    : `<div class="text-center py-4 px-4"><div id="rm-big" class="text-5xl font-extrabold tabular-nums leading-tight">--</div><div id="rm-sub" class="text-xs text-mut mt-1"></div>${RM.host ? '<div id="rm-host" class="flex gap-2 justify-center mt-3 flex-wrap"></div>' : '<p class="text-[11px] text-mut mt-3"><span>Abra o episódio no seu streaming e dê play quando a contagem chegar a zero.</span></p>'}</div>`}
   </div>
   <div id="rm-chat" class="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-2">${msgs.map(rmMsgH).join('')}</div>
   <div class="shrink-0 border-t border-line p-2 space-y-2"><div class="flex justify-between px-1">${RM_EMO.map(e => `<button class="text-2xl" onclick="rmReact('${e}')" aria-label="${e}">${e}</button>`).join('')}</div>
    <div class="flex gap-2"><input id="rm-in" class="inp flex-1" maxlength="300" placeholder="Mensagem para a sala" autocomplete="off" enterkeyhint="send" onkeydown="if(event.key==='Enter')rmSend()"><button id="rm-send" class="btn" onclick="rmSend()">${ic('send', false, 18)}</button></div></div>`;
  const c = document.getElementById('rm-chat'); if (c) c.scrollTop = c.scrollHeight;
}

/* ---------- tempo real: estado da sala, chat, reações e quem está assistindo ---------- */
function rmChannel(id) {
  const ch = RM.ch = sb.channel('room-' + id, { config: { broadcast: { self: true }, presence: { key: P.id } } });
  ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'watch_rooms', filter: 'id=eq.' + id }, p => rmState(p.new));
  ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_messages', filter: 'room_id=eq.' + id }, p => rmAddMsg(p.new));
  ch.on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_messages' }, p => rmDelMsg(p.old && p.old.id));
  ch.on('broadcast', { event: 'react' }, p => rmFloat(p.payload && p.payload.e));
  ch.on('presence', { event: 'sync' }, () => { const n = Object.keys(ch.presenceState()).length, el = document.getElementById('rm-count'); if (el) el.textContent = Math.max(1, n) });
  ch.subscribe(async st => { if (st === 'SUBSCRIBED') { try { await ch.track({ id: P.id }) } catch (e) {} } });
}
function rmState(row) {
  if (!RM.room || !row) return; Object.assign(RM.room, row);
  if (row.status === 'ended') { rmEnded(); return }
  rmTick(); if (RM.room.mode === 'youtube') rmApply(true);
}
function rmEnded() {
  RM.timers.forEach(clearInterval); RM.timers = [];
  const inp = document.getElementById('rm-in'), b = document.getElementById('rm-send'); if (inp) { inp.disabled = true; inp.placeholder = trx('Sala encerrada') } if (b) b.disabled = true;
  const big = document.getElementById('rm-big'), sub = document.getElementById('rm-sub'); if (big) big.textContent = '🏁'; if (sub) sub.textContent = trx('Sala encerrada');
  const hh = document.getElementById('rm-host'); if (hh) hh.innerHTML = ''; if (RM.player) { try { RM.player.pauseVideo() } catch (e) {} }
  const c = document.getElementById('rm-chat'); if (c && !document.getElementById('rm-end')) c.insertAdjacentHTML('beforeend', '<div id="rm-end" class="text-center text-xs text-mut py-2"><span>Sala encerrada</span></div>');
}

/* ---------- chat ---------- */
const rmMsgH = m => { const a = m.au || RM.prof[m.author] || {};
  return `<div class="flex gap-2 items-start" id="rm-${m.id}">${av(a, 28)}<div class="min-w-0 flex-1 text-sm"><span class="font-semibold">${E(a.name || '...')}</span>${m.at_sec != null ? ` <span class="text-[10px] text-mut">${rmFmt(m.at_sec)}</span>` : ''}<div class="break-words">${E(m.body)}</div></div>${RM.host || m.author === P.id ? `<button class="text-mut text-xs px-1" onclick="rmDel('${m.id}')" aria-label="Apagar">✕</button>` : ''}</div>` };
async function rmAddMsg(m) {
  const c = document.getElementById('rm-chat'); if (!c || !m || document.getElementById('rm-' + m.id)) return;
  if (!m.au && !RM.prof[m.author]) { const { data } = await sb.from('profiles').select('id,name,handle,avatar_url').eq('id', m.author).maybeSingle(); if (data) RM.prof[m.author] = data }
  if (document.getElementById('rm-' + m.id)) return;
  const near = c.scrollHeight - c.scrollTop - c.clientHeight < 90;
  c.insertAdjacentHTML('beforeend', rmMsgH(m)); while (c.children.length > 150) c.removeChild(c.firstChild);
  if (near || m.author === P.id) c.scrollTop = c.scrollHeight;
}
function rmDelMsg(id) { const el = id && document.getElementById('rm-' + id); if (el) el.remove() }
async function rmDel(id) { const { error } = await sb.from('room_messages').delete().eq('id', id); if (error) return T(error.message); rmDelMsg(id) }
const rmCur = () => { const r = RM.room; if (!r) return null; if (r.mode === 'youtube' && RM.player && RM.ytReady && RM.player.getCurrentTime) { try { return RM.player.getCurrentTime() } catch (e) {} } const s = r.state || {}; return s.status && s.status !== 'idle' ? rmPos(s) : null };
async function rmSend() {
  const inp = document.getElementById('rm-in'); if (!inp || inp.disabled) return; const body = inp.value.trim(); if (!body) return;
  const cur = rmCur(), at = cur == null ? null : Math.max(0, Math.floor(cur)); inp.value = '';
  const { data, error } = await sb.from('room_messages').insert({ room_id: RM.id, author: P.id, body, at_sec: at }).select('*').single();
  if (error) { inp.value = body; return T(error.message) }
  rmAddMsg(data);
}
// reações: emojis que sobem na tela de todo mundo (não ficam gravados)
function rmReact(e) { const t = Date.now(); if (t - RM.lastRx < 400 || !RM.ch) return; RM.lastRx = t; RM.ch.send({ type: 'broadcast', event: 'react', payload: { e } }) }
function rmFloat(e) {
  const st = document.getElementById('rm-stage'); if (!st || RM_EMO.indexOf(e) < 0 || st.querySelectorAll('.rm-fl').length > 24) return;
  const s = document.createElement('span'); s.className = 'rm-fl absolute text-3xl pointer-events-none'; s.textContent = e; s.style.bottom = '8px'; s.style.left = (8 + Math.random() * 78) + '%'; st.appendChild(s);
  if (s.animate) { const a = s.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-110px)', opacity: 0 }], { duration: 1800 + Math.random() * 600, easing: 'ease-out' }); a.onfinish = () => s.remove() } else setTimeout(() => s.remove(), 1800);
}

/* ---------- relógio da sala (anfitrião) ---------- */
async function rmSet(status, pos) {
  if (!RM.host || !RM.room) return; const key = status + Math.round(pos), now = Date.now();
  if (key === RM.lastKey && now - RM.lastSend < 600) return; RM.lastKey = key; RM.lastSend = now;
  RM.room.state = { status, pos, at: rmNow() };
  const { error } = await sb.rpc('room_set_state', { p_room: RM.id, p_status: status, p_pos: Math.round(pos * 100) / 100 });
  if (error && !/Devagar/i.test(error.message)) T(error.message);
  rmTick();
}
function rmTimerBtn(a) {
  const s = RM.room.state || {};
  if (a === 'start') rmSet('running', -10);
  else if (a === 'pause') rmSet('paused', rmPos(s));
  else if (a === 'resume') rmSet('running', rmPos(s));
  else if (a === 'reset') rmSet('idle', 0);
}
function rmTick() {
  const r = RM.room; if (!r) return; const s = r.state || {}, p = rmPos(s);
  if (r.mode === 'timer') {
    let big, sub;
    if (s.status === 'running') { if (p < 0) { big = String(Math.ceil(-p)); sub = 'Prepare o play...' } else if (p < 2) { big = '▶ VAI!'; sub = '' } else { big = rmFmt(p); sub = 'Sessão rodando' } }
    else if (s.status === 'paused') { big = '⏸ ' + rmFmt(Math.max(0, p)); sub = 'Pausado' } else { big = '⏳'; sub = 'Aguardando o anfitrião' }
    const b = document.getElementById('rm-big'), u = document.getElementById('rm-sub'); if (b && b.textContent !== big) b.textContent = big; if (u) { const t = trx(sub); if (u.textContent !== t) u.textContent = t }
    const hh = document.getElementById('rm-host'), k = s.status || 'idle';
    if (hh && RM.lastBtn !== k) { RM.lastBtn = k; hh.innerHTML = `<button class="btn" onclick="rmTimerBtn('start')">${k === 'idle' ? 'Contagem de 10s' : 'Nova contagem'}</button>` + (k === 'running' ? '<button class="btn2" onclick="rmTimerBtn(\'pause\')">Pausar</button>' : k === 'paused' ? '<button class="btn2" onclick="rmTimerBtn(\'resume\')">Continuar</button>' : '') + (k !== 'idle' ? '<button class="btn2" onclick="rmTimerBtn(\'reset\')">Zerar</button>' : '') }
  } else if (RM.player && RM.ytReady) {
    if (RM.host) rmHostWatch(); else if (RM.joined) rmDriftCheck();
  }
}

/* ---------- YouTube ---------- */
function rmYtApi() {
  return new Promise(res => {
    if (window.YT && YT.Player) return res();
    const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res() };
    if (!document.getElementById('yt-api')) { const s = document.createElement('script'); s.id = 'yt-api'; s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => res(); document.head.appendChild(s) }
    setTimeout(res, 15000);
  });
}
async function rmYtStart(r) {
  await rmYtApi(); if (!RM.open || RM.id !== r.id || !document.getElementById('rm-yt')) return;
  if (!(window.YT && YT.Player)) return rmYtFail();
  RM.player = new YT.Player('rm-yt', { videoId: r.yt_id, host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%',
    playerVars: { controls: RM.host ? 1 : 0, disablekb: RM.host ? 0 : 1, playsinline: 1, rel: 0, modestbranding: 1, fs: 0, origin: location.origin, widget_referrer: location.href },
    events: { onReady: () => { RM.ytReady = true; if (RM.host) { const s = RM.room.state || {}; if (s.status && s.status !== 'idle') RM.player.seekTo(Math.max(0, rmPos(s)), true) } else rmApply(true) }, onStateChange: rmYtState, onError: rmYtFail } });
  RM.timers.push(setInterval(() => { if (RM.ytReady && !RM.host && RM.joined) rmApply() }, 4000));
}
function rmYtFail() {
  const f = document.getElementById('rm-fail'); if (!f || !RM.room) return;
  f.classList.remove('hidden'); f.innerHTML = `<div class="space-y-3"><div><span>Este vídeo não pôde ser exibido aqui (o dono pode ter bloqueado em outros sites).</span></div><a class="btn inline-block" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/watch?v=${E(RM.room.yt_id)}"><span>Abrir no YouTube</span></a></div>`;
}
function rmJoin() { RM.joined = true; const j = document.getElementById('rm-join'); if (j) j.remove(); try { RM.player.unMute(); RM.player.setVolume(100) } catch (e) {} rmApply(true) }
function rmMuteBtn() { if (!RM.player) return; try { const m = RM.player.isMuted(); m ? RM.player.unMute() : RM.player.mute(); const b = document.getElementById('rm-mute'); if (b) b.textContent = m ? '🔊' : '🔇' } catch (e) {} }
// espectador: acompanha o relógio do anfitrião
function rmApply(force) {
  const p = RM.player, s = RM.room && RM.room.state; if (!p || !RM.ytReady || !s || RM.host || !RM.joined) return;
  try {
    const exp = rmPos(s), cur = p.getCurrentTime(), st = p.getPlayerState();
    if (s.status === 'running') { if (force || Math.abs(cur - exp) > 2) p.seekTo(Math.max(0, exp), true); if (st !== 1) p.playVideo() }
    else if (s.status === 'paused') { if (st === 1) p.pauseVideo(); if (Math.abs(cur - exp) > 0.7) p.seekTo(Math.max(0, exp), true) }
    else { if (st === 1) p.pauseVideo(); if (cur > 1) p.seekTo(0, true) }
  } catch (e) {}
}
function rmDriftCheck() { if (RM.room && RM.room.state && RM.room.state.status === 'running') rmApply() }
// anfitrião: o que acontece no player vira o estado da sala
function rmYtState(e) {
  if (!RM.host || !RM.player) return; let t = 0; try { t = RM.player.getCurrentTime() } catch (x) {}
  if (e.data === 1) rmSet('running', t); else if (e.data === 2) rmSet('paused', t); else if (e.data === 0) rmSet('paused', t);
}
function rmHostWatch() {                                                    // detecta pulos na barra e manda um sinal de vida a cada 10s
  let cur = 0, st = -1; try { cur = RM.player.getCurrentTime(); st = RM.player.getPlayerState() } catch (e) { return }
  const now = Date.now(), exp = RM.lastPos + (st === 1 ? (now - RM.lastT) / 1000 : 0);
  if (RM.lastT && Math.abs(cur - exp) > 1.8 && (st === 1 || st === 2)) rmSet(st === 1 ? 'running' : 'paused', cur);
  else if (st === 1 && now - RM.lastSend > 10000) rmSet('running', cur);
  RM.lastPos = cur; RM.lastT = now;
}

/* ---------- menu da sala ---------- */
const rmLink = () => (window.SITE_BASE || location.href.split('#')[0]) + '#room-' + RM.id;
function rmMenu() {
  const r = RM.room; if (!r) return; const it = [[ic('link') + ' Copiar link da sala', () => copy(rmLink())]];
  if (r.mode === 'youtube') it.push(['▶ Abrir no YouTube', () => window.open('https://www.youtube.com/watch?v=' + r.yt_id, '_blank', 'noopener')]);
  if (!RM.host) it.push([ic('flag') + ' Denunciar sala', rmReport]);
  if (RM.host && r.status === 'live') it.push([ic('trash') + ' Encerrar sala', () => confirmBox('Encerrar a sala?', 'Todo mundo sai da sessão. O chat fica guardado só até a sala ser apagada.', 'Encerrar', rmEndRoom)]);
  menu(r.title, it);
}
async function rmEndRoom() { const { error } = await sb.rpc('room_end', { p_room: RM.id }); if (error) return T(error.message); T('Sala encerrada.') }
async function rmReport() {
  const r = RM.room; const { error } = await sb.rpc('support_create', { p_category: 'other', p_subject: 'Denúncia de sala', p_message: 'Sala: ' + r.title + ' (id ' + r.id + ')' });
  T(error ? error.message : 'Denúncia enviada para a equipe. Obrigado!');
}
document.addEventListener('visibilitychange', () => { if (RM.open && !document.hidden && RM.room) { rmSync(); rmApply(true) } });
