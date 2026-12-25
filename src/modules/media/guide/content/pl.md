<!-- GERADO por scripts/guide-sync.mjs a partir de Piano-Louvor-JA/site@aac02b91 — NÃO EDITAR (edição manual = teste falha) -->
---
title: Przewodnik po Edytorze tekstu
description: Dowiedz się krok po kroku, jak tworzyć teksty pieśni w Edytorze tekstu PIANO LouvorJA (układy Piano, Klasyczny i Slajdy), bez zewnętrznej pomocy.
nav_order: 7
platform: app
reviewed_at: 2026-12-24
toc: true
translation_review: pending-native
---

# Przewodnik po Edytorze tekstu

Twórz i edytuj teksty pieśni do wyświetlania podczas nabożeństwa w Edytorze tekstu PIANO LouvorJA (Piano, Klasyczny oraz Slajdy). Ten przewodnik pokazuje każdy krok na zrzutach ekranu prawdziwej aplikacji.

> **Zanim zaczniesz:** ten przewodnik dotyczy układów **Piano**, **Klasyczny** i **Slajdy**. Zrzuty ekranu pokazują interfejs po portugalsku; nazwy przycisków w tekście odpowiadają językowi aplikacji.

## Czym jest

Edytor tekstu to ekran PIANO, który porządkuje tekst według zwrotek, zaznacza moment początku i końca każdej frazy (z dźwiękiem) i wyświetla zsynchronizowany tekst. Wszystko jest zapisywane lokalnie na Twoim komputerze.

## Zanim zaczniesz

1. Otwórz PIANO na komputerze, który obsługuje nabożeństwo.
2. Otwórz **Edytor tekstu** z Centrum multimediów.
3. Jeśli nie ma jeszcze otwartej pieśni, edytor wyświetla **Zacznij tutaj**: kliknij **Utwórz kolekcję** (lub **Nowy singiel** dla pojedynczej pieśni).
4. Mając otwartą pieśń, użyj **Nowa zwrotka** i **Edytuj tekst**, aby wpisać tekst.

> Każdy singiel ma własny tekst, tło i znaczniki czasu.

## 1. Utworzenie kolekcji lub pieśni

<img src="/img/docs-editor/editor-abrir-colecao.png" alt="Tworzenie kolekcji w edytorze PIANO" width="1280" height="800" loading="lazy">

1. Kliknij **Utwórz kolekcję**, wpisz nazwę i potwierdź.
2. Kliknij **Nowy singiel**, wpisz nazwę pieśni i potwierdź.

## 2. Wklejanie lub edycja całego tekstu

<img src="/img/docs-editor/editor-colar-letra.png" alt="Wklejanie bloku tekstu w edytorze" width="1280" height="800" loading="lazy">

Cały tekst możesz wkleić lub edytować za jednym razem. Każdy wiersz to fraza (jeden slajd); pusty wiersz oddziela zwrotki.

1. W edytorze kliknij **Edytuj tekst**.
2. Wklej tekst na wierzch lub edytuj tekst, który już tam jest.
3. Sprawdź podgląd i kliknij **Zastosuj zmiany**.

Każda fraza staje się edytowalnym blokiem edytora. Frazy, których nie ruszysz, zachowują czas i tło.

## 3. Edycja zwrotki

<img src="/img/docs-editor/editor-editar-estrofe.png" alt="Edycja zwrotki w edytorze" width="1280" height="800" loading="lazy">

Kliknij dowolną zwrotkę, aby ją edytować:

- **Tekst frazy**: wpisz lub wklej to, co chcesz zmienić.
- **Início** i **Fim**: pola czasu w formacie `MM:SS.mmm`; możesz je wpisać lub zaznaczyć podczas odtwarzania dźwięku (krok 4). Te dwie etykiety zawsze pojawiają się po portugalsku na ekranie aplikacji, w każdym języku.
- **Zapisz**: zapisuje zmiany frazy.
- **Usuń zwrotkę** (ikona kosza): usuwa frazę.

> Przyciski zaznaczania czasu pojawiają się dopiero, gdy pieśń ma dźwięk, i działają tylko podczas odtwarzania dźwięku.

## 4. Zaznaczanie czasu

<img src="/img/docs-editor/editor-marcar-tempo.png" alt="Zaznaczanie czasu tekstu" width="1280" height="800" loading="lazy">

Znacznik synchronizuje tekst z dźwiękiem.

1. Kliknij **Dodaj audio** i wybierz plik audio (MP3) pieśni.
2. Odtwórz dźwięk przyciskiem odtwarzania w odtwarzaczu.
3. Gdy fraza się zaczyna, kliknij **Oznacz** (lub naciśnij `Enter`).
4. Gdy fraza się kończy, kliknij **Fim** (lub naciśnij `Shift + Enter`).
5. Jeśli zaznaczono w złym momencie, kliknij ikonę strzałki wstecz obok **Oznacz**: cofa o 1 s od zaznaczonego początku i nagrywa ponownie (podpowiedź ikony jest po portugalsku).
6. Powtórz dla każdej frazy i kliknij **Zapisz**.

