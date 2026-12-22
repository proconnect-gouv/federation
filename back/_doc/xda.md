# XDA (Cross-Device Authentication)

## Objectif

Certains fournisseurs d'identité (FI) ne sont accessibles que depuis le réseau RIE. Un utilisateur qui se connecte depuis un appareil hors RIE (le « demandeur », appareil A) ne peut donc pas s'y authentifier, sauf à activer son VPN (voir [Hyyyperbridge](hyyyperbridge.md)).

La XDA lui permet à la place de faire valider ce nouvel appareil depuis un poste sécurisé (le « vérificateur », poste B : ordinateur ou smartphone sur le RIE) sur lequel il peut s'authentifier auprès de son FI. La session ProConnect du poste B est alors recopiée dans celle de l'appareil A, qui reprend sa connexion au FS.

La XDA n'est proposée que pour les FS dont le flag `isXdaEnabled` est activé.

## Principe de fonctionnement

- **Avertissement RIE** : quand le navigateur n'est pas sur le RIE et que le FI n'est accessible que depuis le RIE, PCF redirige vers `/rie-idp-warning` au lieu du FI ([core-fca-controller.service.ts](../apps/core-fca-low/src/services/core-fca-controller.service.ts#L134)). L'utilisateur choisit entre activer son VPN et autoriser la connexion via un poste sécurisé.
- **Demande** : une demande XDA est stockée dans MongoDB et suit les statuts `created → verification_started → emojis_displayed → approved → consumed` (ou `rejected`), voir [request-status.enum.ts](../libs/cross-device-authentication/src/enums/request-status.enum.ts).
- **Lien de vérification** : un e-mail envoyé à l'utilisateur contient un lien vers un FS dédié (le « FS XDA », `CrossDeviceAuthentication_XDA_LINK`, `fsa1-low` en local, voir [mock-service-provider](../../mock-service-provider/src/app.ts#L318-L344)). Ce FS fait une connexion OIDC classique à PCF depuis le poste B puis renvoie vers la page de revue des demandes de PCF.
- **Emojis** : 5 emojis tirés au hasard sont affichés sur les deux appareils, pour que l'utilisateur vérifie qu'il approuve bien la demande de son appareil A.
- **Partage de session** : à l'approbation, PCF retient l'id de session du poste B. L'appareil A consomme la demande (usage unique), PCF vérifie que la session du poste B est toujours valide, puis copie son identité FI dans la session de l'appareil A.
- **Polling** : les pages des deux appareils suivent les statuts en interrogeant les routes de [polling-routes.enum.ts](../apps/core-fca-low/src/enums/polling-routes.enum.ts) (scripts `public/js/xda-polling-*.js`).

Le code est dans [cross-device-authentication.controller.ts](../apps/core-fca-low/src/controllers/cross-device-authentication.controller.ts) et [cross-device-authentication.service.ts](../libs/cross-device-authentication/src/cross-device-authentication.service.ts). Toutes les routes de PCF ci-dessous sont préfixées par `/api/v2`.

## Séquence nominale

```mermaid
sequenceDiagram
    autonumber
    actor User as Utilisateur
    participant A as Appareil A (nouvel appareil, hors RIE)
    participant FS as FS
    participant PCF as federation
    participant B as Poste B (poste sécurisé, sur le RIE)
    participant FSX as FS XDA
    participant FI as FI (RIE uniquement)

    Note over A,FI: Avertissement RIE
    A->>FS: Accède au FS
    FS->>PCF: GET /authorize (via A)
    User->>PCF: Saisit son email, POST /redirect-to-idp
    PCF->>PCF: IP hors RIE et FI accessible uniquement via le RIE
    PCF->>A: Redirige vers GET /rie-idp-warning
    User->>PCF: Choisit "autoriser via un poste sécurisé"

    Note over A,FI: Création de la demande
    A->>PCF: POST /cross-device-authentication-request
    PCF->>PCF: Vérifie isXdaEnabled et les rate limits
    PCF->>PCF: Crée la demande (status created, 5 emojis)
    PCF-->>User: Email "Connexion via un appareil vérifié" (lien FS XDA)
    PCF->>A: Redirige vers GET /cross-device-authentication-flow/:requestId
    loop Polling A
        A->>PCF: GET /cross-device-authentication-status/:requestId
    end

    Note over A,FI: Connexion du poste B
    User->>B: Clique le lien de l'email
    B->>FSX: GET /xda?email=...&essential_acrs=...
    FSX->>PCF: GET /authorize (login_hint, acr essentiel)
    PCF->>FI: Demande d'autorisation openid
    User->>FI: S'authentifie depuis le RIE
    FI->>PCF: Callback openid
    PCF->>FSX: Callback openid
    FSX->>B: Redirige vers PCF
    B->>PCF: GET /cross-device-authentication-requests
    PCF->>B: Liste des demandes non revues (appareil, lieu, FS, date)
    loop Polling B
        B->>PCF: GET /cross-device-authentication-not-reviewed-requests
    end

    Note over A,FI: Vérification des emojis
    User->>B: Choisit la demande
    B->>PCF: POST /cross-device-authentication-requests/:requestId
    PCF->>PCF: status verification_started (début des 10 min)
    PCF->>B: Affiche les emojis
    A->>PCF: Polling : status verification_started
    A->>PCF: POST /cross-device-authentication-emojis-displayed/:requestId
    PCF->>PCF: status emojis_displayed
    A->>User: Affiche les emojis
    loop Polling B
        B->>PCF: GET /cross-device-authentication-requests/:requestId/status
    end

    Note over A,FI: Approbation
    User->>B: Compare les emojis et approuve
    B->>PCF: POST /cross-device-authentication-requests/:requestId/approve
    PCF->>PCF: status approved, reviewerSessionId = session de B
    PCF->>B: Redirige vers GET /cross-device-authentication-requests/:requestId (résultat)

    Note over A,FI: Reprise de la connexion sur A
    A->>PCF: Polling : status approved
    A->>PCF: POST /cross-device-authentication-flow/:requestId/continue
    PCF->>PCF: status consumed, suppression de reviewerSessionId
    PCF->>PCF: Charge et valide la session de B (même email, même FI)
    PCF-->>User: Email "Nouvel appareil vérifié sur ProConnect"
    PCF->>PCF: Duplique la session de A et y copie l'identité FI de B
    PCF->>A: Redirige vers GET /interaction/:uid/verify
    PCF->>FS: Suite du flux openid classique (via A)
```

### Détail des étapes

- **Création de la demande** ([`findOrCreateRequest`](../libs/cross-device-authentication/src/cross-device-authentication.service.ts#L46)) : une demande non revue et non expirée pour le même FS, le même email et la même interaction est réutilisée. Sinon, deux rate limits sont consommés (nombre de demandes non revues et nombre de créations), puis la demande est créée avec la géolocalisation de l'IP de l'appareil A, affichée au poste B. Un échec de l'envoi de l'e-mail est loggé et affiché sur la page d'attente sans bloquer le flux.
- **Connexion du poste B** : la page de revue exige une session PCF active, qui ne soit pas elle-même issue d'une XDA ([`getReviewer`](../apps/core-fca-low/src/controllers/cross-device-authentication.controller.ts#L366)). Seules les demandes du même email sont listées.
- **Début de la vérification** ([`markAsVerificationStarted`](../libs/cross-device-authentication/src/cross-device-authentication.service.ts#L115)) : la demande expire 10 minutes après ce moment. Elle doit aussi être commencée moins de 45 minutes après sa création, pour finir avant l'interaction OIDC de l'appareil A (voir [la config](../apps/core-fca-low/src/config/cross-device-authentication.ts#L42-L45)).
- **Approbation** ([`review`](../libs/cross-device-authentication/src/cross-device-authentication.service.ts#L185)) : n'est acceptée qu'au statut `emojis_displayed`. Elle libère le rate limit des demandes non revues.
- **Reprise de la connexion** ([`continueCrossDeviceAuthentication`](../apps/core-fca-low/src/controllers/cross-device-authentication.controller.ts#L127)) :
  - [`consume`](../libs/cross-device-authentication/src/cross-device-authentication.service.ts#L218) passe atomiquement la demande de `approved` à `consumed` et supprime `reviewerSessionId` : une demande ne sert qu'une fois ;
  - [`getReviewerSession`](../apps/core-fca-low/src/controllers/cross-device-authentication.controller.ts#L392) charge la session du poste B : elle doit toujours exister (pas de déconnexion ni d'expiration), être valide et ne pas venir d'une XDA. Son email doit être celui saisi sur l'appareil A et son FI le même ;
  - [`sendNewDeviceSignInMail`](../libs/cross-device-authentication/src/cross-device-authentication.service.ts#L249) prévient l'utilisateur qu'un nouvel appareil s'est connecté. Un échec est loggé sans bloquer la connexion ;
  - la session de l'appareil A est dupliquée (contre le vol de cookie), puis reçoit l'identité FI, l'acr, l'amr et le `authTime` du poste B, avec `isCrossDeviceAuthenticated: true`.

Chaque étape est tracée par un événement `FC_CROSS_DEVICE_AUTHENTICATION_*`, voir [tracked-event.md](tracked-event.md).

## Notes

- **ACR plafonné** : une session XDA n'a pas été ouverte auprès du FI depuis l'appareil A, son acr est plafonné à `eidas1-mfa` si le FI a renvoyé `eidas2` ou `eidas3` ([oidc-acr.service.ts](../libs/oidc-acr/src/oidc-acr.service.ts#L20)).
- **AMR** : `xda` est ajouté à l'amr transmis au FS ([oidc-acr.service.ts](../libs/oidc-acr/src/oidc-acr.service.ts#L109)).
- **Pas de SSO** : une session XDA ne vaut que pour le FS pour lequel elle a été demandée, elle n'est jamais réutilisée pour une autre interaction ([interaction.controller.ts](../apps/core-fca-low/src/controllers/interaction.controller.ts#L135), [core-fca-middleware.service.ts](../apps/core-fca-low/src/services/core-fca-middleware.service.ts#L192)).
- **Déconnexion** : à la déconnexion d'une session XDA, seule la session ProConnect est terminée, la déconnexion du FI est sautée ([oidc-provider.controller.ts](../apps/core-fca-low/src/controllers/oidc-provider.controller.ts#L137)).
- **Tests** : les tests d'intégration sont dans [test/integration/usager/xda/](../test/integration/usager/xda/).
