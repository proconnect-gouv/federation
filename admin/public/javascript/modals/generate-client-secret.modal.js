import { confirmDialog } from "./confirm-dialog";

export function generateNewSecret(element) {
  const elmTitle = element.getAttribute("data-element-title");
  const usesSymmetricSignature =
    element.getAttribute("data-uses-symmetric-signature") === "true";
  const consequence = usesSymmetricSignature
    ? "va écraser immédiatement la valeur actuelle"
    : "va remplacer la valeur actuelle, qui restera valide quelques jours";
  element.addEventListener(
    "submit",
    function (event) {
      event.preventDefault();
      event.stopPropagation();

      confirmDialog(
        `La génération d’un nouveau secret pour ${elmTitle} ${consequence}.
      Êtes-vous sûr de vouloir changer le secret maintenant ?`,
        (confirm) => {
          if (confirm) {
            document.getElementById(`generate-client-secret`).submit();
          }
        },
      );
    },
    false,
  );
}
