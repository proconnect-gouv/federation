#language: fr
@ignoreInteg01 @hybridge
Fonctionnalité: Authentification cross-device (XDA)

  Contexte:
    Etant donné que la base de données est réinitialisée

  Scénario: Consultation et examen depuis une session active d'une demande d'authentification cross-device initiée sur un autre navigateur
    Etant donné que les navigateurs sont réinitialisés
    Quand j'utilise le navigateur "internet"
    Et que je navigue sur la page fournisseur de service
    Et que le fournisseur de service requiert le claim "amr"
    Et que je clique sur le bouton ProConnect
    Et que j'entre l'email "xda@fi-rie.fr"
    Et que je clique sur le bouton de connexion
    Et que la page d'avertissement d'utilisation du hybridge s'affiche
    Et que je clique sur le bouton "Autoriser depuis un poste sécurisé"
    Et que je suis redirigé vers la page du parcours d'authentification cross-device
    Et que je mémorise l'URL de la page du parcours d'authentification cross-device
    Et un e-mail de vérification d'appareil a été envoyé à "xda@fi-rie.fr"
    Et je vois uniquement les instructions de la XDA
    Et que je clique sur le bouton "Afficher les émojis"
    Et je vois que la vérification de la XDA attend l'ordinateur RIE
    Et que le polling de la page du parcours renvoie le statut "verification_started"
    Et je vois les emojis de la XDA
    Et que je reviens en arrière
    Et que la page d'avertissement d'utilisation du hybridge s'affiche
    Et que je clique sur le bouton "Autoriser depuis un poste sécurisé"
    Et je suis sur l'URL mémorisée de la page du parcours d'authentification cross-device
    Et la boîte de réception contient 1 e-mail
    Et que je copie le lien contenu dans l'e-mail
    Et que depuis le navigateur RIE, j'accède au lien copié
    Et que je me connecte au FI RIE avec l'email transmis par le lien
    Alors je vois une seule demande d'authentification cross-device
    Et la demande d'authentification cross-device vient de "La Bussière, France"
    Quand je clique sur le bouton "Autoriser"
    Alors je vois les emojis de la demande d'authentification cross-device
    Et je ne peux pas encore approuver la demande d'authentification cross-device
    Quand j'utilise le navigateur "internet"
    Et je suis sur l'URL mémorisée de la page du parcours d'authentification cross-device
    Et que j'affiche les emojis de la XDA
    Et que depuis le navigateur RIE, j'accède au lien copié
    Et que je clique sur le bouton "Autoriser"
    Alors je vois les emojis de la demande d'authentification cross-device
    Et je peux approuver la demande d'authentification cross-device
    Quand je clique sur le bouton "Les émojis correspondent"
    Alors je vois que la demande d'authentification cross-device est approuvée sur l'ordinateur RIE
    Quand j'accède au lien copié
    Alors je ne vois aucune demande d'authentification cross-device
    Quand j'utilise le navigateur "internet"
    Et je suis sur l'URL mémorisée de la page du parcours d'authentification cross-device
    Alors je vois que l'authentification cross-device est approuvée
    Quand je clique sur le bouton "Continuer"
    Alors je suis connecté au fournisseur de service
    Et la cinématique a renvoyé un amr contenant "xda"
    Et que je mémorise le sub envoyé au fournisseur de service
    Quand je retourne sur l'URL mémorisée de la page du parcours d'authentification cross-device
    Alors je vois que la demande d'authentification cross-device a déjà été utilisée
    Quand je navigue sur la page "/api/v2/cross-device-authentication-requests"
    Alors je vois que cette session ne peut pas vérifier de demande d'authentification cross-device

    # La déconnexion sur ce navigateur ne change rien pour l'ordinateur RIE
    Quand je navigue sur la page fournisseur de service
    Et que je clique sur le bouton de déconnexion
    Et que je suis déconnecté du fournisseur de service
    Et que j'utilise le navigateur "RIE"
    Et que je navigue sur la page fournisseur de service
    Et que je redemande les informations de l'usager
    Alors le sub transmis au fournisseur de service est identique au sub mémorisé

  Scénario: Transmission des ACR essentiels du fournisseur de service dans le lien de l'e-mail de vérification d'appareil
    Etant donné que les navigateurs sont réinitialisés
    Quand j'utilise le navigateur "internet"
    Et que je navigue sur la page fournisseur de service
    Et que le fournisseur de service requiert le claim "amr"
    Et que le fournisseur de service requiert un des niveaux de sécurité "eidas1 eidas2"
    Et que je clique sur le bouton ProConnect
    Et que j'entre l'email "xda@fi-rie.fr"
    Et que je clique sur le bouton de connexion
    Et que la page d'avertissement d'utilisation du hybridge s'affiche
    Et que je clique sur le bouton "Autoriser depuis un poste sécurisé"
    Et que je suis redirigé vers la page du parcours d'authentification cross-device
    Alors le lien de l'e-mail de vérification d'appareil transmet l'email "xda@fi-rie.fr" et les ACR essentiels "eidas1 eidas2"
