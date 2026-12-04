# Convert JSON logs to CSV format
# Usage: jq -r -f convert_logs_to_csv.jq input.json > output.csv
# Requires PLATFORM environment variable

["id","connexion_type","event","idpLabel","idpSub","spSiret","idpEmailFqdn","plateforme","spName","spRoles","time"],
(., inputs |
  (.time // "" | tostring) + "-" + (.interactionId // "") + "-" + (.event // "") as $id |
  (if .event == "SP_REQUESTED_FC_TOKEN" then "Réussie"
   elif (.event == "FC_AUTHORIZE_INITIATED") then "Initiée"
   else "" end) as $connexion_type |
  ((.time // 0 | tonumber / 1000) | strftime("%Y-%m-%dT%H:%M:%S%z")) as $time_iso |
  (.spRoles // [] | if type == "array" then join("|") else tostring end) as $spRoles |
  [$id, $connexion_type, .event // "", .idpName // "", .idpSub // "", .spSiret // "", .idpEmailFqdn // "", $PLATFORM, .spName // "", $spRoles, $time_iso]
) | @csv
