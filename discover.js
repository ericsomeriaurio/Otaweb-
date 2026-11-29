/* OtaWeb · Descobrir: pessoas para seguir, guildas em destaque e posts em alta */
const DS = { pe: null, t: 0, fc: null };
const DS_WHY = { mutual: 'Seguido por quem você segue', guild: 'Está em guildas com você', team: 'Equipe OtaWeb', active: 'Publicou esta semana', new: 'Novo por aqui' };
const dsWhy = p => DS_WHY[p.reason] || DS_WHY.new;
const dsMissing = e => !!e && /suggest_|trending_|does not exist|schema cache/i.test(e.message || '');
const dsHidden = () => { try { return Date.now() - (+localStorage.getItem('ow-ds-hide') || 0) < 3 * 864e5 } catch (e) { return false } };

// pessoas sugeridas (guarda por 1 minuto para não repetir a consulta a cada atualização do feed)
async function dsPeople(n, force) {
  if (!force && DS.pe && Date.now() - DS.t < 60000) return DS.pe.slice(0, n);
  const { data, error } = await sb.rpc('suggest_people', { p_limit: Math.max(n, 20) });
  if (error) { DS.err = error; return [] } DS.err = null;
  DS.pe = data || []; DS.t = Date.now(); return DS.pe.slice(0, n);
}
async function dsFollowing() {
  if (DS.fc !== null) return DS.fc;
  const { count } = await sb.from('follows').select('*', { count: 'exact', head: true }).eq('follower', P.id); return DS.fc = count || 0;
}

/* ---------- peças ---------- */
const dsBtn = p => `<button class="${p.f ? 'btn2' : 'btn'} !py-1.5 !text-xs w-full" data-on="${p.f ? 1 : 0}" onclick="event.stopPropagation();dsFollow('${p.id}',this)">${p.f ? 'Seguindo' : 'Seguir'}</button>`;
const dsCardH = p => `<div class="shrink-0 w-36 card p-3 text-center cursor-pointer" onclick="showProfile('${p.id}')">${av(p, 56)}<div class="text-sm font-semibold truncate mt-2">${E(p.name)}</div><div class="text-[11px] text-mut truncate">@${E(p.handle)}</div><div class="text-[11px] text-brand my-1 h-8 leading-4 line-clamp-2"><span>${dsWhy(p)}</span></div>${dsBtn(p)}</div>`;
const dsRowH = p => `<div class="card p-3 flex items-center gap-3 cursor-pointer" onclick="showProfile('${p.id}')">${av(p, 48)}<div class="min-w-0 flex-1"><div class="flex items-center gap-1.5"><span class="text-sm font-semibold truncate">${E(p.name)}</span>${p.is_admin ? '<span class="text-[10px] font-semibold rounded-full bg-brand text-white px-1.5 py-0.5">Equipe</span>' : ''}</div><div class="text-[11px] text-mut truncate">@${E(p.handle)}</div><div class="text-[11px] text-brand"><span>${dsWhy(p)}</span></div>${p.bio ? `<div class="text-xs text-mut truncate">${E(p.bio)}</div>` : ''}</div><div class="w-24 shrink-0">${dsBtn(p)}</div></div>`;

// seguir / deixar de seguir sem sair da tela
async function dsFollow(id, btn) {
  btn.disabled = true; const on = btn.dataset.on === '1';
  const r = on ? await sb.from('follows').delete().match({ follower: P.id, followee: id }) : await sb.from('follows').insert({ follower: P.id, followee: id });
  btn.disabled = false; if (r.error) return T(r.error.message);
  const p = (DS.pe || []).find(x => x.id === id); if (p) p.f = !on; if (DS.fc !== null) DS.fc += on ? -1 : 1;
  btn.dataset.on = on ? '0' : '1'; btn.textContent = trx(on ? 'Seguir' : 'Seguindo'); btn.classList.toggle('btn', on); btn.classList.toggle('btn2', !on);
}

