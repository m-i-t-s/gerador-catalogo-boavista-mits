const state={
  works:[],
  artists:{},
  selectedIds:new Set()
};

const els={
  worksCsvFile:document.getElementById('worksCsvFile'),
  artistsCsvFile:document.getElementById('artistsCsvFile'),
  worksImportMode:document.getElementById('worksImportMode'),
  artistsImportMode:document.getElementById('artistsImportMode'),

  coverLine1:document.getElementById('coverLine1'),
  coverLine2:document.getElementById('coverLine2'),
  coverClient:document.getElementById('coverClient'),
  galleryInfo:document.getElementById('galleryInfo'),
  hidePrices:document.getElementById('hidePrices'),

  selectAll:document.getElementById('selectAll'),
  clearAll:document.getElementById('clearAll'),
  generate:document.getElementById('generate'),
  print:document.getElementById('print'),

  status:document.getElementById('status'),
  artistFilter:document.getElementById('artistFilter'),
  search:document.getElementById('search'),
  workList:document.getElementById('workList'),
  catalog:document.getElementById('catalog'),
  selectedCounter:document.getElementById('selectedCounter'),

  exportWorksCsv:document.getElementById('exportWorksCsv'),
  exportArtistsCsv:document.getElementById('exportArtistsCsv'),
  resetSeed:document.getElementById('resetSeed'),

  syncBadge:document.getElementById('syncBadge'),
  syncLabel:document.getElementById('syncLabel'),
  syncRefresh:document.getElementById('syncRefresh')
};

function init(){

  const store=
    loadLocalStore();

  state.works=
    store.works;

  state.artists=
    store.artists;

  bindEvents();

  renderArtistFilter();
  renderWorkList();

  updateControls();
  updateStatus();

  syncPull();
}

function bindEvents(){

  els.worksCsvFile.addEventListener(
    'change',
    e=>handleCSVUpload(
      e,
      'works'
    )
  );

  els.artistsCsvFile.addEventListener(
    'change',
    e=>handleCSVUpload(
      e,
      'artists'
    )
  );

  els.coverLine1.addEventListener(
    'input',
    refreshCatalogIfGenerated
  );

  els.coverLine2.addEventListener(
    'input',
    refreshCatalogIfGenerated
  );

  els.coverClient.addEventListener(
    'input',
    refreshCatalogIfGenerated
  );

  els.galleryInfo.addEventListener(
    'input',
    refreshCatalogIfGenerated
  );

  els.hidePrices.addEventListener(
    'change',
    refreshCatalogIfGenerated
  );

  els.search.addEventListener(
    'input',
    renderWorkList
  );

  els.artistFilter.addEventListener(
    'change',
    renderWorkList
  );

  els.selectAll.addEventListener(
    'click',
    selectAllVisible
  );

  els.clearAll.addEventListener(
    'click',
    clearAll
  );

  els.generate.addEventListener(
    'click',
    generateCatalog
  );

  els.print.addEventListener(
    'click',
    downloadPDF
  );

  els.exportWorksCsv.addEventListener(
    'click',
    ()=>
      downloadTextFile(
        'mits-obras.csv',
        worksToCSV(
          state.works
        )
      )
  );

  els.exportArtistsCsv.addEventListener(
    'click',
    ()=>
      downloadTextFile(
        'mits-artistas.csv',
        artistsToCSV(
          state.artists
        )
      )
  );

  els.resetSeed.addEventListener(
    'click',
    ()=>{

      if(
        confirm(
          'Restaurar o acervo inicial embutido? Isso substitui as obras e artistas para todos os dispositivos.'
        )
      ){

        restoreSeedStore();

        const store=
          loadLocalStore();

        state.works=
          store.works;

        state.artists=
          store.artists;

        state.selectedIds.clear();

        saveStore();

        renderArtistFilter();
        renderWorkList();

        updateControls();
        updateStatus();

        els.catalog.innerHTML=
          '<div class="empty">O catálogo aparecerá aqui depois que você selecionar as obras.</div>';

        els.print.disabled=true;
      }
    }
  );

  if(els.syncRefresh){

    els.syncRefresh.addEventListener(
      'click',
      ()=>syncPull()
    );

  }

  bindDropzones();
}

function refreshCatalogIfGenerated(){

  if(!els.print.disabled){
    generateCatalog();
  }
}

