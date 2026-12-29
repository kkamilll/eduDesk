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

Import z CSV, semestry i liczenie średniej: [docs/zasady.md](docs/zasady.md).

## Uruchomienie

Wymaga Node.js 24.

```bash
npm run install:all
npm run build
npm start    # http://127.0.0.1:3002
```

| Komenda | Opis |
| --- | --- |
| `npm run dev:server` i `npm run dev:client` | Praca nad kodem, w dwóch terminalach (`http://localhost:5174`) |
| `npm test` | Testy API, bezpieczeństwa i demo |
| `npm run build:demo` | Buduje demo do katalogu `dist-demo/` |

| Konto demo | E-mail | Hasło |
| --- | --- | --- |
| Administrator | `admin@szkola.local` | `Admin!Szkola2026` |
| Nauczyciel (wychowawca 1A) | `nauczyciel@szkola.local` | `Nauczyciel!2026` |
| Uczeń | `uczen@szkola.local` | `Uczen!Szkola2026` |
| Rodzic | `rodzic@szkola.local` | `Rodzic!Szkola2026` |

Dane demo powstają przy pierwszym uruchomieniu w `server/data/school.db`. Aby zacząć od nowa, zatrzymaj serwer i usuń ten katalog.

## Konfiguracja

Skopiuj [`.env.example`](.env.example) do `.env`.

| Zmienna | Opis |
| --- | --- |
| `NODE_ENV` | `production` na serwerze; bez tego działają konta demo, tylko na `127.0.0.1` |
| `CLIENT_ORIGIN` | Adres strony z HTTPS; wymagany w produkcji |
| `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` | Pierwsze konto administratora w produkcji |
| `TRUST_PROXY`, `COOKIE_SECURE` | `true` za Nginx lub Caddy z HTTPS |
| `HOST`, `PORT` | Adres i port nasłuchu |
| `DB_PATH` | Plik bazy, domyślnie `server/data/school.db` |
| `SESSION_TTL_HOURS` | Czas sesji w godzinach, domyślnie 12 |

W produkcji serwer nie uruchomi się na bazie z kontami demo.

## Hosting

| | Gdzie | Baza | Co trzeba zrobić |
| --- | --- | --- | --- |
| **Teraz** | GitHub Pages (demo) | SQLite w przeglądarce, fikcyjne dane | nic, publikuje się po `git push` |
| **Teraz** | Na komputerze | SQLite | patrz Uruchomienie |
| **Może być** | Własny serwer (VPS) | SQLite | Docker, domena i HTTPS (Caddy) |
| **Może być** | Render, Railway, Fly.io | SQLite | podłączyć repozytorium i płatny trwały dysk |
| **Później** | Kilka serwerów | PostgreSQL, np. Neon lub Supabase | zmiany w kodzie zapytań do bazy |

Uruchomienie na serwerze, po wpisaniu adresu i pierwszego konta w `.env` (baza zostaje w trwałym wolumenie):

```bash
docker compose up -d --build
```

Krok po kroku (HTTPS, pierwsze konto, Render, kopie): [docs/hosting.md](docs/hosting.md). Plany: [TODO.md](TODO.md).

## Bezpieczeństwo

Hasła haszowane scryptem, blokada po 5 błędnych próbach, która nie zdradza, czy konto istnieje, limity żądań, wymuszona zmiana hasła nadanego przez administratora, sesje po stronie serwera, ochrona CSRF, uprawnienia sprawdzane przy każdym żądaniu, zapytania parametryzowane, nagłówki CSP, dziennik audytu i eksport CSV zabezpieczony przed formułami.

## Budowa

React 19, Vite, Tailwind CSS 4, Express 5, Zod i wbudowane w Node.js SQLite. Demo uruchamia ten sam kod serwera w przeglądarce dzięki [sql.js](https://github.com/sql-js/sql.js).

```
client/        interfejs
client/demo/   wersja działająca w przeglądarce (GitHub Pages)
server/        API, baza, testy
```

## Autor i licencja

[Kamil](https://github.com/kkamilll). Licencja [MIT](LICENSE).
