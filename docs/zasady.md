# Import uczniów i zasady oceniania

## Import uczniów

Administracja → Konta → Import uczniów. Plik CSV potrzebuje nagłówków `Imię`, `Nazwisko` (albo `Imię i nazwisko`), `E-mail` i `Klasa`; klasy muszą już istnieć. Limit to 500 wierszy. Istniejące adresy są pomijane, a hasła początkowe można pobrać tylko raz, zaraz po imporcie.

Hasło nadane przez administratora (nowe konto, import, reset) trzeba zmienić przy pierwszym logowaniu. Do tego czasu serwer nie udostępnia żadnych danych.

## Zasady

- Semestr 1 trwa od września do stycznia, semestr 2 od lutego do sierpnia.
- Plus podnosi ocenę o 0,5, minus obniża o 0,25. Średnia z przedmiotu jest ważona.
- Oceny semestralne i końcowe (1-6) wystawia nauczyciel; średnia jest tylko podpowiedzią. Semestr 2 otwiera się w lutym, a po zmianie roku szkolnego oceny z poprzedniego są zamknięte.
- Zachowanie (od wzorowego do nagannego) ma te same okresy i nie wlicza się do średniej.
- Godziny lekcji są w `server/src/utils/school.js`.
