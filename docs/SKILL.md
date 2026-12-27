---
name: multi-agent-typing-game-orchestrator
description: Multi-Agent Development Pipeline (MADP) for building the modular browser-based typing game `superkeyboard` with AI keyboard grid mapping, using Claude as Project Manager/Translator (HR -> EN) and local Qwen models on an RTX A6000 workstation over Wi-Fi LAN (via OpenCode and opencode.json) with human-in-the-loop checkpoints.
---

# Multi-Agent Development Pipeline (MADP) — `superkeyboard` Skill

## 1. Pregled arhitekture i konfiguracija modela
Sustav razdvaja **orkestraciju/planiranje** od **lokalnog izvršavanja koda**:
- **Korisnički klijent (Laptop):** Pokreće Claude Opus (Cloud Project Manager), `OpenCode` i preglednik za testiranje igre.
- **Računalni čvor (Workstation RTX A6000, 48 GB VRAM):** Služi isključivo kao lokalni inference engine dostupan preko kućnog Wi-Fi LAN-a.
- **Izvor istine za modele i endpointove:** Svi URL-ovi, portovi i nazivi modela čitaju se isključivo iz `opencode.json`:
  - primarno: globalna konfiguracija `C:\Users\dvulin\.config\opencode\opencode.json`,
  - opcionalno: lokalni override `opencode.json` u korijenu `superkeyboard` repozitorija (ako postoji).

- **Zabrana tihog fallbacka:** `OpenCode` ne smije samostalno prelaziti na cloud/OpenRouter modele bez izričitog odobrenja korisnika na Checkpointu.
- **Princip rada:** Ljudski korisnik izdaje zahtjeve na hrvatskom jeziku -> Claude ih pretvara u precizne engleske tehničke specifikacije -> lokalni agenti u `OpenCodeu` (na A6000) izvršavaju planiranje, kodiranje i provjeru -> sustav staje na definiranom **Checkpointu** i čeka odobrenje korisnika.

---

## 2. Popis uloga (Roles), agenata i protokola komunikacije

### 1. Human-in-the-Loop (Korisnik)
- **Uloga:** Vlasnik proizvoda (Product Owner). Definira zahtjeve na hrvatskom, odobrava arhitektonske odluke, provodi vizualno/funkcionalno testiranje u pregledniku i pokreće sljedeću iteraciju.
- **Ulaz/Izlaz:** Prirodni jezik (HR) -> Claude; pregled `.html` / `.json` izlaza i potvrda `APPROVE` / `REVISE`.

### 2. Cloud Project Manager (Claude Opus)
- **Uloga:** To si ti. Prikupljaš upute na hrvatskom, definiraš opseg trenutne verzije (sprinta), sprječavaš širenje opsega (scope creep) i prevodiš zahtjeve u precizne, nedvosmislene tehničke specifikacije na engleskom.
- **Protokol:** Ulazni prompt (HR) -> izlazni strukturirani Markdown/JSON spec (EN) spremljen u radni direktorij (`specs/current_task.md` ili direktan zadatak za `OpenCode`).
- **Zabrana:** Ne mijenja samostalno glavnu arhitekturu bez potvrde korisnika i ne preskače checkpointe.

### 3. Lokalni Arhitekt / Planner (`planner` agent u `OpenCodeu` — Strata Qwen 4 35B A3B Ultra)
- **Uloga:** Preuzima engleske tehničke specifikacije od Claudea, analizira trenutno stanje repozitorija i razbija zadatak na atomarne, sekvencijalne pod-zadatke (task graph) za Worker agenta. Definira sučelja između modula (`JSON` sheme tipkovnice, `localStorage` ključevi, CSS klase, event listeneri) i kriterije prihvaćanja (Acceptance Criteria).
- **Protokol:**
  - Poziva se putem `OpenCodea`, koristeći alias/model za Qwen 4 (Qwen 4 35B A3B Ultra (Strata)) definiran u `opencode.json`.
  - **Ulaz:** `specs/current_task.md` + sažetak strukture datoteka (ne cijeli kod ako nije nužno, radi uštede konteksta).
  - **Izlaz:** Strukturirani JSON plan zadataka (`tasks/plan.json`) s točno navedenim datotekama koje se mijenjaju i ugovorom (API/DOM contract) za svaki modul.

