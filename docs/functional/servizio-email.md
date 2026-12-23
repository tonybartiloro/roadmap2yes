# Servizio email

Qui scegliete da dove partono le email dell'app: promemoria, riepilogo del lunedì, invito al partner, recupero del codice e [inviti agli invitati](inviti.md#mandare-un-invito-per-email). La pagina è in **Opzioni > Servizio email**, sotto Testi delle email. Possono cambiarla solo gli sposi.

Le strade sono due: **Gmail** (gratis, con una casella creata apposta) e **Resend, con un dominio vostro** (serve un dominio comprato). Potete cambiare strada quando volete.

## Come funziona la pagina

In alto una riga dice lo stato:

- "Le email sono spente."
- "Le email partono da Gmail, da {indirizzo}."
- "Le email non partono più: Google rifiuta la password. Scrivine una nuova." (o la stessa frase per Resend)
- "Non riesco a leggere le impostazioni. Riprova." (il servizio non risponde: le email non vengono date per spente, riprova fra poco)

Poi scegliete "Da dove partono le email", compilate i campi e usate i pulsanti:

- **Mandami una prova** manda un'email di prova al vostro indirizzo di accesso. Se la prova non riesce, resta tutto com'era.
- **È arrivata, accendi Gmail** (o Resend) accende il servizio. Serve una prova riuscita di meno di un giorno fa.
- **Salva** salva il nome, l'indirizzo di risposta e il numero di email agli invitati, senza fare una prova.
- **Spegni le email** e **Togli la password** (o **Togli la chiave**) fermano le email; vedi più sotto.

La password o la chiave, una volta salvata, non si rivede più, nemmeno da chi l'ha scritta: si legge solo "Salvata il 3 dicembre". Per cambiarla si preme **Scrivine una nuova**.

**Il codice d'accesso.** Per scrivere una password o una chiave nuova, o per cambiare un indirizzo, la pagina chiede "Il tuo codice d'accesso". Serve a evitare che qualcuno, con il telefono in mano, faccia partire le email da un altro posto.

**Email agli invitati al giorno.** È il numero massimo di inviti che l'app manda in 24 ore. Se lo lasciate vuoto vale **300 con Gmail** e **80 con Resend**. Potete abbassarlo, oppure alzarlo fino a 400 con Gmail e a 1000 con Resend, ma con Resend solo se avete un piano a pagamento. Se gli invitati sono di più, gli altri inviti si mandano nei giorni dopo: vedi [Inviti](inviti.md#quante-email-al-giorno).

**Avviso all'altro partner.** Ogni volta che il servizio cambia (password o chiave nuova, cambio di strada, spegnimento) arriva un'email a tutti e due, che dice cosa è cambiato e chi l'ha fatto, mai la password. Il cambio compare anche in Novità. Se non lo avete fatto voi, scrivetevi subito e cambiate il codice.

## Con Gmail

Usate una **casella nuova, fatta apposta**. Mai la vostra casella personale e mai la sua password: la "password per le app" dà accesso a tutta la posta di quella casella. L'app rifiuta la password normale dell'account.

1. Create una nuova casella Gmail (finisce con @gmail.com), per esempio con il nome degli sposi.
2. Entrate in quella casella, aprite l'account Google e attivate la **verifica in due passaggi**.
3. Aprite la pagina delle password per le app di Google (myaccount.google.com/apppasswords) e createne una, dandole un nome come "roadmap2yes". Google ve la mostra: sono 16 lettere. Se la pagina non c'è, di solito manca la verifica in due passaggi, oppure l'account è di lavoro o scuola.
4. In **Opzioni > Servizio email** scegliete **Gmail** e scrivete l'indirizzo Gmail della casella nuova.
5. Incollate la **Password per le app** (le 16 lettere) e il vostro codice d'accesso. Se volete, scrivete il **Nome di chi scrive**, per esempio i vostri nomi.
6. Premete **Mandami una prova** e guardate la posta, anche nello spam.
7. Se è arrivata, premete **È arrivata, accendi Gmail**.

**Se Google rifiuta la password** ("Google non accetta questa password: ricontrolla le 16 lettere"): ricontrollate di aver incollato la password per le app, non quella della casella; createne una nuova dalla pagina di Google e scrivetela con **Scrivine una nuova**. Google cancella tutte le password per le app quando si cambia la password dell'account: dopo un cambio ne serve una nuova.

