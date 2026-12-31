<!-- GERADO por scripts/guide-sync.mjs a partir de Piano-Louvor-JA/site@aac02b91 — NÃO EDITAR (edição manual = teste falha) -->
---
title: Guide de l'Éditeur de paroles
description: Apprenez à créer des paroles de cantiques dans l'Éditeur de paroles de PIANO LouvorJA (dispositions Piano, Classique et Diapositives) pas à pas, sans aide extérieure.
nav_order: 7
platform: app
reviewed_at: 2026-12-24
toc: true
translation_review: pending-native
---

# Guide de l'Éditeur de paroles

Créez et modifiez des paroles de cantiques pour la projection pendant le culte avec l'Éditeur de paroles de PIANO LouvorJA (Piano, Classique ou Diapositives). Ce guide montre chaque étape avec des captures de l'application réelle.

> **Avant de commencer :** ce guide s'applique aux dispositions **Piano**, **Classique** et **Diapositives**. Les captures montrent l'interface en portugais ; les noms des boutons dans le texte suivent la langue de l'application.

## De quoi s'agit-il

L'Éditeur de paroles est l'écran de PIANO qui organise des paroles par strophes, marque l'instant de début et de fin de chaque phrase (avec l'audio) et projette le texte synchronisé. Tout est enregistré localement sur votre ordinateur.

## Avant de commencer

1. Ouvrez PIANO sur l'ordinateur qui gère le culte.
2. Ouvrez l'**Éditeur de paroles** depuis le Centre multimédia.
3. S'il n'y a pas encore de chant ouvert, l'éditeur affiche **Commencez ici** : cliquez sur **Créer une collection** (ou sur **Nouveau single** pour un chant isolé).
4. Avec le chant ouvert, utilisez **Nouvelle strophe** et **Modifier les paroles** pour écrire les paroles.

> Chaque single conserve ses propres paroles, son arrière-plan et ses repères de temps.

## 1. Créer une collection ou un chant

<img src="/img/docs-editor/editor-abrir-colecao.png" alt="Créer une collection dans l'éditeur PIANO" width="1280" height="800" loading="lazy">

1. Cliquez sur **Créer une collection**, saisissez le nom et confirmez.
2. Cliquez sur **Nouveau single**, saisissez le nom du chant et confirmez.

## 2. Coller ou modifier toutes les paroles

<img src="/img/docs-editor/editor-colar-letra.png" alt="Coller le bloc de paroles dans l'éditeur" width="1280" height="800" loading="lazy">

Vous pouvez coller ou modifier les paroles entières d'un coup. Chaque ligne est une phrase (une diapositive) ; une ligne vide sépare les strophes.

1. Dans l'éditeur, cliquez sur **Modifier les paroles**.
2. Collez les paroles par-dessus ou modifiez le texte déjà présent.
3. Vérifiez l'aperçu et cliquez sur **Appliquer les modifications**.

Chaque phrase devient un bloc modifiable de l'éditeur. Les phrases que vous ne touchez pas conservent leur temps et leur arrière-plan.

## 3. Modifier une strophe

<img src="/img/docs-editor/editor-editar-estrofe.png" alt="Modifier une strophe dans l'éditeur" width="1280" height="800" loading="lazy">

Cliquez sur n'importe quelle strophe pour la modifier :

- **Texte de la phrase** : écrivez ou collez ce que vous voulez changer.
- **Início** et **Fim** : champs de temps au format `MM:SS.mmm` ; vous pouvez les saisir ou les marquer pendant la lecture de l'audio (étape 4). Ces deux libellés apparaissent toujours en portugais à l'écran de l'application, quelle que soit la langue.
- **Enregistrer** : enregistre les modifications de la phrase.
- **Supprimer la strophe** (icône de corbeille) : supprime la phrase.

> Les boutons de marquage du temps n'apparaissent que lorsque le chant a de l'audio et ne fonctionnent que pendant la lecture de l'audio.

## 4. Marquer le temps

<img src="/img/docs-editor/editor-marcar-tempo.png" alt="Marquer le temps des paroles" width="1280" height="800" loading="lazy">

Le marqueur synchronise les paroles avec l'audio.

1. Cliquez sur **Ajouter l'audio** et choisissez le fichier audio (MP3) du chant.
2. Lancez l'audio avec le bouton de lecture du lecteur.
3. Quand la phrase commence, cliquez sur **Marquer** (ou appuyez sur `Enter`).
4. Quand la phrase se termine, cliquez sur **Fim** (ou appuyez sur `Shift + Enter`).
5. Si vous avez marqué au mauvais moment, cliquez sur l'icône de flèche retour à côté de **Marquer** : elle recule de 1 s depuis le début marqué et réenregistre (l'info-bulle de l'icône est en portugais).
6. Répétez pour chaque phrase et cliquez sur **Enregistrer**.

Le lecteur affiche le temps courant ; le début et la fin apparaissent dans les champs de temps de la phrase.

