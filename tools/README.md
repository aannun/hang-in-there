# Strumenti di sviluppo (non fanno parte dell'app)

- `head.py`: genera le teste dei gatti (`python head.py head.js`), poi si incolla l'oggetto `HEADS` in `app/cats.js`.
- `preview.py`: anteprima ingrandita di una testa con le palette (`python preview.py head.txt out.png`).
- `sim.js`: esegue il gioco in Node con un DOM finto e misura il tempo per fotogramma
  (`node sim.js ../app "cat=0&awake&debug&tilt=6" 5`).
- `drag.js`: simula un trascinamento e misura il tremolio (`node drag.js ../app "cat=0&awake&debug" 20 10`).

Parametri URL di test dell'app: `?cat=N` (gatto), `&awake` (salta il sonno), `&tilt=X` (inclinazione finta), `&debug` (stato nel titolo).
- `shake.js`: inclina e scuote ripetutamente, riporta la distanza minima dai bordi (`node shake.js ../app "cat=0&awake&debug" 10`).
- `swipe.js`: swipe nel vuoto, verifica che la camera arrivi sul gatto successivo, poi 60 s di gioco (`node swipe.js ../app`).
