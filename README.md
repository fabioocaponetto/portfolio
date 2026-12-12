# Portfolio

Sito statico, senza build: quello che c'è nel repository è quello che va online.

## Modificare i contenuti (CMS)
Apri `/admin/` sul sito pubblicato.

- **Da qualsiasi computer:** "Accedi con Token di Accesso". Il token si crea su GitHub in
  Settings > Developer settings > Fine-grained tokens, limitato a questo repository,
  con permesso *Contents: Read and write*. Ogni salvataggio è un commit e va online in 1-2 minuti.
- **Dal tuo Mac, senza token:** apri `/admin/` con Chrome o Edge, "Lavora con Repository Locale",
  scegli questa cartella. Poi commit e push da GitHub Desktop.

Per nascondere un progetto senza cancellarlo: Progetti, apri il progetto, accendi "Archiviato".

## Dove sono le cose
- `data/progetti.json`, `data/sito.json`, `data/curriculum.json`: i contenuti, gestiti dal CMS
- `data/media.json`: dimensioni e fermi immagine, scritto da `npm run comprimi`
- `progetto.html`: modello unico per tutti i progetti (`progetto.html?p=slug`)
- `dettagli/`: solo reindirizzamenti, per non rompere i vecchi link
- `js/omino.js`, `modelli/omino.bin`: la scena 3D
- `data/scena.json`, `js/debug.js`: i parametri della scena 3D. Nella sezione "Chi sono" il tasto D apre il pannello per regolarli; "Scarica" crea il nuovo `scena.json` da mettere in `data/`

## Comprimere video e GIF
Le immagini le riduce già il CMS. Per video e GIF, dopo averli aggiunti:

    npm install        # solo la prima volta
    npm run comprimi

Trasforma le GIF in mp4, alleggerisce i video e aggiorna da solo i riferimenti nei contenuti.
