<!-- GERADO por scripts/guide-sync.mjs a partir de Piano-Louvor-JA/site@aac02b91 — NÃO EDITAR (edição manual = teste falha) -->
---
title: Guía del Editor de letras
description: Aprende a crear letras de himnos en el Editor de letras de PIANO LouvorJA (diseños Piano, Clásico y Diapositivas) paso a paso, sin ayuda externa.
nav_order: 7
platform: app
reviewed_at: 2026-12-24
toc: true
translation_review: pending-native
---

# Guía del Editor de letras

Crea y edita letras de himnos para proyectarlas en el culto con el Editor de letras de PIANO LouvorJA (Piano, Clásico o Diapositivas). Esta guía muestra cada paso con capturas de la aplicación real.

> **Antes de empezar:** esta guía vale para los diseños **Piano**, **Clásico** y **Diapositivas**. Las capturas muestran la interfaz en portugués; los nombres de los botones en el texto siguen el idioma de la aplicación.

## Qué es

El Editor de letras es la pantalla de PIANO que organiza una letra por estrofas, marca el instante de inicio y fin de cada frase (con audio) y proyecta el texto sincronizado. Todo se guarda localmente en tu computadora.

## Antes de empezar

1. Abre PIANO en la computadora que opera el culto.
2. Abre el **Editor de letras** desde el Centro de medios.
3. Si todavía no hay ninguna canción abierta, el editor muestra **Empieza por aquí**: haz clic en **Crear colección** (o en **Nuevo single** para una canción suelta).
4. Con la canción abierta, usa **Nueva estrofa** y **Editar letra** para escribir la letra.

> Cada single guarda su propia letra, fondo y marcas de tiempo.

## 1. Crear colección o canción

<img src="/img/docs-editor/editor-abrir-colecao.png" alt="Crear colección en el editor de PIANO" width="1280" height="800" loading="lazy">

1. Haz clic en **Crear colección**, escribe el nombre y confirma.
2. Haz clic en **Nuevo single**, escribe el nombre de la canción y confirma.

## 2. Pegar o editar toda la letra

<img src="/img/docs-editor/editor-colar-letra.png" alt="Pegar el bloque de letra en el editor" width="1280" height="800" loading="lazy">

Puedes pegar o editar la letra completa de una vez. Cada línea es una frase (una diapositiva); una línea en blanco separa las estrofas.

1. En el editor, haz clic en **Editar letra**.
2. Pega la letra encima o edita el texto que ya está ahí.
3. Revisa la vista previa y haz clic en **Aplicar cambios**.

Cada frase se convierte en un bloque editable del editor. Las frases que no toques conservan su tiempo y su fondo.

## 3. Editar estrofa

<img src="/img/docs-editor/editor-editar-estrofe.png" alt="Editar estrofa en el editor" width="1280" height="800" loading="lazy">

Haz clic en cualquier estrofa para editarla:

- **Texto de la frase**: escribe o pega lo que quieras cambiar.
- **Início** y **Fim**: campos de tiempo con el formato `MM:SS.mmm`; puedes escribirlos o marcarlos con el audio en reproducción (paso 4). Estas dos etiquetas aparecen siempre en portugués en la pantalla de la aplicación, en cualquier idioma.
- **Guardar**: guarda los cambios de la frase.
- **Eliminar estrofa** (icono de papelera): elimina la frase.

> Los botones para marcar el tiempo solo aparecen cuando la canción tiene audio y solo funcionan con el audio en reproducción.

## 4. Marcar el tiempo

<img src="/img/docs-editor/editor-marcar-tempo.png" alt="Marcar el tiempo de la letra" width="1280" height="800" loading="lazy">

El marcador sincroniza la letra con el audio.

1. Haz clic en **Añadir audio** y elige el archivo de audio (MP3) de la canción.
2. Reproduce el audio con el botón de reproducir del reproductor.
3. Cuando empiece la frase, haz clic en **Marcar** (o pulsa `Enter`).
4. Cuando termine la frase, haz clic en **Fim** (o pulsa `Shift + Enter`).
5. Si marcaste a destiempo, haz clic en el icono de flecha hacia atrás junto a **Marcar**: retrocede 1 s desde el inicio marcado y vuelve a grabar (la sugerencia del icono está en portugués).
6. Repite para cada frase y haz clic en **Guardar**.

El reproductor muestra el tiempo actual; el inicio y el fin aparecen en los campos de tiempo de la frase.

## 5. Fondo

