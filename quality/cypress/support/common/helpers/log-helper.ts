export function clearBusinessLog(): void {
  cy.task("clearBusinessLog").should("eq", 0);
}
