export const authorizeRequest = {
  scope: "openid profile",
  acr_values: "eidas1",
  claims: '{"id_token":{"amr":{"essential":true}}}',
  prompt: "login consent",
  client_id: "6925fb8143c76eded44d32b40c0cb1006065f7f003de52712b78985704f39950",
  redirect_uri: "https://sp1-local.proconnect.127.0.0.1.nip.io/oidc-callback",
  response_type: "code",
  state: "00919d38c2f28fd6aa362042ee987200b8e8fee50a1a04bd34d192e40fe1186b",
  nonce: "f23f6cebd994466d1de0975d21471294fd729a2a6e5b16dbf0d6f6247a2f6917",
};

export const tokenIntrospectionRequest = {
  token: "tototototo",
  client_id: "423dcbdc5a15ece61ed00ff5989d72379c26d9ed4c8e4e05a87cffae019586e0",
  client_secret:
    "36aa214e7a0043c8da60ae991d8908947147d637137c5bf14bc2fc53e1055847",
};

export const oidcCallbackRequest = {
  code: "FRdEP6Pt4zIrHmzytWM_CZfzvkTd_cLEAPUznce_V7R",
  state: "93f3526894944aebb3163e50b776fc2e7d904e7a2e0e4ca4808992115ed058e5",
};

export const tokenRequest = {
  grant_type: "authorization_code",
  client_id: "6925fb8143c76eded44d32b40c0cb1006065f7f003de52712b78985704f39950",
  client_secret:
    "a970fc88b3111fcfdce515c2ee03488d8a349e5379a3ba2aa48c225dcea243a5",
  redirect_uri: "https://sp1-local.proconnect.127.0.0.1.nip.io/oidc-callback",
  code: "bAEk2ZasUawAGYjicNwLYvefJsDhoxi0VA61xUZqh44",
};

export const tokenFromRefreshTokenRequest = {
  grant_type: "refresh_token",
  client_id: "6925fb8143c76eded44d32b40c0cb1006065f7f003de52712b78985704f39950",
  client_secret:
    "a970fc88b3111fcfdce515c2ee03488d8a349e5379a3ba2aa48c225dcea243a5",
  redirect_uri: "https://sp1-local.proconnect.127.0.0.1.nip.io/oidc-callback",
  refresh_token: "replace-me",
};

export const tokenPkceRequest = {
  grant_type: "authorization_code",
  client_id: "6925fb8143c76eded44d32b40c0cb1006065f7f003de52712b78985704f39950",
  client_secret:
    "a970fc88b3111fcfdce515c2ee03488d8a349e5379a3ba2aa48c225dcea243a5",
  redirect_uri: "https://sp1-local.proconnect.127.0.0.1.nip.io/oidc-callback",
  code: "dYSb8bx5a7O3qJcwonhwAhNbHwHEBGKG-Gf8kr8xaVv",
  code_verifier: "code_verifier_1234567890123456789012345678901234567890",
};
