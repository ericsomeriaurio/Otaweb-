/* OtaWeb · Descobrir: pessoas para seguir, guildas em destaque e posts em alta
   aparece no topo do feed (para quem segue pouca gente), entre os posts ao rolar e na página Descobrir */
const DS = { pe: null, t: 0, fc: null, gu: null, gt: 0, topHidden: false, topIds: [], closed: {}, slotEls: {}, sl: {}, repainted: false };
const DS_WHY = { mutual: 'Seguido por quem você segue', guild: 'Está em guildas com você', team: 'Equipe OtaWeb', active: 'Publicou esta semana', new: 'Novo por aqui' };
const DS_FIRST = 5, DS_EVERY = 8, DS_MAX_SLOTS = 4;    // 1ª sugestão depois do 5º post, depois a cada 8 posts (no máximo 4 blocos)
const dsMissing = e => !!e && /suggest_|trending_|does not exist|schema cache/i.test(e.message || '');
const dsNo = () => { try { return JSON.parse(localStorage.getItem('ow-ds-no') || '[]') } catch (e) { return [] } };

// o motivo escrito, já com o nome de quem você segue / da guilda (cada pedaço fixo é traduzível)
function dsWhy(p) {
  if (p.reason === 'mutual') { const n = p.mutual_names || []; if (n.length) return '<span>Seguido por</span> ' + E(n[0]) + (p.mutual > 1 ? ' <span>e mais</span> ' + (p.mutual - 1) : '') }
  if (p.reason === 'guild' && p.guild_name) return '<span>Na guilda</span> ' + E(p.guild_name) + (p.guilds > 1 ? ' <span>e mais</span> ' + (p.guilds - 1) : '');
  return '<span>' + (DS_WHY[p.reason] || DS_WHY.new) + '</span>';
}

/* ---------- dados (guardados por 1 minuto para não repetir consultas a cada atualização do feed) ---------- */
async function dsPeople(n, force) {
  if (!force && DS.pe && Date.now() - DS.t < 60000) return dsPool().slice(0, n);
  const { data, error } = await sb.rpc('suggest_people', { p_limit: Math.max(n, 30) });
  if (error) { DS.err = error; return [] } DS.err = null;
  const old = DS.pe || []; DS.pe = (data || []).map(p => { const o = old.find(x => x.id === p.id); return o && o.f ? { ...p, f: true } : p }); DS.t = Date.now();
  return dsPool().slice(0, n);
}
const dsPool = () => { const no = dsNo(); return (DS.pe || []).filter(p => no.indexOf(p.id) < 0) };
async function dsGuilds(force) {
  if (!force && DS.gu && Date.now() - DS.gt < 300000) return DS.gu;
  const { data, error } = await sb.rpc('suggest_guilds', { p_limit: 8 }); if (error) return DS.gu || [];
  DS.gu = data || []; DS.gt = Date.now(); return DS.gu;
}
async function dsFollowing() {
  if (DS.fc !== null) return DS.fc;
  const { count } = await sb.from('follows').select('*', { count: 'exact', head: true }).eq('follower', P.id); return DS.fc = count || 0;
}