function processCSVFile(
  file,
  type
){

  if(!file){
    return;
  }

  const reader=
    new FileReader();

  reader.onload=e=>{

    const rows=
      parseCSV(
        e.target.result
      );

    if(type==='works'){

      const works=
        rows.map(
          (row,index)=>
            normalizeWork(
              row,
              index
            )
        );

      mergeWorks(
        works,
        els.worksImportMode.value
      );

    }else{

      const artists=
        rows.map(
          normalizeArtist
        );

      mergeArtists(
        artists,
        els.artistsImportMode.value
      );

    }

    /*
      Depois de QUALQUER CSV:
      atualiza novamente a lista de artistas.

      Isso garante que artistas recém-importados
      apareçam imediatamente na homepage,
      mesmo sem obras cadastradas.
    */
    renderArtistFilter();
    renderWorkList();

    updateControls();
    updateStatus();
  };

  reader.readAsText(
    file,
    'UTF-8'
  );
}

function handleCSVUpload(
  event,
  type
){

  const file=
    event.target.files[0];

  processCSVFile(
    file,
    type
  );

  event.target.value='';
}

function bindDropzones(){

  document
    .querySelectorAll(
      '[data-dropzone]'
    )
    .forEach(
      zone=>{

        const type=
          zone.dataset.dropzone;

        [
          'dragenter',
          'dragover'
        ].forEach(
          evt=>
            zone.addEventListener(
              evt,
              e=>{

                e.preventDefault();
                e.stopPropagation();

                zone.classList.add(
                  'is-dragover'
                );
              }
            )
        );

        [
          'dragleave'
        ].forEach(
          evt=>
            zone.addEventListener(
              evt,
              e=>{

                e.preventDefault();

                zone.classList.remove(
                  'is-dragover'
                );
              }
            )
        );

        zone.addEventListener(
          'drop',
          e=>{

            e.preventDefault();
            e.stopPropagation();

            zone.classList.remove(
              'is-dragover'
            );

            const file=
              e.dataTransfer &&
              e.dataTransfer.files &&
              e.dataTransfer.files[0];

            if(
              file &&
              /\.csv$/i.test(file.name)
            ){
              processCSVFile(
                file,
                type
              );
            }
          }
        );

      }
    );
}

/*
  Agora o painel também fica utilizável
  quando há artistas cadastrados,
  mesmo que ainda não exista nenhuma obra.
*/
function updateControls(){

  const hasWorks=
    state.works.length>0;

  const hasArtists=
    getAllArtistNames().length>0;

  els.selectAll.disabled=
    !hasWorks;

  els.clearAll.disabled=
    !hasWorks;

  els.generate.disabled=
    !hasWorks;

  els.search.disabled=
    !(hasWorks||hasArtists);

  els.artistFilter.disabled=
    !(hasWorks||hasArtists);

  if(!hasWorks){
    els.print.disabled=true;
  }
}

/*
  Conta todos os artistas conhecidos,
  inclusive aqueles que possuem zero obras.
*/
function updateStatus(){

  els.status.textContent=
    `${state.works.length} obra(s) no acervo. ${getAllArtistNames().length} artista(s). ${state.selectedIds.size} obra(s) selecionada(s).`;

  els.selectedCounter.textContent=
    state.selectedIds.size
      ? `${state.selectedIds.size} selecionada(s)`
      : '';
}

function selectAllVisible(){

  getFilteredWorks()
    .forEach(
      work=>
        state.selectedIds.add(
          work.id
        )
    );

  renderWorkList();
  updateStatus();
}

function clearAll(){

  state.selectedIds.clear();

  renderWorkList();
  updateStatus();

  if(!els.print.disabled){

    els.catalog.innerHTML=
      '<div class="empty">O catálogo aparecerá aqui depois que você selecionar as obras.</div>';

    els.print.disabled=true;
  }
}


/* ---------- indicador de sincronização ---------- */

const SYNC_MESSAGES={

  loading:
    'Buscando acervo...',

  saving:
    'Salvando para todos...',

  synced:
    'Sincronizado',

  'local-only':
    'Acervo local — ainda não compartilhado',

  error:
    'Sem conexão — salvo só neste aparelho'
};

function setSyncState(
  kind,
  updatedAt
){

  if(!els.syncBadge){
    return;
  }

  els.syncBadge.dataset.state=
    kind;

  let label=
    SYNC_MESSAGES[kind]||'';

  if(
    kind==='synced' &&
    updatedAt
  ){

    const time=
      new Date(updatedAt)
        .toLocaleTimeString(
          'pt-BR',
          {
            hour:'2-digit',
            minute:'2-digit'
          }
        );

    label=
      `Sincronizado às ${time}`;
  }

  if(els.syncLabel){
    els.syncLabel.textContent=
      label;
  }

  if(els.syncBadge){
    els.syncBadge.title=
      label;
  }
}

init();
