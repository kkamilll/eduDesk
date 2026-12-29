# Hosting

Aplikacja potrzebuje serwera i trwałego dysku na bazę SQLite. GitHub Pages, Vercel i Netlify się nie nadają: nie uruchomią serwera i nie zachowają bazy. Na GitHub Pages działa tylko [demo](https://kkamilll.github.io/eduDesk/) z fikcyjnymi danymi w przeglądarce.

## Porównanie

| | Na komputerze (teraz) | Własny serwer (VPS) | Render, Railway, Fly.io | Później: kilka serwerów |
| --- | --- | --- | --- | --- |
| Baza | SQLite | SQLite | SQLite na płatnym trwałym dysku | PostgreSQL, np. Neon lub Supabase |
| Gdzie są dane | `server/data/school.db` | wolumen Dockera; ścieżka w `DB_PATH` | dysk podłączony do usługi | w usłudze bazodanowej |
| HTTPS | niepotrzebny | Caddy | jest | jest |
| Zmiany w kodzie | nie | nie | nie | tak: `server/src/db/` i zapytania w `server/src/` |

SQLite to jeden plik obsługiwany przez samą aplikację, więc nie trzeba instalować ani opłacać serwera bazy. Wystarcza, dopóki aplikacja działa w jednej kopii.

## Opcja A: własny serwer (VPS) z Dockerem (zalecana)

1. Pobierz kod:

```bash
git clone https://github.com/kkamilll/eduDesk.git
cd eduDesk
```

2. Utwórz plik `.env` z adresem strony i pierwszym kontem. Konta demo w produkcji nie powstają, więc bez niego nie da się zalogować. Hasło weź w apostrofy:

```bash
CLIENT_ORIGIN=https://dziennik.example.com
ADMIN_EMAIL=admin@example.com
ADMIN_NAME='Jan Kowalski'
ADMIN_PASSWORD='tu-wpisz-silne-haslo'
```

3. Uruchom:

```bash
docker compose up -d --build
```

4. HTTPS zapewni [Caddy](https://caddyserver.com/), który sam pobiera certyfikat. W `Caddyfile`:

```
dziennik.example.com {
  reverse_proxy 127.0.0.1:3002
}
```

Bez HTTPS nie da się zalogować, bo ciasteczko sesji jest wysyłane tylko przez szyfrowane połączenie.

Aktualizacja: `git pull`, potem `docker compose up -d --build`. Dane zostają w wolumenie.

## Opcja B: Render, Railway lub Fly.io

1. Utwórz usługę z tego repozytorium na podstawie `Dockerfile`.
2. Podłącz trwały dysk pod `/app/data`. Bez niego baza zniknie po restarcie. Przy błędzie zapisu sprawdź uprawnienia dysku, bo aplikacja działa jako użytkownik `node`.
3. Ustaw `CLIENT_ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` i `TRUST_PROXY=true`.
4. Adres do sprawdzania stanu: `/api/health`.

## Po wdrożeniu

- Zaloguj się i ustaw własne hasło, system sam o to poprosi. Potem usuń `ADMIN_PASSWORD` z ustawień.
- Jeśli konto nie powstało, sprawdź logi. Hasło musi mieć min. 10 znaków, małą i wielką literę, cyfrę i znak specjalny.
- Uruchamiaj tylko jedną kopię aplikacji na tej samej bazie.
- Baza zawiera dane osobowe uczniów. Zanim wpiszesz prawdziwe dane, uzgodnij ze szkołą zasady ich przetwarzania (RODO).

## Kopie zapasowe

Aplikacja nie robi ich sama. Kopia przy Dockerze, z krótką przerwą w działaniu:

```bash
docker compose stop
docker compose cp edudesk:/app/data ./kopia-baza
docker compose start
```

Kopie trzymaj poza serwerem i poza repozytorium.
