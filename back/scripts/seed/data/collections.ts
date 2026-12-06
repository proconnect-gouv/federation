import { accountsFca } from "#seed/account-fca";
import { identityProviders } from "#seed/identity-providers";
import { resourceServers } from "#seed/resource-servers";
import { serviceProviders } from "#seed/service-providers";

export const collections = {
  accountFca: { entries: accountsFca, id: "sub" },
  client: { entries: { ...resourceServers, ...serviceProviders }, id: "key" },
  provider: { entries: identityProviders, id: "uid" },
};
