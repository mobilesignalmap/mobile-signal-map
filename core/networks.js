// The codes and the brands of networks. Works on a country file such as networks/ph.json.

/** '51502', '515-02' and '515 02' all become '515-02'. The zero matters, so codes stay text. */
export function plmn(code) {
  const m = /^(\d{3})[- ]?(\d{2,3})$/.exec(String(code ?? ''));
  return m ? `${m[1]}-${m[2]}` : null;
}

/** Every brand a person can pick, in alphabetical order, with the network it runs on. */
export const brandsOf = (country) =>
  country.networks
    .flatMap((network) => network.brands.map(({ name }) => ({ brand: name, network: network.id })))
    .sort((a, b) => a.brand.localeCompare(b.brand, 'en'));
