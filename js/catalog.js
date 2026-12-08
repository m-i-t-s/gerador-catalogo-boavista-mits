const MITS_LOGO=`<svg id="Arte" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 398.53 135.75"><defs><style>.cls-1{fill:#fff;}</style></defs><path class="cls-1" d="M300.58,94.35h17.2c.96,16.07,10.82,26.09,32.07,26.09,19.7,0,31.11-7.56,31.11-22.69,0-12.86-7.54-18.53-22.22-21.55l-19.7-4.16c-21.45-4.54-33.81-15.5-33.81-35.74C305.22,14.94,322.03,0,350.04,0s45.98,15.88,46.17,39.32h-17.19c-.77-14.37-10.43-23.82-29.36-23.82-16.04,0-27.05,6.81-27.05,20.8,0,10.78,6.77,16.45,21.06,19.66l18.35,4.16c23.19,5.3,36.51,15.89,36.51,37.63,0,23.64-19.32,38-48.68,38-32.84,0-48.49-16.45-49.26-41.41"/><polygon class="cls-1" points="137.23 134.05 119.5 .01 102.77 .01 102.76 .01 85.51 .01 68.74 134.03 52.01 .01 34.52 .01 34.51 .01 17.76 .01 .28 132.14 0 134.05 17.76 134.05 34.52 .04 51.27 134.05 68.74 134.05 68.75 134.05 86 134.05 102.76 .02 119.5 134.05 137.23 134.05"/><polygon class="cls-1" points="154.62 .01 171.36 134.05 189.09 134.05 171.36 .01 154.62 .01"/><polygon class="cls-1" points="288.55 15.7 286.47 0 191.6 0 191.6 .6 193.61 15.7 232.84 15.7 247.62 134.06 265.35 134.06 249.69 15.7 288.55 15.7"/></svg>`;

/* Ícone usado só na lista lateral de obras do editor. */
const WORK_DELETE_ICON=`<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6h11M8 6V4.7A1.2 1.2 0 0 1 9.2 3.5h1.6A1.2 1.2 0 0 1 12 4.7V6M6.3 6l.6 9A1.4 1.4 0 0 0 8.3 16.4h3.4a1.4 1.4 0 0 0 1.4-1.4l.6-9"/></svg>`;

function escapeHTML(value){
  return String(value??'')
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'",'&#039;');
}

function escapeAttribute(value){
  return escapeHTML(value);
}

function stripAccents(value){
  return String(value||'')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'');
}

/* Valores com moeda explícita são mantidos como informados no CSV.
   Valores numéricos antigos continuam em reais por compatibilidade. */
function formatPrice(value,currency){
  const raw=String(value??'').trim();
  if(!raw)return '';

  // Não acrescenta um símbolo a preços já identificados ou a textos
  // como "Sob consulta". Também preserva separadores de valores locais.
  if(!/^\d[\d.,\s]*$/.test(raw))return raw;

  const code=String(currency??'').trim();
  const symbols={
    BRL:'R$',USD:'US$',EUR:'€',GBP:'£',CHF:'CHF',
    CAD:'CA$',AUD:'A$',JPY:'¥',CNY:'CN¥'
  };
  const symbol=code ? (symbols[code.toUpperCase()]||code) : 'R$';

  let amount=raw;
  // Formata números não agrupados (incluindo decimais de CSV).
  // Valores já agrupados, por exemplo 15.000 ou 1,500.00, ficam intactos.
  if(/^\d+(?:\.\d{1,2})?$/.test(raw)){
    const digits=raw.includes('.') ? raw.split('.')[1].length : 0;
    const number=Number(raw);
    if(Number.isFinite(number)){
      amount=number.toLocaleString('pt-BR',{
        minimumFractionDigits:digits,maximumFractionDigits:digits
      });
    }
  }

  return `${symbol} ${amount}`;
}

function getDisplayImageUrl(url){
  const value=String(url||'').trim();

  if(!value)return '';

  if(
    /^data:image\//i.test(value) ||
    /^blob:/i.test(value) ||
    value.startsWith('/image-proxy')
  ){
    return value;
  }

  if(/^https?:\/\//i.test(value)){
    return `/image-proxy?url=${encodeURIComponent(value)}`;
  }

  return encodeURI(value);
}

/*
  Cria uma identidade estável para o artista.

  Assim:
  "Toia Tostes"
  "TOIA TOSTES"
  "Toia  Tostes"

  são tratados como a mesma pessoa.
*/
function artistIdentityKey(value){
  return stripAccents(
    String(value||'')
      .trim()
      .replace(/\s+/g,' ')
  ).toLowerCase();
}