/* ---------- peças ---------- */
const dsBtn = p => `<button class="${p.f ? 'btn2' : 'btn'} !py-1.5 !text-xs w-full" data-on="${p.f ? 1 : 0}" onclick="event.stopPropagation();dsFollow('${p.id}',this)">${p.f ? 'Seguindo' : 'Seguir'}</button>`;
const dsCardH = p => `<div class="relative shrink-0 w-36 card p-3 text-center cursor-pointer" data-ds="${p.id}" onclick="showProfile('${p.id}')"><button class="absolute top-1 right-1 w-7 h-7 text-mut text-xs" onclick="event.stopPropagation();dsDismiss('${p.id}')" aria-label="Dispensar">✕</button>${av(p, 56)}<div class="text-sm font-semibold truncate mt-2">${E(p.name)}</div><div class="text-[11px] text-mut truncate">@${E(p.handle)}</div><div class="text-[11px] text-brand my-1 h-8 leading-4 line-clamp-2">${dsWhy(p)}</div>${dsBtn(p)}</div>`;
const dsRowH = p => `<div class="card p-3 flex items-center gap-3 cursor-pointer" data-ds="${p.id}" onclick="showProfile('${p.id}')">${av(p, 48)}<div class="min-w-0 flex-1"><div class="flex items-center gap-1.5"><span class="text-sm font-semibold truncate">${E(p.name)}</span>${p.is_admin ? '<span class="text-[10px] font-semibold rounded-full bg-brand text-white px-1.5 py-0.5">Equipe</span>' : ''}</div><div class="text-[11px] text-mut truncate">@${E(p.handle)}</div><div class="text-[11px] text-brand">${dsWhy(p)}</div>${p.bio ? `<div class="text-xs text-mut truncate">${E(p.bio)}</div>` : ''}</div><div class="w-24 shrink-0">${dsBtn(p)}</div></div>`;
const dsGuildCardH = g => `<div class="shrink-0 w-40 card p-3 text-center cursor-pointer" onclick="openGuild('${g.id}')">${g.emblem_url ? `<img src="${E(g.emblem_url)}" class="w-14 h-14 rounded-2xl object-cover mx-auto" loading="lazy">` : `<div class="w-14 h-14 rounded-2xl bg-brand text-white grid place-items-center font-bold text-xl mx-auto">${E((g.name || '?')[0])}</div>`}<div class="text-sm font-semibold truncate mt-2">${E(g.name)}</div><div class="text-[11px] text-mut truncate">${g.members || 0} <span>membros</span></div><div class="text-[11px] text-brand my-1 h-8 leading-4 line-clamp-2">${g.friends ? `${g.friends} <span>pessoas que você segue estão aqui</span>` : g.posts7 ? `${g.posts7} <span>posts esta semana</span>` : '<span>Guilda nova</span>'}</div><button class="btn2 !py-1.5 !text-xs w-full">Ver guilda</button></div>`;

// seguir / deixar de seguir sem sair da tela
async function dsFollow(id, btn) {
  btn.disabled = true; const on = btn.dataset.on === '1';
  const r = on ? await sb.from('follows').delete().match({ follower: P.id, followee: id }) : await sb.from('follows').insert({ follower: P.id, followee: id });
  btn.disabled = false; if (r.error) return T(r.error.message);
  const p = (DS.pe || []).find(x => x.id === id); if (p) p.f = !on; if (DS.fc !== null) DS.fc += on ? -1 : 1;
  btn.dataset.on = on ? '0' : '1'; btn.textContent = trx(on ? 'Seguir' : 'Seguindo'); btn.classList.toggle('btn', on); btn.classList.toggle('btn2', !on);
}
// "✕" em uma pessoa: ela não volta a ser sugerida neste aparelho
function dsDismiss(id) {
  const no = dsNo(); if (no.indexOf(id) < 0) { no.push(id); try { localStorage.setItem('ow-ds-no', JSON.stringify(no.slice(-200))) } catch (e) {} }
  document.querySelectorAll('[data-ds="' + id + '"]').forEach(el => el.remove());
}

/* ---------- topo do feed (para quem segue menos de 10 pessoas) ---------- */
async function dsFeedCard() {
  const ps = document.getElementById('posts'); if (!ps) return;
  let el = document.getElementById('ds-feed'); if (!el) { el = document.createElement('div'); el.id = 'ds-feed'; ps.parentNode.insertBefore(el, ps) }
  const off = () => { el.innerHTML = ''; el.dataset.k = ''; DS.topIds = [] };
  const list = await dsPeople(8); await dsGuilds();
  if (DS.topHidden || (await dsFollowing()) >= 10 || !list.length) off(); else {
    DS.topIds = list.map(p => p.id); const k = list.map(p => p.id + (p.f ? 1 : 0)).join();
    if (el.dataset.k !== k) {                                                   // só redesenha se algo mudou (mantém a rolagem do carrossel)
      el.dataset.k = k;
      el.innerHTML = `<div class="card p-3"><div class="flex items-center justify-between mb-2"><div class="font-bold text-sm">Pessoas para seguir</div><div class="flex items-center gap-3"><button class="text-xs font-semibold text-brand" onclick="openDiscover()">Ver mais</button><button class="text-mut text-sm" onclick="dsHide()" aria-label="Fechar">✕</button></div></div>
       <div class="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1">${list.map(dsCardH).join('')}</div></div>`;
    }
  }
  if (!DS.repainted && dsSlotCount() > 0 && posts.length > 0) { DS.repainted = true; paint(ps, posts) }   // coloca as sugestões entre os posts uma única vez
}
function dsHide() { DS.topHidden = true; const el = document.getElementById('ds-feed'); if (el) { el.innerHTML = ''; el.dataset.k = '' } }   // só até recarregar o app