<img src="/img/docs-editor/editor-fundo.png" alt="Definir el fondo de la letra" width="1280" height="800" loading="lazy">

Define el fondo de la letra (proyección):

- Pega la dirección de la imagen en el campo **Fondo (URL de la imagen)** de la frase; o
- Haz clic en **Subir imagen de fondo** (icono de subida) y selecciona una imagen de tu computadora (aparece como **Imagen local**).

Puedes usar un fondo distinto para cada frase. Para quitarlo, haz clic en **Quitar imagen de fondo**.

## 6. Escuchar / vista previa y controles del reproductor

<img src="/img/docs-editor/editor-previa-player.png" alt="Vista previa y reproductor" width="1280" height="800" loading="lazy">

El reproductor controla la vista previa y las marcas:

- ▶️ / ⏸️: inicia o pausa el audio.
- 🔊: ajusta el volumen.
- 🔇: silencia / reactiva el sonido.
- Barra de posición: arrastra para cambiar el tiempo actual.
- En el diseño **Piano**, el icono de ocultar el reproductor (o la tecla `K`) deja solo el reproductor flotante; para volver, usa el botón de restaurar del reproductor flotante o pulsa `K` otra vez. En los diseños **Clásico** y **Diapositivas** el reproductor está fijo y `K` no tiene efecto.

Usa la vista previa antes de guardar para confirmar las marcas y el fondo.

## 7. Cambiar de diseño (Piano / Clásico / Diapositivas)

<img src="/img/docs-editor/editor-trocar-layout.png" alt="Cambiar el diseño del editor" width="1280" height="800" loading="lazy">

<img src="/img/docs-editor/editor-layout-slides.png" alt="Diseño Diapositivas del editor" width="1280" height="800" loading="lazy">

En la cabecera del editor, haz clic en **Diseño** y elige **Piano**, **Clásico** o **Diapositivas**. La letra y las marcas se conservan; solo cambia la disposición de la pantalla del editor.

## Atajos del editor

| Acción                     | Atajo (Windows/Linux) | Observación                         |
| -------------------------- | --------------------- | ----------------------------------- |
| Nueva estrofa              | `Ctrl + N`            | Botón **Nueva estrofa**             |
| Mostrar / ocultar letra    | `Ctrl + L`            | Panel **Letra**                     |
| Reproducir / pausar        | `Espacio`             | Solo con audio vinculado            |
| Marcar inicio de la frase  | `Enter`               | Con el audio en reproducción        |
| Marcar fin de la frase     | `Shift + Enter`       | Con el audio en reproducción        |
| Frase anterior / siguiente | `↑` / `↓`             | Mueve la frase activa               |
| Retroceder / avanzar audio | `←` / `→`             | 2 s; con `Shift`, 100 ms            |
| Reproductor flotante       | `K`                   | Solo en el diseño Piano y con audio |
| Ocultar / mostrar paneles  | `J`                   | Panel lateral del editor            |
| Volumen − / +              | `-` / `+`             | 10 % por pulsación                  |
| Silencio                   | `M`                   | Con audio vinculado                 |
| Volver                     | `Backspace`           | Botón **Volver**                    |

Atajos leídos del código de PIANO 2.0.0 (editor de letras y atajos de módulo). Las teclas sin `Ctrl` no funcionan mientras el cursor está en un campo de texto; haz clic fuera del campo antes de usarlas.

## Problemas comunes

| Problema                         | Qué hacer                                                                                                            |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| La letra no aparece tras pegarla | Haz clic en **Aplicar cambios** en la ventana **Editar letra** antes de cerrarla.                                    |
| Marcar está desactivado          | Haz clic en **Añadir audio** y reproduce el audio: **Marcar** y **Fim** solo funcionan con el audio en reproducción. |
| La marca no se guarda            | Confirma que el audio se está reproduciendo al hacer clic en **Marcar** y que el foco no está en un campo de texto.  |
| El fondo no se proyecta          | Usa la dirección directa de la imagen o **Subir imagen de fondo**; quítala y súbela de nuevo si no carga.            |
| El diseño no cambia              | Haz clic en **Diseño** en la cabecera y elige **Piano**, **Clásico** o **Diapositivas**.                             |

<!-- piano-dev-note-start -->

---

> Validado en PIANO 2.0.0 (commit 3afa58f1; etiquetas y atajos comprobados en el código del commit 3afa58f1) en Linux, 24/12/2026. Datos de demostración sin PII.

<!-- piano-dev-note-end -->