/*
  Junta:
  - artistas do CSV de artistas
  - artistas encontrados nas obras

  Dessa forma um artista aparece na homepage mesmo
  que ainda tenha 0 obras cadastradas.
*/
function getAllArtistNames(){
  const byKey=new Map();

  Object.values(state.artists||{}).forEach(artist=>{
    const name=String(artist?.artist_name||'').trim();

    if(name){
      byKey.set(
        artistIdentityKey(name),
        name
      );
    }
  });

  (state.works||[]).forEach(work=>{
    const name=String(work?.artist_name||'').trim();
    const key=artistIdentityKey(name);

    if(name && key && !byKey.has(key)){
      byKey.set(key,name);
    }
  });

  return [...byKey.values()].sort((a,b)=>
    a.localeCompare(
      b,
      'pt-BR',
      {sensitivity:'base'}
    )
  );
}

/*
  Busca os dados do artista mesmo que os dois CSVs
  tenham pequenas diferenças de escrita.
*/
function getArtistData(artistName){
  const direct=state.artists?.[normalizeKey(artistName)];

  if(direct){
    return direct;
  }

  const wanted=artistIdentityKey(artistName);

  const matched=Object.values(state.artists||{}).find(
    artist=>
      artistIdentityKey(artist?.artist_name)===wanted
  );

  return matched || {
    artist_name:String(artistName||'').trim() || 'Artista sem nome',
    birth_year:'',
    birth_city:'',
    minibio:'',
    artist_photo_url:''
  };
}

function getCanonicalArtistName(artistName){
  return (
    getArtistData(artistName).artist_name ||
    String(artistName||'').trim() ||
    'Artista sem nome'
  );
}

/*
  Filtro de artistas:
  agora inclui também artistas com zero obras.
*/
function renderArtistFilter(){
  const previous=els.artistFilter.value;
  const artists=getAllArtistNames();

  els.artistFilter.innerHTML=
    '<option value="">Todos os artistas</option>'+
    artists.map(
      artist=>
        `<option value="${escapeAttribute(artist)}">${escapeHTML(artist)}</option>`
    ).join('');

  if(
    artists.some(
      artist=>
        artistIdentityKey(artist)===
        artistIdentityKey(previous)
    )
  ){
    const matched=artists.find(
      artist=>
        artistIdentityKey(artist)===
        artistIdentityKey(previous)
    );

    els.artistFilter.value=matched;
  }
}

/*
  Pega o número do ID.

  Exemplos:
  (TA)088 -> 88
  (TA)087 -> 87

  Isso permite ordenar do ID maior para o menor.
*/
function getInventoryNumber(work){
  const matches=String(
    work?.inventory_id||''
  ).match(/\d+/g);

  if(!matches || !matches.length){
    return -Infinity;
  }

  const value=Number(
    matches[matches.length-1]
  );

  return Number.isFinite(value)
    ? value
    : -Infinity;
}

/*
  Obras:
  artista A-Z
  dentro do artista: ID decrescente
*/
function getFilteredWorks(){
  const term=stripAccents(
    els.search.value
  ).toLowerCase().trim();

  const selectedArtistKey=
    artistIdentityKey(
      els.artistFilter.value
    );

  return state.works
    .filter(work=>{

      const workArtistKey=
        artistIdentityKey(
          work.artist_name
        );

      const artistMatch=
        !selectedArtistKey ||
        workArtistKey===selectedArtistKey;

      const artist=
        getArtistData(
          work.artist_name
        );

      const haystack=
        stripAccents([
          work.artist_name,
          artist.artist_name,
          artist.birth_year,
          artist.birth_city,
          artist.minibio,
          work.name,
          work.year,
          work.technique,
          work.dimensions,
          work.prices,
          work.currency,
          formatPrice(work.prices,work.currency),
          work.inventory_id
        ].join(' '))
        .toLowerCase();

      return (
        artistMatch &&
        (!term || haystack.includes(term))
      );
    })
    .sort((a,b)=>{

      const artistCompare=
        getCanonicalArtistName(a.artist_name)
          .localeCompare(
            getCanonicalArtistName(b.artist_name),
            'pt-BR',
            {sensitivity:'base'}
          );

      if(artistCompare){
        return artistCompare;
      }

      const idNumberCompare=
        getInventoryNumber(b) -
        getInventoryNumber(a);

      if(idNumberCompare){
        return idNumberCompare;
      }

      const idCompare=
        String(b.inventory_id||'')
          .localeCompare(
            String(a.inventory_id||''),
            'pt-BR',
            {
              numeric:true,
              sensitivity:'base'
            }
          );

      if(idCompare){
        return idCompare;
      }

      return a.name.localeCompare(
        b.name,
        'pt-BR'
      );
    });
}

