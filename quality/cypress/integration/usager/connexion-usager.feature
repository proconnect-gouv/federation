#language: fr
Fonctionnalité: Connexion Usager - Redirection vers FI avec email

  @ignoreInteg01
  Scénario: Connexion d'un usager - retour en arrière après redirection vers FI
    Etant donné que je navigue sur la page fournisseur de service "par défaut"
    Et que je clique sur le bouton ProConnect
    Et que j'entre l'email "batman@fia1.fr"
    Quand je clique sur le bouton de connexion
    Quand je reviens en arrière
    Alors je suis redirigé vers la page interaction

  Scénario: Connexion d'un usager - mauvaise orthographe d'une adresse e-mail avec suggestion
    Etant donné que je navigue sur la page fournisseur de service "par défaut"
    Et que je clique sur le bouton ProConnect
    Et que j'entre l'email "test@gendramerie.interieur.gouv.fr"
    Et que je clique sur le bouton de connexion
    Et que je suis redirigé vers la page interaction
    Et que je clique sur la suggestion d'email corrigé
    Alors le champ email correspond à "test@gendarmerie.interieur.gouv.fr"

