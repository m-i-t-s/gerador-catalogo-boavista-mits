
function parseCSV(text){
  const lines=[];let current='',row=[],insideQuotes=false;
  for(let i=0;i<text.length;i++){
    const char=text[i],next=text[i+1];
    if(char==='"'&&insideQuotes&&next==='"'){current+='"';i++}
    else if(char==='"'){insideQuotes=!insideQuotes}
    else if(char===','&&!insideQuotes){row.push(current);current=''}
    else if((char==='\n'||char==='\r')&&!insideQuotes){if(char==='\r'&&next==='\n')i++;row.push(current);lines.push(row);row=[];current=''}
    else{current+=char}
  }
  if(current||row.length){row.push(current);lines.push(row)}
  if(!lines.length)return[];
  const headers=lines.shift().map(h=>h.replace(/^\uFEFF/,'').trim());
  return lines.filter(line=>line.some(cell=>String(cell).trim()!=='')).map(line=>{const obj={};headers.forEach((header,index)=>obj[header]=(line[index]||'').trim());return obj});
}
function normalizeKey(value){return String(value||'').trim().toLowerCase()}
function keyCompact(value){return normalizeKey(value).replace(/[ _-]/g,'')}
function getField(row,names){
  for(const name of names){if(row[name]!==undefined&&String(row[name]).trim()!=='')return String(row[name]).trim()}
  const normalized={};Object.keys(row).forEach(key=>normalized[keyCompact(key)]=row[key]);
  for(const name of names){const key=keyCompact(name);if(normalized[key]!==undefined&&String(normalized[key]).trim()!=='')return String(normalized[key]).trim()}
  return '';
}
function cleanYear(value){if(!value)return'';const number=Number(value);if(!Number.isNaN(number))return String(Math.trunc(number));return String(value)}
function normalizeWork(row,index){
  const inventory=getField(row,['inventory_id','Inventory ID','codigo','código','code']);
  return {
    id: inventory || `work-${Date.now()}-${index}`,
    image_url:getField(row,['image_url','Image URL','image url','image','url','imagem','foto']),
    artist_name:getField(row,['artist_name','Artist Name','artist','artista'])||'Artista sem nome',
    name:getField(row,['name','title','titulo','título','obra','Title'])||'Sem título',
    year:cleanYear(getField(row,['year','ano','Year'])),
    technique:getField(row,['technique','medium','tecnica','técnica','Medium']),
    dimensions:getField(row,['dimensions','dimensoes','dimensões','Dimensions']),
    prices:getField(row,['prices','price','price0','valor','preco','preço','Price','Price 0']),
    currency:getField(row,['currency','currency_code','price_currency','price0_currency','price_currency0','Currency 0','Price 0 Currency','Price 0 Currency Code','Price Currency Code','moeda','código da moeda','codigo da moeda']),
    inventory_id:inventory
  }
}
function normalizeArtist(row){
  return {
    artist_name:getField(row,['artist_name','Artist Name','artist','artista','name'])||'',
    birth_year:cleanYear(getField(row,['birth_year','Birth Year','ano_nascimento','nascimento'])),
    birth_city:getField(row,['birth_city','Birth City','cidade_nascimento','cidade']),
    minibio:getField(row,['minibio','Mini Bio','bio','biografia']),
    artist_photo_url:getField(row,['artist_photo_url','Artist Photo URL','photo_url','foto','image_url','Image URL'])
  }
}
function worksToCSV(works){
  const headers=['image_url','artist_name','name','year','technique','dimensions','price0','inventory_id','currency'];
  const rows=works.map(w=>[w.image_url,w.artist_name,w.name,w.year,w.technique,w.dimensions,w.prices,w.inventory_id,w.currency??'']);
  return arrayToCSV(headers,rows);
}
function artistsToCSV(artists){
  const headers=['artist_name','minibio','birth_year','birth_city','artist_photo_url'];
  const rows=Object.values(artists).map(a=>[a.artist_name,a.minibio,a.birth_year,a.birth_city,a.artist_photo_url]);
  return arrayToCSV(headers,rows);
}
function arrayToCSV(headers,rows){return [headers,...rows].map(row=>row.map(csvEscape).join(',')).join('\n')}
function csvEscape(value){const v=String(value??'');return /[",\n\r]/.test(v)?'"'+v.replaceAll('"','""')+'"':v}
function downloadTextFile(filename,text){const blob=new Blob([text],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