/* ---------- cartão no feed (para quem segue pouca gente) ---------- */
async function dsFeedCard() {
  const ps = document.getElementById('posts'); if (!ps) return;
  let el = document.getElementById('ds-feed'); if (!el) { el = document.createElement('div'); el.id = 'ds-feed'; ps.parentNode.insertBefore(el, ps) }
  if (dsHidden() || (await dsFollowing()) >= 10) { el.innerHTML = ''; el.dataset.k = ''; return }
  const list = await dsPeople(8); if (!list.length) { el.innerHTML = ''; el.dataset.k = ''; return }
  const k = list.map(p => p.id + (p.f ? 1 : 0)).join(); if (el.dataset.k === k) return;     // nada mudou: não redesenha (mantém a rolagem)
  el.dataset.k = k;
  el.innerHTML = `<div class="card p-3"><div class="flex items-center justify-between mb-2"><div class="font-bold text-sm">Pessoas para seguir</div><div class="flex items-center gap-3"><button class="text-xs font-semibold text-brand" onclick="openDiscover()">Ver mais</button><button class="text-mut text-sm" onclick="dsHide()" aria-label="Fechar">✕</button></div></div>
   <div class="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1">${list.map(dsCardH).join('')}</div></div>`;
}
function dsHide() { try { localStorage.setItem('ow-ds-hide', Date.now()) } catch (e) {} const el = document.getElementById('ds-feed'); if (el) { el.innerHTML = ''; el.dataset.k = '' } }

/* ---------- página Descobrir ---------- */
async function openDiscover() {
  go('other'); window.lastProfile = null; window.reloadOther = () => openDiscover(true); $('#q').value = '';
  $('#v-feed').classList.add('hidden'); $('#v-other').classList.remove('hidden');
  $('#v-other').innerHTML = backBtn('feed') + '<div class="sk h-24"></div><div class="sk h-40"></div>';
  const [people, gu, tr] = await Promise.all([dsPeople(20, true), sb.rpc('suggest_guilds', { p_limit: 8 }), sb.rpc('trending_posts', { p_limit: 8 })]);
  if (dsMissing(DS.err) || dsMissing(gu.error) || dsMissing(tr.error)) { $('#v-other').innerHTML = backBtn('feed') + '<p class="text-center text-sm text-mut py-10">Falta rodar a migração 19 no Supabase.</p>'; return }
  const guilds = (gu.data || []), ids = (tr.data || []); let trend = [];
  if (ids.length) { const { data } = await sb.from('posts').select(SEL).in('id', ids); trend = (await prep(data || [])).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) }
  posts = trend;
  let h = backBtn('feed') + '<h2 class="text-lg font-bold">Descobrir</h2>';
  if (people.length) h += `<section class="space-y-2 mt-3"><h3 class="text-sm font-bold text-brand">Pessoas para seguir</h3><div id="ds-list" class="space-y-2">${people.slice(0, 6).map(dsRowH).join('')}</div>${people.length > 6 ? '<button id="ds-more" class="btn2 w-full" onclick="dsMore()">Ver mais pessoas</button>' : ''}</section>`;
  if (guilds.length) h += `<section class="space-y-2 mt-5"><h3 class="text-sm font-bold text-brand">Guildas em destaque</h3>${guilds.map(g => (typeof guildCard === 'function' ? guildCard(g) : '') + (g.friends ? `<div class="text-[11px] text-brand px-1 -mt-1 mb-1">${g.friends} <span>pessoas que você segue estão aqui</span></div>` : '')).join('')}</section>`;
  if (trend.length) h += `<section class="space-y-3 mt-5"><h3 class="text-sm font-bold text-brand">Em alta esta semana</h3>${safe(trend)}</section>`;
  if (!people.length && !guilds.length && !trend.length) h += '<p class="text-center text-sm text-mut py-10">Ainda não há sugestões. Volte quando a rede crescer.</p>';
  $('#v-other').innerHTML = h;
}
function dsMore() { const l = document.getElementById('ds-list'); if (!l) return; l.innerHTML = (DS.pe || []).slice(0, 20).map(dsRowH).join(''); const b = document.getElementById('ds-more'); if (b) b.remove() }
