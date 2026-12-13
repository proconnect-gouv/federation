#language: fr
@ignoreInteg01
Fonctionnalité: Connexion Usager - login_hint

  Scénario: Le FS fournit un login_hint incorrect
    Etant donné que je navigue sur la page fournisseur de service
    Et que le fournisseur de service envoie le login_hint "test@polyfi.rf"
    Et que je clique sur le bouton ProConnect
    Et que je suis redirigé vers la page interaction
    Et que je clique sur la suggestion d'email corrigé
    Alors le champ email correspond à "test@polyfi.fr"
