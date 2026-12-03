/*
  Configuration Firebase du Signal Wall.

  Tant que la valeur reste `null`, la page de connexion fonctionne en mode démo
  (aucun mot de passe vérifié). Pour activer la vraie connexion :

  1. Console Firebase → créer un projet (ou en choisir un).
  2. Authentication → Méthode de connexion → activer « Adresse e-mail/Mot de passe ».
  3. Authentication → Utilisateurs → ajouter les comptes de l'équipe.
  4. Paramètres du projet → Vos applications → Application Web → copier l'objet `firebaseConfig`.
  5. Remplacer `null` ci-dessous par cet objet.
  6. Authentication → Paramètres → Domaines autorisés : ajouter le domaine Vercel
     (localhost est autorisé par défaut).
  7. Firestore Database → Créer une base de données (mode production, région europe-west).
  8. Firestore Database → Règles → coller le contenu de `firestore.rules` → Publier.
     Les votes et avis sont alors partagés en temps réel entre les membres connectés.
     Sans cette étape, ils restent enregistrés dans le navigateur de chacun.

  Cette configuration Web n'est pas un secret : la sécurité vient des comptes
  créés dans Firebase, des domaines autorisés et des règles Firestore.
*/
window.MW_FIREBASE_CONFIG = null;

/* Exemple de forme attendue :
window.MW_FIREBASE_CONFIG = {
  apiKey: 'AIza…',
  authDomain: 'votre-projet.firebaseapp.com',
  projectId: 'votre-projet',
  appId: '1:…:web:…',
};
*/
