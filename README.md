# EduDesk

[![Testy](https://github.com/kkamilll/eduDesk/actions/workflows/ci.yml/badge.svg)](https://github.com/kkamilll/eduDesk/actions/workflows/ci.yml)

System szkolny: dziennik ocen, frekwencja, plan lekcji, terminarz i ogłoszenia.

**[Demo na żywo](https://kkamilll.github.io/eduDesk/)** - działa w przeglądarce, na fikcyjnych danych, od razu na koncie administratora.

![Dziennik ocen](docs/screenshot.png)

## Funkcje

| Rola | Co może |
| --- | --- |
| **Administrator** | konta, import uczniów z CSV, klasy, przedmioty, przydziały nauczycieli, plan lekcji, dziennik audytu |
| **Nauczyciel** | oceny z wagami, oceny semestralne i końcowe, eksport CSV, sprawdzanie obecności, terminy, ogłoszenia dla klasy; wychowawca także usprawiedliwia nieobecności oraz wystawia ocenę z zachowania i drukuje zestawienie ocen klasy |
| **Uczeń** | własne oceny i średnie, frekwencja, plan, terminy, ogłoszenia |
| **Rodzic** | to samo dla każdego ze swoich dzieci |

- Plan wykrywa konflikty klasy, nauczyciela i sali.
- Nauczyciel przedmiotu widzi tylko swój przedmiot, wychowawca wszystkie oceny swojej klasy.
- Zmiana planu lub nauczyciela nie usuwa ocen ani frekwencji.

## Uruchomienie

Wymaga Node.js 24.

```bash
npm run install:all
npm run build
npm start    # http://127.0.0.1:3002
```

Praca nad kodem: `npm run dev:server` i `npm run dev:client` w dwóch terminalach (http://localhost:5174). Testy API, bezpieczeństwa i demo: `npm test`. Budowanie demo do katalogu `dist-demo/`: `npm run build:demo`.

| Konto demo | E-mail | Hasło |
| --- | --- | --- |
| Administrator | `admin@szkola.local` | `Admin!Szkola2026` |
| Nauczyciel (wychowawca 1A) | `nauczyciel@szkola.local` | `Nauczyciel!2026` |
| Uczeń | `uczen@szkola.local` | `Uczen!Szkola2026` |
| Rodzic | `rodzic@szkola.local` | `Rodzic!Szkola2026` |

Dane demo powstają przy pierwszym uruchomieniu w `server/data/school.db`. Aby zacząć od nowa, zatrzymaj serwer i usuń ten katalog.

## Konfiguracja

Skopiuj `.env.example` do `.env`. Na serwerze ustaw `NODE_ENV=production`, `CLIENT_ORIGIN` (adres HTTPS), `TRUST_PROXY=true`, `COOKIE_SECURE=true` oraz `ADMIN_EMAIL` i `ADMIN_PASSWORD` dla pierwszego konta. Konta demo wtedy nie powstają.

Bez `NODE_ENV=production` serwer działa tylko na `127.0.0.1`, a w produkcji nie uruchomi się bez `CLIENT_ORIGIN` ani na bazie z kontami demo.

## Hosting

GitHub Pages uruchamia tylko demo: dane są w pamięci karty i znikają po odświeżeniu. Demo publikuje się po każdym `git push` do `main`, jeśli w repozytorium ustawiono Settings → Pages → Source: **GitHub Actions**. Prawdziwy dziennik wymaga serwera z Node.js, trwałego dysku na bazę SQLite i HTTPS.

## Bezpieczeństwo

Hasła haszowane scryptem, blokada po 5 błędnych próbach, która nie zdradza, czy konto istnieje, limity żądań, sesje po stronie serwera, ochrona CSRF, uprawnienia sprawdzane przy każdym żądaniu, zapytania parametryzowane, nagłówki CSP, dziennik audytu i eksport CSV zabezpieczony przed formułami.

## Import uczniów

Administracja → Konta → Import uczniów. Plik CSV potrzebuje nagłówków `Imię`, `Nazwisko` (albo `Imię i nazwisko`), `E-mail` i `Klasa`; klasy muszą już istnieć. Limit to 500 wierszy. Istniejące adresy są pomijane, a hasła początkowe można pobrać tylko raz, zaraz po imporcie.

Hasło nadane przez administratora (nowe konto, import, reset) trzeba zmienić przy pierwszym logowaniu. Do tego czasu serwer nie udostępnia żadnych danych.

## Zasady

- Semestr 1 trwa od września do stycznia, semestr 2 od lutego do sierpnia.
- Plus podnosi ocenę o 0,5, minus obniża o 0,25. Średnia z przedmiotu jest ważona.
- Oceny semestralne i końcowe (1-6) wystawia nauczyciel; średnia jest tylko podpowiedzią. Semestr 2 otwiera się w lutym, a po zmianie roku szkolnego oceny z poprzedniego są zamknięte.
- Zachowanie (od wzorowego do nagannego) ma te same okresy i nie wlicza się do średniej.
- Godziny lekcji są w `server/src/utils/school.js`.

## Budowa

React 19, Vite, Tailwind CSS 4, Express 5, Zod i wbudowane w Node.js SQLite. Demo uruchamia ten sam kod serwera w przeglądarce dzięki [sql.js](https://github.com/sql-js/sql.js).

```
client/        interfejs
client/demo/   wersja działająca w przeglądarce (GitHub Pages)
server/        API, baza, testy
```

## Autor

[Kamil](https://github.com/kkamilll)
