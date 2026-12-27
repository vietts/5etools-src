# Compendi Foundry VTT dai dati 5etools

Script che crea un modulo Foundry VTT, per il sistema **dnd5e**, con i compendi di un manuale. Legge i JSON di `data/` attraverso il codice JavaScript del sito: `_copy`, riferimenti `ref*` e varianti magiche vengono risolti come sul sito.

Funziona con qualsiasi codice fonte, un manuale alla volta oppure con più manuali in un **unico modulo** (`--bundle`).

## Uso

Serve Node 22 o superiore. Dalla radice della repo:

```bash
cd foundry && npm install && cd ..       # una volta sola: installa la CLI ufficiale di Foundry
node foundry/build.mjs --source TCE
```

Output in `foundry/dist/`:

| Percorso | Contenuto |
|---|---|
| `5etools-tce/` | Il modulo da copiare in Foundry: `module.json` e `packs/` (LevelDB) |
| `src/5etools-tce/` | Un JSON per documento, leggibile e confrontabile fra una build e l'altra |
| `5etools-tce-report.md` | Cosa è entrato, cosa è stato escluso e perché, avvisi |

Per Xanathar con i suoi oggetti magici, anche se ristampati nella DMG 2024, e la sezione sulla distribuzione degli oggetti:

```bash
node foundry/build.mjs --source XGE --keep-reprints-of item --book-section "Awarding Magic Items"
```

### Un unico modulo con più libri

```bash
node foundry/build.mjs --bundle foundry/bundle.json
```

[`bundle.json`](bundle.json) elenca i libri, con le opzioni di ciascuno:

```json
{
	"moduleId": "5etools-library",
	"title": "5etools Library",
	"edition": "2024",
	"books": [
		{"source": "TCE"},
		{"source": "XGE", "keepReprintsOf": ["item"], "bookSections": ["Awarding Magic Items"]}
	]
}
```

Il risultato è il modulo `5etools-library`: ogni libro ha i suoi compendi (`tce-spells`, `xge-items`...), raggruppati nella barra laterale sotto *5etools Library → Books / Adventures → nome del libro*. Rispetto ai moduli separati, i link tra libri diversi funzionano: un `{@spell}` di Xanathar citato in un'avventura diventa un link al compendio di Xanathar. Il report è uno solo, `5etools-library-report.md`, con esclusioni e avvisi divisi per libro.

Per aggiungere un libro basta una riga in `books`.

### Opzioni

| Opzione | Default | Effetto |
|---|---|---|
| `--source <codice>` | `TCE` | Fonte da convertire. I codici sono in `js/parser.js` |
| `--bundle <file.json>` | — | Un unico modulo con tutti i libri del file. Le opzioni per libro stanno nel file |
| `--edition 2024\|2014` | `2024` | Versione delle classi a cui agganciare le sottoclassi |
| `--keep-reprints` | no | Tiene anche le voci ristampate in un altro manuale |
| `--keep-reprints-of <tipi>` | — | Come sopra, ma solo per i tipi indicati, separati da virgola (`item`, `spell`, `feat`, `subclass`, `optionalfeature`...) |
| `--book-section <nome>` | — | Aggiunge al compendio Rules una sezione del libro, cercata per nome. Ripetibile |
| `--module-id <id>` | `5etools-<fonte>` | Id del modulo Foundry (con `--bundle`, quello del file) |
| `--out <cartella>` | `foundry/dist` | Cartella di output |
| `--no-pack` | no | Scrive solo i sorgenti JSON, senza compilare i LevelDB |

## Installazione in Foundry

1. Copia la cartella del modulo (`foundry/dist/5etools-library/`, o `foundry/dist/5etools-tce/` per un libro solo) in `Data/modules/` di Foundry. Il percorso di `Data` è nella schermata iniziale di Foundry, *Configuration → User Data Path*.
2. Riavvia Foundry, attiva il modulo nel mondo (sistema dnd5e).
3. I compendi compaiono nella scheda *Compendium Packs*, nella cartella del modulo.

Se usi il modulo unico, disattiva e togli i moduli dei singoli libri: avresti gli stessi contenuti due volte.

Requisiti dichiarati nel `module.json`: Foundry 13 o successivo (verificato su Foundry 14.370 con dnd5e 6.1.2), dnd5e 5.0 o successivo. I documenti sono scritti nel formato di dnd5e 5.1: alla prima attivazione Foundry li migra da solo al formato della versione installata.

