# Publication des configurations du RIE vers Grist

## Objectif

L'admin publie les fournisseurs d'identité et de service dans Grist après chaque modification. L'admin du RIE ne peut pas joindre Internet, donc pas Grist : il écrit ses fournisseurs en CSV dans le bucket S3 privé de son site, et le job `publish-to-grist` de statisticat, qui lui joint Internet, les publie dans Grist.

L'admin Internet, lui, appelle directement l'API Grist.

## Architecture

Chaque site du RIE est lié à son propre bucket S3, lu par le statisticat de son site :

- l'admin de **Nubo 01** (MongoDB Nubo 01) écrit dans le **S3 Nubo 02**, lu par le statisticat de **Nubo 02** ;
- l'admin de **Nubo 11** (MongoDB Nubo 11) écrit dans le **S3 Nubo 12**, lu par le statisticat de **Nubo 12**.

Les deux statisticat publient dans le **même document Grist**, sur les mêmes lignes (même `Reseau` et même `Environnement`).

```mermaid
flowchart LR
  subgraph site1["Site 1"]
    mongo01[("MongoDB<br/>Nubo 01")] --> admin01["Admin RIE<br/>Nubo 01"]
    admin01 -- "CSV à chaque modification" --> s3_02[("S3<br/>Nubo 02")]
    s3_02 --> stat02["statisticat<br/>Nubo 02<br/>publish-to-grist"]
  end
  subgraph site2["Site 2"]
    mongo11[("MongoDB<br/>Nubo 11")] --> admin11["Admin RIE<br/>Nubo 11"]
    admin11 -- "CSV à chaque modification" --> s3_12[("S3<br/>Nubo 12")]
    s3_12 --> stat12["statisticat<br/>Nubo 12<br/>publish-to-grist"]
  end
  stat02 -- "cron horaire" --> grist[("Grist<br/>(Internet)")]
  stat12 -- "cron horaire" --> grist
```

## Le problème : deux sites, un seul Grist

Un seul des deux sites est actif ; l'autre (PRA) n'est pas modifié. Si chaque bucket gardait son dernier fichier, le statisticat du site PRA republierait à chaque passage des données anciennes, et le dernier cron à passer écraserait Grist, quelles que soient les données les plus récentes.

## Le principe : un fichier supprimé une fois publié

Un bucket ne contient que les modifications pas encore publiées :

- **Admin** : à chaque modification, il écrase le fichier de la table, `grist/<table>_<réseau>_<environnement>.csv`, par exemple `grist/fournisseurs-de-service_rie_production.csv`. Chaque fichier contient tous les fournisseurs : le dernier suffit.
- **`publish-to-grist`**, pour chaque fichier :
  1. le publie dans Grist ;
  2. le supprime ;
  3. relit le bucket pour vérifier qu'il a bien disparu (S3 répond par un succès même quand rien n'est supprimé), et échoue sinon.

Le site actif publie donc ses modifications, et le site PRA, dont le bucket est vide, ne publie rien.

```mermaid
sequenceDiagram
  participant A as Admin RIE (site actif)
  participant S as S3 du site
  participant J as publish-to-grist
  participant G as Grist
  A->>S: modification : écrase <table>_<réseau>_<environnement>.csv
  Note over J: cron horaire
  J->>S: liste grist/
  J->>S: lit le fichier
  J->>G: met à jour les lignes du réseau et de l'environnement
  J->>S: supprime le fichier
  J->>S: relit grist/ : le fichier a disparu ?
```

## Les protections

- **Échec de publication** : les fichiers sont gardés, le passage suivant réessaie.
- **Échec de suppression** : le job échoue, pour que l'erreur remonte.
- **Limite d'âge (filet de sécurité)** : un fichier écrit il y a plus de 48 h (date de dernière modification S3) n'est pas publié, il est supprimé avec un avertissement. Le job passe toutes les heures, donc un fichier légitime n'est plus vieux que si les publications échouent, et 48 h laissent le temps de réparer une panne de Grist : un fichier oublié, par exemple après une suppression ratée sur le site PRA, ne peut pas écraser Grist après une bascule.

## Cas limites

- **Modification pendant le traitement** : si l'admin écrase le fichier entre sa lecture et sa suppression, cette modification est supprimée sans être publiée. Elle reste dans MongoDB et arrive dans Grist avec la modification suivante. La fenêtre est de quelques secondes par passage : on l'accepte, plutôt que de compliquer les noms de fichiers.
- **Deux sites modifiés entre deux passages** (le jour d'une bascule) : les deux buckets ont un fichier et l'ordre des crons décide.

## Réinitialiser Grist

En cas de doute sur les données du RIE dans Grist (après une bascule, une modification sur le mauvais site ou un job en échec), cas qui devrait être rare :

1. Lancer `publish-to-grist` sur **Nubo 02 et Nubo 12**, et vérifier que les deux jobs réussissent : chaque statisticat ne voit que son bucket, et un fichier n'est supprimé qu'une fois publié. Les deux buckets sont alors vides. Grist peut afficher pendant quelques minutes des données du site PRA, que l'étape suivante remplace.
2. Dans l'admin du **site actif**, ouvrir un FI et l'enregistrer, puis faire de même pour un FS, sans rien changer : chaque enregistrement réécrit le fichier de toute sa table. Il faut les deux, sinon la table non réécrite garde ce que l'étape 1 a publié.
3. Relancer `publish-to-grist` sur le **site actif** (ou attendre le cron suivant, dans l'heure).

Les lignes du réseau et de l'environnement concernés sont remises en état, y compris celles modifiées à la main dans Grist.

Le code est dans [publish-to-grist-job.ts](../src/jobs/publish-to-grist-job.ts) et, côté admin, [grist-publisher.service.ts](../../admin/src/grist-publisher/grist-publisher.service.ts).