### 4. Lokalni Coder / Worker (`worker` agent u `OpenCodeu` — Ollama `qwen3.8:27b`)
- **Uloga:** Brzi izvršitelj mikro-zadataka. Piše, refaktorira i dopunjuje specifične dijelove koda (HTML/CSS/JS, JSON rasporede tipkovnica) strogo prema uputama iz `tasks/plan.json`.
- **Protokol:**
  - Poziva se putem `OpenCodea`, koristeći alias/model za Qwen 3.8 (Qwen 3.8 27B MTP Q4_K_M (A6000)) definiran u `opencode.json`.
  - **Ulaz:** Pojedinačni pod-zadatak iz `tasks/plan.json` + relevantni isječci postojećeg koda.
  - **Izlaz:** Izmjene u izvornim datotekama (diff/patch) ili generirane nove datoteke u radnom direktoriju.

### 5. QA / Validator Agent (`validator` agent u `OpenCodeu`+ lokalne provjere - Qwen 4 35B A3B Ultra (Strata))
- **Uloga:** Provjerava sintaksu (HTML/JS/JSON), postojanje obaveznih ID-ova/klasa u DOM-u, ispravnost `event.preventDefault()` za `Computer Use Mode` prečace te generira kratak izvještaj o promjenama za korisnika i Claudea.
- **Protokol:** Lokalna provjera u terminalu / pregledniku -> izlazni `reports/checkpoint_summary.md`.

---

## 3. Modularna podjela igre (`superkeyboard` Skills / Modules)
Svaki dio igre razvija se kao zaseban, lako zamjenjiv modul:
1. **`keyboard-mapper` (AI Grid):** Učitava JSON definiciju tipkovnice (ISO/ANSI/laptop, HR QWERTZ s `č, ć, đ, š, ž`, kasnije EN/DE/ES), shematski nacrtanu ili generiranu iz fotografije tipkovnice (ima izbornik tipkovnica).
2. **`input-validator`:** Presreće tipke (`keydown`/`keyup`), upravlja dijakritičkim znakovima i `event.preventDefault()` za sistemske prečace u `Computer Use Mode`.
3. **`lookahead-engine`:** Izračunava i vizualno označava iduća 3 znaka unaprijed s postupnom prozirnošću (`100%`, `50%`, `25%`).
4. **`scoring-storage`:** Prati CPS/WPM, točnost (`%`), combo/streak bonuse te pohranjuje postavke, tekstove i rekorde u `localStorage`.
5. **`i18n-themes`:** Odvojeni JSON jezični paketi (`hr.json`, `en.json`, `de.json`, `es.json`), teme, veličine slova, fontovi, boje i zvučni efekti/glasnoća.

---

## 4. Tijek izvršavanja i Human-in-the-Loop Checkpointi

```text
[Korisnik (HR)]
      │
      ▼
[1. Claude PM] ── prevodi u EN spec (specs/current_task.md)
      │
      ▼
  [CHECKPOINT A: Korisnik potvrđuje spec?] ──(NE)──> Korekcija
      │ (DA)
      ▼
[2. OpenCode: planner (Qwen 4 iz opencode.json)] ── generira tasks/plan.json
      │
      ▼
[3. OpenCode: worker (Qwen 3.8 iz opencode.json)] ── piše kod po koracima
      │
      ▼
[4. OpenCode: validator] ── generira reports/checkpoint_summary.md
      │
      ▼
  [CHECKPOINT B: Ljudska intervencija i testiranje]
      │
      ├──> Zadovoljan: nova verzija / sljedeći session
      └──> Greška ili dorada: povratak u [1. Claude PM] s opisom na HR