## Cosa contiene

| Compendio | Documenti Foundry | Da |
|---|---|---|
| Spells | `Item` di tipo `spell`, cartelle per livello | `spell` |
| Items | `weapon`, `equipment`, `consumable`, `tool`, `loot` | `item` (incluse le varianti magiche generate) |
| Feats | `feat` | `feat` |
| Class Options | `feat` di tipo classe (invocazioni, manovre, rune, infusioni…) | `optionalfeature` |
| Classes & Subclasses | `class`, `subclass` con advancement | `class`, `subclass` |
| Class Features | `feat` di tipo classe, cartelle per classe e sottoclasse | `classFeature`, `subclassFeature` |
| Species | `race` | `race` |
| Creatures | `Actor` di tipo `npc` | `monster` |
| Rules | `JournalEntry` | `variantrule`, `hazard`, `object` |

Conversioni principali:

- **Testo.** `entries` diventano HTML. `{@damage}` diventa `[[/damage 2d6 fire]]`, `{@dice}` e `{@hit}` diventano tiri inline, le condizioni `&Reference[...]`. I riferimenti a voci dello stesso modulo diventano link `@UUID[...]`; quelli verso altri manuali restano testo.
- **Incantesimi.** Attività dedotte dai dati: attacco con incantesimo, tiro salvezza (danni dimezzati se il testo lo dice), danni, scaling dei trucchetti e degli slot superiori. Le classi che hanno l'incantesimo sono in fondo alla descrizione.
- **Sottoclassi.** Un `ItemGrant` per livello con i privilegi, più `Trait` per competenze, resistenze e immunità. Il testo introduttivo diventa la descrizione della sottoclasse.
- **Classi.** Punti ferita, sottoclasse, aumenti di caratteristica, tiri salvezza e competenze iniziali, tabella di classe nella descrizione.
- **Oggetti.** Bonus magico delle armi, bonus a incantesimi, CA, tiri salvezza e resistenze come Active Effect trasferiti. Cariche e ricarica.
- **Cariche.** Ogni uso delle cariche descritto nel testo diventa un'attività che le scala, con il tipo di azione giusto (azione, azione bonus, reazione, 1 minuto). "Spendi fino a 3 cariche per 1d8 danni ciascuna" diventa un'attività con scaling; "spendi 1 carica per lanciare X" diventa un'attività *Cast*, collegata all'incantesimo se è nello stesso modulo, altrimenti un'attività *Cast X* che scala le cariche e rimanda al testo. Se il testo non descrive usi riconoscibili, c'è un'attività generica *Use Charges*. Gli oggetti con attività scritte a mano in `foundry*.json` usano solo quelle.
- **Varianti generiche.** Le varianti che il sito espande su ogni arma o armatura (per esempio *Adamantine Weapon*, *Moon-Touched Sword*) finiscono in una sottocartella per variante. Restano fuori quelle su armi moderne o futuristiche e su oggetti base di manuali diversi da PHB, XPHB, DMG e XDMG.
- **Oggetti monouso.** Gli oggetti marcati come consumabili (per esempio gli Spellwrought Tattoo) sono di tipo consumabile con un solo uso e si eliminano da soli quando lo usi.
- **Creature.** Caratteristiche, CA, PF, sensi, tratti, competenze. Ogni tratto o azione è un oggetto incorporato; attacchi e tiri salvezza diventano attività. Nelle creature 2024 l'iniziativa con competenza diventa il bonus d'iniziativa, e lo *Spellcasting* sta fra azioni, azioni bonus, reazioni o azioni leggendarie come nel manuale.
- **Creature evocate.** Le attività di evocazione usano attacco, CD e bonus di competenza di chi evoca; se lo stat block somma il livello dell'incantesimo ai danni ("+ summonSpellLevel"), l'attività lo aggiunge come bonus (`@item.level`). Le evocazioni di creature che non sono nel modulo diventano attività generiche (negli avvisi).
- **Formule.** `PB` diventa `@prof`, `÷` e `×` diventano operatori: le formule dei dati 5etools si possono tirare in Foundry.
- **Creature.** I PNG con solo nome e tipo, senza statistiche (per esempio i personaggi minori delle avventure), vengono esclusi: finiscono nel report.
- **Dati `foundry*.json`.** Attività, effetti, advancement e `system` scritti a mano per dnd5e sostituiscono quelli dedotti. Esempio: *Summon Shadowspawn* evoca direttamente le tre Shadow Spirit del compendio.

