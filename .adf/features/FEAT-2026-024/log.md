# FEAT-2026-024 — decision log

## F0 intake — 2026-12-22
- Richiesta: "ottimizza anche la ci, credo che i test vengano fatti sia sulle pr sia quando viene unito su main". Taglia XS, solo CI: nessun codice dell'app.
- Misura: ogni merge ripeteva su `main` gli stessi job, circa 30-40 minuti; `e2e-full` ripeteva i 351 test `mobile` di `e2e-mobile`, metà della serie; l'etichetta alla creazione annullava la corsa appena partita.

## Scelte
- Su `main` si salta solo ciò che è verde sulla PR con lo stesso tree di git. Nessuna protezione dei branch da cambiare (non ce ne sono); Vercel pubblica già senza aspettare la CI di `main`.
- La ricerca di segreti gira sempre. In caso di errore o dubbio gira tutto.
- `e2e-full` in due metà parallele; il notturno resta completo.
- Provato rigiocando i merge veri delle PR #32 e #34 e un evento sbagliato.
- PR #36 unita (481ab5e): "si vai". Sul primo merge `main` ha eseguito solo `plan` e `secrets`, in circa un minuto.
