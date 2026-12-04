#language: fr

Fonctionnalité: Connexion Usager - Scope

  Plan du Scénario: Connexion d'un usager - scope <scopeType>
    Etant donné que je navigue sur la page fournisseur de service
    Et que le fournisseur de service requiert l'accès aux informations des scopes "<scopeType>"
    Et que je clique sur le bouton ProConnect
    Et que j'entre l'email "test@fia1.fr"
    Et que je clique sur le bouton de connexion
    Quand je m'authentifie
    Alors le fournisseur de service "par défaut" a accès aux informations des scopes "<scopeType>" en provenance du FI "par défaut"

    @ignoreDocker
    Exemples:
      | scopeType       |
      | tous les scopes |
