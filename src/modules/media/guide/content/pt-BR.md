<!-- GERADO por scripts/guide-sync.mjs a partir de Piano-Louvor-JA/site@aac02b91 — NÃO EDITAR (edição manual = teste falha) -->
---
title: Guia do Editor de Letras
description: Aprenda a criar letras de hinos no Editor de Letras do PIANO LouvorJA (layouts Piano, Clássico e Slides) passo a passo, sem ajuda externa.
nav_order: 7
platform: app
reviewed_at: 2026-12-24
toc: true
---

# Guia do Editor de Letras

Crie e edite letras de hinos para projeção no culto usando o Editor de Letras do PIANO LouvorJA (Piano, Clássico ou Slides). Este guia mostra cada passo com capturas do aplicativo real.

> **Antes de começar:** este guia vale para os layouts **Piano**, **Clássico** e **Slides**. As capturas mostram a interface em português; os nomes dos botões no texto seguem o idioma do aplicativo.

## O que é

O Editor de Letras é a tela do PIANO que organiza uma letra por estrofes, marca o instante de início e fim de cada frase (com áudio) e projeta o texto sincronizado. Tudo fica salvo localmente no seu computador.

## Antes de começar

1. Abra o PIANO no computador que opera o culto.
2. Abra o **Editor de Letras** pela Central de Mídia.
3. Se ainda não houver música aberta, o editor mostra **Comece por aqui**: clique em **Criar coletânea** (ou **Novo single** para uma música avulsa).
4. Com a música aberta, use **Nova frase** e **Editar letra** para escrever a letra.

> Cada single carrega sua própria letra, fundo e marcações de tempo.

## 1. Criar coletânea ou música

<img src="/img/docs-editor/editor-abrir-colecao.png" alt="Criar coletânea no editor do PIANO" width="1280" height="800" loading="lazy">

1. Clique em **Criar coletânea**, escreva o nome e confirme.
2. Clique em **Novo single**, escreva o nome da música e confirme.

## 2. Colar ou editar a letra toda

<img src="/img/docs-editor/editor-colar-letra.png" alt="Colar bloco de letra no editor" width="1280" height="800" loading="lazy">

A letra inteira pode ser colada ou editada de uma vez. Cada linha é uma frase (um slide); uma linha em branco separa as estrofes.

1. No editor, clique em **Editar letra**.
2. Cole a letra por cima ou edite o texto que já está ali.
3. Confira a prévia e clique em **Aplicar alterações**.

Cada frase vira um bloco editável do editor. Frases que você não mexer mantêm o tempo e o fundo.

## 3. Editar estrofe

<img src="/img/docs-editor/editor-editar-estrofe.png" alt="Editar estrofe no editor" width="1280" height="800" loading="lazy">

Clique em qualquer estrofe para editar:

- **Texto da frase**: escreva ou cole o que quiser alterar.
- **Início** e **Fim**: campos de tempo no formato `MM:SS.mmm`; você pode digitar ou marcar com o áudio tocando (passo 4). Estes dois rótulos aparecem sempre em português na tela do aplicativo, em qualquer idioma.
- **Salvar**: grava as alterações da frase.
- **Excluir frase** (ícone de lixeira): remove a frase.

> Os botões de marcar tempo só aparecem depois que a música tem áudio e só funcionam com o áudio tocando.

## 4. Marcar tempo

<img src="/img/docs-editor/editor-marcar-tempo.png" alt="Marcar tempo da letra" width="1280" height="800" loading="lazy">

O marcador sincroniza a letra com o áudio.

1. Clique em **Adicionar áudio** e escolha o arquivo de áudio (MP3) da música.
2. Toque o áudio no botão de reproduzir do player.
3. Quando a frase começa, clique em **Marcar** (ou tecle `Enter`).
4. Quando a frase acaba, clique em **Fim** (ou tecle `Shift + Enter`).
5. Se marcou fora do tempo, clique no ícone de seta de voltar ao lado de **Marcar**: ele recua 1 s do início marcado e grava de novo (a dica do ícone fala em português).
6. Repita para cada frase e clique em **Salvar**.

O player mostra o tempo corrente; início e fim aparecem nos campos de tempo da frase.

