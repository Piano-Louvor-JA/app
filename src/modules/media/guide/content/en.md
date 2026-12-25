<!-- GERADO por scripts/guide-sync.mjs a partir de Piano-Louvor-JA/site@aac02b91 — NÃO EDITAR (edição manual = teste falha) -->
---
title: Lyrics Editor Guide
description: Learn how to create hymn lyrics in the PIANO LouvorJA Lyrics Editor (Piano, Classic, and Slides layouts) step by step, without external help.
nav_order: 7
platform: app
reviewed_at: 2026-12-24
toc: true
---

# Lyrics Editor Guide

Create and edit hymn lyrics for service projection using the PIANO LouvorJA Lyrics Editor (Piano, Classic, or Slides layout). This guide shows each step with real application screenshots.

> **Before starting:** this guide covers the **Piano**, **Classic**, and **Slides** layouts. The screenshots show the interface in Portuguese; button names in the text follow the app language.

## What it is

The Lyrics Editor is the PIANO screen that organizes lyrics by stanza, marks the start and end time of each phrase (with audio) and projects synchronized text. Everything is saved locally on your computer.

## Before starting

1. Open PIANO on the computer that runs the service.
2. Open the **Lyrics Editor** from the Media Center.
3. If no song is open yet, the editor shows **Start here**: click **Create collection** (or **New single** for a standalone song).
4. With the song open, use **New stanza** and **Edit lyrics** to write the lyrics.

> Each single carries its own lyric, background and time marks.

## 1. Create collection or song

<img src="/img/docs-editor/editor-abrir-colecao.png" alt="Create collection in PIANO editor" width="1280" height="800" loading="lazy">

1. Click **Create collection**, type the name and confirm.
2. Click **New single**, type the song name and confirm.

## 2. Paste or edit the whole lyric

<img src="/img/docs-editor/editor-colar-letra.png" alt="Paste lyric block into editor" width="1280" height="800" loading="lazy">

You can paste or edit the entire lyric at once. Each line is a phrase (one slide); a blank line separates stanzas.

1. In the editor, click **Edit lyrics**.
2. Paste the lyric over the old one or edit the text that is already there.
3. Check the preview and click **Apply changes**.

Each phrase becomes an editable block of the editor. Phrases you do not touch keep their timing and background.

## 3. Edit stanza

<img src="/img/docs-editor/editor-editar-estrofe.png" alt="Edit stanza in editor" width="1280" height="800" loading="lazy">

Click any stanza to edit:

- **Phrase text**: write or paste whatever you want to change.
- **Start** and **End**: time fields in `MM:SS.mmm` format; type them or mark them while the audio plays (step 4). These two labels always appear in Portuguese on the app screen, in any language.
- **Save**: saves the phrase changes.
- **Delete stanza** (trash icon): removes the phrase.

> The time-marking buttons only appear once the song has audio, and only work while the audio is playing.

## 4. Mark time

<img src="/img/docs-editor/editor-marcar-tempo.png" alt="Mark lyric timing" width="1280" height="800" loading="lazy">

The marker syncs lyrics with the audio.

1. Click **Add audio** and choose the song's audio file (MP3).
2. Play the audio with the player play button.
3. When the phrase starts, click **Mark** (or press `Enter`).
4. When the phrase ends, click **End** (or press `Shift + Enter`).
5. If you marked at the wrong time, click the back-arrow icon next to **Mark**: it goes back 1 s from the marked start and records again (the icon tooltip is in Portuguese).
6. Repeat for each phrase and click **Save**.

The player shows the current time; start and end appear in the phrase time fields.

## 5. Background

<img src="/img/docs-editor/editor-fundo.png" alt="Set lyric background" width="1280" height="800" loading="lazy">

Set the stanza background (projection):

- Paste the image address in the **Background (image URL)** field of the phrase; or
- Click **Upload background image** (upload icon) and select an image from your computer (it shows as **Local image**).

Use a different background per phrase if you want. To remove, click **Remove background image**.

## 6. Listen / preview and player controls

<img src="/img/docs-editor/editor-previa-player.png" alt="Preview and player" width="1280" height="800" loading="lazy">

The player controls preview and time marks:

- ▶️ / ⏸️: starts or pauses audio.
- 🔊: adjusts volume.
- 🔇: mutes / unmutes sound.
- Position bar: drag to change the current time.
- In the **Piano** layout, the hide-player icon (or the `K` key) leaves only the floating player; for **Classic** and **Slides**, the player is fixed and `K` has no effect.

Use preview before saving to confirm marks and background.

## 7. Switch layout (Piano / Classic / Slides)

<img src="/img/docs-editor/editor-trocar-layout.png" alt="Switch editor layout" width="1280" height="800" loading="lazy">

<img src="/img/docs-editor/editor-layout-slides.png" alt="Editor Slides layout" width="1280" height="800" loading="lazy">

In the editor header, click **Layout** and choose **Piano**, **Classic**, or **Slides**. Lyric and marks are kept; only the editor screen arrangement changes.

## Editor shortcuts

| Action                     | Shortcut (Windows/Linux) | Note                          |
| -------------------------- | ------------------------ | ----------------------------- |
| New stanza                 | `Ctrl + N`               | **New stanza** button         |
| Show / hide lyrics         | `Ctrl + L`               | **Lyrics** panel              |
| Play / pause               | `Space`                  | Only with audio linked        |
| Mark phrase start          | `Enter`                  | While the audio plays         |
| Mark phrase end            | `Shift + Enter`          | While the audio plays         |
| Previous / next phrase     | `↑` / `↓`                | Moves the active phrase       |
| Rewind / forward the audio | `←` / `→`                | 2 s; with `Shift`, 100 ms     |
| Floating player            | `K`                      | Piano layout only, with audio |
| Hide / show panels         | `J`                      | Editor side panel             |
| Volume − / +               | `-` / `+`                | 10% per press                 |
| Mute                       | `M`                      | With audio linked             |
| Back                       | `Backspace`              | **Back** button               |

Shortcuts read from the PIANO 2.0.0 code (lyrics editor and module shortcuts). Keys without `Ctrl` do not work while the cursor is in a text field; click outside the field before using them.

## Common problems

| Problem                             | What to do                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Lyric does not appear after pasting | Click **Apply changes** in the **Edit lyrics** window before closing it.                               |
| Mark is disabled                    | Click **Add audio** and play the audio: **Mark** and **End** only work while the audio is playing.     |
| Mark does not record                | Confirm audio is playing when you click **Mark** and focus is not on a text field.                     |
| Background does not project         | Use a direct image address or **Upload background image**; remove and upload again if it doesn't load. |
| Layout does not change              | Click **Layout** in the header and choose **Piano**, **Classic**, or **Slides**.                       |

<!-- piano-dev-note-start -->

---

> Validated on PIANO 2.0.0 (commit 3afa58f1; labels and shortcuts checked against the code of commit 3afa58f1) on Linux, 24/12/2026. Demo data without PII.

<!-- piano-dev-note-end -->