**Se Google chiede di entrare dal browser.** A volte Google blocca gli invii finché qualcuno non entra nella casella dal browser. Le email si fermano, e "Manda a tutti" dice "Il servizio di posta non accetta più le nostre email: controlla password, chiave o dominio." La password può essere ancora giusta. **In questo caso Home non vi avvisa.**

1. Aprite quella casella Gmail dal browser, entrate e confermate quello che Google chiede.
2. Tornate in **Opzioni > Servizio email** e premete **Mandami una prova**.
3. Se arriva, potete riprendere. Se non arriva, riprovate più tardi; se Google rifiuta la password, createne una nuova.

**Una copia resta nella casella.** Ogni email che parte da Gmail, inviti compresi, resta nella **Posta inviata** di quella casella, anche se poi eliminate l'invitato dall'app. Se non la volete, eliminatela da Gmail.

## Con Resend e il vostro dominio

Serve un dominio vostro (per esempio comprato da un registrar). Il piano gratuito di Resend permette 100 email al giorno e 3.000 al mese. Per i promemoria e il recupero dell'app ne bastano pochissime; gli inviti si fermano a 80 al giorno per lasciare posto alle altre. Resend tiene una copia delle email nel suo archivio per circa 30 giorni, anche se eliminate l'invitato dall'app.

1. Create un account su Resend (piano gratuito).
2. In Resend aggiungete il vostro dominio, nella parte **Domains**.
3. Resend vi mostra dei record DNS da aggiungere (di solito SPF e DKIM): copiateli nel pannello DNS di chi vi ha venduto il dominio.
4. Aspettate che Resend scriva che il dominio è verificato. Può volerci da qualche minuto a diverse ore.
5. In Resend create una **chiave** con permesso di **solo invio**, se possibile limitata al vostro dominio. Copiatela subito: Resend non la mostra più.
6. In **Opzioni > Servizio email** scegliete **Resend, con un dominio vostro** e compilate: **Chiave di Resend**, **Indirizzo sul vostro dominio** (da cui partono le email), **Indirizzo a cui rispondono** (una casella che leggete davvero), **Nome di chi scrive** e il vostro codice d'accesso.
7. Premete **Mandami una prova** e guardate la posta, anche nello spam.
8. Se è arrivata, premete **È arrivata, accendi Resend**.

**Se Resend rifiuta la chiave** o dice "Il dominio non è ancora verificato in Resend": controllate in Resend che il dominio sia verificato e che la chiave sia valida; se serve createne una nuova e scrivetela con **Scrivine una nuova**.

## Cambiare servizio, spegnere, togliere una password

- **Cambiare strada.** Scegliete l'altro servizio, compilatelo, fate la prova e accendetelo: l'app chiede conferma. I dati dell'altro servizio restano salvati, e potete tornare indietro.
- **Spegnere le email.** **Spegni le email** le ferma per tutti. Si riaccendono con **È arrivata, accendi**.
- **Togliere una password o una chiave.** **Togli la password** (o **Togli la chiave**) la cancella dall'app. Se era il servizio in uso, le email si spengono.
- **Revocare dal servizio.** Se pensate che la password o la chiave sia finita a qualcuno, toglietela anche da Google (nella pagina delle password per le app, **Remove**) o da Resend (cancellando la chiave). Poi, se volete continuare, createne una nuova.

## Cosa succede con le email spente

- Non arrivano promemoria, riepilogo, inviti né avvisi. Quello che serve lo trovate nell'app.
- Gli inviti agli invitati non partono per email: potete mandarli in chat. Le email già partite e i loro link restano validi.
- "Hai dimenticato il codice?" non manda il link. Restano il **codice temporaneo** che può impostare l'altro partner (vedi [Accesso e codici](accesso-e-codici.md)).
- Home e Percorso mostrano l'avviso "Le email sono spente".
- Se le email erano accese e il servizio rifiuta la password o la chiave, l'app le considera ferme e vi avvisa in Home ("Le email non partono.", con **Controlla**).

Vedi anche [Promemoria email](promemoria-email.md).

## Se una pagina dice "Le email sono gestite da chi ha installato l'app"

Il servizio è fissato fuori dall'app: qui potete solo leggere, non cambiare.

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-12-23 | FEAT-2026-026 | Uscita 4: email agli invitati al giorno, Google che chiede di entrare dal browser, copie nella posta inviata e nell'archivio di Resend |
| 2026-12-22 | FEAT-2026-026 | Nuova pagina: servizio email scelto nell'app, guide passo passo per Gmail e per Resend con dominio, cambio, spegnimento, avvisi ai due partner |
