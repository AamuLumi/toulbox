# Bot de messages éditables par rôle

Le bot publie des messages en son nom. Pour chaque message, tu choisis les rôles qui peuvent le modifier.

## Utilisation

| Action | Où | Qui (par défaut) |
| --- | --- | --- |
| Publier un message | `/publier` (option `salon`) | « Gérer le serveur » |
| Modifier un message | clic droit sur le message > Applications > **Modifier le message** | rôles éditeurs du message et « Gérer le serveur » |
| Changer les rôles éditeurs | clic droit sur le message > Applications > **Rôles éditeurs** | « Gérer le serveur » |

Sur mobile, un appui long remplace le clic droit.

Pour ouvrir `/publier` ou **Rôles éditeurs** à d'autres rôles : Paramètres du serveur > Intégrations > ton bot.

## Créer le bot sur Discord

1. Sur <https://discord.com/developers/applications>, crée une application.
2. Dans **Bot**, génère le token. Aucun « Privileged Gateway Intent » n'est nécessaire.
3. Invite le bot en remplaçant `APPLICATION_ID` :

   ```
   https://discord.com/oauth2/authorize?client_id=APPLICATION_ID&scope=bot%20applications.commands&permissions=68608
   ```

   Permissions demandées : voir les salons, envoyer des messages, lire l'historique.
   Pour publier dans des fils, ajoute « Envoyer des messages dans les fils ».

## Lancer

```sh
cp .env.example .env   # puis remplis DISCORD_TOKEN et GUILD_ID
```

Avec Docker :

```sh
docker compose up -d --build
docker compose logs -f
```

Sans Docker (Node.js 22 ou plus) :

```sh
npm install
npm start
```

Exemple de service systemd, `/etc/systemd/system/discord-message-bot.service` (adapte l'utilisateur et les chemins) :

```ini
[Unit]
Description=Bot Discord de messages éditables
After=network-online.target
Wants=network-online.target

[Service]
User=discordbot
WorkingDirectory=/opt/discord-message-bot
ExecStart=/usr/bin/node --env-file=.env src/index.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Le bot ouvre une connexion sortante vers Discord : aucun port à exposer.

## Bon à savoir

- Le bot ne peut modifier que ses propres messages, c'est une limite de Discord.
- Un message fait 2000 caractères au maximum.
- Les mentions s'affichent mais ne notifient personne (`NO_PINGS` dans `src/handlers.js`).
- Si deux personnes éditent en même temps, la seconde est prévenue et récupère son texte en pièce jointe.
- Les rôles sont stockés dans `data/messages.json`, à sauvegarder. S'il est perdu, les messages restent gérables avec **Rôles éditeurs**.
- Chaque publication, édition et changement de rôles est écrit dans les logs avec son auteur.

## Tests

```sh
npm test
```
