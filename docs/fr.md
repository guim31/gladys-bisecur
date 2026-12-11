# Hörmann BiSecur

Suivez et pilotez vos portes de garage et portails Hörmann depuis Gladys, via
la passerelle [BiSecur](https://www.hormann.fr/) (Gateway BiSecur), **en local** :
l'intégration parle directement à la passerelle sur votre réseau, sans le
cloud Hörmann.

> Développée sans le matériel : vos retours sont bienvenus. L'intégration suit
> le protocole de la passerelle documenté par la communauté (pysecur3, bisdk,
> halacs/BiSecur), et elle est testée contre une passerelle simulée et des
> trames relevées sur de vraies passerelles.

## Ce que vous obtenez

Un appareil par porte (un « groupe » de l'application BiSecur), avec :

- **Porte** : capteur d'ouverture, ouverte ou fermée (arrêtée à mi-course ou
  en mouvement compte comme ouverte) ;
- **État de la porte** : ouverte, fermée, en ouverture, en fermeture, arrêtée à
  mi-course (avec sa position), défaut de la motorisation, pas de retour d'état,
  passerelle injoignable ;
- boutons **Ouvrir**, **Fermer**, **Arrêter** et **Impulsion**, plus
  **Éclairage**, **Ouverture partielle** ou **Ouverture piéton** si la porte a
  ces canaux dans la passerelle.

Un déclencheur de scène, une action de scène et un widget de tableau de bord
l'accompagnent (Gladys 5.1 ou plus récent).

## Configuration

1. Installez l'intégration : **Intégrations → Installer depuis GitHub**,
   adresse `https://github.com/guim31/gladys-bisecur`.
2. **Adresse de la passerelle** : son adresse IP (donnez-lui une adresse fixe
   dans votre box).
3. **Adresse MAC de la passerelle** : facultative. Laissée vide, l'intégration
   la lit dans les réponses de la passerelle ; si la passerelle ne répond pas,
   saisissez-la (visible dans votre box et sur l'étiquette).
4. **Utilisateur** et **mot de passe** d'un utilisateur de la passerelle, créé
   dans l'application BiSecur (l'utilisateur « admin » convient ; un utilisateur
   dédié à Gladys est plus propre). L'intégration ne voit que les portes
   auxquelles cet utilisateur a accès.
5. **Intervalle de rafraîchissement** : 15 secondes par défaut (5 à 3600).
   Pendant qu'une porte bouge, et deux minutes après une commande, les portes
   sont lues toutes les 3 secondes.
6. **Autoriser les commandes** : désactivé par défaut. Une porte de garage peut
   blesser ou laisser entrer : ne l'activez que si vous voulez que Gladys la
   pilote.
7. Dans **Découverte**, ajoutez vos portes à Gladys. Seules les portes ajoutées
   sont lues.

Les noms des fonctionnalités suivent le réglage **Langue** (français par
défaut) et sont fixés à l'ajout d'une porte.

## Commandes

La passerelle n'envoie qu'une **impulsion**, comme un appui sur la
télécommande : la porte enchaîne ouverture, arrêt, fermeture, arrêt. Pour
qu'**Ouvrir** n'aboutisse jamais à une fermeture, l'intégration relit la porte
juste avant d'envoyer, et :

- **Ouvrir** n'envoie l'impulsion que sur une porte fermée (déjà ouverte ou en
  ouverture : rien n'est envoyé) ;
- **Fermer** n'envoie l'impulsion que sur une porte ouverte ;
- **Arrêter** n'envoie l'impulsion que sur une porte en mouvement ;
- sur une porte arrêtée à mi-course, sans retour d'état ou en défaut, Ouvrir
  et Fermer sont refusés : utilisez **Impulsion**, qui agit toujours comme la
  télécommande ;
- une porte qui a des canaux « montée » et « descente » dédiés les utilise
  directement.

Rien n'est jamais envoyé sans une action explicite (bouton, widget, action de
scène), et rien tant que **Autoriser les commandes** est désactivé.

## Actions

- **Tester la connexion** : se connecte à la passerelle, affiche son adresse
  MAC et liste les portes de l'utilisateur avec leur état, puis rafraîchit
  l'onglet Découverte. Un mot de passe refusé ou un utilisateur sans porte
  s'affiche en rouge.

## Scènes

- Déclencheur **Porte de garage ouverte trop longtemps** : se déclenche une
  fois par ouverture quand la porte est ouverte (ou arrêtée à mi-course) depuis
  5, 10, 15, 30 minutes, 1, 2 ou 4 heures, la durée choisie. La scène peut lire
  le nom de la porte et les minutes. La durée compte depuis la première lecture
  où l'intégration voit la porte ouverte.
- Action **Ouvrir, fermer ou arrêter une porte de garage** : mêmes règles que
  les boutons. Elle échoue (et la scène continue) quand la commande est refusée.

L'état de la porte est aussi un état d'appareil classique : les scènes « porte
fermée » utilisent le capteur d'ouverture **Porte**.

## Tableau de bord

Widget **Porte de garage** : l'état d'une porte et depuis quand, sa position,
et des boutons **Ouvrir** / **Arrêter** / **Fermer** avec confirmation quand
les commandes sont autorisées. Des réglages masquent la position ou les
boutons.

## Limites

- La passerelle doit être joignable depuis Gladys (port TCP 4000). Ne
  l'exposez jamais sur Internet.
- Recherche automatique impossible : la passerelle se découvre par diffusion
  UDP, que le conteneur isolé ne voit pas. Saisissez son adresse.
- Les portes appairées en copiant une télécommande ne donnent souvent pas de
  position : l'état affiche « Pas de retour d'état » et seule l'impulsion est
  envoyée. Un appairage par la passerelle (« transmettre ») donne la position.
- La passerelle supporte mal les requêtes rapides : l'intégration les espace et
  garde une seule connexion.

## Dépannage

- **La passerelle ne répond pas** : vérifiez son adresse, saisissez son adresse
  MAC, et vérifiez que l'application BiSecur la voit sur le même réseau.
- **Nom ou mot de passe refusé** : vérifiez l'utilisateur dans l'application
  BiSecur, puis enregistrez de nouveau la configuration (un refus n'est jamais
  retenté en boucle).
- **Aucune porte** : donnez à l'utilisateur l'accès aux portes dans
  l'application BiSecur.
- Les journaux de l'intégration disent quand la passerelle se déconnecte ou
  revient, et pourquoi une commande a été refusée.

Sans lien avec Hörmann.
