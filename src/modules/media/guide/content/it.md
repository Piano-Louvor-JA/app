<!-- GERADO por scripts/guide-sync.mjs a partir de Piano-Louvor-JA/site@aac02b91 — NÃO EDITAR (edição manual = teste falha) -->
---
title: Guida all'Editor dei testi
description: Impara a creare i testi degli inni nell'Editor dei testi di PIANO LouvorJA (layout Piano, Classico e Diapositive) passo dopo passo, senza aiuto esterno.
nav_order: 7
platform: app
reviewed_at: 2026-12-24
toc: true
translation_review: pending-native
---

# Guida all'Editor dei testi

Crea e modifica i testi degli inni da proiettare durante il culto con l'Editor dei testi di PIANO LouvorJA (Piano, Classico o Diapositive). Questa guida mostra ogni passaggio con schermate dell'applicazione reale.

> **Prima di iniziare:** questa guida vale per i layout **Piano**, **Classico** e **Diapositive**. Le schermate mostrano l'interfaccia in portoghese; i nomi dei pulsanti nel testo seguono la lingua dell'applicazione.

## Che cos'è

L'Editor dei testi è la schermata di PIANO che organizza un testo per strofe, segna l'istante di inizio e di fine di ogni frase (con l'audio) e proietta il testo sincronizzato. Tutto viene salvato localmente sul tuo computer.

## Prima di iniziare

1. Apri PIANO sul computer che gestisce il culto.
2. Apri l'**Editor dei testi** dal Centro multimediale.
3. Se non c'è ancora nessun brano aperto, l'editor mostra **Inizia da qui**: fai clic su **Crea raccolta** (oppure su **Nuovo singolo** per un brano singolo).
4. Con il brano aperto, usa **Nuova strofa** e **Modifica testo** per scrivere il testo.

> Ogni singolo conserva il proprio testo, lo sfondo e i segni di tempo.

## 1. Creare una raccolta o un brano

<img src="/img/docs-editor/editor-abrir-colecao.png" alt="Creare una raccolta nell'editor di PIANO" width="1280" height="800" loading="lazy">

1. Fai clic su **Crea raccolta**, scrivi il nome e conferma.
2. Fai clic su **Nuovo singolo**, scrivi il nome del brano e conferma.

## 2. Incollare o modificare tutto il testo

<img src="/img/docs-editor/editor-colar-letra.png" alt="Incollare il blocco di testo nell'editor" width="1280" height="800" loading="lazy">

Puoi incollare o modificare l'intero testo in una volta. Ogni riga è una frase (una diapositiva); una riga vuota separa le strofe.

1. Nell'editor, fai clic su **Modifica testo**.
2. Incolla il testo sopra quello esistente oppure modifica il testo già presente.
3. Controlla l'anteprima e fai clic su **Applica modifiche**.

Ogni frase diventa un blocco modificabile dell'editor. Le frasi che non tocchi mantengono tempo e sfondo.

## 3. Modificare una strofa

<img src="/img/docs-editor/editor-editar-estrofe.png" alt="Modificare una strofa nell'editor" width="1280" height="800" loading="lazy">

Fai clic su una strofa qualsiasi per modificarla:

- **Testo della frase**: scrivi o incolla ciò che vuoi cambiare.
- **Início** e **Fim**: campi di tempo nel formato `MM:SS.mmm`; puoi digitarli oppure segnarli mentre l'audio è in riproduzione (passaggio 4). Queste due etichette compaiono sempre in portoghese nella schermata dell'applicazione, in qualsiasi lingua.
- **Salva**: salva le modifiche della frase.
- **Elimina strofa** (icona del cestino): elimina la frase.

> I pulsanti per segnare il tempo compaiono solo quando il brano ha un audio e funzionano solo con l'audio in riproduzione.

## 4. Segnare il tempo

<img src="/img/docs-editor/editor-marcar-tempo.png" alt="Segnare il tempo del testo" width="1280" height="800" loading="lazy">

Il segnatempo sincronizza il testo con l'audio.

1. Fai clic su **Aggiungi audio** e scegli il file audio (MP3) del brano.
2. Avvia l'audio con il pulsante di riproduzione del lettore.
3. Quando la frase inizia, fai clic su **Segna** (oppure premi `Enter`).
4. Quando la frase finisce, fai clic su **Fim** (oppure premi `Shift + Enter`).
5. Se hai segnato fuori tempo, fai clic sull'icona della freccia indietro accanto a **Segna**: torna indietro di 1 s dall'inizio segnato e registra di nuovo (il suggerimento dell'icona è in portoghese).
6. Ripeti per ogni frase e fai clic su **Salva**.

Il lettore mostra il tempo corrente; inizio e fine compaiono nei campi di tempo della frase.

## 5. Sfondo

<img src="/img/docs-editor/editor-fundo.png" alt="Impostare lo sfondo del testo" width="1280" height="800" loading="lazy">

Imposta lo sfondo del testo (proiezione):

- Incolla l'indirizzo dell'immagine nel campo **Sfondo (URL dell'immagine)** della frase; oppure
- Fai clic su **Carica immagine di sfondo** (icona di caricamento) e seleziona un'immagine dal tuo computer (compare come **Immagine locale**).

Puoi usare uno sfondo diverso per ogni frase. Per rimuoverlo, fai clic su **Rimuovi immagine di sfondo**.

## 6. Ascolto / anteprima e controlli del lettore

<img src="/img/docs-editor/editor-previa-player.png" alt="Anteprima e lettore" width="1280" height="800" loading="lazy">

Il lettore controlla l'anteprima e i segni di tempo:

- ▶️ / ⏸️: avvia o mette in pausa l'audio.
- 🔊: regola il volume.
- 🔇: silenzia / riattiva l'audio.
- Barra di posizione: trascina per cambiare il tempo corrente.
- Nel layout **Piano**, l'icona per nascondere il lettore (o il tasto `K`) lascia solo il lettore flottante; per tornare indietro, usa il pulsante di ripristino del lettore flottante o premi di nuovo `K`. Nei layout **Classico** e **Diapositive** il lettore è fisso e `K` non ha effetto.

Usa l'anteprima prima di salvare per confermare segni di tempo e sfondo.

## 7. Cambiare layout (Piano / Classico / Diapositive)

<img src="/img/docs-editor/editor-trocar-layout.png" alt="Cambiare il layout dell'editor" width="1280" height="800" loading="lazy">

<img src="/img/docs-editor/editor-layout-slides.png" alt="Layout Diapositive dell'editor" width="1280" height="800" loading="lazy">

Nell'intestazione dell'editor, fai clic su **Layout** e scegli **Piano**, **Classico** o **Diapositive**. Il testo e i segni di tempo restano; cambia solo la disposizione della schermata dell'editor.

## Scorciatoie dell'editor

| Azione                        | Scorciatoia (Windows/Linux) | Nota                          |
| ----------------------------- | --------------------------- | ----------------------------- |
| Nuova strofa                  | `Ctrl + N`                  | Pulsante **Nuova strofa**     |
| Mostra / nascondi testo       | `Ctrl + L`                  | Pannello **Testo**            |
| Riproduci / pausa             | `Spazio`                    | Solo con audio collegato      |
| Segna l'inizio della frase    | `Enter`                     | Con l'audio in riproduzione   |
| Segna la fine della frase     | `Shift + Enter`             | Con l'audio in riproduzione   |
| Frase precedente / successiva | `↑` / `↓`                   | Sposta la frase attiva        |
| Indietro / avanti nell'audio  | `←` / `→`                   | 2 s; con `Shift`, 100 ms      |
| Lettore flottante             | `K`                         | Solo layout Piano e con audio |
| Nascondi / mostra pannelli    | `J`                         | Pannello laterale dell'editor |
| Volume − / +                  | `-` / `+`                   | 10% a ogni pressione          |
| Muto                          | `M`                         | Con audio collegato           |
| Indietro                      | `Backspace`                 | Pulsante **Indietro**         |

Scorciatoie lette dal codice di PIANO 2.0.0 (editor dei testi e scorciatoie di modulo). I tasti senza `Ctrl` non funzionano mentre il cursore è in un campo di testo; fai clic fuori dal campo prima di usarli.

## Problemi comuni

| Problema                            | Cosa fare                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Il testo non compare dopo l'incolla | Fai clic su **Applica modifiche** nella finestra **Modifica testo** prima di chiuderla.                            |
| Segna è disattivato                 | Fai clic su **Aggiungi audio** e avvia l'audio: **Segna** e **Fim** funzionano solo con l'audio in riproduzione.   |
| Il segno non viene registrato       | Verifica che l'audio sia in riproduzione quando fai clic su **Segna** e che il focus non sia in un campo di testo. |
| Lo sfondo non viene proiettato      | Usa l'indirizzo diretto dell'immagine o **Carica immagine di sfondo**; rimuovila e ricaricala se non si carica.    |
| Il layout non cambia                | Fai clic su **Layout** nell'intestazione e scegli **Piano**, **Classico** o **Diapositive**.                       |

<!-- piano-dev-note-start -->

---

> Validato su PIANO 2.0.0 (commit 3afa58f1; etichette e scorciatoie verificate nel codice del commit 3afa58f1) su Linux, 24/12/2026. Dati dimostrativi senza PII.

<!-- piano-dev-note-end -->
