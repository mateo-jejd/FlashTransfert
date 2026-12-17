# FlashTransfer — MVP

Application web progressive de transfert de fichiers entre navigateurs, avec signalisation Socket.IO et transfert pair-à-pair WebRTC DataChannel.

## Prérequis
- Node.js 20 ou plus récent
- npm

## Lancer en développement
À la racine du projet :

```bash
npm install
npm run dev
```

- Interface : http://localhost:5173
- Serveur de signalisation : http://localhost:3001/health

Pour tester sur deux appareils du même Wi-Fi, utilisez l'adresse IP locale de l'ordinateur qui exécute Vite et le serveur. Configurez `VITE_SIGNAL_URL` sur l'adresse du serveur accessible depuis les deux appareils. Sur les appareils mobiles, un contexte HTTPS est normalement nécessaire pour un déploiement fiable ; utilisez un tunnel HTTPS ou déployez sur un hébergeur.

## Déploiement
1. Déployez `server/` sur un hébergeur Node.js avec WebSocket activé.
2. Déployez `client/` sur un hébergeur statique.
3. Définissez `VITE_SIGNAL_URL=https://votre-serveur-de-signalisation.example` au moment du build client.
4. Définissez `CLIENT_ORIGIN=https://votre-app.example` côté serveur.
5. Activez HTTPS et WSS.

## Fonctionnement
- Le serveur ne relaie que les messages de signalisation (offre, réponse et candidats ICE).
- Les données des fichiers circulent sur un canal WebRTC chiffré entre les deux navigateurs lorsque la connexion directe est possible.
- Un serveur STUN public est configuré pour aider à établir la connexion.

## Limites de cette première version
- Cette version est un MVP de démonstration, pas encore une application de production.
- Certains réseaux d'entreprise, NAT stricts ou pare-feu peuvent empêcher la connexion directe. Pour améliorer la compatibilité, ajoutez un serveur TURN (par exemple coturn) et configurez ses identifiants côté serveur/client.
- La salle utilise un code court ; ajoutez une authentification, des codes à usage unique plus robustes, une expiration des salles et une limitation de débit avant une mise en production.
- La réception crée un téléchargement dans le navigateur ; le choix du dossier et l'enregistrement direct dans les fichiers système varient selon le navigateur.
- Pour les très gros fichiers, il faut ajouter une gestion de reprise, un protocole d'accusé de réception, un stockage temporaire côté réception et des tests de mémoire.
- La PWA permet d'utiliser la même interface sur les appareils compatibles. Une application native iOS/Android peut être ajoutée ensuite si nécessaire.
- Le QR code de cette version encode le lien de l'application avec le code de salle. La réception peut encore nécessiter la saisie manuelle du code.


## Mise en ligne simplifiée avec Render
Le fichier `render.yaml` prépare un déploiement en un seul service (interface + serveur de signalisation).

1. Mets le dossier du projet dans un dépôt GitHub.
2. Dans Render, choisis **New > Blueprint** et connecte ce dépôt.
3. Render détecte `render.yaml` et propose le service `flashtransfer`.
4. Lance le déploiement. Render fournit une URL HTTPS publique.
5. Ouvre cette URL sur l'iPhone dans Safari, puis utilise **Partager > Sur l'écran d'accueil**.

Le compte Render/GitHub et la validation finale doivent être effectués par le propriétaire du compte. Le plan gratuit peut se mettre en veille et la première ouverture peut être lente. La mise en ligne ne remplace pas les tests de sécurité et de compatibilité avant un usage public.