Odtwarzacz pokazuje bieżący czas; początek i koniec pojawiają się w polach czasu frazy.

## 5. Tło

<img src="/img/docs-editor/editor-fundo.png" alt="Ustawianie tła tekstu" width="1280" height="800" loading="lazy">

Ustaw tło tekstu (wyświetlanie):

- Wklej adres obrazu w polu **Tło (URL obrazu)** frazy; lub
- Kliknij **Wyślij obraz tła** (ikona wysyłania) i wybierz obraz z komputera (pojawi się jako **Obraz lokalny**).

Możesz użyć innego tła dla każdej frazy. Aby je usunąć, kliknij **Usuń obraz tła**.

## 6. Odsłuch / podgląd i sterowanie odtwarzaczem

<img src="/img/docs-editor/editor-previa-player.png" alt="Podgląd i odtwarzacz" width="1280" height="800" loading="lazy">

Odtwarzacz steruje podglądem i znacznikami:

- ▶️ / ⏸️: uruchamia lub wstrzymuje dźwięk.
- 🔊: reguluje głośność.
- 🔇: wycisza / włącza dźwięk.
- Pasek położenia: przeciągnij, aby zmienić bieżący czas.
- W układzie **Piano** ikona ukrywania odtwarzacza (lub klawisz `K`) zostawia tylko odtwarzacz pływający; aby wrócić, użyj przycisku przywracania odtwarzacza pływającego lub ponownie naciśnij `K`. W układach **Klasyczny** i **Slajdy** odtwarzacz jest stały, a klawisz `K` nie działa.

Użyj podglądu przed zapisaniem, aby sprawdzić znaczniki i tło.

## 7. Zmiana układu (Piano / Klasyczny / Slajdy)

<img src="/img/docs-editor/editor-trocar-layout.png" alt="Zmiana układu edytora" width="1280" height="800" loading="lazy">

<img src="/img/docs-editor/editor-layout-slides.png" alt="Układ Slajdy edytora" width="1280" height="800" loading="lazy">

W nagłówku edytora kliknij **Układ** i wybierz **Piano**, **Klasyczny** lub **Slajdy**. Tekst i znaczniki zostają zachowane; zmienia się tylko rozmieszczenie elementów ekranu edytora.

## Skróty edytora

| Akcja                           | Skrót (Windows/Linux) | Uwaga                           |
| ------------------------------- | --------------------- | ------------------------------- |
| Nowa zwrotka                    | `Ctrl + N`            | Przycisk **Nowa zwrotka**       |
| Pokaż / ukryj tekst             | `Ctrl + L`            | Panel **Tekst**                 |
| Odtwarzaj / pauza               | `Spacja`              | Tylko z podłączonym dźwiękiem   |
| Zaznacz początek frazy          | `Enter`               | Podczas odtwarzania dźwięku     |
| Zaznacz koniec frazy            | `Shift + Enter`       | Podczas odtwarzania dźwięku     |
| Poprzednia / następna fraza     | `↑` / `↓`             | Przesuwa aktywną frazę          |
| Przewiń dźwięk wstecz / naprzód | `←` / `→`             | 2 s; z `Shift` 100 ms           |
| Odtwarzacz pływający            | `K`                   | Tylko układ Piano i z dźwiękiem |
| Ukryj / pokaż panele            | `J`                   | Panel boczny edytora            |
| Głośność − / +                  | `-` / `+`             | 10% na naciśnięcie              |
| Wyciszenie                      | `M`                   | Z podłączonym dźwiękiem         |
| Wstecz                          | `Backspace`           | Przycisk **Wstecz**             |

Skróty odczytane z kodu PIANO 2.0.0 (edytor tekstu i skróty modułów). Klawisze bez `Ctrl` nie działają, gdy kursor jest w polu tekstowym; kliknij poza polem, zanim ich użyjesz.

## Częste problemy

| Problem                            | Co zrobić                                                                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Tekst nie pojawia się po wklejeniu | Kliknij **Zastosuj zmiany** w oknie **Edytuj tekst**, zanim je zamkniesz.                                   |
| Oznacz jest wyłączone              | Kliknij **Dodaj audio** i odtwórz dźwięk: **Oznacz** i **Fim** działają tylko podczas odtwarzania dźwięku.  |
| Znacznik się nie zapisuje          | Upewnij się, że dźwięk jest odtwarzany, gdy klikasz **Oznacz**, i że fokus nie jest w polu tekstowym.       |
| Tło nie jest wyświetlane           | Użyj bezpośredniego adresu obrazu lub **Wyślij obraz tła**; usuń i wyślij ponownie, jeśli się nie wczytuje. |
| Układ się nie zmienia              | Kliknij **Układ** w nagłówku i wybierz **Piano**, **Klasyczny** lub **Slajdy**.                             |

<!-- piano-dev-note-start -->

---

> Zweryfikowano w PIANO 2.0.0 (commit 3afa58f1; etykiety i skróty sprawdzone w kodzie commita 3afa58f1) na Linuksie, 24.12.2026. Dane demonstracyjne bez PII.

<!-- piano-dev-note-end -->
