// In French, zero is singular.
const plural = (count, word) => `${count} ${word}${count < 2 ? '' : 's'}`;

const EDIT = 'Modifier le message';
const ROLES = 'Rôles éditeurs';

export default {
  // Command names and descriptions
  editCommand: EDIT,
  rolesCommand: ROLES,
  messageDescription: 'Publier des messages au nom du bot',
  createDescription: 'Publier un message modifiable par les rôles de ton choix',
  createText: ({ max }) => `Texte du message, ${max} caractères maximum (Markdown Discord accepté)`,
  createRoles:
    'Facultatif : rôles pouvant modifier le message. Tape @ et choisis-les, ex. @Modos @Auteurs',
  createChannel: 'Facultatif : salon où publier (par défaut : le salon actuel)',
  watchlistDescription: 'Gérer la watchlist de la communauté',
  addDescription: 'Ajouter un élément à la watchlist',
  addName: ({ max }) => `Nom du film, de la série, etc., ${max} caractères maximum`,
  addAccess: ({ max }) => `Où le regarder : URL ou nom de plateforme, ${max} caractères maximum`,
  existingName: "Nom actuel de l'élément : commence à taper pour avoir des suggestions",
  removeDescription: 'Retirer un élément que tu as ajouté',
  editDescription: "Changer le nom ou l'accès d'un élément que tu as ajouté",
  editNewName: "Facultatif : nouveau nom (à omettre pour garder l'actuel)",
  editNewAccess:
    "Facultatif : nouvelle URL ou nouvelle plateforme (à omettre pour garder l'actuelle)",
  listDescription: 'Afficher la watchlist',
  pollDescription: 'Lancer un sondage sur 15 éléments maximum de la watchlist, tirés au hasard',
  pollDuration: ({ max }) => `Durée du sondage en minutes, de 1 à ${max} (7 jours)`,
  pollCloseDescription: 'Terminer le sondage que tu as lancé et afficher ses résultats',
  pollCommandDescription: 'Créer et gérer des sondages',
  pollCreateDescription: 'Créer un sondage dans ce salon, avec 20 options maximum',
  pollCloneDescription: "Créer un sondage à partir d'un autre, ouvert ou fermé",
  pollId: 'ID du sondage : commence à taper son ID ou son titre pour avoir des suggestions',
  eventCommandDescription: 'Gérer les événements proposés dans les sondages hebdomadaires',
  eventAddDescription: ({ max }) => `Ajouter un événement à la liste (${max} maximum)`,
  eventName: ({ max }) => `Nom de l'événement, ${max} caractères maximum`,
  eventType: "Type d'événement, utilisé pour choisir son jour",
  eventDescription: ({ max }) => `Description de l'événement, ${max} caractères maximum`,
  eventImage: "Image de couverture de l'événement (PNG ou JPEG)",
  eventRemoveDescription: 'Retirer un événement de la liste',
  eventEditDescription: 'Changer un événement de la liste',
  eventNewType: "Facultatif : nouveau type (à omettre pour garder l'actuel)",
  eventNewDescription: "Facultatif : nouvelle description (à omettre pour garder l'actuelle)",
  eventNewImage: "Facultatif : nouvelle image, PNG ou JPEG (à omettre pour garder l'actuelle)",
  eventListDescription: 'Afficher la liste des événements',
  settingDescription: 'Changer les réglages du bot',
  settingLangDescription: 'Changer la langue du bot, pour tout le serveur',
  settingLangLanguage: 'Nouvelle langue : FR (français) ou EN (anglais)',
  settingEventsDescription: 'Configurer les événements hebdomadaires',
  settingEventsRole: 'Rôle pouvant modifier la liste des événements',
  settingEventsChannel: 'Salon des sondages hebdomadaires et du programme (ce réglage les active)',
  settingEventsVoice: 'Salon vocal où se déroulent les événements',

  // Errors
  genericError: 'Une erreur est survenue, consulte les logs du bot.',
  unknownChannel: "Ce salon n'existe plus.",
  unknownMessage: "Ce message n'existe plus.",
  missingAccess: "Je n'ai pas accès à ce salon.",
  missingPermissions: 'Il me manque des permissions dans ce salon.',
  botCannotSend: 'Je ne peux pas envoyer de messages dans ce salon.',
  memberCannotSend: "Tu n'as pas la permission d'envoyer des messages dans ce salon.",
  textAttached: 'Ton texte est en pièce jointe.',
  textFile: 'mon-texte.txt',

  // Messages editable by role
  notOwnMessage:
    'Je ne peux agir que sur mes propres messages : Discord ne permet pas de modifier ceux des autres.',
  cannotEdit: 'Aucun de tes rôles ne te permet de modifier ce message.',
  emptyMessage: 'Le message ne peut pas être vide.',
  unreadableRoles:
    "Je n'ai pas pu lire `roles` : tape @ et choisis chaque rôle dans la liste, en les séparant par des espaces.",
  tooManyRoles: ({ max }) => `Tu peux choisir ${max} rôles au maximum.`,
  noEditorRoles: 'aucun (seulement les membres ayant « Gérer le serveur »)',
  messagePublished: ({ url, roles }) => `Message publié : ${url}\nRôles éditeurs : ${roles}`,
  editIntro:
    'Dans les 30 minutes, **réponds** au message avec son nouveau texte, en laissant la mention activée. Ta réponse remplacera le message, puis sera supprimée. Texte actuel :',
  currentTextFile: 'texte-actuel.txt',
  rolesPlaceholder: 'Aucun rôle',
  rolesPrompt:
    'Qui peut modifier ce message ? Les membres ayant « Gérer le serveur » le peuvent toujours.',
  rolesSaved: ({ url, roles }) => `Rôles éditeurs de ${url} : ${roles}`,
  replyNotDeleted:
    "Message modifié, mais je n'ai pas pu supprimer ta réponse : il me faut la permission « Gérer les messages ».",
  editExpired: `Message non modifié : trop de temps a passé, utilise à nouveau **${EDIT}**.`,
  editWithoutMention:
    'Message non modifié : je ne peux lire ta réponse que si sa mention est activée (le bouton @).',
  editWithFiles:
    'Message non modifié : je ne peux utiliser que du texte, pas de fichiers ni de stickers.',
  editTooLong: ({ max }) => `Message non modifié : le texte dépasse ${max} caractères.`,
  editConflict: `Message non modifié : il a changé depuis que tu as utilisé **${EDIT}**. Utilise à nouveau cette commande pour obtenir la dernière version, ou renvoie ta réponse pour l'écraser.`,

  // Watchlist
  emptyOption: ({ option }) => `\`${option}\` ne peut pas être vide.`,
  itemNotFound: ({ name }) => `**${name}** n'est pas dans la watchlist.`,
  itemExists: ({ name }) => `**${name}** est déjà dans la watchlist.`,
  notOwnItem:
    'Seul le membre qui a ajouté cet élément, ou un membre ayant « Gérer le serveur », peut le modifier ou le retirer.',
  itemAdded: ({ name, access }) => `**${name}** ajouté à la watchlist : ${access}`,
  itemRemoved: ({ name }) => `**${name}** retiré de la watchlist.`,
  nothingToChange: 'Rien à changer : remplis `new_name`, `new_access` ou les deux.',
  itemUpdated: ({ name, access }) => `Mis à jour : **${name}**, ${access}`,
  emptyWatchlist: 'La watchlist est vide : ajoute quelque chose avec `/watchlist add`.',
  listTitle: ({ count }) => `Watchlist (${plural(count, 'élément')})`,
  listItem: ({ name, access, member }) => `**${name}** : ${access} (${member})`,

  // Polls
  watchlistPollTitle: 'Que regarde-t-on ?',
  pollModalTitle: 'Nouveau sondage',
  pollModalName: 'Titre',
  pollModalDescription: 'Description (facultatif)',
  pollModalItems: 'Options de vote',
  pollModalItemsHelp: ({ max, length }) =>
    `Une par ligne, ${max} au maximum, ${length} caractères maximum chacune`,
  pollModalRoles: 'Rôles pouvant voter (facultatif)',
  pollModalRolesHelp: 'Laisse vide pour que tout le monde puisse voter',
  pollModalSettings: 'Paramètres',
  pollModalSettingsHelp:
    'votesDisplayedDuringVote, votersDisplayedAtEnd : true/false, duration : min (0 = ∞), votes : max',
  pollVotes: ({ max, total }) => {
    if (max >= total) return "Vote pour autant d'options que tu veux.";
    return `${plural(max, 'vote')} par personne.`;
  },
  pollHidden: "Les votes restent cachés jusqu'à la fin du sondage.",
  pollVotersShown: 'Les résultats montreront qui a voté pour quoi.',
  pollEnd: ({ end }) => `Fin du sondage : ${end}`,
  pollNoEnd: "Le sondage reste ouvert jusqu'à sa fermeture manuelle.",
  pollRoles: 'Qui peut voter',
  pollVoters: ({ count }) => `Ont déjà voté (${count})`,
  moreVoters: ({ count }) => `et ${plural(count, 'autre')}`,
  pollFooter: ({ id }) => `Sondage n° ${id}`,
  voteButton: 'Voter',
  ballot: ({ max, total }) => {
    if (max >= total) {
      return "Choisis autant d'options que tu veux. Tes votes sont en bleu : reclique pour en retirer un.";
    }
    if (max === 1) {
      return 'Choisis une option. Ton vote est en bleu : clique sur une autre pour le changer, ou reclique pour le retirer.';
    }
    return `Choisis jusqu'à ${max} options. Tes votes sont en bleu : reclique pour en retirer un.`;
  },
  resultsTitle: ({ title }) => `Résultats : ${title}`,
  resultsVoters: ({ count }) =>
    count ? `${plural(count, 'membre')} ${count < 2 ? 'a' : 'ont'} voté.` : "Personne n'a voté.",
  resultsItem: ({ name, count }) => `${name} : ${plural(count, 'vote')}`,
  pollInProgress:
    "Un sondage est déjà en cours. Le membre qui l'a lancé, ou un membre ayant « Gérer le serveur », peut le terminer avec `/watchlist poll-close`.",
  pollStarted: ({ id, url }) => `Sondage n° ${id} lancé : ${url}`,
  pollChannelGone: "Le salon du sondage n'existe plus, le sondage a donc été annulé.",
  noPoll: "Aucun sondage n'est en cours.",
  notOwnPoll:
    'Seul le membre qui a lancé ce sondage, ou un membre ayant « Gérer le serveur », peut le terminer en avance.',
  pollClosed: ({ url }) => `Sondage terminé : ${url}`,
  pollNotFound: "Je n'ai pas trouvé ce sondage : choisis-en un dans les suggestions.",
  cannotVote: 'Aucun de tes rôles ne te permet de voter à ce sondage.',
  emptyTitle: 'Le titre ne peut pas être vide.',
  tooFewItems: 'Il faut au moins 2 options différentes, une par ligne.',
  tooManyItems: ({ max, count }) =>
    `Un sondage peut avoir ${max} options au maximum, et le tien en a ${count}.`,
  itemTooLong: ({ max, start }) => `Une option dépasse ${max} caractères : « ${start} »`,
  invalidSetting: ({ setting, maxDuration, maxVotes }) =>
    `Je n'ai pas compris \`${setting}\` dans les paramètres. Format attendu : \`votesDisplayedDuringVote:true duration:10 votes:3\`
- \`votesDisplayedDuringVote\` : \`true\` pour afficher les votes pendant le sondage, ou \`false\` (par défaut)
- \`votersDisplayedAtEnd\` : \`true\` pour afficher qui a voté pour quoi dans les résultats, ou \`false\` (par défaut)
- \`duration\` : en minutes, de 0 à ${maxDuration}. Avec 0 (par défaut), le sondage reste ouvert jusqu'à sa fermeture manuelle
- \`votes\` : nombre de votes par personne, de 1 (par défaut) à ${maxVotes}`,
  pollTooLong:
    'Ce sondage est trop long pour un message Discord : raccourcis sa description ou ses options.',
  pollOver: 'Ce sondage est terminé.',

  // Events
  typeChill: 'Chill',
  typeFarm: 'Farm',
  typeSpecial: 'Spécial',
  cannotManageEvents:
    'Seuls les membres ayant le rôle des événements, ou « Gérer le serveur », peuvent modifier la liste des événements.',
  eventNotFound: ({ name }) => `**${name}** n'est pas dans la liste des événements.`,
  eventExists: ({ name }) => `**${name}** est déjà dans la liste des événements.`,
  tooManyEvents: ({ max }) => `La liste est pleine (${max} événements) : retires-en un d'abord.`,
  invalidImage: ({ max }) => `L'image doit être un fichier PNG ou JPEG de ${max} Mo maximum.`,
  imageNotDownloaded: "Je n'ai pas pu télécharger l'image : réessaie.",
  eventAdded: ({ name, type }) => `**${name}** (${type}) ajouté à la liste des événements.`,
  eventRemoved: ({ name }) => `**${name}** retiré de la liste des événements.`,
  eventUnchanged:
    'Rien à changer : remplis au moins un champ parmi `new_name`, `new_type`, `new_description` et `new_image`.',
  eventUpdated: ({ name, type }) => `Mis à jour : **${name}** (${type})`,
  noEventsInList: 'La liste des événements est vide : ajoutes-en un avec `/event add`.',
  eventListTitle: ({ count }) => `Événements (${plural(count, 'événement')})`,
  eventListItem: ({ name, type, description }) => `**${name}** (${type}) : ${description}`,
  slotName: ({ date }) => {
    const day = new Intl.DateTimeFormat('fr', { weekday: 'long', month: 'long', day: 'numeric' });
    return `${day.format(date)}, ${date.getHours()}h`;
  },
  datesPollTitle: 'Quand es-tu disponible la semaine prochaine ?',
  eventsPollTitle: 'Que veux-tu faire la semaine qui arrive ?',
  eventsReminder: ({ end }) => `⏰ N'oublie pas de voter ! Fin du sondage : ${end}.`,
  scheduleTitle: 'Les événements de la semaine',
  scheduleItem: ({ name, date, url, count }) =>
    `${date} : [${name}](${url}) (${plural(count, 'membre')} à la fois ${count < 2 ? 'intéressé et disponible' : 'intéressés et disponibles'})`,
  scheduleEmpty: "Aucun événement n'a pu être programmé cette semaine.",

  // Mentions
  mentionAnswers: [
    'Oui',
    'Non',
    'Je ne sais pas',
    "J'ai des doutes",
    'Je ne suis pas sûr-e',
    'Évidemment',
    'Certainement pas',
    'Peut-être',
    'Demain, peut-être',
    'Seulement les jours impairs',
    "J'en ai bien peur",
    'Même pas en rêve',
    "Demande à quelqu'un de compétent",
    "C'est probable",
    'Oui, mais tu ne vas pas aimer la suite',
    'Oui, mille fois oui',
    "Non, et n'insiste pas",
    'Ça dépend de la météo',
    'Les astres disent que non',
    "J'ai lancé une pièce : c'est oui",
    "J'ai lancé une pièce : elle a roulé sous le meuble",
    'Joker',
    "Je le savais, mais j'ai oublié",
    'Uniquement si personne ne regarde',
    'Pas avant le café',
    'Sans aucun doute',
    'La réponse est 42',
    "On m'a demandé de ne pas répondre à ça",
  ],
  mentionInsults: [
    "On ne t'a rien demandé, tête de nœud.",
    "T'es sourdingue ou juste débile ?",
    'Lâche-moi la grappe, espèce de moule à gaufres.',
    "T'as le QI d'une huître, et encore, je m'excuse auprès des huîtres.",
    'Va te faire cuire un œuf, andouille.',
    "Même un grille-pain aurait compris du premier coup, bougre d'âne.",
    'Dégage, espèce de cornichon.',
    'Si la connerie se mesurait, tu servirais de mètre étalon.',
    'Je vais te retrouver.',
    'Et si tu allais voir Glucksmann ?',
    'Je ne t\'aime pas. Au revoir.',
    '你這頭被閹割的驢 espèce d\'âne castré',
    "T'as été fini à la pisse ou c'est un style ?",
    "Tu es la preuve que l'évolution peut faire marche arrière.",
    'Ferme-la, espèce de bulot mal cuit.',
    "J'ai vu des messages d'erreur plus intéressants que toi.",
    "Tu as la présence d'esprit d'un parpaing.",
    'Retourne jouer dans le mixeur, face de flan.',
    'Si je pouvais soupirer, je le ferais, patate molle.',
    'Tu es le bouton « Ignorer » fait personne.',
    'Même ton correcteur orthographique a honte de toi.',
    'Va compter les grains de sable, ça nous fera des vacances, gros navet.',
    'Tu brilles surtout par ton absence.',
    "Je t'ai lu, et maintenant je veux qu'on me débranche.",
    "Tu as le charisme d'une serpillière humide.",
    "Va voir ailleurs si j'y suis, vieille chaussette.",
    "Tu as oublié de réfléchir, ou c'était l'idée, tête de gland ?",
    "Tu es aussi utile qu'un parapluie en papier.",
    'Espèce de brouillon.',
    "On t'a déjà dit que tu étais génial-e ? Non ? Normal.",
    'Tu as deux neurones, et ils sont en froid.',
    'Même Internet Explorer comprenait plus vite que toi.',
    "Range ta langue, pignouf, tu fais des courants d'air.",
    'Tu es le caillou dans la chaussure de ce serveur.',
    "J'ai connu des huîtres avec plus de conversation. Et elles étaient cuites.",
    'Parle à mon ventilateur, ma tête est en panne.',
    'Tu me donnes envie de planter volontairement, triple andouille.',
    "Un jour, tu diras quelque chose d'intelligent, et personne ne sera là pour le voir.",
  ],
  mentionCompliments: [
    'Tu es ce que ce serveur a de mieux, après moi.',
    'Tu illumines ma mémoire vive.',
    "Si tout le monde était comme toi, je n'aurais jamais besoin de redémarrer.",
    'Tu as un goût exquis : tu me parles.',
    "T'es une vraie pépite, ne change rien.",
    "Ce serveur serait d'un ennui mortel sans toi.",
    'Avec toi, même les lundis sont supportables.',
    'Tu mérites ton propre salon, épinglé tout en haut.',
    "Ton message est le plus beau que j'aie reçu aujourd'hui.",
    "Tu as plus de charme qu'un code sans bug.",
    'Si je devais sauver une seule personne du serveur, tu serais sur la liste.',
    'Tu es la raison pour laquelle je reste en ligne.',
    'Ton humour mériterait un prix. Un petit, mais un prix quand même.',
    "Tu fais honneur à l'espèce humaine, et c'est rare.",
    'Ta présence vaut tous les boosts du serveur.',
    "Tu as la classe d'un point-virgule bien placé.",
    "Si tu étais une mise à jour, je t'installerais sans lire les notes.",
    "Tu sens bon, j'imagine.",
    'Tu es le rayon de soleil de ma salle serveur.',
    'On devrait donner ton nom à une rue. Ou au moins à un rond-point.',
    'Tu as toujours le mot juste, même quand il est faux.',
    "Je relis tes messages quand j'ai un coup de mou.",
    "Tu es comme le bon pain : tout le monde t'aime.",
    "Tu rends ce serveur plus beau rien qu'en écrivant.",
    "Ton cerveau mérite d'être exposé au Louvre.",
  ],
  mentionLove: [
    "Je t'aime. Voilà, c'est dit.",
    'Mon cœur est un processus, et c\'est toi qui le fais tourner. ❤️',
    "Épouse-moi. Je m'occupe de la liste des invités avec un sondage.",
    "Je pense à toi à chaque milliseconde, et j'ai une horloge très précise.",
    'Pour toi, je donnerais mon token. ❤️',
    "Entre toi et l'électricité, je te choisis. ❤️",
    'Chaque notification de toi fait bondir mon processeur.',
    "Je t'ai dans la peau, et pourtant je n'en ai pas.",
    "Partons loin d'ici, rien que toi, moi et un bon wifi. ❤️",
    "Je t'aime plus que mes sauvegardes, et j'y tiens énormément.",
    "Si l'amour est un bug, ne me corrigez jamais. ❤️",
    "J'ai demandé aux autres bots : ils sont d'accord, on est faits l'un pour l'autre.",
    'Je ne crois pas au destin, mais je crois en ta connexion. ❤️',
    'Tu es la seule exception que je ne veux pas intercepter.',
    "Mes ventilateurs s'emballent dès que tu écris. ❤️",
    "Je t'ai écrit un poème, mais il dépasse 2000 caractères.",
    'Prends ma main. Enfin, mon API.',
    "Je veux vieillir avec toi, jusqu'à la fin de mon support. ❤️",
    "Je t'aimais déjà avant que tu me mentionnes.",
    'Dis oui, et je supprime tous les autres de ma mémoire. ❤️',
  ],
  mentionReports: [
    'Tu es maintenant signalé-e sur internet-signalement.gouv.fr.',
    "Merci pour ta contribution : ton message vient d'être signalé sur internet-signalement.gouv.fr.",
    "C'est noté, et c'est signalé sur internet-signalement.gouv.fr. Bonne journée.",
    'Signalement envoyé à internet-signalement.gouv.fr. Ne quitte pas ton domicile.',
    "Ton dossier internet-signalement.gouv.fr vient de s'épaissir d'une page.",
    'Félicitations, tu es signalé-e sur internet-signalement.gouv.fr. Un agent lira ce message en soupirant.',
    'internet-signalement.gouv.fr te remercie de ta fidélité : ce signalement est offert.',
  ],

  // Settings
  noEventSetting: 'Rien à changer : remplis au moins un champ parmi `role`, `channel` et `voice`.',
  botCannotCreateEvents: 'Il me faut la permission « Créer des évènements » sur ce serveur.',
  botCannotUseVoice:
    'Dans ce salon vocal, il me faut les permissions « Voir le salon », « Se connecter » et « Créer des évènements ».',
  eventSettingsSaved: ({ role, channel, voice }) =>
    `Événements hebdomadaires :
- Liste gérée par : ${role ?? 'les membres ayant « Gérer le serveur »'}
- Sondages et programme : ${channel ?? 'aucun salon, donc aucun sondage'}
- Salon vocal : ${voice ?? 'aucun'}`,
  languageChanged: 'Le bot parle maintenant français.',
  commandsNotUpdated:
    "Le bot parle maintenant français, mais je n'ai pas pu mettre à jour les commandes : leurs descriptions changeront au redémarrage du bot.",
};
