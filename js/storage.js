/* Versão do acervo embutido. Sempre que você trocar o js/data.js,
   mude este valor (qualquer texto novo serve — a data é prática).
   No próximo acesso, cada navegador detecta a versão nova e
   substitui automaticamente o acervo salvo pelo seed atualizado. */
const SEED_VERSION='2026-07-08';

const STORAGE_KEYS={works:'mits.v2.works',artists:'mits.v2.artists',initialized:'mits.v2.initialized'};

/* Endpoint da Cloudflare Pages Function em functions/collection.js,
   que guarda o acervo compartilhado numa KV namespace. Ver README
   para o passo a passo de configuração (é um binding no painel da
   Cloudflare — não precisa mexer em código). Sem essa configuração
   as chamadas abaixo falham em silêncio e o app segue funcionando
   só com o localStorage, como na versão anterior. */
const SYNC_ENDPOINT='/collection';

function loadLocalStore(){
  if(localStorage.getItem(STORAGE_KEYS.initialized)!==SEED_VERSION) restoreSeedStore();
  const works=JSON.parse(localStorage.getItem(STORAGE_KEYS.works)||'[]');
  const artists=JSON.parse(localStorage.getItem(STORAGE_KEYS.artists)||'{}');
  return {works,artists};
}
function saveStore(){
  localStorage.setItem(STORAGE_KEYS.works,JSON.stringify(state.works));
  localStorage.setItem(STORAGE_KEYS.artists,JSON.stringify(state.artists));
  localStorage.setItem(STORAGE_KEYS.initialized,SEED_VERSION);
  syncPush();
}
function restoreSeedStore(){
  const works=parseCSV(window.MITS_SEED_WORKS_CSV||'').map((row,index)=>normalizeWork(row,index));
  const artists={};
  parseCSV(window.MITS_SEED_ARTISTS_CSV||'').map(normalizeArtist).forEach(artist=>{if(artist.artist_name)artists[normalizeKey(artist.artist_name)]=artist});
  localStorage.setItem(STORAGE_KEYS.works,JSON.stringify(works));
  localStorage.setItem(STORAGE_KEYS.artists,JSON.stringify(artists));
  localStorage.setItem(STORAGE_KEYS.initialized,SEED_VERSION);
}
function mergeWorks(newWorks,mode){
  if(mode==='replace'){
    state.works=newWorks;
    state.selectedIds.clear();
    saveStore();
    return;
  }
  const byId=new Map(state.works.map(w=>[w.id,w]));
  newWorks.forEach(work=>byId.set(work.id,work));
  state.works=[...byId.values()];
  saveStore();
}
function mergeArtists(newArtistsList,mode){
  if(mode==='replace') state.artists={};
  newArtistsList.forEach(artist=>{if(artist.artist_name)state.artists[normalizeKey(artist.artist_name)]=artist});
  saveStore();
}
function deleteWork(id){
  const work=state.works.find(w=>w.id===id);
  if(!work)return;
  if(!confirm(`Excluir esta obra do acervo?\n\n${work.name}\n${work.artist_name}\n\nIsso remove a obra para todos os dispositivos.`))return;
  state.works=state.works.filter(w=>w.id!==id);
  state.selectedIds.delete(id);
  saveStore();
  renderArtistFilter();renderWorkList();updateControls();updateStatus();
  if(!els.print.disabled)generateCatalog();
}

/* ============================================================
   SINCRONIZAÇÃO ENTRE DISPOSITIVOS

   O acervo continua salvo no localStorage de cada navegador
   (abre instantâneo, funciona offline). Além disso, toda vez que
   algo muda (import de CSV, exclusão de obra, restaurar acervo
   inicial) o app envia o acervo inteiro pra functions/collection.js,
   que guarda um único documento na Cloudflare KV.

   Ao carregar a página, o app busca esse documento — se existir,
   ele vira a fonte da verdade pra esta sessão. É por isso que
   recarregar a página já basta pra ver o que foi importado em
   outro aparelho, sem precisar importar o CSV de novo.

   Se dois dispositivos importarem ao mesmo tempo, o último salvar
   é quem fica valendo (sem mesclagem automática) — na prática,
   raro de acontecer num acervo de galeria.
   ============================================================ */

async function syncPull(){
  setSyncState('loading');
  try{
    const res=await fetch(SYNC_ENDPOINT,{cache:'no-store'});
    if(!res.ok) throw new Error('HTTP '+res.status);
    const remote=await res.json();
    if(remote&&remote.error) throw new Error(remote.error);
    if(remote&&remote.exists){
      state.works=Array.isArray(remote.works)?remote.works:[];
      state.artists=(remote.artists&&typeof remote.artists==='object')?remote.artists:{};
      state.selectedIds=new Set([...state.selectedIds].filter(id=>state.works.some(w=>w.id===id)));
      localStorage.setItem(STORAGE_KEYS.works,JSON.stringify(state.works));
      localStorage.setItem(STORAGE_KEYS.artists,JSON.stringify(state.artists));
      localStorage.setItem(STORAGE_KEYS.initialized,SEED_VERSION);
      renderArtistFilter();renderWorkList();updateControls();updateStatus();
      if(!els.print.disabled) generateCatalog();
      setSyncState('synced',remote.updatedAt);
    }else{
      setSyncState('local-only');
    }
  }catch(error){
    console.warn('Não foi possível buscar o acervo compartilhado — usando os dados deste aparelho.',error);
    setSyncState('error');
  }
}

let syncPushTimer=null;
function syncPush(){
  setSyncState('saving');
  clearTimeout(syncPushTimer);
  syncPushTimer=setTimeout(doSyncPush,350);
}
async function doSyncPush(){
  try{
    const res=await fetch(SYNC_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({works:state.works,artists:state.artists})});
    if(!res.ok) throw new Error('HTTP '+res.status);
    const data=await res.json();
    if(!data.ok) throw new Error(data.error||'Falha ao sincronizar');
    setSyncState('synced',data.updatedAt);
  }catch(error){
    console.warn('Não foi possível enviar as alterações pros outros dispositivos. Elas continuam salvas neste aparelho.',error);
    setSyncState('error');
  }
}