/*
  Monta a lista da homepage.

  IMPORTANTE:
  adiciona artistas cadastrados mesmo quando
  ainda não possuem nenhuma obra.
*/
function getArtistGroupsForList(){
  const term=
    stripAccents(
      els.search.value
    )
    .toLowerCase()
    .trim();

  const selectedArtistKey=
    artistIdentityKey(
      els.artistFilter.value
    );

  const groups=new Map();

  /*
    Primeiro colocamos as obras
    nos respectivos artistas.
  */
  getFilteredWorks().forEach(work=>{

    const artist=
      getCanonicalArtistName(
        work.artist_name
      );

    const key=
      artistIdentityKey(
        artist
      );

    if(!groups.has(key)){
      groups.set(
        key,
        {
          artist,
          works:[]
        }
      );
    }

    groups.get(key)
      .works
      .push(work);
  });

  /*
    Depois colocamos artistas cadastrados
    que não possuem obras.
  */
  getAllArtistNames().forEach(
    artistName=>{

      const key=
        artistIdentityKey(
          artistName
        );

      if(
        selectedArtistKey &&
        key!==selectedArtistKey
      ){
        return;
      }

      const artist=
        getArtistData(
          artistName
        );

      const artistHaystack=
        stripAccents([
          artist.artist_name,
          artist.birth_year,
          artist.birth_city,
          artist.minibio
        ].join(' '))
        .toLowerCase();

      const artistMatches=
        !term ||
        artistHaystack.includes(term);

      if(
        (!term || artistMatches) &&
        !groups.has(key)
      ){
        groups.set(
          key,
          {
            artist:artistName,
            works:[]
          }
        );
      }
    }
  );

  return [...groups.values()]
    .sort(
      (a,b)=>
        a.artist.localeCompare(
          b.artist,
          'pt-BR',
          {sensitivity:'base'}
        )
    );
}

/*
  Renderiza os artistas FECHADOS por padrão.
  Como não há atributo "open" no <details>,
  cada pasta começa recolhida.
*/
function renderWorkList(){
  const groups=
    getArtistGroupsForList();

  els.workList.innerHTML=
    groups.map(
      ({artist,works})=>`
        <details class="artist-folder">

          <summary>
            <span class="artist-folder-name">
              ${escapeHTML(artist)}
            </span>

            <span class="artist-folder-count">
              ${works.length}
            </span>

            <span
              class="chevron"
              aria-hidden="true">
            </span>
          </summary>

          <div class="artist-folder-list">

            ${
              works.length
                ? works
                    .map(
                      work=>
                        renderWorkListItem(work)
                    )
                    .join('')
                : '<div class="empty-list-hint">Nenhuma obra cadastrada para este artista.</div>'
            }

          </div>

        </details>
      `
    ).join('') ||

    '<div class="empty-list-hint">Nenhum artista ou obra encontrado.</div>';

  els.workList
    .querySelectorAll(
      'input[type="checkbox"]'
    )
    .forEach(
      checkbox=>{

        checkbox.addEventListener(
          'change',
          event=>{

            if(event.target.checked){
              state.selectedIds.add(
                event.target.dataset.id
              );
            }else{
              state.selectedIds.delete(
                event.target.dataset.id
              );
            }

            updateStatus();
          }
        );

      }
    );

  els.workList
    .querySelectorAll(
      '.delete-work'
    )
    .forEach(
      btn=>{

        btn.addEventListener(
          'click',
          event=>{

            event.preventDefault();
            event.stopPropagation();

            deleteWork(
              event.currentTarget.dataset.id
            );

          }
        );

      }
    );
}

function renderWorkListItem(work){

  const meta=[
    work.artist_name,
    work.year,
    work.inventory_id
  ]
    .filter(Boolean)
    .map(escapeHTML)
    .join(' · ');

  return`
    <label class="work-item">

      <input
        type="checkbox"
        data-id="${escapeAttribute(work.id)}"
        ${
          state.selectedIds.has(work.id)
            ? 'checked'
            : ''
        }
      >

      <span class="work-thumb">
        <img
          src="${escapeAttribute(getDisplayImageUrl(work.image_url))}"
          alt=""
          loading="lazy"
          onerror="this.style.visibility='hidden'"
        >
      </span>

      <span class="work-info">

        <span class="work-info-top">

          <span class="work-item-name">
            ${escapeHTML(work.name)}
          </span>

          ${
            work.prices
              ? `<span class="work-price">${escapeHTML(formatPrice(work.prices,work.currency))}</span>`
              : ''
          }

        </span>

        <span class="work-meta">
          ${meta}
        </span>

      </span>

      <button
        type="button"
        class="delete-work"
        data-id="${escapeAttribute(work.id)}"
        title="Excluir obra"
        aria-label="Excluir obra">
        ${WORK_DELETE_ICON}
      </button>

    </label>
  `;
}

