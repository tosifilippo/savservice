/* ============================================================
   SAV Service — Iscrizioni eventi
   Invia i dati del form a un Google Apps Script che li scrive
   in un foglio Google (vedi docs/iscrizioni-eventi-setup.md).
   ============================================================ */
(function () {
    'use strict';

    /* ── CONFIGURAZIONE ───────────────────────────────────────
       Incollare qui l'URL della Web App restituito da Apps Script
       dopo il "Deploy → Nuova distribuzione → App web".
       Formato: https://script.google.com/macros/s/AKfy.../exec     */
    var ENDPOINT = 'https://script.google.com/macros/s/AKfycbx08OSUWdRCxogm78a1ZTRJgG_rCuKZMWF_VFfJ8LQlhONH-zej0U5Hn1eqT2x5U7Xz/exec';

    /* ── Menu mobile ──────────────────────────────────────────
       Le pagine evento non caricano main.js (è tutto codice legato
       alla home), quindi l'hamburger va gestito qui.               */
    var hamburger = document.getElementById('hamburger');
    var navMobile = document.getElementById('nav-mobile');

    if (hamburger && navMobile) {
        hamburger.addEventListener('click', function () {
            var isOpen = navMobile.classList.toggle('open');
            hamburger.setAttribute('aria-expanded', isOpen);
            navMobile.setAttribute('aria-hidden', !isOpen);
        });

        navMobile.querySelectorAll('a').forEach(function (link) {
            link.addEventListener('click', function () {
                navMobile.classList.remove('open');
                hamburger.setAttribute('aria-expanded', 'false');
                navMobile.setAttribute('aria-hidden', 'true');
            });
        });
    }

    /* ── Scroll morbido verso il form ─────────────────────────── */
    document.querySelectorAll('a[href="#iscrizione"]').forEach(function (a) {
        a.addEventListener('click', function (e) {
            var target = document.getElementById('iscrizione');
            if (!target) return;
            e.preventDefault();
            var top = target.getBoundingClientRect().top + window.pageYOffset - 88;
            window.scrollTo({ top: top, behavior: 'smooth' });
        });
    });

    /* ── Banner cookie ────────────────────────────────────────
       Stessa chiave usata in main.js: la scelta fatta in home vale
       anche qui, e viceversa.                                     */
    var cookieBanner = document.getElementById('cookie-banner');
    var cookieAccept = document.getElementById('cookie-accept');
    var cookieReject = document.getElementById('cookie-reject');
    var COOKIE_KEY = 'sav_cookie_consent';

    if (cookieBanner && cookieAccept && cookieReject) {
        var sceltaFatta = null;
        try { sceltaFatta = localStorage.getItem(COOKIE_KEY); } catch (err) { sceltaFatta = 'non-disponibile'; }

        if (!sceltaFatta) {
            setTimeout(function () {
                cookieBanner.classList.add('visible');
                cookieBanner.setAttribute('aria-hidden', 'false');
            }, 1200);
        }

        var chiudiBanner = function (scelta) {
            try { localStorage.setItem(COOKIE_KEY, scelta); } catch (err) { /* modalità privata: pazienza */ }
            cookieBanner.classList.remove('visible');
            cookieBanner.setAttribute('aria-hidden', 'true');
        };

        cookieAccept.addEventListener('click', function () { chiudiBanner('accepted'); });
        cookieReject.addEventListener('click', function () { chiudiBanner('rejected'); });
    }

    var form = document.getElementById('evento-form');
    if (!form) return;

    var success = document.getElementById('evento-form-success');
    var error   = document.getElementById('evento-form-error');
    var btn     = form.querySelector('button[type="submit"]');
    var btnText = btn ? btn.textContent : '';

    /* ── Filtri anti-spam che non toccano la compilazione automatica ──
       Il browser riempie i campi con i dati veri dell'utente: qui si
       guarda solo COME sono scritti e QUANTO tempo è passato, mai
       campi nascosti che l'autocompilazione potrebbe riempire.      */
    var caricataAlle = Date.now();

    /* Stringhe tipo "nzsXNBXVLBmyNzQeRXD": i bot riempiono i campi con
       lettere casuali che alternano maiuscole e minuscole dentro la
       stessa parola. Un nome vero ne ha al massimo una ("McDonald",
       "DeRisi"); da 3 passaggi minuscola→maiuscola in su è un bot.  */
    function sembraCasuale(testo) {
        return String(testo || '').split(/\s+/).some(function (parola) {
            var cambi = parola.match(/[a-z][A-Z]/g);
            return cambi !== null && cambi.length >= 3;
        });
    }

    function valore(nome) {
        var campo = form.querySelector('[name="' + nome + '"]');
        return campo ? campo.value : '';
    }

    function mostraErrore(msg) {
        if (error) {
            error.innerHTML = msg;
            error.classList.add('show');
        }
        if (btn) {
            btn.textContent = btnText;
            btn.disabled = false;
        }
    }

    form.addEventListener('submit', function (e) {
        e.preventDefault();

        /* Honeypot anti-spam: se compilato, il bot crede di aver inviato */
        if (form.querySelector('[name="_gotcha"]').value) return;

        /* Testo casuale in nome, cognome o azienda: al bot mostriamo la
           conferma, ma non inviamo nulla (niente riga sul foglio, niente
           email). */
        if (['nome', 'cognome', 'azienda'].some(function (n) { return sembraCasuale(valore(n)); })) {
            completa();
            return;
        }

        if (error) error.classList.remove('show');
        if (success) success.classList.remove('show');

        if (ENDPOINT.indexOf('script.google.com') === -1) {
            mostraErrore('Modulo non ancora collegato al foglio iscrizioni. Scrivi a <a href="mailto:info@savservice.it">info@savservice.it</a> per prenotare.');
            return;
        }

        if (btn) {
            btn.textContent = 'Invio in corso…';
            btn.disabled = true;
        }

        /* Una sola richiesta, mai un secondo invio: se il POST parte la riga
           sul foglio è scritta, quindi rispedirlo creerebbe iscrizioni doppie.
           FormData produce una richiesta "semplice" (multipart/form-data):
           niente preflight OPTIONS, che Apps Script non gestisce. */
        /* Modulo inviato in meno di 3 secondi dall'apertura della pagina:
           una persona, anche con l'autocompilazione, deve almeno spuntare
           il consenso e premere il pulsante. Non lo scartiamo (meglio
           un'iscrizione da controllare che un cliente perso): lo segnaliamo
           nelle note, che finiscono sia sul foglio sia nell'email. */
        var dati = new FormData(form);
        var secondi = Math.round((Date.now() - caricataAlle) / 1000);
        if (secondi < 3) {
            dati.set('note', '[DA VERIFICARE: modulo inviato in ' + secondi + ' s] ' + (dati.get('note') || ''));
        }

        fetch(ENDPOINT, { method: 'POST', body: dati })
            .then(function (r) { return r.json(); })
            .then(function (data) {
                if (data && data.result === 'success') {
                    completa();
                } else {
                    mostraErrore('Invio non riuscito. Riprova, oppure scrivici a <a href="mailto:info@savservice.it">info@savservice.it</a>.');
                }
            })
            .catch(function () {
                /* La risposta non è leggibile (CORS, rete caduta a metà…).
                   L'iscrizione con ogni probabilità è arrivata: lo diciamo
                   senza reinviare e senza promettere troppo. */
                completa('Richiesta inviata. Se non ricevi una nostra email nei prossimi giorni, scrivici a info@savservice.it.');
            });
    });

    function completa(messaggio) {
        form.reset();
        if (success) {
            if (messaggio) success.textContent = messaggio;
            success.classList.add('show');
        }
        if (btn) {
            btn.textContent = 'Iscrizione inviata ✓';
            setTimeout(function () {
                btn.textContent = btnText;
                btn.disabled = false;
            }, 5000);
        }
        if (success) success.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
})();