/* ---------- sugestões entre os posts ---------- */
// blocos alternados: pessoas, guildas, pessoas, guildas... Cada bloco mostra gente/guildas diferentes (sem repetir o topo nem os outros blocos).
// A lista de cada bloco fica fixa enquanto o app está aberto: quem você seguir ali continua aparecendo como "Seguindo".
function dsBatch(k) {
  let b = DS.sl[k];
  if (!b) {
    if (k % 2 === 0) {
      const used = DS.topIds.slice(); Object.keys(DS.sl).forEach(x => { if (DS.sl[x].kind === 'p') used.push(...DS.sl[x].ids) });
      const ids = dsPool().filter(p => !p.f && used.indexOf(p.id) < 0).slice(0, 4).map(p => p.id); if (ids.length < 2) return null; b = DS.sl[k] = { kind: 'p', ids };
    } else {
      const used = []; Object.keys(DS.sl).forEach(x => { if (DS.sl[x].kind === 'g') used.push(...DS.sl[x].ids) });
      const ids = (DS.gu || []).filter(g => used.indexOf(g.id) < 0).slice(0, 3).map(g => g.id); if (!ids.length) return null; b = DS.sl[k] = { kind: 'g', ids };
    }
  }
  const no = dsNo(), src = b.kind === 'p' ? (DS.pe || []) : (DS.gu || []);
  const list = b.ids.map(id => src.find(x => x.id === id)).filter(x => x && no.indexOf(x.id) < 0);
  return list.length ? { kind: b.kind, list } : null;
}
const dsSlotCount = () => { let n = 0; for (let k = 0; k < DS_MAX_SLOTS; k++) if (dsBatch(k)) n++; return n };
function dsSlot(k) {
  if (DS.closed[k]) return null; const b = dsBatch(k); if (!b) return null;
  const key = b.kind + b.list.map(x => x.id + (x.f ? 1 : 0)).join(); let el = DS.slotEls[k];
  if (!el) { el = DS.slotEls[k] = document.createElement('div'); el.className = 'ds-slot' }
  if (el.dataset.k !== key) {
    el.dataset.k = key;
    el.innerHTML = `<div class="card p-3"><div class="flex items-center justify-between mb-2"><div class="font-bold text-sm">${b.kind === 'p' ? 'Pessoas que você talvez conheça' : 'Guildas para você'}</div><div class="flex items-center gap-3"><button class="text-xs font-semibold text-brand" onclick="openDiscover()">Ver mais</button><button class="text-mut text-sm" onclick="dsClose(${k})" aria-label="Fechar">✕</button></div></div>
     <div class="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1">${b.list.map(b.kind === 'p' ? dsCardH : dsGuildCardH).join('')}</div></div>`;
  }
  return el;
}
function dsClose(k) { DS.closed[k] = true; const el = DS.slotEls[k]; if (el) el.remove() }
// chamado pelo feed: devolve a lista de posts com os blocos de sugestão encaixados.
// Feed normal: depois do 5º post e a cada 8. Feed curto (menos de 6 posts): depois do 2º post; se tiver só 1 ou 2, no fim da lista.
function dsInject(out) {
  if (!DS.pe) return out;
  const n = out.length, first = n >= 6 ? DS_FIRST : 2, res = []; let next = 0, used = 0;
  const take = () => { while (next < DS_MAX_SLOTS * 2) { const s = dsSlot(next++); if (s) return s } return null };      // pula os blocos sem conteúdo ou fechados
  out.forEach((x, i) => { res.push(x); const c = i + 1; if (c >= first && (c - first) % DS_EVERY === 0 && c < n && used < DS_MAX_SLOTS) { const s = take(); if (s) { res.push(s); used++ } } });
  if (used === 0 && n > 0) { const s = take(); if (s) res.push(s) }
  return res;
}