## 5. Fundo

<img src="/img/docs-editor/editor-fundo.png" alt="Definir fundo da letra" width="1280" height="800" loading="lazy">

Defina o fundo da letra (projeção):

- Cole o endereço da imagem no campo **Background (URL da imagem)** da frase; ou
- Clique em **Enviar imagem de fundo** (ícone de envio) e selecione uma imagem do computador (aparece como **Imagem local**).

Use uma imagem de fundo diferente por frase, se quiser. Para remover, clique em **Remover imagem de fundo**.

## 6. Ouvir / prévia e controles do player

<img src="/img/docs-editor/editor-previa-player.png" alt="Prévia e player" width="1280" height="800" loading="lazy">

O player controla a prévia e as marcações:

- ▶️ / ⏸️: inicia ou pausa o áudio.
- 🔊: ajusta o volume.
- 🔇: silencia / reativa o som.
- Barra de posição: arraste para mudar o tempo atual.
- No layout **Piano**, o ícone de ocultar player (ou a tecla `K`) deixa só o player flutuante; para voltar, use o botão de restaurar do player flutuante ou `K` de novo. Em **Clássico** e **Slides** o player é fixo e `K` não tem efeito.

Use a prévia antes de salvar para confirmar marcações e fundo.

## 7. Trocar layout (Piano / Clássico / Slides)

<img src="/img/docs-editor/editor-trocar-layout.png" alt="Trocar layout do editor" width="1280" height="800" loading="lazy">

<img src="/img/docs-editor/editor-layout-slides.png" alt="Layout Slides do editor" width="1280" height="800" loading="lazy">

No cabeçalho do editor, clique em **Layout** e escolha **Piano**, **Clássico** ou **Slides**. A letra e as marcações se mantêm; muda apenas a disposição da tela do editor.

## Atalhos do editor

| Ação                      | Atalho (Windows/Linux) | Observação                     |
| ------------------------- | ---------------------- | ------------------------------ |
| Nova frase                | `Ctrl + N`             | Botão **Nova frase**           |
| Mostrar / ocultar letra   | `Ctrl + L`             | Painel **Letra**               |
| Tocar / pausar            | `Espaço`               | Só com áudio vinculado         |
| Marcar início da frase    | `Enter`                | Com o áudio tocando            |
| Marcar fim da frase       | `Shift + Enter`        | Com o áudio tocando            |
| Frase anterior / seguinte | `↑` / `↓`              | Move a frase ativa             |
| Voltar / avançar o áudio  | `←` / `→`              | 2 s; com `Shift`, 100 ms       |
| Player flutuante          | `K`                    | Só no layout Piano e com áudio |
| Ocultar / mostrar painéis | `J`                    | Painel lateral do editor       |
| Volume − / +              | `-` / `+`              | 10% por toque                  |
| Mudo                      | `M`                    | Com áudio vinculado            |
| Voltar                    | `Backspace`            | Botão **Voltar**               |

Atalhos lidos do código do PIANO 2.0.0 (editor de letras e atalhos de módulo). As teclas sem `Ctrl` não funcionam enquanto o cursor está em um campo de texto; clique fora do campo antes de usá-las.

## Problemas comuns

| Problema                     | O que fazer                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| Letra não aparece após colar | Clique em **Aplicar alterações** na janela **Editar letra** antes de fechá-la.                            |
| Marcar está desativado       | Clique em **Adicionar áudio** e toque o áudio: **Marcar** e **Fim** só funcionam com o áudio tocando.     |
| Marcação não grava           | Confirme que o áudio está tocando quando clicar em **Marcar** e que o foco não está em um campo de texto. |
| Fundo não projeta            | Use o endereço direto da imagem ou **Enviar imagem de fundo**; remova e envie de novo se não carregar.    |
| Layout não muda              | Clique em **Layout** no cabeçalho e escolha **Piano**, **Clássico** ou **Slides**.                        |

<!-- piano-dev-note-start -->

---

> Validado no PIANO 2.0.0 (commit 3afa58f1; rótulos e atalhos conferidos no código do commit 3afa58f1) em Linux, 24/12/2026. Dados de demonstração sem PII.

<!-- piano-dev-note-end -->
