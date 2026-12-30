// Page de connexion du site (Discord via Supabase).
// 1. Clic sur le bouton : départ vers Discord (via Supabase).
// 2. Retour de Discord sur cette page : le serveur vérifie l'appartenance au serveur Pack ta Small
//    (Edge Function verifier-guilde), puis on renvoie vers la page demandée (`retour`).
import { etat, connexion, configure } from './pts-auth.js';
import { t, versPage } from './langue.js';

const btn = document.getElementById('pts-go');
const msg = document.getElementById('pts-msg');
const params = new URLSearchParams(location.search);

// Destination après connexion : uniquement une page du site (pas d'URL externe), l'accueil par défaut.
// Pack ta Small seulement si la connexion a été demandée pour y accéder (?retour=pts…).
const voulu = params.get('retour') || 'index.html';
const retour = /^[a-z0-9-]+\.html$/.test(voulu) && voulu !== 'connexion-pts.html' ? voulu : 'index.html';
const modePts = retour === 'pts.html' || retour.startsWith('pts-'); // outils PTS : appartenance exigée

const dire = (texte) => {
    msg.textContent = texte;
};

// La page est écrite pour une connexion simple ; l'habillage Pack ta Small n'apparaît que pour ses outils
document.querySelectorAll('[data-mode]').forEach((el) => {
    el.hidden = el.dataset.mode !== (modePts ? 'pts' : 'site');
});
const lienRetour = document.getElementById('pts-retour');
if (modePts) {
    document.title = t`Connexion Pack ta Small — UnDocPourTous`;
    document.getElementById('cadre-connexion').classList.add('category-pts');
    lienRetour.href = 'pts.html';
    lienRetour.textContent = t`← Retour aux outils Pack ta Small`;
} else if (retour !== 'index.html') {
    lienRetour.href = versPage(retour);
    lienRetour.textContent = t`← Revenir à la page précédente`;
}
if (params.has('inactif')) dire(t`Tu as été déconnecté après une période d’inactivité. Reconnecte-toi pour continuer.`);

btn.addEventListener('click', async () => {
    if (!configure) {
        dire(t`La connexion Discord n’est pas encore activée sur le site. Reviens bientôt !`);
        return;
    }
    btn.disabled = true;
    dire(t`Ouverture de Discord…`);
    try {
        await connexion(retour);
    } catch {
        btn.disabled = false;
        dire(t`La connexion n’a pas pu démarrer. Réessaie dans un instant.`);
    }
});

const rediriger = (delai) => setTimeout(() => location.replace(versPage(retour)), delai);

(async () => {
    if (params.get('error_description')) dire(t`Connexion annulée ou refusée par Discord.`);
    if (!configure) return;
    const retourDeDiscord = params.has('code');
    if (retourDeDiscord) {
        btn.disabled = true;
        dire(t`Vérification de ton compte…`);
    }
    try {
        const e = await etat();
        const echec = e.verification === 'echec';
        if (!e.connecte) {
            btn.disabled = false;
            if (retourDeDiscord) dire(t`La connexion n’a pas abouti. Réessaie.`);
            return;
        }
        if (!modePts) {
            // Connexion générale : l'appartenance au serveur PTS n'est pas requise
            dire(
                echec
                    ? t`Bienvenue ${e.pseudo} ! Vérification du serveur Pack ta Small impossible pour le moment (tu pourras la relancer depuis ton profil). Redirection…`
                    : t`Bienvenue ${e.pseudo} ! Redirection…`,
            );
            rediriger(echec ? 2500 : retourDeDiscord ? 900 : 300);
        } else if (e.debloque) {
            dire(t`Bienvenue ${e.pseudo} ! Outils débloqués, redirection…`);
            rediriger(retourDeDiscord ? 900 : 300);
        } else if (echec) {
            btn.disabled = false;
            btn.lastChild.textContent = t`Réessayer avec Discord`;
            dire(t`Vérification impossible pour le moment. Réessaie dans un instant.`);
        } else {
            btn.disabled = false;
            btn.lastChild.textContent = t`Revérifier avec Discord`;
            dire(
                t`Connecté en tant que ${e.pseudo}, mais tu n’es pas encore membre du serveur Pack ta Small. Rejoins-le, puis revérifie.`,
            );
        }
    } catch {
        btn.disabled = false;
        dire(t`Vérification impossible pour le moment. Réessaie dans un instant.`);
    }
})();