/* ---------- página Descobrir ---------- */
// monta o conteúdo do Descobrir (pessoas, guildas, posts em alta); usado na página Descobrir e na tela de busca vazia
async function dsPageHtml() {
  const [people, gu, tr] = await Promise.all([dsPeople(20, true), sb.rpc('suggest_guilds', { p_limit: 8 }), sb.rpc('trending_posts', { p_limit: 8 })]);
  if (dsMissing(DS.err) || dsMissing(gu.error) || dsMissing(tr.error)) return { missing: true, html: '<p class="text-center text-sm text-mut py-10">Falta rodar a migração 19 no Supabase.</p>' };
  const guilds = (gu.data || []), ids = (tr.data || []); let trend = [];
  if (ids.length) { const { data } = await sb.from('posts').select(SEL).in('id', ids); trend = (await prep(data || [])).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) }
  posts = trend;
  let h = '';
  const rr = typeof rmCardH === 'function' ? await sb.rpc('rooms_list') : null; if (rr && !rr.error && (rr.data || []).length) h += `<section class="space-y-2 mt-3"><h3 class="text-sm font-bold text-brand">Ao vivo agora</h3>${rr.data.slice(0, 4).map(rmCardH).join('')}<button class="btn2 w-full" onclick="openRooms()">Ver todas as salas</button></section>`;
  if (people.length) h += `<section class="space-y-2 mt-3"><h3 class="text-sm font-bold text-brand">Pessoas para seguir</h3><div id="ds-list" class="space-y-2">${people.slice(0, 6).map(dsRowH).join('')}</div>${people.length > 6 ? '<button id="ds-more" class="btn2 w-full" onclick="dsMore()">Ver mais pessoas</button>' : ''}</section>`;
  if (guilds.length) h += `<section class="space-y-2 mt-5"><h3 class="text-sm font-bold text-brand">Guildas em destaque</h3>${guilds.map(g => (typeof guildCard === 'function' ? guildCard(g) : '') + (g.friends ? `<div class="text-[11px] text-brand px-1 -mt-1 mb-1">${g.friends} <span>pessoas que você segue estão aqui</span></div>` : '')).join('')}</section>`;
  if (trend.length) h += `<section class="space-y-3 mt-5"><h3 class="text-sm font-bold text-brand">Em alta esta semana</h3>${safe(trend)}</section>`;
  if (!h) h = '<p class="text-center text-sm text-mut py-10">Ainda não há sugestões. Volte quando a rede crescer.</p>';
  return { missing: false, html: h };
}
async function openDiscover() {
  go('other'); window.lastProfile = null; window.reloadOther = () => openDiscover(true); $('#q').value = '';
  $('#v-feed').classList.add('hidden'); $('#v-other').classList.remove('hidden');
  $('#v-other').innerHTML = backBtn('feed') + '<div class="sk h-24"></div><div class="sk h-40"></div>';
  const r = await dsPageHtml();
  $('#v-other').innerHTML = backBtn('feed') + (r.missing ? '' : '<h2 class="text-lg font-bold">Descobrir</h2>') + r.html;
}
// tela de busca ainda sem texto: mostra o Descobrir embaixo do campo
async function dsSearchHome(sr) {
  sr.innerHTML = '<div class="sk h-24"></div><div class="sk h-40"></div>';
  const r = await dsPageHtml();
  if (document.getElementById('sr') !== sr || (($('#qs') || {}).value || '').trim()) return;          // a pessoa já digitou ou saiu da tela
  sr.innerHTML = r.html;
}
function dsMore() { const l = document.getElementById('ds-list'); if (!l) return; l.innerHTML = dsPool().slice(0, 20).map(dsRowH).join(''); const b = document.getElementById('ds-more'); if (b) b.remove() }