function generateCatalog(){

  const selectedWorks=
    state.works.filter(
      work=>
        state.selectedIds.has(work.id)
    );

  if(!selectedWorks.length){

    els.catalog.innerHTML=
      '<div class="empty">Selecione pelo menos uma obra para gerar o catálogo.</div>';

    els.print.disabled=true;

    return;
  }

  const grouped=
    groupByArtist(
      selectedWorks
    );

  const artistSections=
    Object.entries(grouped)
      .sort(
        ([a],[b])=>
          a.localeCompare(
            b,
            'pt-BR'
          )
      )
      .map(
        ([artist,works])=>
          renderArtistBlock(
            artist,
            works
          )
      )
      .join('');

  els.catalog.innerHTML=
    `${renderCover()}${artistSections}${renderBackCover()}`;

  els.print.disabled=false;

  updateStatus();
}

function groupByArtist(works){

  return works.reduce(
    (acc,work)=>{

      const artist=
        getCanonicalArtistName(
          work.artist_name
        );

      (acc[artist] ||= [])
        .push(work);

      return acc;

    },
    {}
  );
}

function renderCover(){

  return`
    <section class="page catalog-cover">

      <div
        class="mits-logo"
        aria-label="MITS Galeria">
        ${MITS_LOGO}
      </div>

      <div class="cover-title-wrap">

        <div class="cover-title-line">
          <span class="medium">
            ${escapeHTML(
              els.coverLine1.value ||
              'CATÁLOGO DE OBRAS'
            )}
          </span>
        </div>

        <div class="cover-title-line second">
          <span class="thin">
            ${escapeHTML(
              els.coverLine2.value ||
              'EM ACERVO'
            )}
          </span>
        </div>

      </div>

      ${
        (
          els.coverClient &&
          els.coverClient.value.trim()
        )
          ? `<div class="cover-client">${escapeHTML(els.coverClient.value.trim())}</div>`
          : ''
      }

    </section>
  `;
}

function renderArtistBlock(
  artistName,
  works
){

  const artist=
    getArtistData(
      artistName
    );

  return`
    ${renderArtistPage(artist)}
    ${works.map(renderWorkPage).join('')}
  `;
}

function renderArtistPage(artist){

  const vitals=[
    artist.birth_year,
    artist.birth_city
  ]
    .filter(Boolean)
    .join(', ');

  return`
    <section
      class="page artist-page"
      data-artist="${escapeAttribute(artist.artist_name)}">

      <h2 class="artist-name">
        ${escapeHTML(artist.artist_name)}
      </h2>

      ${
        vitals
          ? `<div class="artist-vitals">[${escapeHTML(vitals)}]</div>`
          : ''
      }

      <div class="artist-photo-box">

        ${
          artist.artist_photo_url
            ? `<img
                class="artist-photo-url"
                src="${escapeAttribute(getDisplayImageUrl(artist.artist_photo_url))}"
                alt="${escapeAttribute(artist.artist_name)}"
                onerror="this.classList.add('is-hidden')"
              >`
            : ''
        }

      </div>

      <div class="minibio">
        ${
          artist.minibio
            ? escapeHTML(artist.minibio)
            : ''
        }
      </div>

    </section>
  `;
}

function renderWorkPage(work){

  return`
    <section
      class="page work-page"
      data-artist="${escapeAttribute(work.artist_name)}">

      <h2 class="work-title">

        <span class="work-name">
          ${escapeHTML(work.name)}
        </span>

        ${
          work.year
            ? `, <span class="work-year">${escapeHTML(work.year)}</span>`
            : ''
        }

      </h2>

      <div class="image-url">

        ${
          work.image_url
            ? `<img
                src="${escapeAttribute(getDisplayImageUrl(work.image_url))}"
                alt="${escapeAttribute(work.name)}"
                onerror="this.classList.add('is-hidden')"
              >`
            : ''
        }

      </div>

      <div class="work-caption">

        ${
          work.technique
            ? `<div class="technique">${escapeHTML(work.technique)}</div>`
            : ''
        }

        ${
          work.dimensions
            ? `<div class="dimensions">${escapeHTML(work.dimensions)}</div>`
            : ''
        }

        ${
          work.inventory_id
            ? `<div class="inventory-id">${escapeHTML(work.inventory_id)}</div>`
            : ''
        }

        ${
          work.prices && !els.hidePrices.checked
            ? `<div class="prices">${escapeHTML(formatPrice(work.prices,work.currency))}</div>`
            : ''
        }

      </div>

    </section>
  `;
}

function renderBackCover(){

  return`
    <section class="page catalog-back-cover">

      <div
        class="back-logo"
        aria-label="MITS Galeria">
        ${MITS_LOGO}
      </div>

      <div class="gallery-info">
        ${escapeHTML(
          els.galleryInfo.value
        )}
      </div>

    </section>
  `;
}