Gli `_id` sono deterministici: rigenerando il modulo restano uguali, quindi i link e gli oggetti già importati nei mondi non si rompono.

## Regole di selezione

Con le impostazioni di default (`--edition 2024`):

1. Solo le voci con fonte uguale a `--source`.
2. Le voci con `reprintedAs` si scartano: la versione aggiornata sta in un altro manuale.
3. Una sottoclasse compare nei dati due volte, per la classe 2014 e per quella 2024. Si tiene quella per la classe 2024. Se una delle due è stata ristampata, si scarta tutta la sottoclasse.
4. I privilegi opzionali di classe (per TCE: Primal Knowledge, Deft Explorer…) modificano le classi 2014 e si scartano.
5. Le infusioni dell'artefice si scartano se la classe artefice del manuale è stata scartata.
6. Classi sidekick e reskin non entrano mai.

Con `--edition 2014` le sottoclassi si agganciano alle classi 2014 e i privilegi opzionali entrano.

### TCE con le impostazioni di default

240 documenti. Restano fuori, perché ristampati:

- l'**artefice** con le sue 4 sottoclassi e le sue infusioni (ora in *Eberron: Forge of the Artificer*);
- le sottoclassi Circle of Stars, Psi Warrior, Way of Mercy, Oath of Glory, Fey Wanderer, Soulknife, Aberrant Mind, Clockwork Soul (ora nel *Player's Handbook 2024*), Phantom e Bladesinging (in altri manuali recenti);
- 10 talenti (Fey Touched, Telekinetic, Skill Expert…), 10 incantesimi (Mind Sliver, i Summon…), le creature evocate corrispondenti, 4 oggetti.

L'elenco completo è nel report. Per avere tutto il manuale: `--keep-reprints` (454 documenti, artefice compreso).

## Limiti

- **Non provato dentro Foundry.** Le strutture seguono il modello dati di dnd5e 4/5 e i pacchetti si rileggono senza errori con la CLI ufficiale. Verifica su un mondo di prova prima di usarli in gioco.
- I campi `system` scritti in formato dnd5e 4 vengono migrati automaticamente dal sistema; se una versione futura cambia schema, potrebbe servire un aggiornamento.
- Le attività dedotte coprono i casi comuni. Effetti complessi (per esempio condizioni applicate da un incantesimo) ci sono solo se presenti in `foundry*.json`.
- Le consumazioni che puntano a un altro oggetto della scheda (per esempio Bardic Inspiration del Rhythm-Maker's Drum) vengono rimosse: finiscono negli avvisi del report.
- Niente immagini: le illustrazioni e i token di 5etools non sono in questa repo. Foundry usa le icone di default per tipo.
- Gli incantesimi lanciati da un oggetto ma presenti in altri manuali non sono collegati: l'attività *Cast X* scala le cariche, ma l'incantesimo va trascinato o tirato a mano.
- I nomi delle attività sulle cariche sono ricavati dal testo inglese e a volte sono approssimativi (per esempio "Replace One of Your Prepared…").
- Gli incantesimi a disposizione delle sottoclassi (domain spells, oath spells) restano nel testo: non sono collegati, perché gli incantesimi stanno in altri manuali.

## Licenza

Il codice è MIT, come il resto della repo. **Il testo generato appartiene a Wizards of the Coast**: il modulo è per uso personale e non va pubblicato. Solo le voci con `srd52` sono distribuibili (CC-BY-4.0).

## Struttura del codice

| File | Ruolo |
|---|---|
| `build.mjs` | Riga di comando e report |
| `bundle.json` | Libri del modulo unico |
| `lib/env.mjs` | Carica il codice del sito in Node |
| `lib/select.mjs` | Regole di selezione |
| `lib/build.mjs` | Pianificazione (id e link), conversione, scrittura, compilazione; `build` per un libro, `buildBundle` per più libri |
| `lib/context.mjs` | Compendi, cartelle, registro dei link |
| `lib/html.mjs` | `entries` e tag verso HTML |
| `lib/foundry-data.mjs` | Lettura e applicazione dei `foundry*.json` |
| `lib/convert/*.mjs` | Un convertitore per tipo (`charges.mjs`: attività sulle cariche degli oggetti) |

Per la struttura dei dati di partenza: [`docs/architettura-dati.md`](../docs/architettura-dati.md).
