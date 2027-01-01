function normalizePotentialId(value) {
  const id = String(value ?? '').trim();
  return /^\d+(?:\.0)?$/.test(id) ? id.replace(/\.0$/, '') : '';
}

function potentialObjectAddressKey(row) {
  const normalize = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');
  const city = normalize(row[1]);
  const postalText = String(row[13] ?? '').trim();
  const postal = /^\d{1,5}$/.test(postalText) ? postalText.padStart(5, '0') : normalize(postalText);
  const street = normalize(row[10]);
  const house = normalize([row[11], row[12]].map(value => String(value ?? '').trim()).join('')).replace(/\s+/g, '');
  if ((!city && !postal) || !street || !String(row[11] ?? '').trim()) return '';
  return `address:${JSON.stringify([city, postal, street, house])}`;
}

function indexPotentialAddresses(records) {
  const addresses = new Map();
  records.forEach(row => {
    const address = potentialObjectAddressKey(row);
    const id = normalizePotentialId(row[9]);
    if (!address || !id) return;
    if (!addresses.has(address)) addresses.set(address, new Set());
    addresses.get(address).add(id);
  });
  return addresses;
}

function potentialObjectKey(row, index, addresses) {
  const id = normalizePotentialId(row[9]);
  if (id) return `id:${id}`;
  const address = potentialObjectAddressKey(row);
  const matchingIds = addresses?.get(address);
  if (matchingIds?.size === 1) return `id:${matchingIds.values().next().value}`;
  return address || `unidentified:${index}`;
}

function collectPotentialStatusKeys(records, matchesStatus) {
  const addresses = indexPotentialAddresses(records);
  const keys = new Set();
  records.filter(matchesStatus).forEach(row => {
    const id = normalizePotentialId(row[9]);
    if (id) keys.add(id);
    const address = potentialObjectAddressKey(row);
    const matchingIds = addresses.get(address);
    if (!address || matchingIds?.size > 1) return;
    keys.add(address);
    if (matchingIds?.size === 1) keys.add(matchingIds.values().next().value);
  });
  return keys;
}

function hasPotentialStatus(row, keys) {
  const id = normalizePotentialId(row[9]);
  const key = id || potentialObjectAddressKey(row);
  return Boolean(key && keys.has(key));
}