## 5. Arrière-plan

<img src="/img/docs-editor/editor-fundo.png" alt="Définir l'arrière-plan des paroles" width="1280" height="800" loading="lazy">

Définissez l'arrière-plan des paroles (projection) :

- Collez l'adresse de l'image dans le champ **Arrière-plan (URL de l'image)** de la phrase ; ou
- Cliquez sur **Envoyer une image de fond** (icône d'envoi) et sélectionnez une image de votre ordinateur (elle apparaît comme **Image locale**).

Vous pouvez utiliser un arrière-plan différent pour chaque phrase. Pour le retirer, cliquez sur **Retirer l’image de fond**.

## 6. Écouter / aperçu et commandes du lecteur

<img src="/img/docs-editor/editor-previa-player.png" alt="Aperçu et lecteur" width="1280" height="800" loading="lazy">

Le lecteur commande l'aperçu et les repères :

- ▶️ / ⏸️ : lance ou met en pause l'audio.
- 🔊 : règle le volume.
- 🔇 : coupe / rétablit le son.
- Barre de position : faites glisser pour changer le temps courant.
- Avec la disposition **Piano**, l'icône pour masquer le lecteur (ou la touche `K`) ne laisse que le lecteur flottant ; pour revenir, utilisez le bouton de restauration du lecteur flottant ou appuyez de nouveau sur `K`. Avec les dispositions **Classique** et **Diapositives**, le lecteur est fixe et `K` n'a aucun effet.

Utilisez l'aperçu avant d'enregistrer pour vérifier les repères et l'arrière-plan.

## 7. Changer de disposition (Piano / Classique / Diapositives)

<img src="/img/docs-editor/editor-trocar-layout.png" alt="Changer la disposition de l'éditeur" width="1280" height="800" loading="lazy">

<img src="/img/docs-editor/editor-layout-slides.png" alt="Disposition Diapositives de l'éditeur" width="1280" height="800" loading="lazy">

Dans l'en-tête de l'éditeur, cliquez sur **Disposition** et choisissez **Piano**, **Classique** ou **Diapositives**. Les paroles et les repères sont conservés ; seule la disposition de l'écran de l'éditeur change.

## Raccourcis de l'éditeur

| Action                          | Raccourci (Windows/Linux) | Remarque                                |
| ------------------------------- | ------------------------- | --------------------------------------- |
| Nouvelle strophe                | `Ctrl + N`                | Bouton **Nouvelle strophe**             |
| Afficher / masquer les paroles  | `Ctrl + L`                | Panneau **Paroles**                     |
| Lecture / pause                 | `Espace`                  | Seulement avec un audio associé         |
| Marquer le début de la phrase   | `Enter`                   | Pendant la lecture de l'audio           |
| Marquer la fin de la phrase     | `Shift + Enter`           | Pendant la lecture de l'audio           |
| Phrase précédente / suivante    | `↑` / `↓`                 | Déplace la phrase active                |
| Reculer / avancer l'audio       | `←` / `→`                 | 2 s ; avec `Shift`, 100 ms              |
| Lecteur flottant                | `K`                       | Disposition Piano seulement, avec audio |
| Masquer / afficher les panneaux | `J`                       | Panneau latéral de l'éditeur            |
| Volume − / +                    | `-` / `+`                 | 10 % par appui                          |
| Muet                            | `M`                       | Avec un audio associé                   |
| Retour                          | `Backspace`               | Bouton **Retour**                       |

Raccourcis lus dans le code de PIANO 2.0.0 (éditeur de paroles et raccourcis de module). Les touches sans `Ctrl` ne fonctionnent pas tant que le curseur est dans un champ de texte ; cliquez en dehors du champ avant de les utiliser.

## Problèmes courants

| Problème                                     | Que faire                                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Les paroles n'apparaissent pas après collage | Cliquez sur **Appliquer les modifications** dans la fenêtre **Modifier les paroles** avant de la fermer.                  |
| Marquer est désactivé                        | Cliquez sur **Ajouter l'audio** et lancez l'audio : **Marquer** et **Fim** ne fonctionnent que pendant la lecture.        |
| Le repère ne s'enregistre pas                | Vérifiez que l'audio est en lecture quand vous cliquez sur **Marquer** et que le focus n'est pas dans un champ de texte.  |
| L'arrière-plan ne se projette pas            | Utilisez l'adresse directe de l'image ou **Envoyer une image de fond** ; retirez-la et renvoyez-la si elle ne charge pas. |
| La disposition ne change pas                 | Cliquez sur **Disposition** dans l'en-tête et choisissez **Piano**, **Classique** ou **Diapositives**.                    |

<!-- piano-dev-note-start -->

---

> Validé sur PIANO 2.0.0 (commit 3afa58f1 ; libellés et raccourcis vérifiés dans le code du commit 3afa58f1) sous Linux, 24/12/2026. Données de démonstration sans PII.

<!-- piano-dev-note-end -->
