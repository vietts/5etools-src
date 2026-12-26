# 5etools-src: architettura dei dati

Reference tecnica per leggere i dati con uno script Python.

- **Repo:** `vietts/5etools-src`, versione 2.42.1, commit `0f39b69`
- **Verificato il:** 26 dicembre 2026
- **Numeri e campi:** misurati sui file di questa versione. A ogni release possono cambiare.

## Indice

1. [Mappa della repo](#1-mappa-della-repo)
2. [Struttura di un file dati](#2-struttura-di-un-file-dati)
3. [Identità delle voci](#3-identità-delle-voci)
4. [Riferimenti (UID)](#4-riferimenti-uid)
5. [Ereditarietà: `_copy` e `_mod`](#5-ereditarietà-_copy-e-_mod)
6. [Testo: `entries`](#6-testo-entries)
7. [Tag inline](#7-tag-inline)
8. [Schema per tipo di contenuto](#8-schema-per-tipo-di-contenuto)
9. [File `foundry*.json`](#9-file-foundryjson)
10. [Edizioni, ristampe e SRD](#10-edizioni-ristampe-e-srd)
11. [Modulo Python di riferimento](#11-modulo-python-di-riferimento)
12. [Usare il codice originale da Node](#12-usare-il-codice-originale-da-node)
13. [Trappole](#13-trappole)

---

## 1. Mappa della repo

| Percorso | Contenuto |
|---|---|
| `data/` | Tutti i dati, circa 119 MB di JSON |
| `data/generated/` | Lookup derivati. Non modificarli: si rigenerano con `npm run gen` |
| `js/parser.js` | Costanti: codici fonte, scuole, taglie, abbreviazioni |
| `js/utils.js` | `DataUtil`: caricamento, UID, risoluzione di `_copy` |
| `js/render.js` | `Renderer`: `entries` e tag verso HTML o testo, varianti magiche |
| `js/utils-dataloader/dereferencer/` | Risoluzione dei `ref*` dentro `entries` |
| `node/` | Script di generazione e manutenzione |
| `test/` | Validazione dei dati, eseguita con `npm run test:data` |
| `homebrew/`, `prerelease/` | Solo un `index.json` ciascuna |

### File in `data/`

| File | Chiavi principali | Voci |
|---|---|---|
| `bestiary/bestiary-*.json` | `monster` | 4692 |
| `bestiary/legendarygroups.json` | `legendaryGroup` | 191 |
| `bestiary/template.json` | `monsterTemplate` | 66 |
| `spells/spells-*.json` | `spell` | 1038 |
| `spells/sources.json` | quali classi hanno ogni incantesimo | |
| `class/class-*.json` | `class`, `subclass`, `classFeature`, `subclassFeature` | 43, 367, 690, 1564 |
| `items.json` | `item`, `itemGroup` | 2608, 127 |
| `items-base.json` | `baseitem`, `itemProperty`, `itemType`, `itemMastery`, `itemEntry` | 230 `baseitem` |
| `magicvariants.json` | `magicvariant` | 230 |
| `optionalfeatures.json` | `optionalfeature` | 233 |
| `feats.json` | `feat` | 317 |
| `races.json` | `race`, `subrace` | 177, 98 |
| `backgrounds.json` | `background` | 175 |
| `variantrules.json` | `variantrule` | 231 |
| `conditionsdiseases.json` | `condition`, `disease`, `status` | |
| `actions.json` | `action` | 48 |
| `book/`, `adventure/` | testo integrale di manuali e avventure | |

`spells/`, `bestiary/` e `class/` hanno un `index.json`. Per incantesimi e bestiario mappa **fonte → file**, per le classi **nome classe → file**.

I file `fluff-*.json` contengono ambientazione e immagini, con chiavi come `monsterFluff` e `subclassFluff`. Per le meccaniche si possono ignorare.

---

## 2. Struttura di un file dati

```json
{
  "_meta": { "internalCopies": ["subclass"] },
  "class": [ ... ],
  "subclass": [ ... ]
}
```

Ogni chiave di primo livello è il **tipo** (nel codice: *prop*), e il valore è una lista di voci.

| Campo di `_meta` | Significato |
|---|---|
| `internalCopies` | Tipi con `_copy` verso voci dello stesso file |
| `dependencies` | Altri file da caricare prima per risolvere i `_copy`, per esempio `{"monster": ["MM"]}` |
| `otherSources` | Voci di altri file da mostrare anche sotto questa fonte |

Se carichi tutto `data/` in un unico indice prima di risolvere le copie, `_meta` si può ignorare.

### Campi comuni

| Campo | Significato |
|---|---|
| `name` | Nome |
| `source` | Codice fonte: `PHB`, `XPHB`, `TCE`, `XGE`… Circa 190 valori |
| `page` | Pagina nel manuale |
| `entries` | Testo, vedi sezione 6 |
| `edition` | `classic` (2014) oppure `one` (2024), vedi sezione 10 |
| `reprintedAs` | UID delle ristampe |
| `otherSources` | Altri manuali che contengono la voce |
| `srd`, `srd52` | Presente nell'SRD 5.1 o 5.2 |
| `basicRules`, `basicRules2024` | Presente nelle Basic Rules |
| `hasFluff`, `hasFluffImages` | Esiste una voce fluff collegata |

I nomi completi dei codici fonte stanno in `js/parser.js`, in `Parser.SOURCE_JSON_TO_FULL`.

---

## 3. Identità delle voci

`name` da solo non basta, e in alcuni casi non basta nemmeno `name` + `source`. Il confronto **non distingue maiuscole e minuscole**.

| Tipo | Chiave |
|---|---|
| Regola generale | `name`, `source` |
| `subclass` | `shortName`, `className`, `classSource`, `source` |
| `classFeature` | `name`, `className`, `classSource`, `level`, `source` |
| `subclassFeature` | `name`, `className`, `classSource`, `subclassShortName`, `subclassSource`, `level`, `source` |
| `subrace` | `name`, `raceName`, `raceSource`, `source` |
| `raceFeature` (solo `foundry-races.json`) | `name`, `raceName`, `raceSource`, `source` |
| `deity` | `name`, `pantheon`, `source` |
| `card` | `name`, `set`, `source` |
| `itemType`, `itemProperty` | `abbreviation`, `source` (26 `itemProperty` su 27 non hanno `name`) |
| `magicvariant` | `name`, `source` oppure `inherits.source` |

Con queste chiavi non ci sono collisioni nei tipi di gioco. Fa eccezione `subclassFluff`, con due nomi doppi.

**`raceFeature`** esiste solo in `foundry-races.json`. Con la sola regola generale le 117 voci diventano 63 chiavi: per esempio il *Breath Weapon* di ogni colore di Dragonborn (PHB, XPHB, EGW, FTD) collide con gli altri.

**Voci senza `name`.** 5 `subrace` del PHB non hanno nome: Human, Dragonborn, Half-Elf, Half-Orc e Tiefling. Sono la sottorazza "base" e contengono meccaniche vere, come il +1 a tutte le caratteristiche dell'umano. Nella chiave il nome vale stringa vuota; non vanno scartate.

`magicvariant` è il caso anomalo: quasi nessuna voce ha `source` alla radice (5 su 230). La fonte sta in `inherits.source`, e senza quella `+1 Weapon` 2014 e 2024 collidono.

---

## 4. Riferimenti (UID)

Stringhe separate da `|`. Un segmento vuoto o mancante prende il default. I pipe finali vengono tagliati.

| Tipo | Formato | Default |
|---|---|---|
| Generico | `nome\|fonte\|testo mostrato` | fonte: dipende dal tipo |
| `subclass` | `shortName\|classe\|fonte classe\|fonte` | entrambe `PHB` |
| `classFeature` | `nome\|classe\|fonte classe\|livello\|fonte` | classe `PHB`, fonte = fonte classe |
| `subclassFeature` | `nome\|classe\|fonte classe\|sottoclasse\|fonte sottoclasse\|livello\|fonte` | classe e sottoclasse `PHB`, fonte = fonte sottoclasse |

Esempio:

```
Bolstering Magic|Barbarian||Wild Magic|TCE|6
│                │        ││          │   └ livello 6
│                │        ││          └ fonte sottoclasse TCE
│                │        │└ shortName della sottoclasse
│                │        └ vuoto: la classe è PHB
│                └ classe
└ nome (la fonte finale manca, quindi vale TCE)
```

### Fonte di default per i riferimenti generici

La fonte di default dipende dal **tag**, non dal tipo di dati (`prop`): è il `defaultSource` delle definizioni in `Renderer.tag` (`js/render.js`), letto da `Parser.getTagSource`.

| Default | Tag |
|---|---|
| `PHB` | `spell`, `class`, `subclass`, `classFeature`, `subclassFeature`, `condition`, `status`, `background`, `race`, `optfeature`, `feat`, `deity`, `action`, `language`, `skill`, `sense`, `itemProperty`, `quickref`, `cite` |
| `DMG` | `item`, `disease`, `reward`, `object`, `trap`, `hazard`, `variantrule`, `table`, `card`, `deck`, `itemEntry` |
| `MM` | `creature`, `legroup` |
| `XPHB` | `itemMastery` |
| `XDMG` | `facility` |
| `MTF` | `boon`, `cult` |
| `MOT` | `charoption` |
| `GoS` | `vehicle`, `vehupgrade` |
| `HF` | `recipe` |
| `CaBoMP` | `crochet` |
| `UATheMysticClass` | `psionic` |

Quando si parte dal tipo di dati, prima si passa al tag con `Parser.PROP_TO_TAG`: `monster` → `creature`, `optionalfeature` → `optfeature`, `baseitem`, `magicvariant` e `itemGroup` → `item`, `tableGroup` → `table`, `vehicleUpgrade` → `vehupgrade`, `crochetPattern` → `crochet`. Gli altri tipi hanno lo stesso nome del tag. Così `monster` "Goblin" senza fonte è `MM`, non `PHB`.

Attenzione a `item`: `{@item longsword}` senza fonte punta a `DMG`, quindi i riferimenti a un'arma base portano sempre la fonte esplicita.

---

## 5. Ereditarietà: `_copy` e `_mod`

Una voce con `_copy` è incompleta: contiene solo le differenze rispetto a un'altra.

```json
{
  "name": "Path of Wild Magic",
  "shortName": "Wild Magic",
  "source": "TCE",
  "className": "Barbarian",
  "classSource": "XPHB",
  "_copy": {
    "name": "Path of Wild Magic",
    "source": "TCE",
    "shortName": "Wild Magic",
    "className": "Barbarian",
    "classSource": "PHB",
    "_preserve": { "page": true, "reprintedAs": true }
  }
}
```

Dentro `_copy`, i campi senza underscore sono la chiave della voce madre (sezione 3).

### Dove compare

| Tipo | Voci con `_copy` |
|---|---|
| `monster` | 1146 |
| `subclass` | 152 |
| `item` | 90 |
| `subclassFeature` | 76 |
| `background` | 26 |
| `race` | 21 |
| `class` | 13 |
| `magicvariant` | 5 |

`spell`, `feat`, `optionalfeature` e `classFeature` non lo usano.

### Ordine di risoluzione

1. Trova la madre. Se ha a sua volta `_copy`, risolvi prima lei.
2. Lavora su una **copia profonda** della madre.
3. Per ogni campo della madre:
   - se nella figlia vale `null`, rimuovilo dalla figlia
   - se nella figlia manca, copialo, tranne i campi riservati
   - se nella figlia c'è già, vince la figlia
4. Applica `_mod`: prima le proprietà normali, poi `_`, infine `*`.
5. Rimuovi `_copy`.

**Campi riservati**, copiati solo se elencati in `_preserve` (o con `"_preserve": {"*": true}`):

`page`, `otherSources`, `referenceSources`, `srd`, `srd52`, `basicRules`, `basicRules2024`, `reprintedAs`, `hasFluff`, `hasFluffImages`, `hasToken`, `tokenCredit`, `tokenCustom`, `foundryTokenScale`, `altArt`, `_versions`

In più, per tipo:

- `monster`: `legendaryGroup`, `environment`, `soundClip`, `variant`, `dragonCastingColor`, `familiar`
- `item` e `magicvariant`: `lootTables`, `tier`

### `_mod`

Mappa **proprietà → modifica** (o lista di modifiche). La proprietà può essere un percorso con punti, come `inherits.entries`.

| Chiave | Si applica a |
|---|---|
| `entries`, `action`, … | quella proprietà |
| `_` | la voce intera |
| `*` | tutte le sezioni di un mostro: `action`, `bonus`, `reaction`, `trait`, `legendary`, `mythic`, `variant`, `spellcasting` e i relativi `*Header` |

| `mode` | Usi | Parametri | Effetto |
|---|---|---|---|
| `prependArr` | 1287 | `items` | Aggiunge in testa |
| `replaceTxt` | 808 | `replace`, `with`, `flags`, `props` | Regex sul testo |
| `replaceArr` | 238 | `replace`, `items` | Sostituisce un elemento |
| `appendArr` | 195 | `items` | Aggiunge in coda |
| `setProp` | 56 | `prop`, `value` | Imposta un valore |
| `insertArr` | 46 | `index`, `items` | Inserisce; `-1` significa in coda |
| `removeArr` | 45 | `names` oppure `items` | Rimuove |
| `appendIfNotExistsArr` | 24 | `items` | Aggiunge se assente |
| `renameArr` | 73 | `renames`: `[{"rename", "with"}]` | Rinomina gli elementi con quel `name`. Solo dentro `_versions` |
| `"remove"` (stringa) | 15 | | Elimina la proprietà |
| `replaceSpells`, `addSkills`, `addSpells`, `removeSpells` | 28 | | Solo mostri. Non gestiti dal modulo della sezione 11 |

Gli usi comprendono anche le voci fluff.

Dettagli che contano:

- `items` può essere un valore singolo, non una lista.
- In `replaceArr`, `replace` può essere un nome, `{"regex": "...", "flags": "i"}` oppure `{"index": 0}`.
- `replaceTxt` **non tocca il testo dentro i tag**, a meno di `tagInsensitive: true`.
- `replaceTxt` lavora, per ogni elemento, su `entries`, `headerEntries` e `footerEntries`, oltre alle stringhe pure.
- Le regex sono JavaScript: `$1` va convertito in `\1`.

### `_templates` (solo mostri)

`_copy._templates` applica un template di `bestiary/template.json`: campi `_root` e `_mod`, con variabili dinamiche `<$name$>`. Riguarda meno di 190 voci. Per queste conviene Node (sezione 12).

---

## 6. Testo: `entries`

Struttura ricorsiva. Ogni elemento è una stringa, con eventuali tag, oppure un oggetto con `type`. Se `type` manca e c'è `entries`, vale `entries`.

| `type` | Campi | Note |
|---|---|---|
| `entries` | `name`, `entries` | Sottosezione. Il più comune |
| `section` | `name`, `entries` | Sezione principale |
| `list` | `items`, `style`, `columns` | |
| `item` | `name`, `entry` oppure `entries` | Elemento di lista con titolo |
| `table` | `caption`, `colLabels`, `colStyles`, `rows` | |
| `cell` | `roll`, `entry` | Cella di tabella |
| `inset`, `insetReadaloud` | `name`, `entries` | Riquadro |
| `quote` | `entries`, `by`, `from` | |
| `options` | `count`, `entries` | Scelta fra opzioni |
| `abilityDc`, `abilityAttackMod` | `name`, `attributes` | CD e attacco calcolati |
| `image` | `href`, `title` | |
| `refClassFeature` | `classFeature` | Riferimento da espandere |
| `refSubclassFeature` | `subclassFeature` | Riferimento da espandere |
| `refOptionalfeature` | `optionalfeature` | Riferimento da espandere |
| `refFeat` | `feat` | Riferimento da espandere |
| `statblock` | `tag`, `name`, `source` | Scheda di un'altra voce, per esempio una creatura evocata |

**`rows` di una tabella:** ogni riga è una lista di celle, oppure `{"type": "row", "row": [...]}`. Una cella può essere stringa, numero, oggetto `cell` o un altro blocco.

```json
{ "type": "cell", "roll": { "exact": 1 } }
{ "type": "cell", "roll": { "min": 2, "max": 5 } }
```

**Riferimenti:** `ref*` va sostituito con una copia della voce puntata, con `type: "entries"` se manca e, se il riferimento ha un `name`, con quel nome. Il resto dipende dal tipo (dereferenziatori in `js/utils-dataloader/dereferencer/`):

| Riferimento | Cosa cambia nella copia |
|---|---|
| `refClassFeature`, `refSubclassFeature` | Toglie `header` |
| `refFeat` | Toglie `prerequisite`, salvo `"preserve": {"prerequisite": true}` |
| `refOptionalfeature` | Toglie `prerequisite` (stessa eccezione) e `featureType`. Con `"preserve": {"consumes": true}` aggiunge in testa a `entries` il costo, per esempio `{@i Cost: 1 Ki Point}` |

**`{#itemEntry Nome|FONTE}`.** Una stringa che è *interamente* un riferimento `{#tag ...}` vale come `{"type": "refItemEntry", "itemEntry": "Nome|FONTE"}`. Compare solo negli oggetti: 106 volte in `items.json` (per esempio tutti gli *Absorbing Tattoo* di TCE) e 20 in `magicvariants.json`. Va sostituita **con gli elementi** di `entriesTemplate` della voce `itemEntry` (in `items-base.json`), inseriti al suo posto nella lista, dopo aver sostituito `{{item.campo}}` con il campo dell'oggetto che la contiene (`{{item.detail1}}` → `"acid"`). Senza questo passaggio l'oggetto resta senza descrizione.

---

## 7. Tag inline

Forma: `{@tag contenuto|parametro|...}`. Ne esistono circa 120 tipi. Possono essere **annidati**, per esempio `{@b testo {@i altro}}`: elaborali dal più interno.

### Quale segmento si mostra

| Tag | Testo mostrato |
|---|---|
| Generici: `spell`, `item`, `creature`, `condition`, `feat`, `action`, `variantrule`… | 3° segmento, altrimenti il 1° |
| `classFeature` | 6°, altrimenti il 1° |
| `subclassFeature` | 8°, altrimenti il 1° |
| `subclass` | 5°, altrimenti il 1° |
| `card`, `deity` | 4°, altrimenti il 1° |
| `quickref` | 5°, altrimenti il 1° |
| `dice`, `damage`, `d20`, `skillCheck` | 2°, altrimenti il 1° |
| `scaledice`, `scaledamage` | 5°, altrimenti il 3° |
| `filter`, `book`, `adventure`, `link`, `note`, `color` | 1° |
| `b`, `bold`, `i`, `italic`, `u`, `s` | tutto il contenuto |

### Tag che generano testo

| Tag | Diventa |
|---|---|
| `{@dc 15}` | DC 15 |
| `{@hit 5}` | +5 |
| `{@h}` | Hit: |
| `{@hom}` | Hit or Miss: |
| `{@chance 25}` | 25 percent |
| `{@recharge 5}`, `{@recharge}` | (Recharge 5–6), (Recharge 6). Con `\|m` senza parentesi |
| `{@area 12}` | area 12. Con flag `x` solo il testo |
| `{@atk mw}`, `{@atkr m}` | Melee Weapon Attack:, Melee Attack Roll: |
| `{@actSave dex}` | Dexterity Saving Throw: |
| `{@actSaveFail}`, `{@actSaveFail 1}` | Failure:, First Failure: |
| `{@actSaveSuccess}` | Success: |
| `{@actSaveSuccessOrFail}` | Failure or Success: |
| `{@actTrigger}`, `{@actResponse}` | Trigger:, Response: |
| `{@dcYourSpellSave}` | your spell save DC |

Per generare testo in un'altra lingua, questa è la tabella da localizzare.

### Conversione verso Foundry (dnd5e)

| 5etools | Enricher |
|---|---|
| `{@damage 1d6}` | `[[/damage 1d6]]` |
| `{@dice 2d6}` | `[[/r 2d6]]` |
| `{@condition blinded}` | `&Reference[blinded]` |
| `{@spell ...}`, `{@item ...}` | `@UUID[Compendium....]{nome}` |

Non provata in Foundry: verifica la sintassi sulla tua versione del sistema.

### Variabili nei modelli

Due sintassi diverse:

- `{=bonusWeapon}`, `{=dmgType}`, `{=baseName}` e simili compaiono in `magicvariant.inherits.entries` (e `{=amount1}` nelle ricette). Si sostituiscono con il campo omonimo dell'oggetto risultante. Un suffisso dopo `/` applica un modificatore.
- `{{item.detail1}}` compare in `itemEntry.entriesTemplate`: è un percorso nell'oggetto che usa il modello (`Renderer.utils.applyTemplate`). Un valore lista diventa testo come in JavaScript, separato da virgole. Esiste anche la forma con funzione `{{getFullImmRes item.resist}}`, che scrive le resistenze per esteso ("Acid"). Vedi `{#itemEntry}` nella sezione 6.
- `{{prop_name}}`, `{{range_with_unit}}` e simili, in `items-base.json`, sono variabili delle proprietà delle armi, sostituite dal renderer del sito.

---

## 8. Schema per tipo di contenuto

### 8.1 Classi e sottoclassi

```
class ──classFeatures──────► classFeature ──entries/ref*──► altri privilegi
  ▲
  │ className + classSource
subclass ──subclassFeatures──► subclassFeature ──entries/ref*──► altri privilegi
```

**`class.classFeatures`** è una lista mista:

```json
"Rage|Barbarian||1"
{ "classFeature": "Primal Path|Barbarian||3", "gainSubclassFeature": true }
```

`gainSubclassFeature` segna i livelli in cui la sottoclasse dà un privilegio.

**`subclass.subclassFeatures`** contiene solo stringhe, di solito **una per livello**. Il primo privilegio fa da contenitore: descrive la sottoclasse e richiama gli altri dello stesso livello con `refSubclassFeature`. Se leggi solo gli UID della lista senza espandere i `ref`, perdi dei privilegi.

`header` (1 o 2) è il livello di titolo, utile solo per l'impaginazione.

Altri campi di `class`:

| Campo | Contenuto |
|---|---|
| `hd` | `{"number": 1, "faces": 12}` |
| `proficiency` | Tiri salvezza, `["str", "con"]` |
| `startingProficiencies` | Armi, armature, abilità |
| `casterProgression` | `full`, `1/2`, `artificer`, `pact`. Le sottoclassi incantatrici hanno il proprio campo |
| `cantripProgression`, `preparedSpellsProgression` | Liste di 20 valori |
| `classTableGroups` | Colonne extra della tabella: `colLabels`, `rows`, `rowsSpellProgression` |

`class-sidekick.json` e le classi con `reskinOf` non sono classi standard: escludile se ti servono solo le classi base.

#### Sottoclassi 2014 con classi 2024

La stessa sottoclasse può comparire due volte, con `classSource` diverso:

| Conteggio | `classSource` | `_copy` |
|---|---|---|
| 170 | diverso da `XPHB` | 32 sì, 138 no |
| 120 | `XPHB` | sì: adattamento di una sottoclasse precedente |
| 77 | `XPHB` | no: sottoclasse nativa 2024 |

Nell'adattamento, `subclassFeatures` può:

- **mancare**, quindi si ereditano gli UID originali con classe `PHB` (Wild Magic)
- **essere riscritto**, quando nel 2024 cambia il livello di ingresso. Per esempio il chierico passa da 1 a 3: i privilegi spostati sono `subclassFeature` con `_copy` e `level` nuovo

Per ottenere una sola versione, filtra per `classSource`.

### 8.2 Incantesimi

| Campo | Forma |
|---|---|
| `level` | 0 = trucchetto |
| `school` | `A` abiurazione, `C` evocazione (conjuration), `D` divinazione, `E` ammaliamento, `V` invocazione (evocation), `I` illusione, `N` necromanzia, `T` trasmutazione |
| `time` | `[{"number": 1, "unit": "action"}]`; unità: `action`, `bonus`, `reaction`, `minute`, `hour`. `condition` per le reazioni |
| `range` | `{"type": "point", "distance": {"type": "feet", "amount": 150}}` |
| `components` | `v`, `s` booleani; `m` stringa oppure `{"text", "cost", "consume"}`, costo in monete di rame |
| `duration` | `[{"type": "timed", "duration": {"type": "minute", "amount": 1}, "concentration": true}]`; altri tipi: `instant`, `permanent`, `special` |
| `meta` | `{"ritual": true}` |
| `entriesHigherLevel` | Slot superiori e potenziamento dei trucchetti |
| `scalingLevelDice` | Danni dei trucchetti per livello |
| `damageInflict`, `savingThrow`, `conditionInflict`, `areaTags`, `miscTags` | Metadati per i filtri |

`range.type` vale `point` oppure una forma (`cone`, `line`, `emanation`, `radius`, `sphere`, `cube`, `hemisphere`) o `special`. `distance.type` può essere `feet`, `miles`, `self`, `touch`, `sight`, `unlimited`.

**Le classi non sono dentro l'incantesimo.** Stanno in `spells/sources.json`, per fonte e nome:

```json
{ "XPHB": { "Shield": { "class": [ { "name": "Wizard", "source": "XPHB" } ] } } }
```

`generated/gendata-spell-source-lookup.json` ha anche sottoclassi e altre origini, con chiavi minuscole.

### 8.3 Oggetti

Gli oggetti finali nascono da tre file:

```
items.json ─────────────────────────► oggetti già completi
items-base.json (baseitem) ─┐
magicvariants.json ─────────┴─ combinati a runtime ─► "+1 Longsword"
```

Le combinazioni **non esistono nei file**: `+1 Longsword` va generata.

Campi di `item` e `baseitem`:

| Campo | Contenuto |
|---|---|
| `type` | Codice con fonte, `M\|XPHB`. Si risolve in `itemType` |
| `rarity` | `none`, `common`, `uncommon`, `rare`, `very rare`, `legendary`, `artifact`… |
| `value` | Prezzo in monete di **rame** |
| `weight` | Libbre |
| `dmg1`, `dmg2`, `dmgType` | Dado, dado versatile, tipo: `B` contundente, `P` perforante, `S` tagliente, `N` necrotico, `R` radioso… |
| `property` | `["V\|XPHB"]`, si risolve in `itemProperty` |
| `mastery` | `["Sap\|XPHB"]`, si risolve in `itemMastery` |
| `ac`, `strength`, `stealth` | Armature. `stealth: true` = svantaggio |
| `reqAttune` | `true` oppure testo con il requisito |
| `charges`, `recharge`, `rechargeAmount` | Cariche |
| `bonusWeapon`, `bonusAc`, `bonusSpellAttack` | Stringhe, `"+1"` |
| `attachedSpells` | Incantesimi lanciabili |
| `baseItem` | Oggetto base, `longsword\|phb` |

Codici `type` principali (senza la fonte): `M` mischia, `R` distanza, `A` munizioni, `LA`/`MA`/`HA` armature leggere/medie/pesanti, `S` scudo, `P` pozione, `SC` pergamena, `RG` anello, `RD` verga, `WD` bacchetta, `SCF` focus, `INS` strumento musicale, `T`/`AT`/`GS` strumenti, `G` equipaggiamento, `GV` variante generica. Gli oggetti meravigliosi non hanno `type` ma `wondrous: true`.

**`magicvariant`:**

- `requires`: lista di condizioni in **OR**, i campi di ciascuna in AND. `[{"weapon": true}]`
- `excludes`: condizioni che escludono l'oggetto base
- `inherits`: campi da applicare, con `namePrefix`, `nameSuffix`, `nameRemove`, `source`, `entries`, `bonusWeapon`…

Compatibilità di edizione fra `baseitem` e `magicvariant`:

| Base | Variante | Si combina |
|---|---|---|
| uguale | uguale | sì |
| nessuna | qualsiasi | sì |
| `one` | nessuna | sì |
| `one` | `classic` | no |
| `classic` | nessuna o `one` | no |

Gli oggetti con `packContents` si saltano. `itemGroup` raggruppa varianti in `items`, con UID di `item`.

**`itemEntry`** (in `items-base.json`, 14 voci) è un testo condiviso da più oggetti, con `entriesTemplate` e variabili `{{item.*}}`. Gli oggetti lo richiamano con `{#itemEntry ...}` (sezione 6).

### 8.4 Talenti, opzioni, specie, background

| Tipo | Campi utili |
|---|---|
| `feat` | `category` (`O` origine, `G` generale, `FS` stile di combattimento, `EB` dono epico), `prerequisite`, `ability`, `additionalSpells` |
| `optionalfeature` | `featureType` (lista di codici: `EI` invocazioni, `MM` metamagia, `MV:B` manovre, `AI` infusioni, `FS:F` stili di combattimento del guerriero…), `prerequisite`, `consumes` |
| `race` | `size`, `speed`, `darkvision` in piedi, `resist`, `additionalSpells`, `_versions` |
| `subrace` | `raceName`, `raceSource`, `overwrite` |
| `background` | `skillProficiencies`, `toolProficiencies`, `startingEquipment`, `feats`, `ability` |

**`speed`:** numero oppure `{"walk": 30, "fly": 50}`.

**`_versions`:** varianti della stessa voce, per esempio le eredità del tiefling o i colori del dragonborn. Ci sono in `race` (56), `subrace` (14), `feat` (9), `monster` (287) e `legendaryGroup` (21). Due forme (`DataUtil.generic.getVersions`):

- **Semplice:** `name`, `source`, campi sostitutivi e un `_mod`. Si costruisce come un `_copy` della voce che la contiene, con `_preserve: {"*": true}` (salvo un `_preserve` proprio): si parte da una copia della madre senza `_versions`, `hasToken`, `hasFluff`, `hasFluffImages`, si aggiungono i campi della versione e si applica `_mod`.
- **Modello:** `{"_abstract": {...}, "_implementations": [...]}`. Per ogni implementazione si copia `_abstract`, si sostituiscono le variabili `{{nome}}` con i valori di `_variables` dell'implementazione, poi si aggiungono gli altri campi dell'implementazione. Il risultato si tratta come una versione semplice. Esempio: `Dragonborn ({{color}})` con un'implementazione per colore. Riguarda 4 `race`, 3 `subrace` e 1 `monster`.

I `_mod` delle versioni usano anche `renameArr` (sezione 5). Ogni versione risultante porta `_versionBase_isVersion: true`.

**Struttura delle scelte**, usata per competenze e caratteristiche:

```json
{ "choose": { "from": ["athletics", "nature"], "count": 2 } }
```

### 8.5 Mostri

| Campo | Forma |
|---|---|
| `ac` | `[15]` oppure `[{"ac": 15, "from": ["..."]}]` |
| `hp` | `{"average": 7, "formula": "2d6"}` oppure `{"special": "..."}` |
| `cr` | `"1/4"` oppure `{"cr": "5", "lair": "6"}` |
| `type` | `"humanoid"` oppure `{"type": "humanoid", "tags": [...]}` |
| `save`, `skill` | `{"dex": "+4"}`, bonus come stringa |
| `trait`, `action`, `bonus`, `reaction`, `legendary` | Liste di `{"name", "entries"}` |
| `spellcasting` | Blocchi con `will`, `daily`, `spells` |
| `summonedBySpell`, `summonedByClass` | Creature evocate |

---

## 9. File `foundry*.json`

Percorsi: `class/foundry.json`, `spells/foundry.json`, `bestiary/foundry.json`, `foundry-items.json`, `foundry-optionalfeatures.json`, `foundry-feats.json`, `foundry-races.json` e altri con lo stesso prefisso.

Contengono **aggiunte** per il sistema dnd5e, da unire alla voce normale con la chiave della sezione 3. Non sono documenti Foundry completi.

| Tipo | Voci | Con `activities` | Con `effects` |
|---|---|---|---|
| `subclassFeature` | 487 | 337 | 129 |
| `item` | 453 | 420 | 193 |
| `classFeature` | 180 | 73 | 60 |
| `spell` | 168 | 165 | 83 |
| `raceFeature` | 117 | 88 | 39 |
| `optionalfeature` | 116 | 111 | 49 |
| `feat` | 92 | 66 | 55 |

| Campo | Contenuto |
|---|---|
| `system` | Frammento da fondere in `system` del documento |
| `activities` | **Lista** di attività parziali |
| `effects` | Lista di Active Effect parziali |
| `advancement` | Avanzamenti, per classi e sottoclassi |
| `entryData` | Dati aggiuntivi nel formato 5etools |
| `subEntities` | Voci figlie |
| `isIgnored` | La voce non va creata come documento separato |
| `ignoreSrdActivities`, `ignoreSrdEffects` | Non riusare quelli dell'SRD |
| `migrationVersion` | Versione interna del formato, qui sempre `3`. **Non** è la versione di dnd5e |

Il codice che usa questi campi non è nella repo. Il significato di `subEntities`, `isIgnored` e `ignoreSrd*` è dedotto da nomi e dati.

Da fare a mano per avere un documento valido:

- In dnd5e `system.activities` è un oggetto indicizzato per `_id` di 16 caratteri. Qui è una lista senza `_id`.
- Gli effetti si collegano alle attività con `foundryId`, da convertire nell'`_id` dell'effetto.
- `consumption.targets[].target` usa `{"prop", "uid"}`, un riferimento 5etools da tradurre.
- `effects[].changes[].mode` è testuale (`"ADD"`).
- La copertura è parziale. Un privilegio senza voce in `foundry.json` ha solo il testo: per Wild Magic c'è Magic Awareness, ma non Wild Surge.

---

## 10. Edizioni, ristampe e SRD

**Fonti 2024:** `XPHB`, `XDMG`, `XMM`. Quelle 2014 sono `PHB`, `DMG`, `MM`.

`edition` è presente solo su alcuni tipi: `class`, `subclass`, `baseitem`, `magicvariant`, `background`, `race`. Su `spell`, `item`, `feat` e `monster` manca, quindi lì si ragiona per `source`.

**`reprintedAs`** elenca le versioni successive. Di solito sono UID, ma 71 elementi sono oggetti:

```json
{ "uid": "Unarmed Strike|XPHB", "tag": "variantrule" }
```

Per tenere solo l'ultima versione di ogni voce, scarta quelle con `reprintedAs` se la ristampa è fra le fonti che includi.

**`srd` e `srd52`** valgono `true` oppure una **stringa**: il nome usato nell'SRD quando è diverso dall'originale. Controlla la verità del valore, non `is True`.

**Licenza:** il codice della repo è MIT. Il testo dei manuali resta di Wizards of the Coast. Le voci con `srd52` corrispondono all'SRD 5.2, in CC-BY-4.0. Se pubblichi qualcosa, filtra su quel campo.

---

## 11. Modulo Python di riferimento

Solo libreria standard, Python 3.9 o superiore.

**Verifica** su questa versione, confrontando il risultato con il codice JavaScript del sito:

| Controllo | Esito |
|---|---|
| Voci con `_copy` risolte | 1309 su 1309 identiche |
| Stringhe con tag convertite in testo | 25.529 su 25.530 identiche |
| Sottoclassi con riferimenti espansi | 367 su 367, nessun riferimento rotto |
| Oggetti con `{#itemEntry}` espansi | 105 su 105 identici |
| Privilegi con `refOptionalfeature` o `refFeat` espansi | 19 su 19 identici (a parte `__prop`, campo interno del sito) |
| Versioni delle razze (`_versions`, anche nella forma con modello) | 66 su 66 identiche |

**Non coperto:** 210 mostri, di cui 189 con `_templates` e 21 con modifiche a incantesimi, abilità o sensi. Il modulo solleva `NotImplementedError`; per questi usa Node (sezione 12). Non genera nemmeno le combinazioni di `magicvariant`, e non sostituisce le variabili `{=...}` delle varianti.

### 11.1 Caricamento e indice

```python
import copy, json, re
from collections import defaultdict
from pathlib import Path

KEYS = {
    "subclass": ("shortName", "className", "classSource", "source"),
    "classFeature": ("name", "className", "classSource", "level", "source"),
    "subclassFeature": ("name", "className", "classSource", "subclassShortName",
                        "subclassSource", "level", "source"),
    "subrace": ("name", "raceName", "raceSource", "source"),
    "raceFeature": ("name", "raceName", "raceSource", "source"),
    "deity": ("name", "pantheon", "source"),
    "card": ("name", "set", "source"),
    "itemType": ("abbreviation", "source"),
    "itemProperty": ("abbreviation", "source"),
}

def source_of(ent):
    return ent.get("source") or ent.get("inherits", {}).get("source")

def key_of(prop, ent):
    fields = KEYS.get(prop, ("name", "source"))
    vals = (source_of(ent) if f == "source" else ent.get(f) for f in fields)
    return tuple("" if v is None else str(v).lower() for v in vals)

class Data:
    """Indice di tutte le voci. kind: 'core', 'fluff' o 'foundry'."""

    def __init__(self, root, kind="core"):
        self.root = Path(root) / "data"
        self.index = defaultdict(dict)
        for path in sorted(self.root.rglob("*.json")):
            rel = path.relative_to(self.root)
            if rel.parts[0] in ("generated", "book", "adventure"):
                continue
            file_kind = next((k for k in ("foundry", "fluff") if k in path.name), "core")
            if file_kind != kind:
                continue
            with open(path, encoding="utf-8") as fh:
                doc = json.load(fh)
            if not isinstance(doc, dict):       # changelog.json è una lista
                continue
            for prop, ents in doc.items():
                if prop.startswith("_") or not isinstance(ents, list):
                    continue
                for ent in ents:
                    # le 5 subrace "base" del PHB e quasi tutte le itemProperty non hanno name
                    if isinstance(ent, dict) and ("name" in ent or prop in KEYS):
                        self.index[prop].setdefault(key_of(prop, ent), ent)

    def get(self, prop, ref):
        """ref: dizionario con i campi chiave. Restituisce la voce già risolta."""
        ent = self.index[prop].get(key_of(prop, ref))
        return resolve(self, prop, ent) if ent else None

    def all(self, prop, **where):
        """Filtra dopo aver risolto _copy: un campo può venire dalla madre."""
        for ent in list(self.index[prop].values()):
            out = resolve(self, prop, ent)
            if all(out.get(k) == v for k, v in where.items()):
                yield out
```

### 11.2 UID

```python
# Fonte di default per tag (Renderer.tag in js/render.js); gli altri tag: PHB
DEFAULT_SOURCE = defaultdict(lambda: "PHB", {
    "item": "DMG", "disease": "DMG", "reward": "DMG", "object": "DMG", "trap": "DMG",
    "hazard": "DMG", "variantrule": "DMG", "table": "DMG", "card": "DMG", "deck": "DMG",
    "itemEntry": "DMG", "creature": "MM", "legroup": "MM",
    "itemMastery": "XPHB", "facility": "XDMG",
    "boon": "MTF", "cult": "MTF", "charoption": "MOT", "vehicle": "GoS", "vehupgrade": "GoS",
    "recipe": "HF", "crochet": "CaBoMP", "psionic": "UATheMysticClass",
})
# Parser.PROP_TO_TAG: tipi di dati il cui tag ha un altro nome
PROP_TO_TAG = {"monster": "creature", "optionalfeature": "optfeature", "tableGroup": "table",
               "vehicleUpgrade": "vehupgrade", "baseitem": "item", "itemGroup": "item",
               "magicvariant": "item", "crochetPattern": "crochet"}

def default_source(prop):
    """prop: tipo di dati (monster) oppure tag (creature)."""
    return DEFAULT_SOURCE[PROP_TO_TAG.get(prop, prop)]

def parse_uid(prop, uid):
    p = [s.strip() for s in uid.split("|")] + [""] * 8
    if prop == "classFeature":
        cs = p[2] or "PHB"
        return {"name": p[0], "className": p[1], "classSource": cs,
                "level": int(p[3]), "source": p[4] or cs}
    if prop == "subclassFeature":
        ss = p[4] or "PHB"
        return {"name": p[0], "className": p[1], "classSource": p[2] or "PHB",
                "subclassShortName": p[3], "subclassSource": ss,
                "level": int(p[5]), "source": p[6] or ss}
    if prop == "subclass":
        return {"shortName": p[0], "className": p[1],
                "classSource": p[2] or "PHB", "source": p[3] or "PHB"}
    return {"name": p[0], "source": p[1] or default_source(prop)}
```

### 11.3 Risoluzione di `_copy`

```python
RESERVED = {"page", "otherSources", "referenceSources", "srd", "srd52", "basicRules",
            "basicRules2024", "reprintedAs", "hasFluff", "hasFluffImages", "hasToken",
            "tokenCredit", "tokenCustom", "foundryTokenScale", "altArt", "_versions"}
RESERVED_BY_PROP = {
    "monster": {"legendaryGroup", "environment", "soundClip", "variant",
                "dragonCastingColor", "familiar"},
    "item": {"lootTables", "tier"},
    "magicvariant": {"lootTables", "tier"},
}
STAR_PROPS = ["action", "bonus", "reaction", "trait", "legendary", "mythic", "variant",
              "spellcasting", "actionHeader", "bonusHeader", "reactionHeader",
              "legendaryHeader", "mythicHeader"]

def as_list(v):
    return v if isinstance(v, list) else [v]

def resolve(data, prop, ent):
    """Restituisce una copia della voce senza _copy. Non modifica l'indice."""
    if "_copy" not in ent:
        return copy.deepcopy(ent)
    meta = ent["_copy"]
    if meta.get("_templates"):
        raise NotImplementedError(f"_templates: {ent['name']} (usa Node, sezione 12)")
    parent = data.index[prop].get(key_of(prop, meta))
    if parent is None:
        raise KeyError(f"madre non trovata: {prop} {key_of(prop, meta)}")
    return merge_copy(prop, resolve(data, prop, parent), ent)

def merge_copy(prop, base, ent):
    """Applica la figlia ent (con _copy) alla madre base, già risolta."""
    meta = ent["_copy"]
    out = copy.deepcopy(ent)
    keep = meta.get("_preserve") or {}
    reserved = RESERVED | RESERVED_BY_PROP.get(prop, set())
    for k, v in base.items():
        if k in out:
            if out[k] is None:
                del out[k]
        elif k not in reserved or keep.get("*") or keep.get(k):
            out[k] = v
    tail = {"_": 1, "*": 2}
    mods = copy.deepcopy(meta.get("_mod") or {})
    for path, changes in sorted(mods.items(), key=lambda kv: tail.get(kv[0], 0)):
        targets = STAR_PROPS if path == "*" else [None if path == "_" else path]
        for target in targets:
            for change in as_list(changes):
                apply_mod(out, target, change)
    del out["_copy"]
    return out

def get_path(obj, path):
    for k in path:
        if not isinstance(obj, dict) or k not in obj:
            return None
        obj = obj[k]
    return obj

def set_path(obj, path, value):
    for k in path[:-1]:
        obj = obj.setdefault(k, {})
    obj[path[-1]] = value

def del_path(obj, path):
    parent = get_path(obj, path[:-1])
    if parent:
        parent.pop(path[-1], None)

def apply_mod(ent, target, mod):
    path = target.split(".") if target else []
    if mod == "remove":
        return del_path(ent, path)
    mode = mod["mode"]
    if mode == "setProp":
        sub = mod["prop"].split(".") if mod.get("prop") else []
        return set_path(ent, path + sub, copy.deepcopy(mod["value"]))
    cur = get_path(ent, path)
    items = copy.deepcopy(as_list(mod["items"])) if "items" in mod else []
    if mode == "appendArr":
        set_path(ent, path, (cur or []) + items)
    elif mode == "prependArr":
        set_path(ent, path, items + (cur or []))
    elif mode == "appendIfNotExistsArr":
        cur = cur or []
        set_path(ent, path, cur + [i for i in items if i not in cur])
    elif mode == "insertArr":
        i = mod["index"]
        cur[len(cur) if i == -1 else i:len(cur) if i == -1 else i] = items
    elif mode == "replaceArr":
        i = find_index(cur, mod["replace"])
        cur[i:i + 1] = items
    elif mode == "removeArr":
        for name in as_list(mod.get("names", [])):
            i = next((n for n, x in enumerate(cur)
                      if isinstance(x, dict) and x.get("name") == name), None)
            if i is not None:
                del cur[i]
            elif not mod.get("force"):
                raise ValueError(f"elemento da rimuovere assente: {name}")
        if "names" not in mod:
            for item in items:
                cur.remove(item)
    elif mode == "renameArr":
        for r in as_list(mod["renames"]):
            x = next((x for x in cur or [] if isinstance(x, dict) and x.get("name") == r["rename"]), None)
            if x is None:
                raise ValueError(f"elemento da rinominare assente: {r['rename']}")
            x["name"] = r["with"]
    elif mode == "replaceTxt":
        if cur is not None:
            set_path(ent, path, replace_txt(cur, mod))
    else:
        raise NotImplementedError(f"mode {mode}")

def js_regex(pattern, flags=""):
    return re.compile(pattern, re.IGNORECASE if "i" in (flags or "") else 0)

def find_index(arr, rule):
    if isinstance(rule, dict) and "index" in rule:
        return rule["index"]
    if isinstance(rule, dict):
        rx = js_regex(rule["regex"], rule.get("flags"))
        test = lambda s: isinstance(s, str) and rx.search(s)
    else:
        test = lambda s: s == rule
    for i, x in enumerate(arr):
        if test(x.get("name") if isinstance(x, dict) else x):
            return i
    raise ValueError(f"elemento da sostituire assente: {rule}")

def split_tags(s):
    """Divide in pezzi, tenendo interi i tag {@...} più esterni."""
    out, depth, start = [], 0, 0
    for i, ch in enumerate(s):
        if ch == "{" and (depth or s[i + 1:i + 2] in ("@", "=")):
            if depth == 0:
                out.append(s[start:i])
                start = i
            depth += 1
        elif ch == "}" and depth:
            depth -= 1
            if depth == 0:
                out.append(s[start:i + 1])
                start = i + 1
    out.append(s[start:])
    return [p for p in out if p]

def replace_txt(arr, mod):
    rx = js_regex(mod["replace"], mod.get("flags"))
    repl = re.sub(r"\$(\d)", r"\\\1", mod["with"])

    def text(s):
        if mod.get("tagInsensitive"):
            return rx.sub(repl, s)
        return "".join(p if p.startswith("{@") else rx.sub(repl, p) for p in split_tags(s))

    def walk(o):
        if isinstance(o, str):
            return text(o)
        if isinstance(o, list):
            return [walk(x) for x in o]
        if isinstance(o, dict):
            return {k: walk(v) for k, v in o.items()}
        return o

    props = mod.get("props") or [None, "entries", "headerEntries", "footerEntries"]
    out = []
    for x in arr:
        if isinstance(x, str):
            out.append(text(x) if None in props else x)
        elif isinstance(x, dict):
            out.append({k: walk(v) if k in props else v for k, v in x.items()})
        else:
            out.append(x)
    return out
```

### 11.4 Espandere i riferimenti

```python
REFS = {"refFeat": "feat", "refClassFeature": "classFeature", "refSubclassFeature": "subclassFeature",
        "refOptionalfeature": "optionalfeature", "refItemEntry": "itemEntry"}
TEMPLATE_VAR = re.compile(r"\{\{([^}]+)\}\}")

def ref_node(s):
    """'{#itemEntry Nome|FONTE}' -> {'type': 'refItemEntry', 'itemEntry': 'Nome|FONTE'}"""
    if isinstance(s, str) and s.startswith("{#") and s.endswith("}"):
        tag, _, ref = s[2:-1].partition(" ")
        return {"type": "ref" + tag[:1].upper() + tag[1:], tag: ref}
    return None

def cost_entry(opt):
    """Renderer.optionalfeature.getCostEntry: '{@i Cost: 1 Ki Point}'"""
    c = opt.get("consumes") or {}
    if not c.get("name"):
        return None
    words = c["name"].split()
    top = c.get("amountMax", c.get("amount"))
    if top is not None and top != 1:
        words[-1] += "s"                          # il sito usa toPlural(), qui basta "s"
    unit = " ".join(words)
    if c.get("amountMin") is not None and c.get("amountMax") is not None:
        return f"{{@i Cost: {c['amountMin']}\u2013{c['amountMax']} {unit}}}"
    return f"{{@i Cost: {c.get('amount', 1)} {unit}}}"

def js_str(v):
    """Come String(v) in JavaScript: ["acid", "cold"] -> "acid,cold"."""
    if v is None:
        return "undefined"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, list):
        return ",".join("" if x is None else js_str(x) for x in v)
    if isinstance(v, dict):
        return "[object Object]"
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)

def full_imm_res(v):
    """Parser.getFullImmRes, per liste di stringhe: ["acid", "cold"] -> "Acid, Cold".
    Maiuscole come nello stile 2024, il default del sito."""
    if not all(isinstance(x, str) for x in v or []):
        raise NotImplementedError("getFullImmRes con condizioni o note: usa Node")
    return ", ".join(x.title() for x in v or [])

def item_template(node, owner):
    """{{item.detail1}} e {{getFullImmRes item.resist}} -> valori dell'oggetto che usa il modello
    (Renderer.utils.applyTemplate)"""
    def value(m):
        args = m.group(1).split()
        root, *path = args[-1].split(".")
        v = owner if root == "item" else None
        for k in path:
            v = v.get(k) if isinstance(v, dict) else None
        if len(args) == 2:
            if args[0] != "getFullImmRes":
                raise NotImplementedError(f"funzione di modello {args[0]}")
            return full_imm_res(v)
        return js_str(v)
    if isinstance(node, str):
        return TEMPLATE_VAR.sub(value, node)
    if isinstance(node, list):
        return [item_template(x, owner) for x in node]
    if isinstance(node, dict):
        return {k: item_template(v, owner) for k, v in node.items()}
    return node

def deref(data, node, owner):
    """Un riferimento -> lista di voci da mettere al suo posto."""
    prop = REFS[node["type"]]
    ent = data.get(prop, parse_uid(prop, node[prop]))
    if ent is None:
        raise KeyError(f"riferimento rotto: {node[prop]}")
    if prop == "itemEntry":
        return item_template(ent["entriesTemplate"], owner)
    ent.setdefault("type", "entries")
    keep = node.get("preserve") or {}
    if prop in ("classFeature", "subclassFeature"):
        ent.pop("header", None)
    else:                                       # feat, optionalfeature
        if not keep.get("prerequisite"):
            ent.pop("prerequisite", None)
        if prop == "optionalfeature":
            ent.pop("featureType", None)
            cost = cost_entry(ent) if keep.get("consumes") else None
            if cost and ent.get("entries"):
                ent["entries"].insert(0, cost)
    if node.get("name"):
        ent["name"] = node["name"]
    return [ent]

def expand(data, node, owner=None):
    """Sostituisce ricorsivamente i ref* e le stringhe {#...} con il contenuto puntato.
    owner: la voce che contiene il testo, serve per i modelli {{item.*}} di itemEntry."""
    if isinstance(node, list):
        out = []
        for x in node:
            ref = ref_node(x) or (x if isinstance(x, dict) and x.get("type") in REFS else None)
            if ref:
                out.extend(expand(data, deref(data, ref, owner), owner))
            else:
                out.append(expand(data, x, owner))
        return out
    if isinstance(node, dict):
        return {k: expand(data, v, owner) for k, v in node.items()}
    return node

def subclass_levels(data, sc):
    """Privilegi di una sottoclasse: {livello: [voci espanse]}."""
    out = defaultdict(list)
    for uid in sc.get("subclassFeatures", []):
        ref = parse_uid("subclassFeature", uid)
        out[ref["level"]].append(expand(data, data.get("subclassFeature", ref)))
    return dict(out)

def versions(data, prop, ent):
    """Le _versions di una voce già risolta (DataUtil.generic.getVersions)."""
    out = []
    for ver in ent.get("_versions", []):
        if "_abstract" in ver and ver.get("_implementations"):
            vers = []
            for impl in ver["_implementations"]:
                impl = copy.deepcopy(impl)
                vals = impl.pop("_variables", {})
                text = json.dumps(ver["_abstract"])
                text = re.sub(r"\{\{([^}]+)\}\}",
                              lambda m: json.dumps(str(vals[m.group(1)]))[1:-1], text)
                vers.append({**json.loads(text), **impl})
        else:
            vers = [copy.deepcopy(ver)]
        for v in vers:
            base = copy.deepcopy(ent)
            for k in ("_versions", "hasToken", "hasFluff", "hasFluffImages"):
                base.pop(k, None)
            v["_copy"] = {"_mod": v.pop("_mod", None), "_preserve": v.pop("_preserve", {"*": True})}
            if v.pop("_templates", None):
                raise NotImplementedError(f"_templates in una versione di {ent['name']}")
            out.append(merge_copy(prop, base, v))
            out[-1]["_versionBase_isVersion"] = True
    return out
```

### 11.5 Tag verso testo

```python
TAG = re.compile(r"\{@(\w+)(?: ([^{}]*))?\}")
DISPLAY = {"classFeature": 5, "subclassFeature": 7, "subclass": 4, "card": 3, "deity": 3,
           "quickref": 4, "dice": 1, "damage": 1, "autodice": 1, "d20": 1, "skillCheck": 1}
FIRST = {"filter", "book", "adventure", "link", "5etools", "note", "color", "tip",
         "footnote", "5etoolsImg", "homebrew", "style", "font", "help"}
WHOLE = {"b", "bold", "i", "italic", "u", "s", "sup", "sub", "kbd", "code"}
FIXED = {"h": "Hit: ", "m": "Miss: ", "hom": "Hit or Miss: ",
         "actSaveSuccess": "Success:", "actSaveSuccessOrFail": "Failure or Success:",
         "actTrigger": "Trigger:",
         "dcYourSpellSave": "your spell save DC",
         "hitYourSpellAttack": "your spell attack modifier", "coinflip": "flip a coin"}
ORDINAL = {"1": "First", "2": "Second", "3": "Third", "4": "Fourth"}
ABILITY = {"str": "Strength", "dex": "Dexterity", "con": "Constitution",
           "int": "Intelligence", "wis": "Wisdom", "cha": "Charisma"}

def attack_label(body, is_roll):
    """{@atk mw,rw} -> 'Melee or Ranged Weapon Attack:'"""
    kinds = {"m": "Melee ", "r": "Ranged ", "g": "Magical ", "a": "Area "}
    methods = {"w": "Weapon ", "s": "Spell ", "p": "Power "}
    groups = [list(g.strip()) for g in body.lower().split(",") if g.strip()]
    seen = set(groups[-1])
    for i in range(len(groups) - 2, -1, -1):
        kept = [c for c in groups[i] if c not in seen]
        seen.update(groups[i])
        groups[i] = kept
    pick = lambda g, table: next((v for k, v in table.items() if k in g), "")
    label = " or ".join(pick(g, kinds) + pick(g, methods) for g in groups)
    return f"{label}Attack{' Roll' if is_roll else ''}:"

def render_tag(m):
    tag, body = m.group(1), m.group(2) or ""
    p = body.split("|")
    seg = lambda i: p[i].strip() if len(p) > i else ""
    if tag in FIXED:
        return seg(0) or FIXED[tag]
    if tag in ("atk", "atkr"):
        return attack_label(body, tag == "atkr")
    if tag == "actSaveFail":
        return f"{ORDINAL.get(seg(0), seg(0))} Failure:".strip()
    if tag == "actSaveFailBy":
        return f"Failure by {seg(0)} or More:"
    if tag == "actResponse":
        return "Response—" if "d" in body else "Response:"
    if tag == "area":
        return seg(0) if "x" in seg(2) else ("Area " if "u" in seg(2) else "area ") + seg(0)
    if tag == "unit":
        return (seg(2) or seg(1) + "s") if float(seg(0)) > 1 else seg(1)
    if tag == "dc":
        return "DC " + (seg(1) or seg(0))
    if tag == "hit":
        return seg(1) or (seg(0) if seg(0)[:1] in "+-" else "+" + seg(0))
    if tag == "chance":
        return seg(1) or seg(0) + " percent"
    if tag == "recharge":
        text = "Recharge 6" if seg(0) in ("", "6") else f"Recharge {seg(0)}–6"
        return text if "m" in seg(1) else f"({text})"
    if tag == "actSave":
        return ABILITY.get(seg(0), seg(0)) + " Saving Throw:"
    if tag in ("scaledice", "scaledamage"):
        return seg(4) or seg(2)
    if tag in WHOLE:
        return body
    if tag in FIRST:
        return seg(0)
    return seg(DISPLAY.get(tag, 2)) or seg(0)

def strip_tags(s):
    """Dal più interno verso l'esterno, finché non restano tag."""
    while True:
        new = TAG.sub(render_tag, s)
        if new == s:
            return s
        s = new
```

### 11.6 Dati Foundry

```python
def with_foundry(core, foundry, prop, ent):
    """Affianca alla voce le aggiunte per dnd5e, se esistono."""
    extra = foundry.index[prop].get(key_of(prop, ent))
    return ent, {k: v for k, v in (extra or {}).items() if k not in ent}
```

### 11.7 Uso

```python
if __name__ == "__main__":
    core = Data(".")
    foundry = Data(".", kind="foundry")

    sc = core.get("subclass", {"shortName": "Berserker", "className": "Barbarian",
                               "classSource": "XPHB", "source": "XPHB"})
    for level, feats in subclass_levels(core, sc).items():
        print(level, [f["name"] for f in feats])

    # Un oggetto con {#itemEntry}: la descrizione arriva dal modello condiviso
    tattoo = core.get("item", {"name": "Acid Absorbing Tattoo", "source": "TCE"})
    print(expand(core, tattoo["entries"], tattoo)[0])

    # Le versioni del dragonborn 2024, una per colore
    dragonborn = core.get("race", {"name": "Dragonborn", "source": "XPHB"})
    print([v["name"] for v in versions(core, "race", dragonborn)])

    # Voci riutilizzabili pubblicamente
    print(sum(1 for s in core.all("spell") if s.get("srd52")))
```

---

## 12. Usare il codice originale da Node

Il JavaScript del sito gira anche fuori dal browser. Conviene per i mostri con `_templates`, per le varianti magiche e come controprova dello script Python. Provato con Node 22, dalla radice della repo, senza installare dipendenze.

```js
// dump.mjs
import * as ut from "./node/util.js";
import "./js/parser.js";
import "./js/utils.js";
import "./js/render.js";
import "./js/hist.js";                    // serve per risolvere le sottoclassi

ut.patchLoadJson();                       // legge da disco invece che via fetch
const monster = await DataUtil.monster.pLoadAll();
process.stdout.write(JSON.stringify(monster));
```

```bash
node dump.mjs > monsters.json
```

Funzioni utili:

| Funzione | Uso |
|---|---|
| `Renderer.stripTags(str)` | Tag verso testo |
| `Renderer.get().render(entry)` | `entries` verso HTML |
| `DataUtil.class.unpackUidSubclassFeature(uid)` | Parsing degli UID |
| `DataUtil.<prop>.pMergeCopy(lista, voce)` | Risoluzione di un `_copy` |
| `Parser.getTagSource(tag)` | Fonte di default di un tag |

---

## 13. Trappole

1. **Copie superficiali.** Le voci condividono oggetti annidati. Senza copia profonda, un `_mod` altera la madre e tutte le altre figlie.
2. **Filtrare per `source` prima di risolvere.** La madre può essere in un'altra fonte. Carica tutto, risolvi, poi filtra.
3. **Doppioni 2014/2024.** La stessa sottoclasse `TCE` compare per `PHB` e per `XPHB`. Filtra su `classSource`.
4. **Fonte dei privilegi.** Una sottoclasse adattata al 2024 può puntare a privilegi con `classSource: "PHB"`. Segui gli UID, non cercare per `classSource`.
5. **`ref*` non espansi.** Mancano privilegi interi, senza alcun errore.
6. **Confronto delle chiavi.** Va fatto in minuscolo.
7. **Tipi variabili.** `items`, `m`, `cr`, `type`, `speed`, `reqAttune`, `srd52` e `reprintedAs` hanno più forme.
8. **Tag annidati.** Una singola passata di regex non basta: ce ne sono 175 nei dati.
9. **Unità.** Prezzi in rame, pesi in libbre, distanze in piedi. In italiano 5 piedi = 1,5 m.
10. **Encoding.** Apri sempre in UTF-8 esplicito. Ci sono trattini, virgolette tipografiche e accenti.
11. **`null` è significativo.** In una voce con `_copy` vuol dire "togli questo campo".
12. **`data/changelog.json`** è una lista, non un oggetto.
13. **`{#itemEntry ...}` non è un tag `{@...}`.** È un riferimento che vale un'intera stringa: se lo tratti come testo, 105 oggetti restano senza descrizione.
14. **Voci senza `name`.** Alcune `subrace` e quasi tutte le `itemProperty` non ce l'hanno: un indice costruito solo sui nomi le perde.
