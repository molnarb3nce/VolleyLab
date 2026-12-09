# VolleyLab

Röplabda mérkőzés-statisztika és taktikai szimulátor — BME *Szoftverfejlesztés MI támogatással* házi feladat.

Stack: **NestJS + Prisma + PostgreSQL**, **React + Vite + MUI**.

Specifikáció (frissítve a változtatási igénnyel): [`docs/specification.md`](docs/specification.md) (8 elfogadási feltétel).  
Fejlesztői részletes spec (nem kötelező beadás): [`project-context.md`](project-context.md).  
Adatbázis / séma / migráció: [`docs/database.md`](docs/database.md).  
MI / agent: [`AGENTS.md`](AGENTS.md), [`.cursor/rules/volleylab.mdc`](.cursor/rules/volleylab.mdc).

---

## Indítás

```bash
docker compose up -d
```

**Backend**

```bash
cd backend
copy .env.example .env
npm install
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```

API: `http://localhost:3000` — Swagger: `/api/docs`

**Frontend**

```bash
cd frontend
copy .env.example .env
npm install
npm run dev
```

UI: `http://localhost:5173` — `VITE_API_URL` = backend URL.

**Demo adatok:** lásd lent, [Demo adatok (seed)](#demo-adatok-seed).

**Deploy:** Railway — `backend/railway.toml`, `frontend/railway.toml` (compose csak helyi DB).

---

## Demo adatok (seed)

Egy paranccsal betölthető, újrafuttatható demo szezon (a `backend` mappában, futó Postgres mellett):

```bash
npm run db:seed          # = npx prisma db seed
```

Teljesen tiszta adatbázis + seed egyben: `npm run db:reset` (**minden** adatot töröl, csak helyi DB-n).

| Fiók (jelszó: `password123`) | Tartalom |
|------|----------|
| `coach@volleylab.local` | 6 csapat, 27 lezárt + 2 élő + 6 tervezett meccs, 14 taktika — **ezzel érdemes bemutatni** |
| `rival@volleylab.local` | 4 csapat (Bécs, Pozsony, Zágráb, Ljubljana), 8 lezárt + 1 élő + 2 tervezett meccs, 3 taktika |
| `assistant@volleylab.local` | 2 csapat, 3 lezárt + 1 tervezett meccs, 2 taktika |

Összesen 12 csapat (5-1, 6-2, 4-2), 156 játékos, 50 mérkőzés, ~35 000 esemény, 19 taktika. A labdamenetek szimuláltak (nyitás → fogadás → feladás → támadás → blokk / mezőny), a szettállás ezekből adódik, így a statisztika valósághű (pl. ~42% támadás-hatékonyság). Részletek: [`docs/database.md`](docs/database.md#seed).

**Mit érdemes megmutatni a seed adatokkal**

- **Home:** összesített statisztikák, top támadók, utolsó meccsek.
- **Matches:** a *Budapest Eagles vs Vienna Blockers* meccs élő (4. szett), ide lehet új eseményt rögzíteni (AF3); a lezárt meccseknél szettenkénti statisztika.
- **Tervezett meccsek kész felállással** (pl. *Budapest Eagles vs Danube Spikers*): rögtön indíthatók (PLANNED → IN_PROGRESS); a felállás elrontásával az AF4 hibaüzenete is megmutatható.
- **Teams → Budapest Eagles:** 13 fős keret; *Noémi Kovács* inaktív (soft delete), de a profiljában megmaradtak a korábbi statisztikái.
- **Tactics:** 5-1 / 6-2 / 4-2 taktikák, labdaútvonallal, párhuzamos (decoy) mozgással, blokk utáni kontrával. Más csapathoz rendelés: *Validate* (AF8).
- **Változtatási igény:** `rival@…` fiókkal belépve a coach meccsei olvashatók, de nem szerkeszthetők.

**Railway (deployolt) adatbázisra:** a saját gépről, a Railway Postgres szolgáltatás *Variables* fülén található **`DATABASE_PUBLIC_URL`** értékével (a belső `postgres.railway.internal` címet a saját gép nem éri el). A migrációkat a backend induláskor már lefuttatta.

```bash
cd backend
DATABASE_URL="postgresql://...railway..." npm run db:seed
# PowerShell: $env:DATABASE_URL="postgresql://..."; npm run db:seed
```

---

## Tesztek

```bash
cd backend
npm test              # unit — Postgres nélkül
npm run test:e2e      # integráció — Postgres :5432, séma: test (lásd backend/.env.test)
```

Legutóbbi futások (végleges verzió): unit **102/102**, e2e **116/116** — [`docs/evidence/unit-tests.txt`](docs/evidence/unit-tests.txt), [`docs/evidence/e2e-tests.txt`](docs/evidence/e2e-tests.txt).

---

## Elfogadási feltételek ↔ ellenőrzés

| # | Röviden | Ellenőrzés |
|---|---------|------------|
| 1 | Csapat, ≥6 játékos, mez, role | E2E: `teams-players.e2e-spec.ts`. Kézi: Teams → játékosok. |
| 2 | Mérkőzés, felállás, szett, mentés | E2E: `matches.e2e-spec.ts`, `sets-events.e2e-spec.ts`. |
| 3 | Esemény → stat, lezárás után összesítés | `statistics.spec.ts`, `statistics.e2e-spec.ts`; Player profile. |
| 4 | Hibás felállás elutasítva | `lineup.spec.ts`, `matches.e2e` (duplicate / missing slot). |
| 5 | Taktika 5-1 / 6-2 / 4-2, lépések | `formations.spec.ts`, `tactics.e2e-spec.ts`. |
| 6 | Animáció, ellenfél blokk | Kézi: Tactics → seed „Quick middle…” → **Play**. |
| 7 | Érvénytelen taktika | `tactic-rules.spec.ts`, validate API; pályán kívül → mentés 400; csapat választása esetén **Play** csak sikeres validate után. |
| 8 | Taktika más csapattal | `POST /tactics/:id/validate` — e2e + Auto-fill / Validate UI. |

**Rubrika (választott példák):** normál — attack kill test; határeset — blocked ≠ kill, 3 érintés `tactic-rules.spec.ts`; hibás bemenet — `event-rules.spec.ts`; regresszió — lenti változtatási igény e2e; bug demo — lentebb.

**Védés (≈2 perc):** live esemény + stat (AF3), hibás lineup (AF4); taktika Validate → Play (AF7–8).

---

## Változtatási igény (első → végleges)

**Követelmény:** Bármely user **olvashatja** a mérkőzéseket (lista, pont, lineup, stat, esemény); **módosítás** csak a tulajdonosnak.

**Kód:** `matches.service.ts` (`getMatch` vs `getOwnedMatch`), `GET /matches?mine=true`, `MatchesPage` / `MatchPage` read-only nem-tulajnak.

**Regresszió:** `npm run test:e2e -- --testPathPattern=matches.e2e` — teszt: *lists all matches but only the owner may edit*. Az esemény- és statisztika-olvasás e2e tesztjeit is az új szabályhoz igazítottuk (`sets-events.e2e-spec.ts`, `statistics.e2e-spec.ts`: más user olvashat 200, írni nem tud 404). A tárolt adatok megmaradnak: a változás csak jogosultsági logika, séma-migrációt nem igényelt.

*Ha a Moodle-ben más a pontos szöveg, a védésen azt mondd — a kód a fenti viselkedést valósítja.*

**Egyéb végleges:** taktika validate kapu a Play-nél (`TacticEditorPage.tsx`); quick match (localStorage); mobil UI; több seed taktika.

---

## MI — három döntési eset

Eszköz: **Cursor** (agent/chat). Fázisok: követelmény, implementáció, tesztelés.

### 1. Követelmény — taktika lépések slot-ban, nem player id-ben

**Probléma:** Két middle slot; role önmagában nem elég.  
**MI javaslat:** `TacticStep.slot` + validate-nél `assignments` map.  
**Döntés:** Elfogadva; közös `validateLineup` (`formations/lineup.ts`).  
**Ellenőrzés:** `tactics.e2e-spec.ts`, `TacticEditorPage.tsx`.

### 2. Implementáció — attack kill számolás

**Probléma:** Csak `ATTACK` + `KILL` lehet kill.  
**Döntés:** Elfogadva — `backend/src/statistics/statistics.ts`, `statistics.spec.ts`.  
**Ellenőrzés:** buggy/javított futás → [`docs/evidence/stats-buggy.txt`](docs/evidence/stats-buggy.txt), [`docs/evidence/stats-fixed.txt`](docs/evidence/stats-fixed.txt).

### 3. Tesztelés — taktika possession szabályok

**Probléma:** max 3 érintés, libero, blokk után új labda.  
**Döntés:** `validatePlay` a validate endpointon; mentés = court/step; play szabály + UI kapu.  
**Ellenőrzés:** `tactic-rules.spec.ts`, `TacticEditorPage.tsx`.

### Kiegészítés — végleges verzió előkészítése (Claude Code)

**Probléma:** a bemutatóhoz sok, konzisztens demo adat kell; a beadás előtt a követelmények ellenőrzése.  
**Eszköz / kontextus:** Claude Code; átadva a házi feladat követelményei, a spec PDF és a repó (`AGENTS.md`, `schema.prisma`, szabályfájlok).  
**MI javaslat:** labdamenet-szimuláción alapuló, újrafuttatható seed; a felállásokat és taktikákat a seed a *valódi* szabályfüggvényekkel (`validateLineup`, `validateSteps`, `validatePlay`) ellenőrzi, így nem kerülhet be olyan adat, amit az API elutasítana.  
**Ellenőrzés:** seed kétszeri futtatása (idempotens), API- és UI-ellenőrzés a betöltött adatokon; a teljes tesztkör futtatása közben kiderült, hogy 2 e2e teszt még a változtatási igény előtti szabályt (más user nem olvashat) várta — ezeket az új követelményhez igazítottuk, utána 116/116.

### Két munkamódszer összehasonlítása és a módszer korlátai

| Szempont | Cursor (IDE-be épített agent/chat) | Claude Code (terminál / felhő agent) |
|---|---|---|
| Mire használtam | Napi fejlesztés: követelményelemzés, modulonkénti implementáció, unit/e2e tesztek írása | Végleges verzió: követelmények ellenőrzése a PDF-ek alapján, demo seed, teljes tesztkör futtatása |
| Kontextus | A megnyitott fájlok + `.cursor/rules/volleylab.mdc`; kisebb, fókuszált változtatások | Az egész repó + `AGENTS.md` / `CLAUDE.md`; saját maga futtat parancsokat (Postgres, seed, tesztek, böngészős ellenőrzés) |
| Erőssége | Gyors iteráció a szerkesztőben, a diffet sorról sorra látom és azonnal javítom | Több lépéses feladatot végig visz és maga ellenőrzi (pl. a seed után API-hívásokkal és képernyőképpel nézte meg az adatokat) |
| Gyengesége | Csak arról tud, amit megmutatok neki; a más fájlokra gyakorolt hatást nekem kell észrevennem | Nagyobb, egyben érkező változtatás, amit utólag kell átnéznem; kevésbé látom a köztes lépéseket |

**Tapasztalat:** a jól körülhatárolt kódolási lépéseknél (egy szabály + a tesztje) a Cursor volt hatékonyabb, a repót átfogó ellenőrzésnél (követelmények ↔ kód ↔ tesztek) a Claude Code. Utóbbi találta meg, hogy 2 e2e teszt még a változtatási igény előtti szabályt várta.

**A módszer korlátai:** az MI mindkét esetben magabiztosan javasolhat hibás megoldást, ezért minden döntést teszttel vagy futtatással ellenőriztem (lásd a fenti esetek *Ellenőrzés* sorait). A zöld tesztek csak azt igazolják, amit a tesztek lefednek; a vizuális részeket (animáció, UI) kézzel néztem át. A seed adatok szimuláltak, nem valós mérkőzések.

---

## Teszt hibafeltárás (szándékos bug)

Szabály: csak `ATTACK` + `KILL` növeli a killt (`statistics.ts`).

**Hibás sor (demo):** `if (result !== 'ERROR') s.attack.kills++;`  
Futtatás: `cd backend && npx jest src/statistics` → 3 bukó teszt — teljes kimenet: `docs/evidence/stats-buggy.txt`.

**Javítás:** `if (result === 'KILL') s.attack.kills++;`  
→ 11/11 — `docs/evidence/stats-fixed.txt`.

*(Demonstrációs, nem valós fejlesztési hiba.)*