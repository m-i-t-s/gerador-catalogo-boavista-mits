# MITS Catálogo V2

## Como publicar

Suba esta pasta inteira no GitHub/Cloudflare Pages. A estrutura precisa ficar assim:

```txt
index.html
css/styles.css
js/*.js
functions/image-proxy.js
functions/collection.js
fonts/NeueMontreal-*.otf
```

A pasta `functions` é importante: `image-proxy.js` faz as imagens externas funcionarem no PDF, e `collection.js` é o que faz o acervo sincronizar entre dispositivos (ver abaixo).

## Como ativar a sincronização entre dispositivos

Sem esse passo, o site funciona exatamente como antes (cada navegador guarda o acervo só pra si). Com ele, importar um CSV pelo site atualiza o acervo pra qualquer pessoa que recarregar a página, em qualquer aparelho — sem precisar mexer no GitHub nem reimportar o CSV em outro lugar.

É configuração só no painel da Cloudflare, uma vez. Não precisa mexer em nenhum arquivo:

1. No painel da Cloudflare, vá em **Workers & Pages** → abra o projeto deste site.
2. Vá em **Settings** (ou na aba **Storage**/**Bindings**, dependendo da versão do painel) e procure **KV namespace bindings** (ou "Bindings" → "KV").
3. Crie uma KV namespace nova (pode chamar de `mits-catalogo`, por exemplo).
4. Adicione um binding associando essa namespace ao projeto, com o nome de variável exatamente `MITS_KV` (maiúsculo, é o nome que o código em `functions/collection.js` espera).
5. Salve e faça um novo deploy (a Cloudflare geralmente pede pra redeployar depois de mudar bindings — um commit vazio ou o botão "Retry deployment" resolve).

Pronto. Depois disso, o indicador no topo do painel esquerdo do site mostra "Sincronizado" sempre que o acervo bater com o que está salvo na nuvem, e um botão de atualizar ao lado busca a versão mais recente sem precisar recarregar a página inteira.

**Opcional — restringir quem pode acessar o site:** como isso é uma ferramenta interna, se quiser impedir que qualquer pessoa com o link veja/edite o acervo, dá pra colocar o site inteiro atrás de um login (Cloudflare Access, no painel de Zero Trust) sem mexer em nada de código.

## Como funciona

- O acervo inicial vem embutido em `js/data.js`.
- Cada navegador guarda uma cópia local no `localStorage` (abre instantâneo, funciona offline).
- Toda vez que algo muda no acervo — importar CSV, excluir uma obra, restaurar o acervo inicial — o app também envia o acervo inteiro pra `functions/collection.js`, que guarda tudo numa Cloudflare KV (ver seção acima).
- Ao carregar a página, o app busca essa versão compartilhada primeiro. Se existir, ela vira a fonte da verdade pra aquela sessão — por isso só recarregar a página já mostra o que foi importado em outro aparelho.
- Importar CSV pode adicionar ao acervo ou substituir tudo, igual antes.
- A lixeira remove uma obra do acervo — agora para todos os dispositivos, não só do navegador de quem clicou.
- O botão Baixar PDF transforma cada página do preview em PNG e monta o PDF com essas imagens (isso não mudou).

## Observações

- Se dois dispositivos importarem/excluírem ao mesmo tempo, quem salvar por último é quem prevalece (não tem mesclagem automática) — na prática, raro de acontecer num acervo de galeria com poucas pessoas mexendo.
- Sem a KV configurada (ou se a internet cair), o site não quebra: ele avisa no indicador de sincronização e segue funcionando só com o `localStorage` daquele navegador, como na versão anterior. Nesse caso, Exportar CSV / Importar CSV continua sendo o jeito de levar o acervo de um aparelho pro outro.


## Preços em diferentes moedas

O campo `price0` (ou `prices`/`price`) aceita o preço com a moeda
já indicada, por exemplo `US$ 5.000`, `€ 3.000` ou `5000 USD`.
O texto é exibido como informado, sem acrescentar `R$`.
Também é possível informar apenas o valor em `price0` e o código
da moeda em uma coluna opcional `currency` (BRL, USD, EUR, GBP etc.).
Valores numéricos sem moeda continuam em reais, como no acervo antigo.
A moeda explícita dentro do preço prevalece sobre a coluna `currency`.
O formato é aplicado na lista de obras, no catálogo e no PDF.
Se o valor contiver vírgulas, use as aspas usuais do CSV.
